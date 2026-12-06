import { Provider } from './keys';

export type Kind = 'text' | 'image' | 'multi' | 'texture' | 'rig' | 'animate';
export type Status = 'queued' | 'running' | 'success' | 'failed';
export type Quality = 'best' | 'fast';
export type RigType = 'biped' | 'quadruped';
export type View = 'front' | 'back' | 'left' | 'right';

export interface PreparedImage {
  uri: string; // local jpeg, already resized
  base64: string; // same image, for providers that take data URIs
  width: number;
  height: number;
}

export interface Outputs {
  glb?: string;
  fbx?: string;
  usdz?: string;
  obj?: string;
  thumb?: string;
  extras?: { label: string; glb: string }[]; // e.g. walking / running clips that come with a rig
}

// A finished model another task can build on.
export interface SourceRef {
  provider: Provider;
  remoteId: string;
  kind: Kind;
  modelUrl?: string;
  localGlb?: string; // file on this phone, sent as data when the model's own link needs a login
}

export interface AnimationChoice {
  id: string; // Tripo preset id or Meshy action_id as text
  name: string;
}

export interface GenOptions {
  quality: Quality;
  texture: boolean;
  pbr: boolean;
  lowPoly?: boolean;
  texturePrompt?: string;
}

export type CreateInput =
  | { kind: 'text'; prompt: string; opts: GenOptions }
  | { kind: 'image'; image: PreparedImage; opts: GenOptions }
  | { kind: 'multi'; views: Partial<Record<View, PreparedImage>>; opts: GenOptions }
  | { kind: 'texture'; source: SourceRef; prompt?: string; image?: PreparedImage; pbr: boolean }
  | { kind: 'rig'; source: SourceRef; rigType: RigType; heightMeters?: number }
  | { kind: 'animate'; source: SourceRef; action: AnimationChoice };

export interface PollResult {
  status: Status;
  progress: number;
  error?: string;
  outputs?: Outputs;
  stage?: string;
}

export interface Job {
  id: string;
  provider: Provider;
  kind: Kind;
  remoteId: string;
  status: Status;
  progress: number;
  error?: string;
  name: string;
  prompt?: string;
  inputThumb?: string; // local reference picture shown while it builds
  createdAt: number;
  finishedAt?: number;
  rootId: string; // the first model in this family; equals id for new models
  parentId?: string;
  outputs?: Outputs;
  local?: { glb?: string; thumb?: string };
  autoRig?: { rigType: RigType; heightMeters?: number };
  note?: string; // e.g. the animation name
  stage?: string; // live status line for free-engine jobs
  seen?: boolean;
}

export const KIND_LABEL: Record<Kind, string> = {
  text: 'Text to 3D',
  image: 'Image to 3D',
  multi: 'Multi-view',
  texture: 'Retexture',
  rig: 'Rigged',
  animate: 'Animation',
};
