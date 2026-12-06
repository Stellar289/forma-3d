// Tripo API v3. Docs: https://developers.tripo3d.ai/en/docs/introduction
// Pictures are uploaded first (POST /files) and referenced by file_token.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getKey } from './keys';
import { ApiError } from './meshy';
import { AnimationChoice, CreateInput, Outputs, PollResult, PreparedImage, SourceRef } from './types';

// Tripo keys belong to one region. International accounts use tripo3d.ai, others tripo3d.com.
// We try the remembered one first and switch automatically if it answers "unauthorized".
const BASES = ['https://openapi.tripo3d.com/v3', 'https://openapi.tripo3d.ai/v3'];
const REGION_KEY = 'forma.tripo.base';
let preferred: string | null = null;
const GEN_MODEL = 'v3.1-20260211';
const RIG_VERSION = 'v2.5-20260210';

function explain(status: number, json: any, text: string) {
  const code = json?.code;
  const msg = String(json?.message || json?.msg || json?.error || text || 'Request failed');
  // Tripo answers "out of credits" with HTTP 403, so check the reason before blaming the key.
  if (code === 2010 || /credit/i.test(msg)) return 'Your Tripo API credits are used up (or 0). API credits are separate from Tripo Studio credits; top them up in the Tripo developer console.';
  if (status === 401 || code === 1001 || code === 1002) return 'Tripo rejected the key in both regions. Make sure you copied it from the Tripo developer platform (API keys page).';
  if (status === 429) return 'Tripo is busy or the rate limit was hit. Try again in a moment.';
  if (code === 2006) return 'That model expired on Tripo (they keep files for 7 days).';
  return `Tripo (${status}${code ? ', code ' + code : ''}): ` + msg.slice(0, 300);
}

async function call(path: string, init: { method?: string; body?: any; form?: () => FormData } = {}) {
  const key = await getKey('tripo');
  if (!key) throw new ApiError('Add your Tripo API key in Keys first.');
  if (preferred === null) preferred = (await AsyncStorage.getItem(REGION_KEY).catch(() => null)) || BASES[0];
  const order = [preferred, ...BASES.filter((b) => b !== preferred)];
  let last: ApiError | null = null;
  for (const base of order) {
    const headers: Record<string, string> = { Authorization: 'Bearer ' + key };
    if (init.body) headers['Content-Type'] = 'application/json';
    let res: Response;
    try {
      res = await fetch(base + path, {
        method: init.method || 'GET',
        headers,
        body: init.form ? (init.form() as any) : init.body ? JSON.stringify(init.body) : undefined,
      });
    } catch {
      throw new ApiError('Could not reach Tripo. Check your connection.');
    }
    const text = await res.text();
    let json: any = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* not json */ }
    const failed = !res.ok || (json && typeof json.code === 'number' && json.code !== 0);
    if (!failed) {
      if (base !== preferred) { preferred = base; AsyncStorage.setItem(REGION_KEY, base).catch(() => {}); }
      return json?.data ?? json;
    }
    last = new ApiError(explain(res.status, json, text), res.status);
    // Wrong region looks like a rejected key; anything else is a real answer.
    if (res.status !== 401 && !(json?.code === 1001 || json?.code === 1002)) throw last;
  }
  throw last!;
}

async function upload(img: PreparedImage): Promise<string> {
  const form = () => {
    const f = new FormData();
    f.append('file', { uri: img.uri, name: 'reference.jpg', type: 'image/jpeg' } as any);
    return f;
  };
  const d = await call('/files', { method: 'POST', form });
  const token = d?.file_token;
  if (!token) throw new ApiError('Tripo did not accept the picture.');
  return token;
}

function taskId(d: any) {
  if (!d?.task_id) throw new ApiError('Tripo did not return a task id.');
  return String(d.task_id);
}

function genFields(o: { quality: 'best' | 'fast'; texture: boolean; pbr: boolean; lowPoly?: boolean }) {
  return {
    model: GEN_MODEL,
    texture: o.texture || o.pbr,
    pbr: o.texture && o.pbr,
    texture_quality: o.quality === 'fast' ? 'standard' : 'detailed',
    geometry_quality: o.quality === 'fast' ? 'standard' : 'detailed',
    ...(o.lowPoly ? { smart_low_poly: true } : {}),
  };
}

// Texture and rig work on a finished Tripo task, not on a file from somewhere else.
function sourceTask(src: SourceRef): string {
  if (src.provider !== 'tripo') throw new ApiError('Tripo can only retexture or rig models that Tripo made. Use Meshy for this model, or generate it again with Tripo.');
  return src.remoteId;
}

export async function create(input: CreateInput): Promise<string> {
  switch (input.kind) {
    case 'text':
      return taskId(await call('/generation/text-to-model', {
        method: 'POST',
        body: { prompt: input.prompt.slice(0, 1000), ...genFields(input.opts) },
      }));
    case 'image': {
      const token = await upload(input.image);
      return taskId(await call('/generation/image-to-model', {
        method: 'POST',
        body: { input: token, ...genFields(input.opts) },
      }));
    }
    case 'multi': {
      const inputs: Record<string, string>[] = [];
      for (const v of ['front', 'left', 'back', 'right'] as const) {
        const img = input.views[v];
        if (img) inputs.push({ [v]: await upload(img) });
      }
      return taskId(await call('/generation/multiview-to-model', {
        method: 'POST',
        body: { inputs, ...genFields(input.opts) },
      }));
    }
    case 'texture': {
      const texture_prompt = input.image ? { image: await upload(input.image) } : { text: (input.prompt || '').slice(0, 1000) };
      return taskId(await call('/models/texture', {
        method: 'POST',
        body: { original_model_task_id: sourceTask(input.source), texture_prompt, pbr: input.pbr, texture_quality: 'detailed' },
      }));
    }
    case 'rig':
      return taskId(await call('/animations/rig', {
        method: 'POST',
        body: {
          original_model_task_id: sourceTask(input.source),
          model_version: RIG_VERSION,
          rig_type: input.rigType,
          ...(input.rigType === 'biped' ? { spec: 'mixamo' } : {}),
          out_format: 'glb',
        },
      }));
    case 'animate':
      if (input.source.provider !== 'tripo' || input.source.kind !== 'rig') {
        throw new ApiError('Tripo animations need a model rigged by Tripo.');
      }
      return taskId(await call('/animations/retarget', {
        method: 'POST',
        body: { original_model_task_id: input.source.remoteId, animation: input.action.id, out_format: 'glb' },
      }));
  }
}

const url = (v: any) => (typeof v === 'string' && v.startsWith('http') ? v : v?.url && String(v.url).startsWith('http') ? v.url : undefined);

export async function poll(remoteId: string): Promise<PollResult> {
  const d = await call('/tasks/' + encodeURIComponent(remoteId));
  const s = String(d?.status || '').toLowerCase();
  const progress = Math.max(0, Math.min(100, Number(d?.progress) || 0));
  if (s === 'success') {
    const o = d?.output || {};
    const model = url(o.model_url) || url(o.pbr_model) || url(o.model) || url(o.base_model);
    const outputs: Outputs = { thumb: url(o.rendered_image_url) || url(o.rendered_image) };
    if (model && /\.fbx(\?|$)/i.test(model)) outputs.fbx = model;
    else outputs.glb = model;
    return { status: 'success', progress: 100, outputs };
  }
  if (['failed', 'cancelled', 'banned', 'expired', 'unknown'].includes(s)) {
    const why = s === 'banned' ? 'Tripo blocked this request (content rules).' : s === 'expired' ? 'This task expired on Tripo.' : d?.error_msg || d?.message || 'Tripo could not finish this one.';
    return { status: 'failed', progress, error: why };
  }
  return { status: s === 'running' ? 'running' : 'queued', progress };
}

export async function balance(): Promise<number | null> {
  const d = await call('/account/balance');
  const n = Number(d?.balance);
  return Number.isFinite(n) ? n : null;
}

// Presets for the v3.0 humanoid rig and the quadruped rig.
export const TRIPO_ANIMATIONS: Record<'biped' | 'quadruped', AnimationChoice[]> = {
  biped: [
    { id: 'preset:idle', name: 'Idle' },
    { id: 'preset:walk', name: 'Walk' },
    { id: 'preset:run', name: 'Run' },
    { id: 'preset:jump', name: 'Jump' },
    { id: 'preset:slash', name: 'Slash' },
    { id: 'preset:shoot', name: 'Shoot' },
    { id: 'preset:climb', name: 'Climb' },
    { id: 'preset:dive', name: 'Dive' },
    { id: 'preset:hurt', name: 'Hurt' },
    { id: 'preset:fall', name: 'Fall' },
    { id: 'preset:turn', name: 'Turn' },
  ],
  quadruped: [{ id: 'preset:quadruped:walk', name: 'Walk' }],
};
