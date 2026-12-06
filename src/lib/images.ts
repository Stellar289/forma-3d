import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { Alert } from 'react-native';
import { PreparedImage } from './types';

const MAX = 1280; // big enough for both services, small enough to upload quickly

async function prepare(uri: string, width: number, height: number): Promise<PreparedImage> {
  const scale = Math.min(1, MAX / Math.max(width || MAX, height || MAX));
  const actions = scale < 1 ? [{ resize: { width: Math.round(width * scale), height: Math.round(height * scale) } }] : [];
  const r = await ImageManipulator.manipulateAsync(uri, actions, {
    compress: 0.9,
    format: ImageManipulator.SaveFormat.JPEG,
    base64: true,
  });
  return { uri: r.uri, base64: r.base64 || '', width: r.width, height: r.height };
}

export async function pickImage(source: 'library' | 'camera' = 'library'): Promise<PreparedImage | null> {
  try {
    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Camera blocked', 'Allow camera access in your phone settings to take a reference photo.');
        return null;
      }
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsEditing: false };
    const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled || !res.assets?.[0]) return null;
    const a = res.assets[0];
    return await prepare(a.uri, a.width, a.height);
  } catch (e: any) {
    Alert.alert('Could not open that picture', String(e?.message || e));
    return null;
  }
}
