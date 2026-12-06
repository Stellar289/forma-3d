import React, { useCallback, useRef, useState } from 'react';
import { FlatList, NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F, R } from '../theme';
import { Art, ArtKind, BackWord, Glow } from '../components/Art';
import { GlowButton, IconBtn, SectionHead, Tag, tap } from '../components/ui';
import ModelCard from '../components/ModelCard';
import { familyOf, latestDone, roots, useStore } from '../lib/store';
import { Kind } from '../lib/types';

type Slide = { mode: Kind | 'character'; title: string; word: string; body: string; tags: string[]; art: ArtKind; glow: string };

const SLIDES: Slide[] = [
  { mode: 'text', title: 'Text\nto 3D', word: 'prompt.', body: 'Describe it. Get a textured, game-ready model in minutes.', tags: ['Prompt', 'PBR', 'GLB · FBX'], art: 'wire', glow: C.accent },
  { mode: 'image', title: 'Image\nto 3D', word: 'photo.', body: 'One picture of a prop, toy or concept sketch becomes a full model.', tags: ['Single photo', 'Camera', 'Textured'], art: 'orb', glow: '#FF3D3D' },
  { mode: 'character', title: 'Character\nStudio', word: 'hero.', body: 'Front, back, left and right references in. A rigged character out.', tags: ['Multi-view', 'Auto-rig', 'Animate'], art: 'views', glow: C.violet },
  { mode: 'texture', title: 'Re-\ntexture', word: 'skin.', body: 'Repaint any model from a prompt or a style picture.', tags: ['Style prompt', 'Image style', 'PBR maps'], art: 'brush', glow: C.cyan },
  { mode: 'rig', title: 'Rig &\nAnimate', word: 'move.', body: 'Add a skeleton, then drop in walk, run, jump and more.', tags: ['Humanoid', 'Quadruped', 'Presets'], art: 'bones', glow: C.green },
];

const TOOLS: { mode: Kind | 'character'; label: string; icon: keyof typeof Feather.glyphMap }[] = [
  { mode: 'text', label: 'Text', icon: 'type' },
  { mode: 'image', label: 'Image', icon: 'image' },
  { mode: 'character', label: 'Character', icon: 'user' },
  { mode: 'texture', label: 'Texture', icon: 'droplet' },
  { mode: 'rig', label: 'Rig', icon: 'git-merge' },
];

function fmt(n?: number | null) {
  if (n === undefined) return '·';
  if (n === null) return '?';
  return n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(Math.round(n));
}

export default function Home() {
  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { jobs, connected, balances, refreshBalances } = useStore();
  const [page, setPage] = useState(0);
  const cardW = width - 40;
  const heroH = Math.min(440, Math.round(cardW * 1.18));

  useFocusEffect(useCallback(() => { refreshBalances(); }, [refreshBalances]));

  const go = (mode: Slide['mode']) => {
    if (mode === 'texture' || mode === 'rig') nav.navigate('Create', { mode });
    else nav.navigate('Create', { mode });
  };

  const active = jobs.filter((j) => j.status === 'queued' || j.status === 'running');
  const recent = roots(jobs).slice(0, 10);
  const noKeys = !connected.meshy && !connected.tripo;

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const p = Math.round(e.nativeEvent.contentOffset.x / (cardW + 12));
    if (p !== page) setPage(p);
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: 140 }} showsVerticalScrollIndicator={false}>
      <Glow color={C.accent} size={420} opacity={0.18} style={{ top: -160, right: -160 }} />

      {/* Header */}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, marginBottom: 22 }}>
        <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
          <Feather name="box" size={18} color="#fff" />
        </View>
        <Text style={{ color: C.text, fontFamily: F.display, fontSize: 16, letterSpacing: 3, flex: 1 }}>FORMA</Text>
        <Pressable onPress={() => { tap(); nav.navigate('Keys'); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.card, borderRadius: R.pill, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: C.line, marginRight: 8 }}>
          <Feather name="zap" size={13} color={C.accent} />
          {connected.meshy && <Text style={{ color: C.text, fontFamily: F.semi, fontSize: 12.5 }}><Text style={{ color: C.meshy }}>●</Text> {fmt(balances.meshy)}</Text>}
          {connected.tripo && <Text style={{ color: C.text, fontFamily: F.semi, fontSize: 12.5 }}><Text style={{ color: C.tripo }}>●</Text> {fmt(balances.tripo)}</Text>}
          {noKeys && <Text style={{ color: C.green, fontFamily: F.semi, fontSize: 12.5 }}>Free mode</Text>}
        </Pressable>
        <IconBtn icon="box" size={38} onPress={() => nav.navigate('Library')} badge={jobs.some((j) => j.seen === false && j.status === 'success')} />
      </View>

      <Text style={{ color: C.text, fontFamily: F.display, fontSize: 30, lineHeight: 38, paddingHorizontal: 20, marginBottom: 6 }}>Shape ideas{'\n'}into <Text style={{ color: C.accent }}>3D.</Text></Text>
      <Text style={{ color: C.sub, fontFamily: F.regular, fontSize: 14.5, paddingHorizontal: 20, marginBottom: 20 }}>Your Meshy and Tripo credits, plus free open-source engines.</Text>

      {/* Hero carousel */}
      <FlatList
        data={SLIDES}
        keyExtractor={(s) => s.title}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={cardW + 12}
        decelerationRate="fast"
        contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}
        onScroll={onScroll}
        scrollEventThrottle={32}
        renderItem={({ item }) => (
          <Pressable onPress={() => { tap(); go(item.mode); }} style={{ width: cardW, height: heroH, borderRadius: 28, overflow: 'hidden', borderWidth: 1, borderColor: C.line2 }}>
            <LinearGradient colors={['#23232D', '#131319', '#0E0E13']} style={{ position: 'absolute', width: '100%', height: '100%' }} />
            <Glow color={item.glow} size={cardW * 1.1} opacity={0.5} style={{ top: heroH * 0.02, left: -cardW * 0.05 }} />
            <BackWord word={item.word} size={cardW * 0.3} color="rgba(255,255,255,0.07)" style={{ top: heroH * 0.3, left: 10, right: 10 }} />
            <View style={{ position: 'absolute', top: heroH * 0.12, alignSelf: 'center' }}>
              <Art kind={item.art} size={Math.min(220, cardW * 0.62)} color={item.glow === C.accent ? '#FFB27A' : item.glow} />
            </View>
            <View style={{ position: 'absolute', top: 16, left: 16, right: 16, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {item.tags.map((t) => <Tag key={t} label={t} />)}
            </View>
            <LinearGradient colors={['rgba(14,14,19,0)', 'rgba(14,14,19,0.85)', '#0E0E13']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: heroH * 0.5 }} />
            <View style={{ position: 'absolute', left: 20, right: 20, bottom: 18 }}>
              <Text style={{ color: '#fff', fontFamily: F.displayHeavy, fontSize: 30, lineHeight: 34, marginBottom: 8 }}>{item.title}</Text>
              <Text style={{ color: C.sub, fontFamily: F.regular, fontSize: 13.5, lineHeight: 19, marginBottom: 14, maxWidth: '92%' }}>{item.body}</Text>
              <GlowButton label="Create now" onPress={() => go(item.mode)} style={{ alignSelf: 'flex-start', minWidth: 190 }} />
            </View>
          </Pressable>
        )}
      />
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 14 }}>
        {SLIDES.map((s, i) => <View key={s.title} style={{ width: i === page ? 22 : 6, height: 6, borderRadius: 3, backgroundColor: i === page ? C.accent : C.line2 }} />)}
      </View>

      {noKeys && (
        <Pressable onPress={() => nav.navigate('Keys')} style={{ marginHorizontal: 20, marginTop: 22, borderRadius: R.lg, overflow: 'hidden' }}>
          <LinearGradient colors={['rgba(255,106,43,0.22)', 'rgba(242,40,60,0.12)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: 16, flexDirection: 'row', alignItems: 'center', borderRadius: R.lg, borderWidth: 1, borderColor: 'rgba(255,106,43,0.35)' }}>
            <Feather name="key" size={20} color={C.accent} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={{ color: C.text, fontFamily: F.semi, fontSize: 15 }}>Connect Meshy or Tripo</Text>
              <Text style={{ color: C.sub, fontFamily: F.regular, fontSize: 12.5, marginTop: 2 }}>Add a key to use your own credits. Image to 3D already works free with TRELLIS, Stable Fast 3D and TripoSR.</Text>
            </View>
            <Feather name="chevron-right" size={20} color={C.sub} />
          </LinearGradient>
        </Pressable>
      )}

      {/* Quick tools */}
      <View style={{ paddingHorizontal: 20, marginTop: 28 }}>
        <SectionHead title="Tools" />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {TOOLS.map((t) => (
            <Pressable key={t.label} onPress={() => { tap(); go(t.mode); }} style={{ alignItems: 'center', width: (width - 40) / 5 }}>
              <View style={{ width: 54, height: 54, borderRadius: 18, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' }}>
                <Feather name={t.icon} size={21} color={C.text} />
              </View>
              <Text style={{ color: C.sub, fontFamily: F.medium, fontSize: 11.5, marginTop: 7 }}>{t.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* In progress */}
      {active.length > 0 && (
        <View style={{ paddingHorizontal: 20, marginTop: 28 }}>
          <SectionHead title="Building now" />
          {active.slice(0, 4).map((j) => (
            <Pressable key={j.id} onPress={() => nav.navigate('Model', { rootId: j.rootId, jobId: j.id })} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderRadius: R.md, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: C.line }}>
              <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Feather name="loader" size={18} color={C.accent} />
              </View>
              <View style={{ flex: 1, marginHorizontal: 12 }}>
                <Text numberOfLines={1} style={{ color: C.text, fontFamily: F.semi, fontSize: 14 }}>{j.name}</Text>
                <View style={{ height: 4, borderRadius: 2, backgroundColor: C.line, marginTop: 7, overflow: 'hidden' }}>
                  <View style={{ width: `${Math.max(4, j.progress)}%`, height: 4, backgroundColor: C.accent }} />
                </View>
              </View>
              <Text style={{ color: C.sub, fontFamily: F.semi, fontSize: 13 }}>{Math.round(j.progress)}%</Text>
            </Pressable>
          ))}
        </View>
      )}

      {/* Recent */}
      <View style={{ marginTop: 28 }}>
        <View style={{ paddingHorizontal: 20 }}>
          <SectionHead title="Your creations" action={recent.length ? 'See all' : undefined} onAction={() => nav.navigate('Library')} />
        </View>
        {recent.length ? (
          <FlatList
            data={recent}
            keyExtractor={(j) => j.id}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}
            renderItem={({ item, index }) => (
              <ModelCard
                job={item}
                cover={latestDone(jobs, item.rootId)}
                versions={familyOf(jobs, item.rootId).length}
                width={index === 0 ? 220 : 150}
                height={200}
                onPress={() => nav.navigate('Model', { rootId: item.rootId })}
              />
            )}
          />
        ) : (
          <View style={{ marginHorizontal: 20, borderRadius: R.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: C.line2, padding: 24, alignItems: 'center' }}>
            <Feather name="box" size={26} color={C.mute} />
            <Text style={{ color: C.sub, fontFamily: F.medium, fontSize: 14, marginTop: 10 }}>Your models will land here.</Text>
          </View>
        )}
      </View>
    </ScrollView>
  );
}
