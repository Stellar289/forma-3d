// Meshy API v2. Docs: https://docs.meshy.ai/api/v2
// Every create call returns a task; every task is read from GET /tasks/{id}.
import * as FileSystem from 'expo-file-system';
import { getKey, MESHY_TEST_KEY } from './keys';
import { AnimationChoice, CreateInput, Outputs, PollResult, PreparedImage, SourceRef } from './types';

const BASE = 'https://api.meshy.ai/openapi/v2';

export class ApiError extends Error {
  status?: number;
  constructor(msg: string, status?: number) {
    super(msg);
    this.status = status;
  }
}

async function call(path: string, init: { method?: string; body?: any } = {}) {
  const key = await getKey('meshy');
  if (!key) throw new ApiError('Add your Meshy API key in Keys first.');
  const res = await fetch(BASE + path, {
    method: init.method || 'GET',
    headers: {
      Authorization: 'Bearer ' + key,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* plain text error */ }
  if (!res.ok) {
    const msg = json?.message || json?.error?.message || json?.error || text || res.statusText;
    if (res.status === 401) {
      if (key === MESHY_TEST_KEY) throw new ApiError('You are on the Meshy test-mode key, which only returns samples and cannot start real jobs here. Add a real Meshy API key in Keys (meshy.ai → Settings → API).', 401);
      throw new ApiError('Meshy rejected the key' + (json?.message ? ' (' + String(json.message).slice(0, 120) + ')' : '') + '. Check it in Keys, and that your Meshy plan includes API access.', 401);
    }
    if (res.status === 402) throw new ApiError('Not enough Meshy credits for this.', 402);
    if (res.status === 429) throw new ApiError('Meshy is busy or the rate limit was hit. Try again in a moment.', 429);
    throw new ApiError('Meshy: ' + String(msg).slice(0, 300), res.status);
  }
  return json;
}

const dataUri = (img: PreparedImage) => 'data:image/jpeg;base64,' + img.base64;

function taskId(json: any): string {
  const id = json?.id || json?.result || json?.task_id || json?.data?.id;
  if (!id) throw new ApiError('Meshy did not return a task id.');
  return String(id);
}

// Mesh model choices: "best" is the newest Meshy model, "fast" is the cheap lite model.
function modelFields(quality: 'best' | 'fast', texture: boolean, pbr: boolean) {
  const fast = quality === 'fast';
  return {
    ai_model: fast ? 'meshy-6-lite' : 'latest',
    should_texture: texture,
    ...(texture ? { texture_model: fast ? 'meshy-6-lite' : 'meshy-7', enable_pbr: pbr } : {}),
  };
}

async function sourceFields(src: SourceRef) {
  if (src.provider === 'meshy') return { input_task_id: src.remoteId };
  // Models from your own engine are private or temporary, so send the saved file itself.
  if (src.localGlb) {
    try {
      const b64 = await FileSystem.readAsStringAsync(src.localGlb, { encoding: FileSystem.EncodingType.Base64 });
      return { model_url: 'data:application/octet-stream;base64,' + b64 };
    } catch { /* fall back to the link */ }
  }
  if (!src.modelUrl) throw new ApiError('This model has no downloadable file to send to Meshy.');
  return { model_url: src.modelUrl };
}

export async function create(input: CreateInput): Promise<string> {
  switch (input.kind) {
    case 'text': {
      const o = input.opts;
      return taskId(await call('/text-to-3d', {
        method: 'POST',
        body: {
          prompt: input.prompt.slice(0, 600),
          ...modelFields(o.quality, o.texture, o.pbr),
          ...(o.texture && o.texturePrompt ? { texture_prompt: o.texturePrompt.slice(0, 600) } : {}),
        },
      }));
    }
    case 'image': {
      const o = input.opts;
      return taskId(await call('/image-to-3d', {
        method: 'POST',
        body: {
          image_url: dataUri(input.image),
          ...modelFields(o.quality, o.texture, o.pbr),
          ...(o.texture && o.texturePrompt ? { texture_prompt: o.texturePrompt.slice(0, 600) } : {}),
        },
      }));
    }
    case 'multi': {
      const o = input.opts;
      // Front view must come first.
      const order: ('front' | 'left' | 'back' | 'right')[] = ['front', 'left', 'back', 'right'];
      const urls = order.map((v) => input.views[v]).filter(Boolean).map((i) => dataUri(i as PreparedImage));
      return taskId(await call('/multi-image-to-3d', {
        method: 'POST',
        body: {
          image_urls: urls.slice(0, 4),
          ai_model: o.quality === 'fast' ? 'meshy-6-lite' : 'latest',
          should_texture: o.texture,
          ...(o.texture ? { texture_model: 'meshy-7', enable_pbr: o.pbr } : {}),
        },
      }));
    }
    case 'texture': {
      return taskId(await call('/retexture', {
        method: 'POST',
        body: {
          ...(await sourceFields(input.source)),
          texture_model: 'meshy-7',
          enable_pbr: input.pbr,
          ...(input.image ? { texture_image_url: dataUri(input.image) } : { texture_prompt: (input.prompt || '').slice(0, 800) }),
        },
      }));
    }
    case 'rig': {
      return taskId(await call('/rigging', {
        method: 'POST',
        body: {
          ...(await sourceFields(input.source)),
          animation_type: input.rigType,
          ...(input.heightMeters ? { height_meters: input.heightMeters } : {}),
        },
      }));
    }
    case 'animate': {
      if (input.source.provider !== 'meshy' || input.source.kind !== 'rig') {
        throw new ApiError('Meshy animations need a model rigged by Meshy.');
      }
      return taskId(await call('/animations', {
        method: 'POST',
        body: { rig_task_id: input.source.remoteId, action_id: Number(input.action.id) },
      }));
    }
  }
}

function pick(...vals: any[]): string | undefined {
  for (const v of vals) if (typeof v === 'string' && v.startsWith('http')) return v;
  return undefined;
}

function outputsOf(t: any): Outputs {
  const o = t?.output || {};
  const urls = o.model_urls || t?.model_urls || {};
  const out: Outputs = {
    glb: pick(urls.glb, o.rigged_character_glb_url, o.animation_glb_url),
    fbx: pick(urls.fbx, o.rigged_character_fbx_url, o.animation_fbx_url),
    usdz: pick(urls.usdz, o.processed_usdz_url),
    obj: pick(urls.obj),
    thumb: pick(o.thumbnail_url, t?.thumbnail_url, Array.isArray(o.thumbnail_urls) ? o.thumbnail_urls[0] : undefined),
  };
  const b = o.basic_animations;
  if (b) {
    const extras: { label: string; glb: string }[] = [];
    if (pick(b.walking_glb_url)) extras.push({ label: 'Walking', glb: b.walking_glb_url });
    if (pick(b.running_glb_url)) extras.push({ label: 'Running', glb: b.running_glb_url });
    if (extras.length) out.extras = extras;
  }
  return out;
}

export async function poll(remoteId: string): Promise<PollResult> {
  const t = await call('/tasks/' + encodeURIComponent(remoteId));
  const s = String(t?.status || '').toUpperCase();
  const progress = Math.max(0, Math.min(100, Number(t?.progress) || 0));
  if (s === 'SUCCEEDED') return { status: 'success', progress: 100, outputs: outputsOf(t) };
  if (s === 'FAILED' || s === 'CANCELED' || s === 'EXPIRED') {
    return { status: 'failed', progress, error: t?.task_error?.message || (s === 'CANCELED' ? 'Cancelled' : 'Meshy could not finish this one.') };
  }
  if (s === 'IN_PROGRESS') return { status: 'running', progress };
  return { status: 'queued', progress };
}

export async function balance(): Promise<number | null> {
  const j = await call('/balance');
  const n = Number(j?.balance ?? j?.credits ?? j?.data?.balance);
  return Number.isFinite(n) ? n : null;
}

// Meshy's free animation library lookup.
export async function animationLibrary(opts: { search?: string; category?: string } = {}): Promise<(AnimationChoice & { category?: string; rigType?: string })[]> {
  const qs: string[] = [];
  if (opts.search) qs.push('search=' + encodeURIComponent(opts.search));
  if (opts.category) qs.push('category=' + encodeURIComponent(opts.category));
  const j = await call('/animations/library' + (qs.length ? '?' + qs.join('&') : ''));
  const rows: any[] = Array.isArray(j) ? j : j?.data || j?.items || j?.result || j?.animations || [];
  return rows
    .filter((r) => r && r.action_id !== undefined)
    .map((r) => ({ id: String(r.action_id), name: r.name || r.key || 'Action ' + r.action_id, category: r.category, rigType: r.rig_type }));
}

export const MESHY_CATEGORIES = ['WalkAndRun', 'DailyActions', 'Fighting', 'BodyMovements', 'Dancing'];
