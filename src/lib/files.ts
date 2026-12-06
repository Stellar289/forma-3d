import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

const DIR = FileSystem.documentDirectory + 'models/';

async function ensureDir() {
  const info = await FileSystem.getInfoAsync(DIR);
  if (!info.exists) await FileSystem.makeDirectoryAsync(DIR, { intermediates: true });
}

export async function keep(url: string, name: string, headers?: Record<string, string>): Promise<string | null> {
  try {
    await ensureDir();
    const target = DIR + name;
    const r = await FileSystem.downloadAsync(url, target, headers ? { headers } : undefined);
    return r.status >= 200 && r.status < 300 ? r.uri : null;
  } catch {
    return null;
  }
}

export async function exists(uri?: string) {
  if (!uri) return false;
  try { return (await FileSystem.getInfoAsync(uri)).exists; } catch { return false; }
}

export async function remove(uri?: string) {
  if (!uri) return;
  try { await FileSystem.deleteAsync(uri, { idempotent: true }); } catch { /* already gone */ }
}

export async function readBase64(uri: string) {
  return FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
}

const MIME: Record<string, string> = {
  glb: 'model/gltf-binary',
  fbx: 'application/octet-stream',
  usdz: 'model/vnd.usdz+zip',
  obj: 'text/plain',
};

// Get a file onto the device (downloading it if needed) and open the share sheet.
export async function shareModel(src: string, baseName: string, ext: string) {
  let local = src;
  if (src.startsWith('http')) {
    await ensureDir();
    const target = FileSystem.cacheDirectory + safe(baseName) + '.' + ext;
    const r = await FileSystem.downloadAsync(src, target);
    if (r.status < 200 || r.status >= 300) throw new Error('Download failed (' + r.status + '). The link may have expired.');
    local = r.uri;
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  await Sharing.shareAsync(local, { mimeType: MIME[ext] || 'application/octet-stream', dialogTitle: 'Export ' + baseName });
}

// Android: save straight into a folder the person picks (Downloads, Drive, etc).
export async function saveToFolder(src: string, baseName: string, ext: string) {
  if (Platform.OS !== 'android') return shareModel(src, baseName, ext);
  const SAF = FileSystem.StorageAccessFramework;
  const perm = await SAF.requestDirectoryPermissionsAsync();
  if (!perm.granted) return false;
  let local = src;
  if (src.startsWith('http')) {
    const r = await FileSystem.downloadAsync(src, FileSystem.cacheDirectory + safe(baseName) + '.' + ext);
    if (r.status < 200 || r.status >= 300) throw new Error('Download failed. The link may have expired.');
    local = r.uri;
  }
  const data = await readBase64(local);
  const out = await SAF.createFileAsync(perm.directoryUri, safe(baseName) + '.' + ext, MIME[ext] || 'application/octet-stream');
  await FileSystem.writeAsStringAsync(out, data, { encoding: FileSystem.EncodingType.Base64 });
  return true;
}

export const safe = (s: string) => (s || 'model').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 40) || 'model';
