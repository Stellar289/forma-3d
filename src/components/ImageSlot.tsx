import React from 'react';
import { Image, Pressable, Text, View, ActionSheetIOS, Platform, Alert } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { C, F, R } from '../theme';
import { PreparedImage } from '../lib/types';
import { pickImage } from '../lib/images';
import { tap } from './ui';

export function chooseSource(): Promise<'library' | 'camera' | null> {
  return new Promise((resolve) => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions({ options: ['Cancel', 'Photo library', 'Take photo'], cancelButtonIndex: 0 }, (i) => resolve(i === 1 ? 'library' : i === 2 ? 'camera' : null));
    } else {
      Alert.alert('Add a picture', undefined, [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
        { text: 'Camera', onPress: () => resolve('camera') },
        { text: 'Gallery', onPress: () => resolve('library') },
      ], { cancelable: true, onDismiss: () => resolve(null) });
    }
  });
}

export default function ImageSlot({ value, onChange, label, hint, height = 220, required, icon = 'image' }: {
  value?: PreparedImage; onChange: (v?: PreparedImage) => void; label?: string; hint?: string; height?: number; required?: boolean; icon?: keyof typeof Feather.glyphMap;
}) {
  const pick = async () => {
    tap();
    const src = await chooseSource();
    if (!src) return;
    const img = await pickImage(src);
    if (img) onChange(img);
  };
  return (
    <Pressable onPress={pick} style={{ height, borderRadius: R.lg, overflow: 'hidden', backgroundColor: C.bg2, borderWidth: 1, borderStyle: value ? 'solid' : 'dashed', borderColor: value ? C.line : C.line2 }}>
      {value ? (
        <>
          <Image source={{ uri: value.uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
          <Pressable onPress={() => { tap(); onChange(undefined); }} hitSlop={8} style={{ position: 'absolute', top: 8, right: 8, width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="x" size={15} color="#fff" />
          </Pressable>
        </>
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 10 }}>
          <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: C.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}>
            <Feather name={icon} size={20} color={C.accent} />
          </View>
          {hint && <Text style={{ color: C.sub, fontFamily: F.regular, fontSize: 12, textAlign: 'center' }}>{hint}</Text>}
        </View>
      )}
      {label && (
        <View style={{ position: 'absolute', left: 8, bottom: 8, paddingHorizontal: 9, paddingVertical: 4, borderRadius: R.pill, backgroundColor: 'rgba(0,0,0,0.6)', flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text style={{ color: '#fff', fontFamily: F.semi, fontSize: 11.5 }}>{label}</Text>
          {required && <Text style={{ color: C.accent, fontFamily: F.semi, fontSize: 11.5 }}>*</Text>}
        </View>
      )}
    </Pressable>
  );
}
