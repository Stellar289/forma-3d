import React, { useEffect, useRef } from 'react';
import {
  ActivityIndicator, Animated, Easing, KeyboardAvoidingView, Modal, Platform, Pressable, StyleProp, Switch, Text, TextInput,
  TextInputProps, View, ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Svg, { Circle, Defs, LinearGradient as SvgGrad, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F, R, ember } from '../theme';
import { CloudProvider, Provider, PROVIDER_NAME } from '../lib/keys';

export const tap = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

// The glowing ember pill, like the "Play now" button in the League reference.
export function GlowButton({ label, onPress, icon = 'arrow-right', disabled, busy, sub, style }: {
  label: string; onPress: () => void; icon?: keyof typeof Feather.glyphMap; disabled?: boolean; busy?: boolean; sub?: string; style?: StyleProp<ViewStyle>;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v: number) => Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 6 }).start();
  return (
    <Animated.View style={[{ transform: [{ scale }], opacity: disabled ? 0.45 : 1 }, style]}>
      <Pressable
        disabled={disabled || busy}
        onPressIn={() => to(0.97)}
        onPressOut={() => to(1)}
        onPress={() => { tap(); onPress(); }}
        style={{ borderRadius: R.pill, shadowColor: C.accent, shadowOpacity: 0.6, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 10 }}
      >
        <LinearGradient colors={ember as any} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: R.pill, paddingVertical: 8, paddingLeft: 22, paddingRight: 8, flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1, paddingVertical: 4 }}>
            <Text style={{ color: '#fff', fontFamily: F.display, fontSize: 13, letterSpacing: 1.4 }}>{label.toUpperCase()}</Text>
            {!!sub && <Text style={{ color: 'rgba(255,255,255,0.78)', fontFamily: F.medium, fontSize: 11, marginTop: 2 }}>{sub}</Text>}
          </View>
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.95)', alignItems: 'center', justifyContent: 'center' }}>
            {busy ? <ActivityIndicator color={C.accent2} /> : <Feather name={icon} size={18} color={C.accent2} />}
          </View>
        </LinearGradient>
      </Pressable>
    </Animated.View>
  );
}

export function GhostButton({ label, icon, onPress, danger, style }: { label: string; icon?: keyof typeof Feather.glyphMap; onPress: () => void; danger?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => [{
      flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 13, paddingHorizontal: 16,
      borderRadius: R.pill, borderWidth: 1, borderColor: danger ? 'rgba(255,84,112,0.4)' : C.line2, backgroundColor: pressed ? C.card2 : 'transparent',
    }, style]}>
      {icon && <Feather name={icon} size={16} color={danger ? C.danger : C.text} />}
      <Text style={{ color: danger ? C.danger : C.text, fontFamily: F.semi, fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

export function IconBtn({ icon, onPress, size = 42, badge, style }: { icon: keyof typeof Feather.glyphMap; onPress: () => void; size?: number; badge?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable onPress={() => { tap(); onPress(); }} hitSlop={6} style={({ pressed }) => [{
      width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center',
      backgroundColor: pressed ? C.card2 : 'rgba(23,23,30,0.85)', borderWidth: 1, borderColor: C.line,
    }, style]}>
      <Feather name={icon} size={size * 0.43} color={C.text} />
      {badge && <View style={{ position: 'absolute', top: 9, right: 10, width: 8, height: 8, borderRadius: 4, backgroundColor: C.accent, borderWidth: 1.5, borderColor: C.bg }} />}
    </Pressable>
  );
}

// Small rounded tag, like the "Cats / Adventure / Cyberpunk" tags on the Steam hero.
export function Tag({ label, active, onPress, tone }: { label: string; active?: boolean; onPress?: () => void; tone?: string }) {
  const body = (
    <View style={{
      paddingHorizontal: 12, paddingVertical: 6, borderRadius: R.pill,
      backgroundColor: active ? C.accent : 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: active ? C.accent : 'rgba(255,255,255,0.08)',
      flexDirection: 'row', alignItems: 'center', gap: 6,
    }}>
      {tone && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: tone }} />}
      <Text style={{ color: active ? '#fff' : C.text, fontFamily: F.medium, fontSize: 12 }}>{label}</Text>
    </View>
  );
  return onPress ? <Pressable onPress={() => { tap(); onPress(); }}>{body}</Pressable> : body;
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string; sub?: string; dot?: string }[]; onChange: (v: T) => void }) {
  return (
    <View style={{ flexDirection: 'row', backgroundColor: C.bg2, borderRadius: R.pill, padding: 4, borderWidth: 1, borderColor: C.line }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => { tap(); onChange(o.value); }} style={{ flex: 1, borderRadius: R.pill, overflow: 'hidden' }}>
            {on && <LinearGradient colors={['#2A2A35', '#1F1F28']} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, borderRadius: R.pill }} />}
            <View style={{ paddingVertical: 10, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 7 }}>
              {o.dot && <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: o.dot, opacity: on ? 1 : 0.5 }} />}
              <Text style={{ color: on ? C.text : C.mute, fontFamily: F.semi, fontSize: 14 }}>{o.label}</Text>
              {!!o.sub && <Text style={{ color: on ? C.sub : C.mute, fontFamily: F.regular, fontSize: 11 }}>{o.sub}</Text>}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ToggleRow({ title, sub, value, onChange, disabled }: { title: string; sub?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, opacity: disabled ? 0.45 : 1 }}>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={{ color: C.text, fontFamily: F.semi, fontSize: 15 }}>{title}</Text>
        {!!sub && <Text style={{ color: C.mute, fontFamily: F.regular, fontSize: 12.5, marginTop: 2 }}>{sub}</Text>}
      </View>
      <Switch
        disabled={disabled}
        value={value}
        onValueChange={(v) => { tap(); onChange(v); }}
        trackColor={{ false: '#2A2A33', true: C.accent }}
        thumbColor="#fff"
      />
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ backgroundColor: C.card, borderRadius: R.lg, borderWidth: 1, borderColor: C.line, padding: 16 }, style]}>{children}</View>;
}

export function SectionHead({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 12 }}>
      <Text style={{ color: C.text, fontFamily: F.semi, fontSize: 17 }}>{title}</Text>
      {action && <Pressable onPress={onAction} hitSlop={8}><Text style={{ color: C.sub, fontFamily: F.medium, fontSize: 13 }}>{action}</Text></Pressable>}
    </View>
  );
}

export function Field(props: TextInputProps & { label?: string }) {
  const { label, style, ...rest } = props;
  return (
    <View>
      {label && <Text style={{ color: C.sub, fontFamily: F.medium, fontSize: 12.5, marginBottom: 8, letterSpacing: 0.6 }}>{label.toUpperCase()}</Text>}
      <TextInput
        placeholderTextColor={C.mute}
        selectionColor={C.accent}
        {...rest}
        style={[{
          color: C.text, fontFamily: F.regular, fontSize: 15.5, backgroundColor: C.bg2, borderRadius: R.md, borderWidth: 1, borderColor: C.line,
          paddingHorizontal: 16, paddingVertical: 14, textAlignVertical: rest.multiline ? 'top' : 'center',
        }, style]}
      />
    </View>
  );
}

export function ProviderBadge({ provider, small }: { provider: Provider; small?: boolean }) {
  const color = provider === 'meshy' ? C.meshy : provider === 'tripo' ? C.tripo : provider === 'forma' ? C.accent : C.green;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: small ? 7 : 9, paddingVertical: small ? 3 : 4, borderRadius: R.pill, backgroundColor: 'rgba(0,0,0,0.45)', borderWidth: 1, borderColor: C.line }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />
      <Text style={{ color: C.text, fontFamily: F.medium, fontSize: small ? 10.5 : 12 }}>{PROVIDER_NAME[provider]}</Text>
    </View>
  );
}

export function ProgressRing({ value, size = 120, stroke = 8, label }: { value: number; size?: number; stroke?: number; label?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0.02, Math.min(1, value / 100));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Defs>
          <SvgGrad id="g" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#FFB067" />
            <Stop offset="0.5" stopColor={C.accent} />
            <Stop offset="1" stopColor={C.accent2} />
          </SvgGrad>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="url(#g)" strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${c * v} ${c}`} />
      </Svg>
      <Text style={{ color: C.text, fontFamily: F.display, fontSize: size * 0.2 }}>{Math.round(value)}%</Text>
      {label && <Text style={{ color: C.mute, fontFamily: F.medium, fontSize: 11, marginTop: 2 }}>{label}</Text>}
    </View>
  );
}

export function Pulse({ children }: { children: React.ReactNode }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(a, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(a, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [a]);
  return <Animated.View style={{ opacity: a.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }) }}>{children}</Animated.View>;
}

// Bottom sheet used for retexture / rig / animate / export.
export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' }} onPress={onClose} />
        <View style={{ backgroundColor: C.bg2, borderTopLeftRadius: 30, borderTopRightRadius: 30, borderWidth: 1, borderColor: C.line, paddingHorizontal: 20, paddingTop: 10, paddingBottom: insets.bottom + 20, maxHeight: '88%' }}>
          <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.line2, marginBottom: 14 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 16 }}>
            <Text style={{ flex: 1, color: C.text, fontFamily: F.display, fontSize: 18 }}>{title}</Text>
            <IconBtn icon="x" size={36} onPress={onClose} />
          </View>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
