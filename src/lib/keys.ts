import * as SecureStore from 'expo-secure-store';

// Cloud providers bill your own account credits and need an API key.
export type CloudProvider = 'meshy' | 'tripo';
// Open-source engines run for free on Hugging Face Spaces (no key needed).
export type OpenProvider = 'trellis' | 'sf3d' | 'triposr';
// Forma Engine is your own GPU server (backend/ in the repo), reached with a URL and a token.
export type ForgeProvider = 'forma';
export type RemoteProvider = CloudProvider | ForgeProvider; // providers that hand back a task id to poll
export type Provider = CloudProvider | OpenProvider | ForgeProvider;

export const OPEN_PROVIDERS: OpenProvider[] = ['trellis', 'sf3d', 'triposr'];
export const isOpen = (p: Provider): p is OpenProvider => OPEN_PROVIDERS.includes(p as OpenProvider);
export const isCloud = (p: Provider): p is CloudProvider => p === 'meshy' || p === 'tripo';
export const asCloud = (p: Provider, fallback: CloudProvider): CloudProvider => (isCloud(p) ? p : fallback);

// Keys never leave the phone except in the Authorization header sent straight to the provider.
type Slot = CloudProvider | 'hf' | 'formaUrl' | 'formaToken';
const K: Record<Slot, string> = { meshy: 'forma.key.meshy', tripo: 'forma.key.tripo', hf: 'forma.key.hf', formaUrl: 'forma.engine.url', formaToken: 'forma.engine.token' };

// Meshy's public test-mode key. It returns sample results and never spends credits.
export const MESHY_TEST_KEY = 'msy_dummy_api_key_for_test_mode_12345678';

const cache: Partial<Record<Slot, string | null>> = {};

async function read(name: Slot): Promise<string | null> {
  if (cache[name] !== undefined) return cache[name] as string | null;
  try {
    const v = await SecureStore.getItemAsync(K[name]);
    cache[name] = v || null;
    return cache[name] as string | null;
  } catch {
    return null;
  }
}

async function write(name: Slot, value: string | null) {
  const v = (value || '').trim();
  cache[name] = v || null;
  if (v) await SecureStore.setItemAsync(K[name], v);
  else await SecureStore.deleteItemAsync(K[name]);
}

export const getKey = (p: CloudProvider) => read(p);
export const setKey = (p: CloudProvider, value: string | null) => write(p, value);
// Optional Hugging Face token. It gives the free engines a bigger GPU quota.
export const getHfToken = () => read('hf');
export const setHfToken = (value: string | null) => write('hf', value);

// Forma Engine address and token.
export async function getForma(): Promise<{ url: string; token: string } | null> {
  const [u, t] = await Promise.all([read('formaUrl'), read('formaToken')]);
  return u && t ? { url: u.replace(/\/+$/, ''), token: t } : null;
}
export async function setForma(url: string | null, token: string | null) {
  await write('formaUrl', url);
  await write('formaToken', token);
}

export function mask(key: string | null) {
  if (!key) return '';
  if (key.length <= 10) return '••••';
  return key.slice(0, 6) + '••••••' + key.slice(-4);
}

export const PROVIDER_NAME: Record<Provider, string> = {
  meshy: 'Meshy',
  tripo: 'Tripo',
  trellis: 'TRELLIS',
  sf3d: 'Stable Fast 3D',
  triposr: 'TripoSR',
  forma: 'Forma Engine',
};
