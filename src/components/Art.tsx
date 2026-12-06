import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Text, View } from 'react-native';
import Svg, { Circle, Defs, G, Line, Path, RadialGradient, Rect, Stop, LinearGradient as SG, Ellipse } from 'react-native-svg';
import { C, F } from '../theme';

export type ArtKind = 'wire' | 'orb' | 'views' | 'brush' | 'bones';

// Soft colored light pooled behind content.
export function Glow({ color = C.accent, size = 320, opacity = 0.55, style }: { color?: string; size?: number; opacity?: number; style?: any }) {
  return (
    <View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size }, style]}>
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id="gl" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color} stopOpacity={opacity} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={size} height={size} fill="url(#gl)" />
      </Svg>
    </View>
  );
}

// The huge faint word behind the object, as in the "imagine." reference.
export function BackWord({ word, size = 120, color = 'rgba(255,255,255,0.06)', style }: { word: string; size?: number; color?: string; style?: any }) {
  return (
    <Text numberOfLines={1} adjustsFontSizeToFit style={[{ position: 'absolute', color, fontFamily: F.light, fontSize: size, letterSpacing: -size * 0.04, includeFontPadding: false }, style]}>
      {word}
    </Text>
  );
}

function useFloat(duration = 3200) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(a, { toValue: 1, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(a, { toValue: 0, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [a, duration]);
  return a.interpolate({ inputRange: [0, 1], outputRange: [0, -10] });
}

function Icosa({ size, color }: { size: number; color: string }) {
  const lines = useMemo(() => {
    const t = (1 + Math.sqrt(5)) / 2;
    const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
    const ax = 0.45, ay = 0.6;
    const p = v.map(([x, y, z]) => {
      const y1 = y * Math.cos(ax) - z * Math.sin(ax); const z1 = y * Math.sin(ax) + z * Math.cos(ax);
      const x2 = x * Math.cos(ay) + z1 * Math.sin(ay); const z2 = -x * Math.sin(ay) + z1 * Math.cos(ay);
      const s = size * 0.27;
      return { x: size / 2 + x2 * s, y: size / 2 + y1 * s, z: z2 };
    });
    const out: { a: any; b: any; z: number }[] = [];
    for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) {
      const d = Math.hypot(v[i][0] - v[j][0], v[i][1] - v[j][1], v[i][2] - v[j][2]);
      if (Math.abs(d - 2) < 0.01) out.push({ a: p[i], b: p[j], z: (p[i].z + p[j].z) / 2 });
    }
    return { out, p };
  }, [size]);
  return (
    <Svg width={size} height={size}>
      {lines.out.map((l, i) => (
        <Line key={i} x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} stroke={color} strokeWidth={l.z > 0 ? 1.6 : 0.8} strokeOpacity={l.z > 0 ? 0.95 : 0.3} />
      ))}
      {lines.p.map((q, i) => <Circle key={i} cx={q.x} cy={q.y} r={q.z > 0 ? 3 : 1.8} fill={q.z > 0 ? '#fff' : color} opacity={q.z > 0 ? 1 : 0.5} />)}
    </Svg>
  );
}

function Orb({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size}>
      <Defs>
        <RadialGradient id="ob" cx="38%" cy="32%" r="70%">
          <Stop offset="0" stopColor="#FFE1C2" />
          <Stop offset="0.25" stopColor="#FFA15C" />
          <Stop offset="0.7" stopColor={color} />
          <Stop offset="1" stopColor="#7A1010" />
        </RadialGradient>
        <RadialGradient id="sh" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor="#000" stopOpacity={0.6} />
          <Stop offset="1" stopColor="#000" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse cx={size / 2} cy={size * 0.9} rx={size * 0.3} ry={size * 0.05} fill="url(#sh)" />
      <Circle cx={size / 2} cy={size * 0.46} r={size * 0.3} fill="url(#ob)" />
      <Ellipse cx={size * 0.4} cy={size * 0.33} rx={size * 0.09} ry={size * 0.05} fill="#fff" opacity={0.55} />
    </Svg>
  );
}

function Views({ size, color }: { size: number; color: string }) {
  const s = size;
  const fig = (cx: number, cy: number, k: number, o: number) => (
    <G opacity={o}>
      <Circle cx={cx} cy={cy - 30 * k} r={9 * k} fill="none" stroke={color} strokeWidth={1.6} />
      <Path d={`M${cx - 15 * k} ${cy - 14 * k} Q${cx} ${cy - 20 * k} ${cx + 15 * k} ${cy - 14 * k} L${cx + 11 * k} ${cy + 12 * k} L${cx + 9 * k} ${cy + 38 * k} M${cx - 15 * k} ${cy - 14 * k} L${cx - 11 * k} ${cy + 12 * k} L${cx - 9 * k} ${cy + 38 * k}`} stroke={color} strokeWidth={1.6} fill="none" />
    </G>
  );
  const box = (x: number, y: number, label: string) => (
    <G>
      <Rect x={x} y={y} width={s * 0.28} height={s * 0.28} rx={10} fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.18)" />
    </G>
  );
  return (
    <Svg width={s} height={s}>
      {box(s * 0.04, s * 0.06, 'F')}{box(s * 0.68, s * 0.06, 'B')}{box(s * 0.04, s * 0.64, 'L')}{box(s * 0.68, s * 0.64, 'R')}
      {fig(s * 0.18, s * 0.21, 0.55, 0.7)}{fig(s * 0.82, s * 0.21, 0.55, 0.7)}{fig(s * 0.18, s * 0.79, 0.55, 0.7)}{fig(s * 0.82, s * 0.79, 0.55, 0.7)}
      <Line x1={s * 0.3} y1={s * 0.3} x2={s * 0.42} y2={s * 0.42} stroke={color} strokeDasharray="3 4" opacity={0.6} />
      <Line x1={s * 0.7} y1={s * 0.3} x2={s * 0.58} y2={s * 0.42} stroke={color} strokeDasharray="3 4" opacity={0.6} />
      <Line x1={s * 0.3} y1={s * 0.7} x2={s * 0.42} y2={s * 0.58} stroke={color} strokeDasharray="3 4" opacity={0.6} />
      <Line x1={s * 0.7} y1={s * 0.7} x2={s * 0.58} y2={s * 0.58} stroke={color} strokeDasharray="3 4" opacity={0.6} />
      {fig(s * 0.5, s * 0.5, 1.15, 1)}
    </Svg>
  );
}

function Brush({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size}>
      <Defs>
        <SG id="bt" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#3DD6FF" />
          <Stop offset="0.5" stopColor="#8B5CFF" />
          <Stop offset="1" stopColor={color} />
        </SG>
      </Defs>
      <Circle cx={size / 2} cy={size / 2} r={size * 0.3} fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth={1.4} />
      <Path d={`M${size * 0.2} ${size / 2} A${size * 0.3} ${size * 0.11} 0 0 0 ${size * 0.8} ${size / 2}`} stroke="rgba(255,255,255,0.35)" fill="none" />
      <Path d={`M${size / 2} ${size * 0.2} A${size * 0.11} ${size * 0.3} 0 0 0 ${size / 2} ${size * 0.8}`} stroke="rgba(255,255,255,0.35)" fill="none" />
      <Path d={`M${size * 0.2} ${size / 2} A${size * 0.3} ${size * 0.3} 0 0 1 ${size * 0.8} ${size / 2} A${size * 0.3} ${size * 0.11} 0 0 1 ${size * 0.2} ${size / 2}`} fill="url(#bt)" opacity={0.9} />
    </Svg>
  );
}

function Bones({ size, color }: { size: number; color: string }) {
  const s = size / 200;
  const j: Record<string, [number, number]> = {
    head: [100, 38], neck: [100, 60], chest: [100, 82], hip: [100, 118], ls: [76, 66], rs: [124, 66], le: [62, 96], re: [140, 90],
    lh: [56, 124], rh: [156, 70], lk: [86, 152], rk: [116, 152], lf: [80, 186], rf: [126, 186],
  };
  const b: [string, string][] = [['head', 'neck'], ['neck', 'chest'], ['chest', 'hip'], ['neck', 'ls'], ['neck', 'rs'], ['ls', 'le'], ['le', 'lh'], ['rs', 're'], ['re', 'rh'], ['hip', 'lk'], ['lk', 'lf'], ['hip', 'rk'], ['rk', 'rf']];
  return (
    <Svg width={size} height={size}>
      {b.map(([a, c], i) => <Line key={i} x1={j[a][0] * s} y1={j[a][1] * s} x2={j[c][0] * s} y2={j[c][1] * s} stroke={color} strokeWidth={3} strokeLinecap="round" />)}
      {Object.entries(j).map(([k, [x, y]]) => <Circle key={k} cx={x * s} cy={y * s} r={k === 'head' ? 13 * s : 5 * s} fill={k === 'head' ? 'none' : '#fff'} stroke={k === 'head' ? color : 'none'} strokeWidth={3} />)}
    </Svg>
  );
}

export function Art({ kind, size = 200, color = C.accent }: { kind: ArtKind; size?: number; color?: string }) {
  const y = useFloat(kind === 'orb' ? 2600 : 3400);
  const inner = kind === 'wire' ? <Icosa size={size} color={color} /> : kind === 'orb' ? <Orb size={size} color={color} /> : kind === 'views' ? <Views size={size} color={color} /> : kind === 'brush' ? <Brush size={size} color={color} /> : <Bones size={size} color={color} />;
  return <Animated.View style={{ transform: [{ translateY: y }] }}>{inner}</Animated.View>;
}
