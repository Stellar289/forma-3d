import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';
import { AppState } from 'react-native';
import { createTask, getBalance, pollTask } from './api';
import { CloudProvider, getForma, getHfToken, getKey, isCloud, isOpen, OpenProvider, Provider, RemoteProvider } from './keys';
import { keep, remove } from './files';
import { OPEN_SPACE_DEFAULTS, runEngine } from './opensource';
import { CreateInput, Job, RigType, SourceRef } from './types';

const JOBS = 'forma.jobs.v1';
const SETTINGS = 'forma.settings.v1';

export interface Settings {
  defaultProvider: CloudProvider;
  autoSave: boolean;
  spaces: Record<OpenProvider, string>; // Hugging Face Space used by each free engine
}
const DEFAULT_SETTINGS: Settings = { defaultProvider: 'meshy', autoSave: true, spaces: { ...OPEN_SPACE_DEFAULTS } };

type Balances = Partial<Record<Provider, number | null>>;

interface StartMeta {
  name: string;
  prompt?: string;
  inputThumb?: string;
  parent?: Job;
  autoRig?: { rigType: RigType; heightMeters?: number };
  note?: string;
}

interface Ctx {
  ready: boolean;
  jobs: Job[];
  settings: Settings;
  balances: Balances;
  connected: Record<Provider, boolean>;
  setSettings: (s: Partial<Settings>) => void;
  start: (provider: Provider, input: CreateInput, meta: StartMeta) => Promise<Job>;
  update: (id: string, patch: Partial<Job>) => void;
  removeFamily: (rootId: string) => Promise<void>;
  removeJob: (id: string) => Promise<void>;
  refreshBalances: () => Promise<void>;
  refreshKeys: () => Promise<void>;
  retryNow: () => void;
}

const StoreCtx = createContext<Ctx>(null as any);
export const useStore = () => useContext(StoreCtx);

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export function sourceOf(j: Job): SourceRef {
  return { provider: j.provider, remoteId: j.remoteId, kind: j.kind, modelUrl: j.outputs?.glb || j.outputs?.fbx, localGlb: j.local?.glb };
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [settings, setSettingsState] = useState<Settings>(DEFAULT_SETTINGS);
  const [balances, setBalances] = useState<Balances>({});
  const [connected, setConnected] = useState<Record<Provider, boolean>>({ meshy: false, tripo: false, forma: false, trellis: true, sf3d: true, triposr: true });
  const jobsRef = useRef<Job[]>([]);
  const settingsRef = useRef(settings);
  const busy = useRef(false);
  const [tick, setTick] = useState(0);

  // Load saved state.
  useEffect(() => {
    (async () => {
      try {
        const [j, s] = await Promise.all([AsyncStorage.getItem(JOBS), AsyncStorage.getItem(SETTINGS)]);
        if (j) {
          // Free-engine jobs live only while the app is open, so anything still running was cut off.
          const list: Job[] = JSON.parse(j).map((x: Job) =>
            isOpen(x.provider) && (x.status === 'queued' || x.status === 'running')
              ? { ...x, status: 'failed', error: 'The app was closed while this was building. Run it again.', stage: undefined }
              : x);
          jobsRef.current = list; setJobs(list);
        }
        if (s) { const p = JSON.parse(s); const v = { ...DEFAULT_SETTINGS, ...p, spaces: { ...DEFAULT_SETTINGS.spaces, ...(p.spaces || {}) } }; settingsRef.current = v; setSettingsState(v); }
      } catch { /* start fresh */ }
      await refreshKeys();
      setReady(true);
    })();
  }, []);

  const commit = useCallback((next: Job[]) => {
    jobsRef.current = next;
    setJobs(next);
    AsyncStorage.setItem(JOBS, JSON.stringify(next)).catch(() => {});
  }, []);

  const update = useCallback((id: string, patch: Partial<Job>) => {
    commit(jobsRef.current.map((j) => (j.id === id ? { ...j, ...patch } : j)));
  }, [commit]);

  const setSettings = useCallback((s: Partial<Settings>) => {
    const v = { ...settingsRef.current, ...s };
    settingsRef.current = v;
    setSettingsState(v);
    AsyncStorage.setItem(SETTINGS, JSON.stringify(v)).catch(() => {});
  }, []);

  const refreshKeys = useCallback(async () => {
    const [m, t, f] = await Promise.all([getKey('meshy'), getKey('tripo'), getForma()]);
    setConnected({ meshy: !!m, tripo: !!t, forma: !!f, trellis: true, sf3d: true, triposr: true });
  }, []);

  const refreshBalances = useCallback(async () => {
    const out: Balances = {};
    await Promise.all((['meshy', 'tripo'] as CloudProvider[]).map(async (p) => {
      if (!(await getKey(p))) return;
      try { out[p] = await getBalance(p); } catch { out[p] = null; }
    }));
    setBalances(out);
  }, []);

  const start = useCallback(async (provider: Provider, input: CreateInput, meta: StartMeta) => {
    const id = uid();
    const open = isOpen(provider);
    // Cloud providers hand back a task id right away; free engines run inside the app.
    const remoteId = open ? 'local-' + id : await createTask(provider as RemoteProvider, input);
    let thumb = meta.inputThumb;
    if (thumb && !thumb.startsWith('http')) {
      // Keep the reference picture; the picker's copy lives in cache and can vanish.
      try {
        const dir = FileSystem.documentDirectory + 'models/';
        await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
        const to = dir + 'ref-' + id + '.jpg';
        await FileSystem.copyAsync({ from: thumb, to });
        thumb = to;
      } catch { /* keep original uri */ }
    }
    const job: Job = {
      id,
      provider,
      kind: input.kind,
      remoteId,
      status: open ? 'running' : 'queued',
      progress: open ? 2 : 0,
      stage: open ? 'Connecting' : undefined,
      name: meta.name,
      prompt: meta.prompt,
      inputThumb: thumb || meta.parent?.local?.thumb || meta.parent?.outputs?.thumb || meta.parent?.inputThumb,
      createdAt: Date.now(),
      rootId: meta.parent ? meta.parent.rootId : id,
      parentId: meta.parent?.id,
      autoRig: meta.autoRig,
      note: meta.note,
    };
    commit([job, ...jobsRef.current]);
    setTick((t) => t + 1);
    if (open) runOpen(job, input);
    return job;
  }, [commit]);

  // Runs a free engine on its Hugging Face Space, then saves the model to the phone.
  const runOpen = useCallback(async (job: Job, input: CreateInput) => {
    const p = job.provider as OpenProvider;
    let lastPct = 0;
    try {
      const token = await getHfToken();
      const res = await runEngine(p, input, settingsRef.current.spaces[p], token, (pct, stage) => {
        // Keep progress moving forward and skip no-op writes.
        const next = Math.max(lastPct, Math.round(pct));
        lastPct = next;
        const cur = jobsRef.current.find((j) => j.id === job.id);
        if (cur && (cur.progress !== next || cur.stage !== stage)) update(job.id, { progress: next, stage });
      });
      // Space file links are temporary, so the local copy is the real one.
      const local = await keep(res.glb, job.id + '.glb', token ? { Authorization: 'Bearer ' + token } : undefined);
      update(job.id, {
        status: 'success', progress: 100, stage: undefined, finishedAt: Date.now(), seen: false,
        outputs: { glb: res.glb, obj: res.obj }, local: local ? { glb: local } : undefined,
      });
    } catch (e: any) {
      update(job.id, { status: 'failed', stage: undefined, error: String(e?.message || e), finishedAt: Date.now() });
    }
  }, [update]);

  const finish = useCallback(async (job: Job) => {
    const fresh = jobsRef.current.find((j) => j.id === job.id);
    if (!fresh) return;
    // Save files to the phone so the model outlives the provider's download links.
    // Forma Engine files sit behind your token, so they are always saved to the phone.
    if (!isOpen(fresh.provider) && (settingsRef.current.autoSave || fresh.provider === 'forma') && fresh.outputs) {
      const local: Job['local'] = {};
      const f = fresh.provider === 'forma' ? await getForma() : null;
      if (fresh.outputs.glb) local.glb = (await keep(fresh.outputs.glb, fresh.id + '.glb', f ? { Authorization: 'Bearer ' + f.token } : undefined)) || undefined;
      if (fresh.outputs.thumb) local.thumb = (await keep(fresh.outputs.thumb, fresh.id + '.png')) || undefined;
      update(fresh.id, { local });
    }
    // Character flow: rig as soon as the model exists.
    if (fresh.autoRig && isCloud(fresh.provider) && ['text', 'image', 'multi'].includes(fresh.kind)) {
      update(fresh.id, { autoRig: undefined });
      try {
        await start(fresh.provider, { kind: 'rig', source: sourceOf(fresh), rigType: fresh.autoRig.rigType, heightMeters: fresh.autoRig.heightMeters }, {
          name: fresh.name, parent: jobsRef.current.find((j) => j.id === fresh.id) || fresh, note: fresh.autoRig.rigType === 'biped' ? 'Humanoid' : 'Four legs',
        });
      } catch (e: any) {
        update(fresh.id, { note: 'Auto-rig failed: ' + (e?.message || e) });
      }
    }
  }, [start, update]);

  // Poll everything that is still building.
  useEffect(() => {
    let alive = true;
    const run = async () => {
      if (busy.current) return;
      const active = jobsRef.current.filter((j) => (j.status === 'queued' || j.status === 'running') && !isOpen(j.provider));
      if (!active.length) return;
      busy.current = true;
      try {
        for (const j of active) {
          if (!alive) break;
          try {
            const r = await pollTask(j.provider as RemoteProvider, j.remoteId);
            if (r.status === 'success') {
              update(j.id, { status: 'success', progress: 100, stage: undefined, outputs: r.outputs, finishedAt: Date.now(), seen: false });
              finish(j);
            } else if (r.status === 'failed') {
              update(j.id, { status: 'failed', progress: r.progress, stage: undefined, error: r.error, finishedAt: Date.now() });
            } else if (r.status !== j.status || r.progress !== j.progress || r.stage !== j.stage) {
              update(j.id, { status: r.status, progress: r.progress, stage: r.stage });
            }
          } catch (e: any) {
            // Network blips are normal on mobile; a bad key is not.
            if (e?.status === 401) update(j.id, { status: 'failed', error: e.message });
          }
        }
      } finally {
        busy.current = false;
      }
    };
    run();
    const iv = setInterval(run, 4000);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') run(); });
    return () => { alive = false; clearInterval(iv); sub.remove(); };
  }, [tick, update, finish]);

  const removeJob = useCallback(async (id: string) => {
    const j = jobsRef.current.find((x) => x.id === id);
    if (j) { await remove(j.local?.glb); await remove(j.local?.thumb); if (j.inputThumb?.includes('/models/ref-')) await remove(j.inputThumb); }
    commit(jobsRef.current.filter((x) => x.id !== id));
  }, [commit]);

  const removeFamily = useCallback(async (rootId: string) => {
    for (const j of jobsRef.current.filter((x) => x.rootId === rootId)) {
      await remove(j.local?.glb); await remove(j.local?.thumb);
      if (j.inputThumb?.includes('/models/ref-')) await remove(j.inputThumb);
    }
    commit(jobsRef.current.filter((x) => x.rootId !== rootId));
  }, [commit]);

  const value = useMemo<Ctx>(() => ({
    ready, jobs, settings, balances, connected, setSettings, start, update, removeFamily, removeJob, refreshBalances, refreshKeys,
    retryNow: () => setTick((t) => t + 1),
  }), [ready, jobs, settings, balances, connected, setSettings, start, update, removeFamily, removeJob, refreshBalances, refreshKeys]);

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

// Helpers for screens.
export function familyOf(jobs: Job[], rootId: string) {
  return jobs.filter((j) => j.rootId === rootId).sort((a, b) => a.createdAt - b.createdAt);
}

export function roots(jobs: Job[]) {
  return jobs.filter((j) => j.id === j.rootId);
}

export function bestThumb(j?: Job) {
  if (!j) return undefined;
  return j.local?.thumb || j.outputs?.thumb || j.inputThumb;
}

// The newest finished version of a family, used for library covers.
export function latestDone(jobs: Job[], rootId: string) {
  const fam = familyOf(jobs, rootId).filter((j) => j.status === 'success');
  return fam[fam.length - 1];
}
