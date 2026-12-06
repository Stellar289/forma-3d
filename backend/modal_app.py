"""
Forma Engine: your own 3D generation backend, running on Modal GPUs.

Pipeline (all open-source weights, nothing sent to Meshy/Tripo):
  text   -> FLUX.1-schnell picture -> background removal -> Hunyuan3D-2 shape -> cleanup -> (paint)
  image  -> background removal + centering -> Hunyuan3D-2 shape -> cleanup -> (paint)
  multi  -> Hunyuan3D-2mv (front / left / back views) -> cleanup -> (paint)

Deploy:   modal deploy backend/modal_app.py
Warm up:  modal run backend/modal_app.py::download     (fetches model weights once, ~30 GB)
See backend/README.md for the full steps.
"""
import base64
import gc
import io
import time
import uuid

import modal

APP_NAME = "forma-engine"
GPU = "L40S"  # 48 GB: holds FLUX (text step) and Hunyuan3D shape + paint models
MODELS = "/models"
OUT = "/out"

app = modal.App(APP_NAME)
models_vol = modal.Volume.from_name("forma-models", create_if_missing=True)
out_vol = modal.Volume.from_name("forma-out", create_if_missing=True)
jobs = modal.Dict.from_name("forma-jobs", create_if_missing=True)
secret = modal.Secret.from_name("forma-engine")  # must contain FORMA_TOKEN (and optionally HF_TOKEN)

H3D = "/opt/Hunyuan3D-2"

gpu_image = (
    modal.Image.from_registry("nvidia/cuda:12.4.1-devel-ubuntu22.04", add_python="3.11")
    .apt_install("git", "build-essential", "ninja-build", "libgl1", "libglib2.0-0", "libegl1", "libopengl0", "wget")
    .pip_install(
        "torch==2.5.1", "torchvision==0.20.1",
        extra_index_url="https://download.pytorch.org/whl/cu124",
    )
    .pip_install(
        "diffusers>=0.32", "transformers>=4.46", "accelerate", "sentencepiece", "protobuf",
        "huggingface_hub", "pillow", "numpy<2", "trimesh", "pymeshlab", "fastapi[standard]",
    )
    .run_commands(
        f"git clone --depth 1 https://github.com/Tencent/Hunyuan3D-2.git {H3D}",
        f"cd {H3D} && pip install -r requirements.txt",
        f"cd {H3D} && pip install -e .",
        # Texture painting needs two small CUDA extensions. If they fail to build we still get untextured shapes.
        f"cd {H3D}/hy3dgen/texgen/custom_rasterizer && TORCH_CUDA_ARCH_LIST='8.9;8.0;9.0' python setup.py install || echo TEXGEN_BUILD_FAILED",
        f"cd {H3D}/hy3dgen/texgen/differentiable_renderer && TORCH_CUDA_ARCH_LIST='8.9;8.0;9.0' python setup.py install || echo TEXGEN_BUILD_FAILED",
    )
    .env({"HF_HOME": f"{MODELS}/hf", "HF_HUB_ENABLE_HF_TRANSFER": "0"})
)

web_image = modal.Image.debian_slim(python_version="3.11").pip_install("fastapi[standard]", "pillow")


# ------------------------------------------------------------------ helpers

STAGES = {
    "queued": ("Waiting for a GPU", 3),
    "prep": ("Preparing picture", 8),
    "text": ("Imagining the picture", 18),
    "shape": ("Shaping geometry", 45),
    "clean": ("Cleaning the mesh", 72),
    "paint": ("Painting textures", 85),
    "done": ("Done", 100),
}


def _set(job_id, stage, **extra):
    cur = dict(jobs.get(job_id) or {})
    label, pct = STAGES.get(stage, (stage, cur.get("progress", 0)))
    cur.update(status="running", stage=label, progress=pct, **extra)
    jobs[job_id] = cur


def _decode(b64):
    from PIL import Image

    raw = base64.b64decode(b64.split(",")[-1])
    return Image.open(io.BytesIO(raw)).convert("RGBA")


def _frame(img, remover, size=1024, fill=0.82):
    """Cut the subject out, crop to it, and centre it on a square canvas. Good framing is half the quality."""
    from PIL import Image

    rgba = img
    # Only run background removal if the picture has no transparency already.
    if rgba.getchannel("A").getextrema()[0] == 255:
        rgba = remover(rgba.convert("RGB"))
    bbox = rgba.getchannel("A").point(lambda a: 255 if a > 16 else 0).getbbox()
    if bbox:
        rgba = rgba.crop(bbox)
    w, h = rgba.size
    scale = size * fill / max(w, h)
    rgba = rgba.resize((max(1, int(w * scale)), max(1, int(h * scale))), Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.paste(rgba, ((size - rgba.width) // 2, (size - rgba.height) // 2), rgba)
    return canvas


# ------------------------------------------------------------------ GPU engine


@app.cls(
    gpu=GPU,
    image=gpu_image,
    volumes={MODELS: models_vol, OUT: out_vol},
    secrets=[secret],
    timeout=1800,
    scaledown_window=180,
    max_containers=2,  # caps spend: at most two GPUs at once
)
class Engine:
    @modal.enter()
    def load(self):
        import torch

        self.torch = torch
        from hy3dgen.rembg import BackgroundRemover
        from hy3dgen.shapegen import Hunyuan3DDiTFlowMatchingPipeline

        self.remover = BackgroundRemover()
        self.shape = {}
        self.Pipe = Hunyuan3DDiTFlowMatchingPipeline
        self.paint = None
        self.paint_error = None
        try:
            from hy3dgen.texgen import Hunyuan3DPaintPipeline

            self.paint = Hunyuan3DPaintPipeline.from_pretrained("tencent/Hunyuan3D-2")
        except Exception as e:  # extension build failed or weights missing
            self.paint_error = f"{type(e).__name__}: {e}"[:300]
        self.flux = None

    def _shape_pipe(self, which):
        # which: "turbo" (fast), "full" (best), "mv" (multi-view)
        if which not in self.shape:
            if which == "mv":
                p = self.Pipe.from_pretrained("tencent/Hunyuan3D-2mv", subfolder="hunyuan3d-dit-v2-mv", variant="fp16")
            elif which == "turbo":
                p = self.Pipe.from_pretrained("tencent/Hunyuan3D-2", subfolder="hunyuan3d-dit-v2-0-turbo", variant="fp16")
            else:
                p = self.Pipe.from_pretrained("tencent/Hunyuan3D-2", subfolder="hunyuan3d-dit-v2-0", variant="fp16")
            self.shape[which] = p
        return self.shape[which]

    def _text_to_image(self, prompt):
        from diffusers import FluxPipeline

        if self.flux is None:
            self.flux = FluxPipeline.from_pretrained("black-forest-labs/FLUX.1-schnell", torch_dtype=self.torch.bfloat16)
            self.flux.enable_model_cpu_offload()
        full = f"{prompt}, single subject, centered, full view, plain white background, soft studio light, high detail 3d render"
        return self.flux(full, num_inference_steps=4, guidance_scale=0.0, height=1024, width=1024).images[0].convert("RGBA")

    @modal.method()
    def generate(self, job_id: str, req: dict):
        torch = self.torch
        try:
            _set(job_id, "prep")
            quality = req.get("quality", "best")
            want_paint = bool(req.get("texture", True))
            kind = req["kind"]

            if kind == "multi":
                views = {k: _frame(_decode(v), self.remover) for k, v in (req.get("views") or {}).items() if v}
                views = {k: v for k, v in views.items() if k in ("front", "left", "back")}  # the multi-view model takes these three
                if "front" not in views:
                    raise ValueError("A front picture is required.")
                pipe = self._shape_pipe("mv")
                _set(job_id, "shape")
                mesh = pipe(image=views, num_inference_steps=50, octree_resolution=380, num_chunks=20000,
                            generator=torch.manual_seed(7), output_type="trimesh")[0]
                paint_src = views["front"]
            else:
                if kind == "text":
                    _set(job_id, "text")
                    img = self._text_to_image(req["prompt"])
                    del self.flux  # free the VRAM before the 3D models run
                    self.flux = None
                    gc.collect()
                    torch.cuda.empty_cache()
                else:
                    img = _decode(req["image"])
                _set(job_id, "prep")
                framed = _frame(img, self.remover)
                fast = quality == "fast"
                pipe = self._shape_pipe("turbo" if fast else "full")
                _set(job_id, "shape")
                mesh = pipe(image=framed, num_inference_steps=5 if fast else 50, octree_resolution=256 if fast else 380,
                            num_chunks=20000, generator=torch.manual_seed(7), output_type="trimesh")[0]
                paint_src = framed

            _set(job_id, "clean")
            from hy3dgen.shapegen import DegenerateFaceRemover, FaceReducer, FloaterRemover

            mesh = FloaterRemover()(mesh)
            mesh = DegenerateFaceRemover()(mesh)
            mesh = FaceReducer()(mesh, max_facenum=60000 if quality != "fast" else 30000)

            note = None
            if want_paint:
                if self.paint is None:
                    note = "Textures unavailable on this server (" + (self.paint_error or "not built") + "); returned untextured shape."
                else:
                    _set(job_id, "paint")
                    try:
                        mesh = self.paint(mesh, image=paint_src)
                    except Exception as e:
                        note = f"Painting failed ({type(e).__name__}); returned untextured shape."

            path = f"{OUT}/{job_id}.glb"
            mesh.export(path)
            out_vol.commit()
            jobs[job_id] = dict(jobs.get(job_id) or {}, status="success", stage="Done", progress=100,
                                file=f"{job_id}.glb", note=note, finished=time.time())
        except Exception as e:
            jobs[job_id] = dict(jobs.get(job_id) or {}, status="failed", error=f"{type(e).__name__}: {e}"[:400], finished=time.time())
        finally:
            torch.cuda.empty_cache()


# ------------------------------------------------------------------ web API (cheap CPU, always ready)


@app.function(image=web_image, secrets=[secret], volumes={OUT: out_vol}, min_containers=0, scaledown_window=300)
@modal.asgi_app()
def api():
    import os

    from fastapi import FastAPI, Header, HTTPException, Query
    from fastapi.responses import FileResponse

    web = FastAPI(title="Forma Engine")
    token = os.environ.get("FORMA_TOKEN", "")

    def check(authorization: str | None, q: str | None = None):
        given = (authorization or "").removeprefix("Bearer ").strip() or (q or "")
        if not token or given != token:
            raise HTTPException(401, "Bad token")

    @web.get("/v1/health")
    def health(authorization: str | None = Header(None)):
        check(authorization)
        return {"ok": True, "engine": "hunyuan3d-2", "name": APP_NAME}

    @web.post("/v1/jobs")
    def create(body: dict, authorization: str | None = Header(None)):
        check(authorization)
        kind = body.get("kind")
        if kind not in ("text", "image", "multi"):
            raise HTTPException(400, "kind must be text, image or multi")
        if kind == "text" and not str(body.get("prompt", "")).strip():
            raise HTTPException(400, "prompt is required")
        if kind == "image" and not body.get("image"):
            raise HTTPException(400, "image is required")
        if kind == "multi" and not (body.get("views") or {}).get("front"):
            raise HTTPException(400, "views.front is required")
        job_id = uuid.uuid4().hex
        jobs[job_id] = {"status": "queued", "stage": STAGES["queued"][0], "progress": 3, "created": time.time()}
        call = modal.Cls.from_name(APP_NAME, "Engine")().generate.spawn(job_id, body)
        jobs[job_id] = {**jobs[job_id], "call": call.object_id}
        return {"id": job_id}

    @web.get("/v1/jobs/{job_id}")
    def status(job_id: str, authorization: str | None = Header(None)):
        check(authorization)
        j = jobs.get(job_id)
        if not j:
            raise HTTPException(404, "Unknown job")
        j = dict(j)
        # If the GPU container died (out of memory, timeout) the job never reports back; surface that.
        if j.get("status") in ("queued", "running") and j.get("call"):
            try:
                modal.FunctionCall.from_id(j["call"]).get(timeout=0)
            except TimeoutError:
                pass
            except Exception as e:
                j = {**j, "status": "failed", "error": f"The GPU worker stopped ({type(e).__name__})."}
                jobs[job_id] = j
        return {k: j.get(k) for k in ("status", "stage", "progress", "error", "note")} | (
            {"glb": f"/v1/files/{j['file']}"} if j.get("file") else {}
        )

    @web.get("/v1/files/{name}")
    def file(name: str, authorization: str | None = Header(None), token: str | None = Query(None)):
        check(authorization, token)
        if "/" in name or ".." in name or not name.endswith(".glb"):
            raise HTTPException(400, "Bad name")
        out_vol.reload()
        path = f"{OUT}/{name}"
        if not os.path.exists(path):
            raise HTTPException(404, "Not found")
        return FileResponse(path, media_type="model/gltf-binary", filename=name)

    return web


# ------------------------------------------------------------------ one-time weight download


@app.function(image=gpu_image, volumes={MODELS: models_vol}, secrets=[secret], timeout=3600)
def download():
    from huggingface_hub import snapshot_download

    for repo, allow in [
        ("tencent/Hunyuan3D-2", None),
        ("tencent/Hunyuan3D-2mv", None),
        ("black-forest-labs/FLUX.1-schnell", ["*.json", "*.safetensors", "*.txt", "tokenizer*/*", "text_encoder*/*", "transformer/*", "vae/*"]),
    ]:
        print("fetching", repo)
        snapshot_download(repo, allow_patterns=allow)
    models_vol.commit()
    print("done")
