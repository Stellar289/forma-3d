// Free, open-source 3D engines running on public Hugging Face Spaces:
//   TRELLIS (Microsoft), Stable Fast 3D (Stability AI), TripoSR (Stability AI + Tripo).
// Each engine is a short list of steps; gradio.ts fills in whatever inputs the Space declares.
import { connect, depNames, fileUrl, findDep, FileData, isFile, run, Space, upload, GradioError } from './gradio';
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
}

interface Override { match: RegExp; best: any; fast: any }

export interface Engine {
  id: OpenProvider;
  name: string;
  by: string;
  blurb: string;
  space: string; // default Hugging Face Space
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
    space: 'microsoft/TRELLIS',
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
    space: 'stabilityai/stable-fast-3d',
    kinds: ['image'],
    steps: [
      { names: ['requires_bg_remove'], label: 'Preparing picture', weight: 1, optional: true, image: 'original' },
      { names: ['run_button', 'run_model'], label: 'Generating 3D', weight: 5, image: 'original' },
    ],
    overrides: [{ match: /texture size/i, best: 2048, fast: 1024 }],
  },
  triposr: {
    id: 'triposr',
    name: 'TripoSR',
    by: 'Stability AI × Tripo',
    blurb: 'Instant single-image meshes with vertex colors. Lightest and quickest.',
    space: 'stabilityai/TripoSR',
    kinds: ['image'],
    steps: [
      { names: ['preprocess'], label: 'Removing background', weight: 1, image: 'original', carry: true },
      { names: ['generate'], label: 'Generating 3D', weight: 4, image: 'carry' },
    ],
    overrides: [{ match: /marching|resolution/i, best: 320, fast: 192 }],
  },
};

export const OPEN_SPACE_DEFAULTS: Record<OpenProvider, string> = {
  trellis: ENGINES.trellis.space,
  sf3d: ENGINES.sf3d.space,
  triposr: ENGINES.triposr.space,
};

export const supportsKind = (p: OpenProvider, k: Kind) => ENGINES[p].kinds.includes(k);

function inputsFor(space: Space, depId: number, image: FileData | undefined, gallery: FileData[] | undefined, overrides: Override[], quality: 'best' | 'fast') {
  const dep = space.deps.find((d) => d.id === depId)!;
  return dep.inputs.map((cid) => {
    const comp = space.comps.get(cid);
    if (!comp) return null;
    if (comp.type === 'state') return null; // the Space keeps this for us, per session
    const label = String(comp.props?.label || '');
    for (const o of overrides) if (o.match.test(label) && ['slider', 'number', 'radio', 'dropdown'].includes(comp.type)) return o[quality];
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

export interface EngineResult { glb: string; obj?: string }

export async function runEngine(
  provider: OpenProvider,
  input: CreateInput,
  spaceId: string,
  token: string | null,
  onUpdate: (pct: number, stage: string) => void,
): Promise<EngineResult> {
  const engine = ENGINES[provider];
  if (input.kind !== 'image' && input.kind !== 'multi') throw new GradioError(engine.name + ' only makes models from pictures.');
  const quality = input.opts.quality;

  onUpdate(2, 'Connecting to ' + engine.name);
  const space = await connect(spaceId || engine.space, token);

  const front: PreparedImage | undefined = input.kind === 'image' ? input.image : input.views.front;
  if (!front) throw new GradioError('Add a front picture first.');
  onUpdate(5, 'Uploading picture');
  const original = await upload(space, front);
  let gallery: FileData[] | undefined;
  if (input.kind === 'multi') {
    gallery = [];
    for (const v of ['front', 'left', 'back', 'right'] as const) {
      const img = input.views[v];
      if (img) gallery.push(v === 'front' ? original : await upload(space, img));
    }
  }

  // Work out which steps this version of the Space actually has.
  const plan = engine.steps
    .map((s) => ({ step: s, dep: findDep(space, s.names) }))
    .filter((x) => {
      if (x.dep) return true;
      if (x.step.optional) return false;
      throw new GradioError(`This Space no longer has the "${x.step.names[0]}" step (it has: ${depNames(space).slice(0, 8).join(', ') || 'none'}). Open Keys and point ${engine.name} at another Space.`);
    });
  const total = plan.reduce((a, x) => a + x.step.weight, 0) || 1;

  let done = 0;
  let carry: FileData = original;
  let last: any[] = [];
  const results: any[][] = [];
  for (const { step, dep } of plan) {
    const base = 8 + (done / total) * 90;
    const span = (step.weight / total) * 90;
    onUpdate(base, step.label);
    const img = step.image === 'carry' ? carry : original;
    const data = inputsFor(space, dep!.id, img, gallery, engine.overrides, quality);
    last = await run(space, dep!, data, (e) => {
      if (e.kind === 'queue') {
        const pos = typeof e.rank === 'number' ? e.rank + 1 : undefined;
        onUpdate(base, pos && pos > 1 ? `In the free queue (${pos}${e.size ? ' of ' + e.size : ''})` : 'Waiting for a free GPU');
      } else if (e.kind === 'start') onUpdate(base + span * 0.1, step.label);
      else if (e.kind === 'progress') onUpdate(base + span * Math.min(0.95, 0.1 + (e.frac || 0) * 0.85), e.desc || step.label);
    });
    results.push(last);
    if (step.carry) {
      const pic = collectFiles(last).find(isImage);
      if (pic) carry = pic;
    }
    done += step.weight;
  }

  // The newest model file wins.
  const files = results.reverse().flatMap((r) => collectFiles(r));
  const glb = files.find((f) => /\.glb(\?|$)/i.test(f.path || ''));
  const obj = files.find((f) => /\.obj(\?|$)/i.test(f.path || ''));
  if (!glb) throw new GradioError(engine.name + ' finished but returned no GLB file.');
  onUpdate(98, 'Saving to your phone');
  return { glb: fileUrl(space, glb), obj: obj ? fileUrl(space, obj) : undefined };
}
