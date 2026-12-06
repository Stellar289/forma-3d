import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F, ember } from '../theme';
import { tap } from './ui';
import { useStore } from '../lib/store';

const ICON: Record<string, keyof typeof Feather.glyphMap> = { Home: 'home', Library: 'box', Keys: 'key' };

// Floating glass bar with a raised ember "create" button in the middle.
export default function TabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { jobs } = useStore();
  const unseen = jobs.some((j) => j.status === 'success' && j.seen === false);
  const items = state.routes.map((r, i) => ({ r, i }));
  const left = items.slice(0, 2);
  const right = items.slice(2);

  const Item = ({ r, i }: { r: any; i: number }) => {
    const on = state.index === i;
    return (
      <Pressable
        key={r.key}
        onPress={() => { tap(); if (!on) navigation.navigate(r.name); }}
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 8 }}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        accessibilityLabel={r.name}
      >
        <View>
          <Feather name={ICON[r.name] || 'circle'} size={21} color={on ? C.text : C.mute} />
          {r.name === 'Library' && unseen && <View style={{ position: 'absolute', top: -2, right: -4, width: 8, height: 8, borderRadius: 4, backgroundColor: C.accent }} />}
        </View>
        <Text style={{ color: on ? C.text : C.mute, fontFamily: F.medium, fontSize: 11, marginTop: 4 }}>{r.name}</Text>
        {on && <View style={{ position: 'absolute', bottom: 0, width: 16, height: 3, borderRadius: 2, backgroundColor: C.accent }} />}
      </Pressable>
    );
  };

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: Math.max(insets.bottom, 12), paddingHorizontal: 18 }}>
      <View style={{ borderRadius: 30, overflow: 'hidden', borderWidth: 1, borderColor: C.line2, backgroundColor: 'rgba(17,17,23,0.72)' }}>
        <BlurView intensity={40} tint="dark" style={{ flexDirection: 'row', alignItems: 'center', height: 66, paddingHorizontal: 6 }}>
          {left.map((x) => <Item key={x.r.key} {...x} />)}
          <View style={{ width: 76 }} />
          {right.map((x) => <Item key={x.r.key} {...x} />)}
        </BlurView>
      </View>
      <Pressable
        onPress={() => { tap(); navigation.getParent()?.navigate('Create', {}); }}
        accessibilityLabel="Create a model"
        style={{ position: 'absolute', alignSelf: 'center', bottom: Math.max(insets.bottom, 12) + 18, shadowColor: C.accent, shadowOpacity: 0.7, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 14 }}
      >
        <LinearGradient colors={ember as any} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 62, height: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: C.bg }}>
          <Feather name="plus" size={26} color="#fff" />
        </LinearGradient>
      </Pressable>
    </View>
  );
}
