// Forma Engine client: talks to your own GPU server (see backend/README.md).
// The server returns a job id right away; the app polls it like a Meshy or Tripo task.
import { getForma } from './keys';
import { ApiError } from './meshy';
import { CreateInput, Outputs, PollResult, PreparedImage } from './types';

const jpeg = (img: PreparedImage) => 'data:image/jpeg;base64,' + img.base64;

function explain(status: number, text: string) {
  let msg = text;
  try { const j = JSON.parse(text); msg = j.detail || j.error || j.message || text; } catch { /* plain text */ }
  if (status === 401) return 'Your Forma Engine rejected the token. Check the token in Keys matches the FORMA_TOKEN secret on the server.';
  if (status === 404 || status === 502 || status === 503) return 'Your Forma Engine is not answering at that address. Make sure it is deployed (modal deploy) and the address in Keys is right.';
  return `Forma Engine (${status}): ` + String(msg).slice(0, 300);
}

async function request(base: string, token: string, path: string, init: { method?: string; body?: any } = {}) {
  let res: Response;
  try {
    res = await fetch(base.replace(/\/+$/, '') + path, {
      method: init.method || 'GET',
      headers: { Authorization: 'Bearer ' + token, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError('Could not reach your Forma Engine. Check the address in Keys and your connection.');
  }
  const text = await res.text();
  if (!res.ok) throw new ApiError(explain(res.status, text), res.status);
  try { return text ? JSON.parse(text) : null; } catch { throw new ApiError('Your Forma Engine sent something unexpected. Is the address the engine\'s API address?'); }
}

async function call(path: string, init: { method?: string; body?: any } = {}) {
  const f = await getForma();
  if (!f) throw new ApiError('Set up your Forma Engine in Keys first.');
  return request(f.url, f.token, path, init);
}

// Used by the Keys screen before anything is saved.
export async function check(url: string, token: string) {
  return request(url, token, '/v1/health');
}

export async function create(input: CreateInput): Promise<string> {
  let body: any;
  switch (input.kind) {
    case 'text':
      body = { kind: 'text', prompt: input.prompt.slice(0, 600), quality: input.opts.quality, texture: input.opts.texture };
      break;
    case 'image':
      body = { kind: 'image', image: jpeg(input.image), quality: input.opts.quality, texture: input.opts.texture };
      break;
    case 'multi': {
      const views: Record<string, string> = {};
      for (const v of ['front', 'left', 'back', 'right'] as const) {
        const img = input.views[v];
        if (img) views[v] = jpeg(img);
      }
      body = { kind: 'multi', views, quality: input.opts.quality, texture: input.opts.texture };
      break;
    }
    default:
      throw new ApiError('Forma Engine makes new models from text or pictures. Retexturing and rigging use Meshy or Tripo.');
  }
  const j = await call('/v1/jobs', { method: 'POST', body });
  if (!j?.id) throw new ApiError('Forma Engine did not return a job id.');
  return String(j.id);
}

export async function poll(remoteId: string): Promise<PollResult> {
  const f = await getForma();
  if (!f) throw new ApiError('Set up your Forma Engine in Keys first.');
  let j: any;
  try {
    j = await request(f.url, f.token, '/v1/jobs/' + encodeURIComponent(remoteId));
  } catch (e: any) {
    if (e?.status === 404) return { status: 'failed', progress: 0, error: 'The server no longer has this job (they are kept for about a week).' };
    throw e;
  }
  const progress = Math.max(0, Math.min(100, Number(j?.progress) || 0));
  if (j?.status === 'success' && j.glb) {
    const outputs: Outputs = { glb: f.url + j.glb };
    return { status: 'success', progress: 100, outputs };
  }
  if (j?.status === 'failed') return { status: 'failed', progress, error: j.error || 'The engine could not finish this one.' };
  return { status: j?.status === 'running' ? 'running' : 'queued', progress, stage: j?.stage || undefined };
}

export async function balance(): Promise<number | null> {
  return null; // you pay Modal directly; there is no credit balance to show
}
