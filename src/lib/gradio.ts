// A small Gradio client for Hugging Face Spaces (Gradio 4 and 5).
//
// Space authors rename functions and add inputs all the time, so nothing here is hard-wired to
// one version of a Space. We read the Space's own /config, find each step by function name, and
// fill every input the Space declares with its own default, overriding only what we mean to.
import { PreparedImage } from './types';

export class GradioError extends Error {}

export interface Comp { id: number; type: string; props: any }
export interface Dep { id: number; api_name: string | null; inputs: number[]; outputs: number[] }
export interface Space {
  host: string;
  prefix: string;
  deps: Dep[];
  comps: Map<number, Comp>;
  token?: string | null;
  session: string;
}

export interface FileData { path: string; url?: string; orig_name?: string; meta?: { _type: string } }

const sessionId = () => Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-4);

export function hostOf(idOrUrl: string): string {
  const s = idOrUrl.trim();
  if (/^https?:\/\//i.test(s)) return s.replace(/\/+$/, '');
  // owner/name -> https://owner-name.hf.space (dots and underscores become dashes)
  return 'https://' + s.toLowerCase().replace(/[\/_.]/g, '-') + '.hf.space';
}

function headers(token?: string | null, extra: Record<string, string> = {}) {
  return { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...extra };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Where a Space is in its life: RUNNING, SLEEPING, PAUSED, RUNTIME_ERROR, CONFIG_ERROR, ... or null if unknown.
export async function spaceStage(id: string, token?: string | null): Promise<string | null> {
  if (/^https?:\/\//i.test(id)) return null;
  try {
    const r = await fetch('https://huggingface.co/api/spaces/' + id, { headers: headers(token) });
    if (r.status === 404) return 'MISSING';
    if (!r.ok) return null;
    const j = await r.json();
    return j?.runtime?.stage || null;
  } catch {
    return null;
  }
}

// Sleeping Spaces wake up when visited, which takes one to three minutes. Keep knocking until they answer.
export async function connect(spaceId: string, token?: string | null, onWait?: (seconds: number) => void, maxWaitMs = 25000): Promise<Space> {
  const host = hostOf(spaceId);
  const started = Date.now();
  let cfg: any = null;
  for (;;) {
    let res: Response;
    try {
      res = await fetch(host + '/config', { headers: headers(token) });
    } catch {
      throw new GradioError('Could not reach the Space. Check your connection.');
    }
    if (res.ok) {
      try {
        const j = await res.json();
        if (j && (j.dependencies || j.components)) { cfg = j; break; }
      } catch { /* the "waking up" page is HTML, not JSON: keep waiting */ }
    } else if (res.status === 401 || res.status === 403) {
      throw new GradioError('This Space is private. Add a Hugging Face token in Keys.');
    } else if (![404, 500, 502, 503].includes(res.status)) {
      throw new GradioError('The Space answered with an error (' + res.status + ').');
    }
    const waited = Date.now() - started;
    if (waited > maxWaitMs) throw new GradioError('The Space did not wake up in time.');
    onWait?.(Math.round(waited / 1000));
    await sleep(5000);
  }
  const comps = new Map<number, Comp>();
  for (const c of cfg.components || []) comps.set(c.id, { id: c.id, type: c.type, props: c.props || {} });
  const deps: Dep[] = (cfg.dependencies || []).map((d: any, i: number) => ({
    id: typeof d.id === 'number' ? d.id : i,
    api_name: typeof d.api_name === 'string' ? d.api_name : null,
    inputs: d.inputs || [],
    outputs: d.outputs || [],
  }));
  if (!deps.length) throw new GradioError('That address is not a Gradio Space.');
  return { host, prefix: cfg.api_prefix || '', deps, comps, token, session: sessionId() };
}

export function findDep(space: Space, names: string[]): Dep | undefined {
  for (const n of names) {
    const d = space.deps.find((x) => x.api_name === n);
    if (d) return d;
  }
  return undefined;
}

export const depNames = (space: Space) => space.deps.map((d) => d.api_name).filter(Boolean) as string[];

export async function upload(space: Space, img: PreparedImage): Promise<FileData> {
  const form = new FormData();
  form.append('files', { uri: img.uri, name: 'reference.jpg', type: 'image/jpeg' } as any);
  const res = await fetch(`${space.host}${space.prefix}/upload`, { method: 'POST', headers: headers(space.token), body: form as any });
  if (!res.ok) throw new GradioError('The Space refused the picture (' + res.status + ').');
  const paths = await res.json();
  const path = Array.isArray(paths) ? paths[0] : null;
  if (!path) throw new GradioError('The Space did not accept the picture.');
  return { path, orig_name: 'reference.jpg', meta: { _type: 'gradio.FileData' } };
}

export interface StepEvent { kind: 'queue' | 'start' | 'progress'; rank?: number; size?: number; eta?: number; frac?: number; desc?: string }

// Read a server-sent-events stream with XHR (React Native's fetch cannot stream).
function listen(url: string, token: string | null | undefined, onData: (m: any) => boolean | void, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let seen = 0;
    let buf = '';
    let finished = false;
    const done = (err?: Error) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      try { xhr.abort(); } catch { /* ignore */ }
      err ? reject(err) : resolve();
    };
    const timer = setTimeout(() => done(new GradioError('Timed out waiting for the Space.')), timeoutMs);
    const pump = () => {
      const text = xhr.responseText || '';
      buf += text.slice(seen);
      seen = text.length;
      let idx: number;
      while ((idx = buf.indexOf('\n\n')) >= 0) {
        const block = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        const line = block.split('\n').find((l) => l.startsWith('data:'));
        if (!line) continue;
        let msg: any;
        try { msg = JSON.parse(line.slice(5).trim()); } catch { continue; }
        try { if (onData(msg) === true) return done(); } catch (e: any) { return done(e); }
      }
    };
    xhr.open('GET', url);
    xhr.setRequestHeader('Accept', 'text/event-stream');
    if (token) xhr.setRequestHeader('Authorization', 'Bearer ' + token);
    xhr.onprogress = pump;
    xhr.onreadystatechange = () => { if (xhr.readyState >= 3) pump(); };
    xhr.onerror = () => done(new GradioError('Lost connection to the Space.'));
    xhr.onload = () => { pump(); done(finished ? undefined : new GradioError('The Space closed the connection early.')); };
    xhr.send();
  });
}

function explain(err: any): string {
  const t = typeof err === 'string' ? err : err?.message || err?.title || '';
  if (/quota|GPU|ZeroGPU/i.test(t)) return 'The free GPU quota for this Space is used up. Add a Hugging Face token in Keys for a bigger allowance, or try again later. (' + t.slice(0, 160) + ')';
  if (!t || /^none$/i.test(t)) return 'The Space stopped without a reason. It may be overloaded; try again in a moment.';
  return String(t).slice(0, 240);
}

export async function run(space: Space, dep: Dep, data: any[], onEvent: (e: StepEvent) => void, timeoutMs = 12 * 60 * 1000): Promise<any[]> {
  const join = await fetch(`${space.host}${space.prefix}/queue/join`, {
    method: 'POST',
    headers: headers(space.token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ data, fn_index: dep.id, session_hash: space.session, event_data: null, trigger_id: null }),
  });
  if (!join.ok) {
    let why = '';
    try { why = (await join.json())?.detail || ''; } catch { /* no body */ }
    if (join.status === 429) throw new GradioError('The Space is rate limiting this phone. Wait a minute, or add a Hugging Face token in Keys.');
    throw new GradioError('The Space rejected the request (' + join.status + ')' + (why ? ': ' + String(why).slice(0, 160) : '.'));
  }
  const eventId = (await join.json())?.event_id;
  let output: any[] | null = null;
  await listen(`${space.host}${space.prefix}/queue/data?session_hash=${space.session}`, space.token, (m) => {
    if (m.event_id && eventId && m.event_id !== eventId) return;
    switch (m.msg) {
      case 'estimation':
        onEvent({ kind: 'queue', rank: m.rank, size: m.queue_size, eta: m.rank_eta });
        break;
      case 'process_starts':
        onEvent({ kind: 'start' });
        break;
      case 'progress': {
        const p = (m.progress_data || [])[0];
        if (p && p.length) onEvent({ kind: 'progress', frac: (p.index || 0) / p.length, desc: p.desc });
        break;
      }
      case 'process_completed':
        if (!m.success) throw new GradioError(explain(m.output?.error ?? m.output));
        output = m.output?.data || [];
        return true;
    }
  }, timeoutMs);
  if (!output) throw new GradioError('The Space finished without returning anything.');
  return output;
}

export const isFile = (v: any): v is FileData => !!v && typeof v === 'object' && typeof v.path === 'string';
export const fileUrl = (space: Space, f: FileData) => f.url || `${space.host}${space.prefix}/file=${f.path}`;
