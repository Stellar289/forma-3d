import * as meshy from './meshy';
import * as tripo from './tripo';
import * as forma from './forma';
import { isOpen, Provider, RemoteProvider } from './keys';
import { CreateInput, PollResult } from './types';

export { ApiError } from './meshy';

const P = { meshy, tripo, forma };

export const createTask = (p: RemoteProvider, input: CreateInput) => P[p].create(input);
export const pollTask = (p: RemoteProvider, remoteId: string): Promise<PollResult> => P[p].poll(remoteId);
export const getBalance = (p: RemoteProvider) => P[p].balance();

// Rough credit guide shown before you press Generate. Real charges come from your account.
export function estimate(p: Provider, kind: CreateInput['kind'], quality: 'best' | 'fast', texture: boolean): string {
  if (isOpen(p)) return 'Free · runs on Hugging Face';
  if (p === 'forma') return 'Your own GPU · about $0.05';
  if (p === 'meshy') {
    const mesh = quality === 'fast' ? 5 : 20;
    switch (kind) {
      case 'text':
      case 'image':
      case 'multi':
        return `≈ ${mesh + (texture ? 10 : 0)} credits`;
      case 'texture':
        return '≈ 10 credits';
      case 'rig':
        return '≈ 5 credits';
      case 'animate':
        return '≈ 3 credits';
    }
  }
  return 'Billed to your Tripo API credits';
}
