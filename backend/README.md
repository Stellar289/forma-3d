# Forma Engine (your own 3D backend)

A small GPU service you run in your own [Modal](https://modal.com) account. The Forma app talks to it
instead of Meshy or Tripo. Everything it runs is open-source weights.

```
text   -> FLUX.1-schnell picture -> background removal -> Hunyuan3D-2 shape -> cleanup -> texture paint
image  -> background removal + centering -> Hunyuan3D-2 shape -> cleanup -> texture paint
multi  -> Hunyuan3D-2mv (front / left / back) -> cleanup -> texture paint
```

Not included (use Meshy or Tripo from the app for these): rigging, animation, retexturing an existing model.
Models you make here can be sent to Meshy for rigging; the app uploads the saved file for you.

## Cost and limits
Modal bills per second of GPU time (an L40S is about $2 an hour). A model takes roughly 30 to 120 seconds,
so about 5 cents each, plus a one-time model download. New Modal accounts include free monthly credit.
`max_containers=2` in `modal_app.py` caps how many GPUs can run at once, so spend can't run away.
Hunyuan3D's license excludes use in the EU, UK and South Korea and needs a separate license above 1M monthly users.
FLUX.1-schnell is Apache-2.0.

## Setup (about 15 minutes, from any computer)
```bash
pip install modal
modal setup                                   # log in once
modal secret create forma-engine FORMA_TOKEN=pick-a-long-random-string
modal run backend/modal_app.py::download      # fetches ~30 GB of weights once
modal deploy backend/modal_app.py             # prints the API address
```
The address looks like `https://yourname--forma-engine-api.modal.run`.
In the app: **Keys → Forma Engine**, paste the address and your `FORMA_TOKEN`, tap **Test and save**.

## API
All calls need `Authorization: Bearer <FORMA_TOKEN>`.

| Call | Purpose |
| --- | --- |
| `GET /v1/health` | token check |
| `POST /v1/jobs` | `{kind: text \| image \| multi, prompt?, image?, views?, quality: best \| fast, texture: bool}` returns `{id}` |
| `GET /v1/jobs/{id}` | `{status, stage, progress, error?, note?, glb?}` |
| `GET /v1/files/{name}.glb` | the finished model |

Images are base64 data URIs. `note` explains when textures were skipped.

## Honest status
This was written without access to a GPU, so it has not been run end to end. Expect to fix small things on the
first deploy (a pinned package version, a changed Hunyuan3D argument). If the texture extensions fail to compile,
the engine still returns untextured shapes and `note` says so. Read the log with `modal app logs forma-engine`.
