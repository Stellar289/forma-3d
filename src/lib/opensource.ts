// Free, open-source 3D engines running on public Hugging Face Spaces:
//   TRELLIS (Microsoft), Stable Fast 3D (Stability AI), TripoSR (Stability AI + Tripo).
// Each engine is a short list of steps; gradio.ts fills in whatever inputs the Space declares.
//
// Public demo Spaces go down, sleep or get replaced. So each engine has a list of candidate
// Spaces; the app checks each one's live status on Hugging Face and uses the first that works.
import { connect, depNames, fileUrl, findDep, FileData, isFile, run, Space, spaceStage, upload, GradioError } from './gradio';
import { OpenProvider } from './keys';
import { CreateInput, PreparedImage } from './types';

export type Kind = CreateInput['kind'];

interface Step {
  names: string[]; // Gradio function names to look for, best match first
  label: string;
  weight: number;
  optional?: boolean; // skip quietly if this Space version no longer has it
  image?: 'original' | 'carry'; // which picture to feed in
  carry?: boolean; // use this step's picture output for later steps
  button?: boolean; // the Space drives this step with a button whose label changes (click until a model appears)
}

interface Override { match: RegExp; best: any; fast: any }

interface Candidate { id: string; trusted: boolean } // trusted Spaces may receive the Hugging Face token

export interface Engine {
  id: OpenProvider;
  name: string;
  by: string;
  blurb: string;
  candidates: Candidate[];
  kinds: Kind[];
  steps: Step[];
  overrides: Override[];
}

export const ENGINES: Record<OpenProvider, Engine> = {
  trellis: {
    id: 'trellis',
    name: 'TRELLIS',
    by: 'Microsoft',
    blurb: 'Best open-source quality. Full textured GLB from one or more photos. Slower.',
    candidates: [
      { id: 'JeffreyXiang/TRELLIS', trusted: true },
      { id: 'microsoft/TRELLIS.2', trusted: true },
      { id: 'microsoft/TRELLIS', trusted: true },
      { id: 'trellis-community/TRELLIS', trusted: false },
    ],
    kinds: ['image', 'multi'],
    steps: [
      { names: ['start_session'], label: 'Starting', weight: 1, optional: true },
      { names: ['preprocess_image'], label: 'Preparing picture', weight: 1, optional: true, image: 'original', carry: true },
      { names: ['image_to_3d'], label: 'Generating 3D', weight: 6, image: 'carry' },
      { names: ['extract_glb'], label: 'Building mesh and textures', weight: 3 },
    ],
    overrides: [{ match: /texture size/i, best: 1024, fast: 512 }],
  },
  sf3d: {
    id: 'sf3d',
    name: 'Stable Fast 3D',
    by: 'Stability AI',
    blurb: 'Very fast, game-ready UV-mapped meshes in seconds.',
    candidates: [{ id: 'stabilityai/stable-fast-3d', trusted: true }],
    kinds: ['image'],
    steps: [
      { names: ['requires_bg_remove'], label: 'Preparing picture', weight: 1, optional: true, image: 'original' },
      // This demo has one button that first removes the background, then (relabelled "Run") builds the model.
      { names: ['run_button', 'run_model'], label: 'Generating 3D', weight: 5, image: 'original', button: true },
    ],
    overrides: [{ match: /texture size/i, best: 2048, fast: 1024 }],
  },
  triposr: {
    id: 'triposr',
    name: 'TripoSR',
    by: 'Stability AI × Tripo',
    blurb: 'Instant single-image meshes with vertex colors. Lightest and quickest.',
    candidates: [{ id: 'stabilityai/TripoSR', trusted: true }],
    kinds: ['image'],
    steps: [
      { names: ['preprocess'], label: 'Removing background', weight: 1, image: 'original', carry: true },
      { names: ['generate'], label: 'Generating 3D', weight: 4, image: 'carry' },
    ],
    overrides: [{ match: /marching|resolution/i, best: 320, fast: 192 }],
  },
};

// The default setting is the first candidate. If the user types their own Space, only that one is used.
export const OPEN_SPACE_DEFAULTS: Record<OpenProvider, string> = {
  trellis: ENGINES.trellis.candidates[0].id,
  sf3d: ENGINES.sf3d.candidates[0].id,
  triposr: ENGINES.triposr.candidates[0].id,
};

export const supportsKind = (p: OpenProvider, k: Kind) => ENGINES[p].kinds.includes(k);

const DEAD = ['PAUSED', 'RUNTIME_ERROR', 'BUILD_ERROR', 'CONFIG_ERROR', 'NO_APP_FILE', 'MISSING', 'DELETING', 'STOPPED'];
const TRUSTED_OWNERS = ['microsoft', 'stabilityai', 'jeffreyxiang', 'vast-ai'];

function candidatesFor(engine: Engine, custom: string): Candidate[] {
  const c = (custom || '').trim();
  if (!c || c === OPEN_SPACE_DEFAULTS[engine.id]) return engine.candidates;
  const owner = c.split('/')[0].toLowerCase();
  return [{ id: c, trusted: TRUSTED_OWNERS.includes(owner) }];
}

function inputsFor(space: Space, depId: number, image: FileData | undefined, gallery: FileData[] | undefined, overrides: Override[], quality: 'best' | 'fast', button?: string) {
  const dep = space.deps.find((d) => d.id === depId)!;
  return dep.inputs.map((cid) => {
    const comp = space.comps.get(cid);
    if (!comp) return null;
    if (comp.type === 'state') return null; // the Space keeps this for us, per session
    const label = String(comp.props?.label || '');
    for (const o of overrides) if (o.match.test(label) && ['slider', 'number', 'radio', 'dropdown'].includes(comp.type)) return o[quality];
    if (comp.type === 'button') return button ?? comp.props?.value ?? null;
    if (comp.type === 'image') return image ?? comp.props?.value ?? null;
    if (comp.type === 'gallery') return gallery?.length ? gallery.map((f) => ({ image: f, caption: null })) : comp.props?.value ?? null;
    return comp.props?.value ?? null;
  });
}

function collectFiles(v: any, out: FileData[] = []): FileData[] {
  if (isFile(v)) out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => collectFiles(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => collectFiles(x, out));
  return out;
}

const isImage = (f: FileData) => /\.(png|jpe?g|webp)(\?|$)/i.test(f.path || f.orig_name || '');
const isGlb = (f: FileData) => /\.glb(\?|$)/i.test(f.path || '');

// The text a Gradio button was updated to ("Run", "Remove Background"), if the Space sent one.
function buttonLabel(out: any[]): string | undefined {
  for (const o of out || []) {
    if (typeof o === 'string' && /^(run|remove background)$/i.test(o)) return o;
    if (o && typeof o === 'object' && typeof o.value === 'string' && /^(run|remove background)$/i.test(o.value)) return o.value;
  }
  return undefined;
}

export interface EngineResult { glb: string; obj?: string; space: string }

// Find the first candidate Space that is alive and still has the steps we need.
async function pickSpace(engine: Engine, custom: string, token: string | null, onUpdate: (pct: number, stage: string) => void): Promise<{ space: Space; id: string }> {
  const notes: string[] = [];
  for (const c of candidatesFor(engine, custom)) {
    const tok = c.trusted ? token : null; // never hand the token to an untrusted Space
    onUpdate(3, 'Checking ' + c.id);
    const stage = await spaceStage(c.id, tok);
    if (stage && DEAD.includes(stage)) { notes.push(`${c.id}: ${stage.toLowerCase().replace(/_/g, ' ')}`); continue; }
    try {
      const wake = stage === 'SLEEPING' || stage === 'STARTING' || stage === 'BUILDING' || stage === 'APP_STARTING' ? 240000 : 30000;
      const space = await connect(c.id, tok, (s) => onUpdate(4, `Waking up ${c.id} (${s}s, this can take a few minutes)`), wake);
      const missing = engine.steps.filter((s) => !s.optional && !findDep(space, s.names)).map((s) => s.names[0]);
      if (missing.length) { notes.push(`${c.id}: changed (missing ${missing.join(', ')}; has ${depNames(space).slice(0, 5).join(', ')})`); continue; }
      return { space, id: c.id };
    } catch (e: any) {
      notes.push(`${c.id}: ${String(e?.message || e).slice(0, 120)}`);
    }
  }
  throw new GradioError(
    `No working ${engine.name} Space right now.\n${notes.map((n) => '• ' + n).join('\n')}\nTry another engine, or duplicate a Space into your own Hugging Face account and paste it in Keys.`,
  );
}

export async function runEngine(
  provider: OpenProvider,
  input: CreateInput,
  customSpace: string,
  token: string | null,
  onUpdate: (pct: number, stage: string) => void,
): Promise<EngineResult> {
  const engine = ENGINES[provider];
  if (input.kind !== 'image' && input.kind !== 'multi') throw new GradioError(engine.name + ' only makes models from pictures.');
  const quality = input.opts.quality;

  onUpdate(2, 'Connecting to ' + engine.name);
  const { space, id: spaceId } = await pickSpace(engine, customSpace, token, onUpdate);

  const front: PreparedImage | undefined = input.kind === 'image' ? input.image : input.views.front;
  if (!front) throw new GradioError('Add a front picture first.');
  onUpdate(6, 'Uploading picture');
  const original = await upload(space, front);
  let gallery: FileData[] | undefined;
  if (input.kind === 'multi') {
    gallery = [];
    for (const v of ['front', 'left', 'back', 'right'] as const) {
      const img = input.views[v];
      if (img) gallery.push(v === 'front' ? original : await upload(space, img));
    }
  }

  const plan = engine.steps
    .map((s) => ({ step: s, dep: findDep(space, s.names) }))
    .filter((x) => !!x.dep);
  const total = plan.reduce((a, x) => a + x.step.weight, 0) || 1;

  let done = 0;
  let carry: FileData = original;
  let prevButton: string | undefined; // label the previous step told the button to show
  const results: any[][] = [];
  for (const { step, dep } of plan) {
    const base = 10 + (done / total) * 88;
    const span = (step.weight / total) * 88;
    onUpdate(base, step.label);
    const img = step.image === 'carry' ? carry : original;
    let button = step.button ? prevButton : undefined;
    let last: any[] = [];
    // Button-driven steps are clicked until a model file comes back (at most three clicks).
    for (let click = 0; click < (step.button ? 3 : 1); click++) {
      const data = inputsFor(space, dep!.id, img, gallery, engine.overrides, quality, button);
      last = await run(space, dep!, data, (e) => {
        if (e.kind === 'queue') {
          const pos = typeof e.rank === 'number' ? e.rank + 1 : undefined;
          onUpdate(base, pos && pos > 1 ? `In the free queue (${pos}${e.size ? ' of ' + e.size : ''})` : 'Waiting for a free GPU');
        } else if (e.kind === 'start') onUpdate(base + span * 0.1, step.label);
        else if (e.kind === 'progress') onUpdate(base + span * Math.min(0.95, 0.1 + (e.frac || 0) * 0.85), e.desc || step.label);
      });
      if (!step.button || collectFiles(last).some(isGlb)) break;
      button = buttonLabel(last) || 'Run';
      onUpdate(base + span * 0.3, step.label);
    }
    results.push(last);
    prevButton = buttonLabel(last) ?? prevButton;
    if (step.carry) {
      const pic = collectFiles(last).find(isImage);
      if (pic) carry = pic;
    }
    done += step.weight;
  }

  // The newest model file wins.
  const files = [...results].reverse().flatMap((r) => collectFiles(r));
  const glb = files.find(isGlb);
  const obj = files.find((f) => /\.obj(\?|$)/i.test(f.path || ''));
  if (!glb) throw new GradioError(engine.name + ' finished but returned no GLB file.');
  onUpdate(98, 'Saving to your phone');
  return { glb: fileUrl(space, glb), obj: obj ? fileUrl(space, obj) : undefined, space: spaceId };
}
