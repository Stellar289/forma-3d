import React, { useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F, R } from '../theme';
import { BackWord, Glow } from '../components/Art';
import { Card, Field, GlowButton, IconBtn, Segmented, Tag, ToggleRow, tap } from '../components/ui';
import ImageSlot from '../components/ImageSlot';
import { bestThumb, sourceOf, useStore } from '../lib/store';
import { estimate } from '../lib/api';
import { isCloud, isOpen, Provider, PROVIDER_NAME } from '../lib/keys';
import { ENGINES, supportsKind } from '../lib/opensource';
import { CreateInput, Job, KIND_LABEL, PreparedImage, Quality, RigType, View as ViewName } from '../lib/types';

type Mode = 'text' | 'image' | 'character' | 'texture' | 'rig';

const MODES: { id: Mode; label: string; icon: keyof typeof Feather.glyphMap; word: string; title: string; sub: string }[] = [
  { id: 'text', label: 'Text', icon: 'type', word: 'prompt.', title: 'Text to 3D', sub: 'Describe the object. Shape, material, style.' },
  { id: 'image', label: 'Image', icon: 'image', word: 'photo.', title: 'Image to 3D', sub: 'One clear picture on a plain background works best.' },
  { id: 'character', label: 'Character', icon: 'user', word: 'hero.', title: 'Character Studio', sub: 'Front view plus back, left or right. Same pose, same lighting.' },
  { id: 'texture', label: 'Texture', icon: 'droplet', word: 'skin.', title: 'Retexture', sub: 'Repaint one of your models from words or a style picture.' },
  { id: 'rig', label: 'Rig', icon: 'git-merge', word: 'move.', title: 'Auto-rig', sub: 'Add a skeleton so the model can be animated.' },
];

const ALL_PROVIDERS: Provider[] = ['forma', 'meshy', 'tripo', 'trellis', 'sf3d', 'triposr'];
const MODE_KIND: Record<Mode, CreateInput['kind']> = { text: 'text', image: 'image', character: 'multi', texture: 'texture', rig: 'rig' };
const supports = (p: Provider, m: Mode) => (isOpen(p) ? supportsKind(p, MODE_KIND[m]) : p === 'forma' ? ['text', 'image', 'multi'].includes(MODE_KIND[m]) : true);
const DOT: Record<Provider, string> = { forma: C.accent, meshy: C.meshy, tripo: C.tripo, trellis: C.green, sf3d: C.green, triposr: C.green };

const IDEAS = ['stylized treasure chest with gold trim', 'low-poly fox, game asset', 'sci-fi helmet, worn metal', 'cute mushroom house', 'medieval sword with runes'];

export default function Create() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { jobs, settings, connected, balances, start, refreshBalances } = useStore();

  const hasCloud = connected.meshy || connected.tripo || connected.forma;
  const [mode, setMode] = useState<Mode>((route.params?.mode as Mode) || (hasCloud ? 'text' : 'image'));
  // With no API keys yet, start on a free engine so the app works right away.
  const firstConnected: Provider = connected.forma ? 'forma' : connected[settings.defaultProvider] ? settings.defaultProvider : connected.meshy ? 'meshy' : connected.tripo ? 'tripo' : 'trellis';
  const [provider, setProvider] = useState<Provider>(firstConnected);
  const [prompt, setPrompt] = useState('');
  const [texturePrompt, setTexturePrompt] = useState('');
  const [image, setImage] = useState<PreparedImage | undefined>();
  const [views, setViews] = useState<Partial<Record<ViewName, PreparedImage>>>({});
  const [quality, setQuality] = useState<Quality>('best');
  const [texture, setTexture] = useState(true);
  const [pbr, setPbr] = useState(true);
  const [lowPoly, setLowPoly] = useState(false);
  const [autoRig, setAutoRig] = useState(true);
  const [rigType, setRigType] = useState<RigType>('biped');
  const [height, setHeight] = useState('');
  const [name, setName] = useState('');
  const [sourceId, setSourceId] = useState<string | undefined>(route.params?.sourceId);
  const [styleImage, setStyleImage] = useState<PreparedImage | undefined>();
  const [busy, setBusy] = useState(false);

  useEffect(() => { refreshBalances(); }, []);
  useEffect(() => { setProvider(firstConnected); }, [connected.meshy, connected.tripo, connected.forma]);

  const meta = MODES.find((m) => m.id === mode)!;
  const sources = useMemo(() => jobs.filter((j) => j.status === 'success' && (j.outputs?.glb || j.outputs?.fbx) && j.kind !== 'animate' && (mode !== 'rig' || j.kind !== 'rig')), [jobs, mode]);
  const source = sources.find((j) => j.id === sourceId);
  const isGen = mode === 'text' || mode === 'image' || mode === 'character';

  const kind: CreateInput['kind'] = mode === 'character' ? 'multi' : mode;
  const est = estimate(provider, kind, quality, texture);

  const validate = (): string | null => {
    if (!connected[provider]) return provider === 'forma' ? 'Set up your Forma Engine in Keys first.' : `Add your ${PROVIDER_NAME[provider]} key in Keys first.`;
    if (!supports(provider, mode)) return `${PROVIDER_NAME[provider]} can't do ${meta.label.toLowerCase()} models. Pick another engine.`;
    if (mode === 'text' && prompt.trim().length < 3) return 'Write a short description first.';
    if (mode === 'image' && !image) return 'Add a picture first.';
    if (mode === 'character') {
      if (!views.front) return 'The front view is required.';
      if (isCloud(provider) && Object.values(views).filter(Boolean).length < 2) return 'Add at least one more view (back, left or right).';
    }
    if ((mode === 'texture' || mode === 'rig') && !source) return 'Pick a model first.';
    if (mode === 'texture' && !styleImage && texturePrompt.trim().length < 3) return 'Describe the new look or add a style picture.';
    return null;
  };

  const go = async () => {
    const err = validate();
    if (err) { Alert.alert('Almost there', err); return; }
    setBusy(true);
    try {
      const opts = { quality, texture, pbr: texture && pbr, lowPoly: provider === 'tripo' && lowPoly, texturePrompt: provider === 'meshy' ? texturePrompt.trim() || undefined : undefined };
      const h = parseFloat(height.replace(',', '.'));
      const heightMeters = Number.isFinite(h) && h > 0 ? h : undefined;
      let input: CreateInput;
      let nm = name.trim();
      let job: Job;
      if (mode === 'text') {
        input = { kind: 'text', prompt: prompt.trim(), opts };
        nm = nm || prompt.trim().split(/\s+/).slice(0, 4).join(' ');
        job = await start(provider, input, { name: nm, prompt: prompt.trim() });
      } else if (mode === 'image') {
        input = { kind: 'image', image: image!, opts };
        job = await start(provider, input, { name: nm || 'Photo model', inputThumb: image!.uri });
      } else if (mode === 'character') {
        input = { kind: 'multi', views, opts };
        job = await start(provider, input, { name: nm || 'Character', inputThumb: views.front!.uri, autoRig: autoRig && isCloud(provider) ? { rigType, heightMeters } : undefined });
      } else if (mode === 'texture') {
        input = { kind: 'texture', source: sourceOf(source!), prompt: texturePrompt.trim(), image: styleImage, pbr };
        job = await start(provider, input, { name: nm || source!.name, parent: source, prompt: texturePrompt.trim() || undefined });
      } else {
        input = { kind: 'rig', source: sourceOf(source!), rigType, heightMeters };
        job = await start(provider, input, { name: nm || source!.name, parent: source, note: rigType === 'biped' ? 'Humanoid' : 'Four legs' });
      }
      nav.replace('Model', { rootId: job.rootId, jobId: job.id });
    } catch (e: any) {
      Alert.alert('Could not start', String(e?.message || e));
    } finally {
      setBusy(false);
    }
  };

  const slotW = (width - 40 - 12) / 2;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Glow color={C.accent} size={460} opacity={0.22} style={{ top: -200, left: -120 }} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 150 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {/* Top bar */}
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, marginBottom: 10 }}>
            <IconBtn icon="arrow-left" onPress={() => nav.goBack()} />
            <Text style={{ flex: 1, textAlign: 'center', color: C.sub, fontFamily: F.medium, fontSize: 13, letterSpacing: 2 }}>CREATE</Text>
            <View style={{ width: 42 }} />
          </View>

          {/* Title block with the backdrop word */}
          <View style={{ height: 120, justifyContent: 'flex-end', paddingHorizontal: 20, marginBottom: 14 }}>
            <BackWord word={meta.word} size={110} style={{ top: -6, left: 12, right: 0 }} />
            <Text style={{ color: C.text, fontFamily: F.displayHeavy, fontSize: 28 }}>{meta.title}</Text>
            <Text style={{ color: C.sub, fontFamily: F.regular, fontSize: 14, marginTop: 4 }}>{meta.sub}</Text>
          </View>

          {/* Mode chips */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, gap: 8, marginBottom: 20 }}>
            {MODES.map((m) => {
              const on = m.id === mode;
              return (
                <Pressable key={m.id} onPress={() => { tap(); setMode(m.id); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 15, paddingVertical: 10, borderRadius: R.pill, backgroundColor: on ? C.accent : C.card, borderWidth: 1, borderColor: on ? C.accent : C.line }}>
                  <Feather name={m.icon} size={15} color={on ? '#fff' : C.sub} />
                  <Text style={{ color: on ? '#fff' : C.text, fontFamily: F.semi, fontSize: 13.5 }}>{m.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={{ paddingHorizontal: 20, gap: 16 }}>
            {/* Engine */}
            <View>
              <Text style={{ color: C.sub, fontFamily: F.medium, fontSize: 12.5, marginBottom: 10, letterSpacing: 0.6 }}>ENGINE</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {ALL_PROVIDERS.map((p) => {
                  const on = p === provider;
                  const ok = supports(p, mode);
                  return (
                    <Pressable key={p} onPress={() => { tap(); setProvider(p); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10, borderRadius: R.pill, backgroundColor: on ? C.card2 : C.card, borderWidth: 1, borderColor: on ? C.accent : C.line, opacity: ok ? 1 : 0.45 }}>
                      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: DOT[p] }} />
                      <Text style={{ color: C.text, fontFamily: F.semi, fontSize: 13.5 }}>{PROVIDER_NAME[p]}</Text>
                      {p === 'forma'
                        ? <Text style={{ color: C.accent, fontFamily: F.bold, fontSize: 10, letterSpacing: 0.8 }}>{connected.forma ? 'YOURS' : 'set up'}</Text>
                        : isOpen(p)
                        ? <Text style={{ color: C.green, fontFamily: F.bold, fontSize: 10, letterSpacing: 0.8 }}>FREE</Text>
                        : <Text style={{ color: C.mute, fontFamily: F.medium, fontSize: 11.5 }}>{connected[p] ? (balances[p] != null ? `${Math.round(balances[p] as number)} cr` : '') : 'no key'}</Text>}
                    </Pressable>
                  );
                })}
              </ScrollView>
              {isOpen(provider) && (
                <Text style={{ color: C.mute, fontFamily: F.regular, fontSize: 12.5, lineHeight: 18, marginTop: 10 }}>
                  {ENGINES[provider].blurb} Runs free on Hugging Face's shared GPUs, so it can queue at busy times. Only the app needs to stay open while it builds.
                </Text>
              )}
              {provider === 'forma' && (
                <Text style={{ color: C.mute, fontFamily: F.regular, fontSize: 12.5, lineHeight: 18, marginTop: 10 }}>
                  Your own engine on your own GPU: Hunyuan3D shapes with background clean-up, mesh cleanup and texture painting. Text, photos and multi-view. For rigging or retexturing, send the result to Meshy or Tripo afterwards.
                </Text>
              )}
              {!supports(provider, mode) && (
                <Pressable onPress={() => { tap(); setProvider(connected.meshy ? 'meshy' : connected.tripo ? 'tripo' : 'meshy'); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, paddingHorizontal: 4 }}>
                  <Feather name="alert-circle" size={14} color={C.accent} />
                  <Text style={{ flex: 1, color: C.accent, fontFamily: F.medium, fontSize: 13 }}>{PROVIDER_NAME[provider]} can't do {meta.title.toLowerCase()}. Tap to use {connected.tripo && !connected.meshy ? 'Tripo' : 'Meshy'} instead.</Text>
                </Pressable>
              )}
              {connected[provider] && isCloud(provider) && balances[provider] === 0 && (
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, paddingHorizontal: 4 }}>
                  <Feather name="alert-circle" size={14} color={C.accent} style={{ marginTop: 2 }} />
                  <Text style={{ flex: 1, color: C.accent, fontFamily: F.medium, fontSize: 13, lineHeight: 18 }}>{PROVIDER_NAME[provider]} shows 0 API credits, so it will refuse jobs. {provider === 'tripo' ? 'Tripo API credits are separate from Studio credits.' : ''} Try a free engine below for image to 3D.</Text>
                </View>
              )}
              {!connected[provider] && (
                <Pressable onPress={() => nav.navigate('Tabs', { screen: 'Keys' })} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, paddingHorizontal: 4 }}>
                  <Feather name="alert-circle" size={14} color={C.accent} />
                  <Text style={{ color: C.accent, fontFamily: F.medium, fontSize: 13 }}>{provider === 'forma' ? 'Set up your Forma Engine to use it' : `Add your ${PROVIDER_NAME[provider]} key to use it`}</Text>
                </Pressable>
              )}
            </View>

            {/* Inputs */}
            {mode === 'text' && (
              <View>
                <Field label="Describe your model" value={prompt} onChangeText={setPrompt} placeholder="A battle-worn knight's helmet with a red plume" multiline style={{ minHeight: 120 }} maxLength={600} />
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                  {IDEAS.map((i) => <Tag key={i} label={i} onPress={() => setPrompt(i)} />)}
                </View>
              </View>
            )}

            {mode === 'image' && <ImageSlot value={image} onChange={setImage} height={width - 40} hint={'Tap to add a photo or sketch\nPlain background, whole object in frame'} />}

            {mode === 'character' && (
              <View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                  {(['front', 'back', 'left', 'right'] as ViewName[]).map((v) => (
                    <View key={v} style={{ width: slotW }}>
                      <ImageSlot
                        value={views[v]}
                        onChange={(img) => setViews((s) => ({ ...s, [v]: img }))}
                        label={v[0].toUpperCase() + v.slice(1)}
                        required={v === 'front'}
                        icon="user"
                        height={slotW * 1.25}
                        hint={v === 'front' ? 'Facing you' : v === 'back' ? 'From behind' : `${v[0].toUpperCase() + v.slice(1)} side`}
                      />
                    </View>
                  ))}
                </View>
                <Text style={{ color: C.mute, fontFamily: F.regular, fontSize: 12.5, marginTop: 10 }}>Tip: a T-pose or A-pose with arms away from the body rigs much better.</Text>
              </View>
            )}

            {(mode === 'texture' || mode === 'rig') && (
              <View>
                <Text style={{ color: C.sub, fontFamily: F.medium, fontSize: 12.5, marginBottom: 10, letterSpacing: 0.6 }}>PICK A MODEL</Text>
                {sources.length ? (
                  <FlatList
                    data={sources}
                    horizontal
                    keyExtractor={(j) => j.id}
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 10 }}
                    renderItem={({ item }) => {
                      const on = item.id === sourceId;
                      const th = bestThumb(item);
                      return (
                        <Pressable onPress={() => { tap(); setSourceId(item.id); }} style={{ width: 112, borderRadius: R.md, overflow: 'hidden', borderWidth: 2, borderColor: on ? C.accent : 'transparent', backgroundColor: C.card }}>
                          {th ? <Image source={{ uri: th }} style={{ width: '100%', height: 112 }} /> : <View style={{ height: 112, alignItems: 'center', justifyContent: 'center' }}><Feather name="box" size={24} color={C.mute} /></View>}
                          <View style={{ padding: 8 }}>
                            <Text numberOfLines={1} style={{ color: C.text, fontFamily: F.semi, fontSize: 12.5 }}>{item.name}</Text>
                            <Text numberOfLines={1} style={{ color: C.mute, fontFamily: F.regular, fontSize: 11 }}>{KIND_LABEL[item.kind]} · {PROVIDER_NAME[item.provider]}</Text>
                          </View>
                        </Pressable>
                      );
                    }}
                  />
                ) : (
                  <Card><Text style={{ color: C.sub, fontFamily: F.regular, fontSize: 14 }}>No finished models yet. Make one with Text, Image or Character first.</Text></Card>
                )}
                {source && source.provider !== provider && (
                  <Text style={{ color: C.mute, fontFamily: F.regular, fontSize: 12.5, marginTop: 10 }}>
                    This model was made with {PROVIDER_NAME[source.provider]}. Forma will send its file to {PROVIDER_NAME[provider]}; that works while the download link is still live.
                  </Text>
                )}
              </View>
            )}

            {mode === 'texture' && (
              <View style={{ gap: 12 }}>
                <Field label="New look" value={texturePrompt} onChangeText={setTexturePrompt} placeholder="Rusty bronze with green patina" multiline style={{ minHeight: 90 }} editable={!styleImage} />
                <Text style={{ color: C.mute, fontFamily: F.medium, fontSize: 12, textAlign: 'center' }}>or use a style picture</Text>
                <ImageSlot value={styleImage} onChange={setStyleImage} height={150} icon="droplet" hint="Style reference (replaces the text)" />
                <Card style={{ paddingVertical: 4 }}><ToggleRow title="PBR materials" sub="Metal, roughness and normal maps" value={pbr} onChange={setPbr} /></Card>
              </View>
            )}

            {isCloud(provider) && (mode === 'rig' || (mode === 'character' && autoRig)) && (
              <Card style={{ gap: 12 }}>
                <Text style={{ color: C.text, fontFamily: F.semi, fontSize: 15 }}>Skeleton</Text>
                <Segmented<RigType> value={rigType} onChange={setRigType} options={[{ value: 'biped', label: 'Humanoid' }, { value: 'quadruped', label: 'Four legs' }]} />
                {provider === 'meshy' && <Field label="Height in meters (optional)" value={height} onChangeText={setHeight} placeholder="1.8" keyboardType="decimal-pad" />}
                <Text style={{ color: C.mute, fontFamily: F.regular, fontSize: 12.5 }}>Works best on a character standing upright with clear arms and legs.</Text>
              </Card>
            )}

            {/* Generation options */}
            {isGen && (isOpen(provider) || provider === 'forma') && supports(provider, mode) && (
              <Card style={{ paddingVertical: 10 }}>
                <Text style={{ color: C.text, fontFamily: F.semi, fontSize: 15, marginBottom: 10 }}>Quality</Text>
                <Segmented<Quality> value={quality} onChange={setQuality} options={[{ value: 'best', label: 'Best detail' }, { value: 'fast', label: 'Fast draft' }]} />
                {provider === 'forma' && <ToggleRow title="Paint textures" sub="Adds color to the shape. Takes a little longer." value={texture} onChange={setTexture} />}
              </Card>
            )}

            {isGen && isCloud(provider) && (
              <Card style={{ paddingVertical: 8 }}>
                <View style={{ paddingVertical: 10 }}>
                  <Text style={{ color: C.text, fontFamily: F.semi, fontSize: 15, marginBottom: 10 }}>Quality</Text>
                  <Segmented<Quality> value={quality} onChange={setQuality} options={[{ value: 'best', label: 'Best detail' }, { value: 'fast', label: 'Fast draft' }]} />
                </View>
                {mode === 'character' && <ToggleRow title="Auto-rig when finished" sub="Adds a skeleton right after the model is built" value={autoRig} onChange={setAutoRig} />}
                <ToggleRow title="Textures" sub="Paint color onto the model" value={texture} onChange={setTexture} />
                <ToggleRow title="PBR materials" sub="Metal, roughness and normal maps" value={pbr && texture} onChange={setPbr} disabled={!texture} />
                {provider === 'tripo' && <ToggleRow title="Smart low-poly" sub="Clean, light topology for games" value={lowPoly} onChange={setLowPoly} />}
                {provider === 'meshy' && texture && mode !== 'character' && (
                  <View style={{ paddingVertical: 10 }}>
                    <Field label="Texture prompt (optional)" value={texturePrompt} onChangeText={setTexturePrompt} placeholder="Hand-painted, warm colors" />
                  </View>
                )}
              </Card>
            )}

            <Field label="Name (optional)" value={name} onChangeText={setName} placeholder={mode === 'character' ? 'Character' : 'My model'} maxLength={40} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Sticky generate bar */}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
        <LinearGradient colors={['rgba(12,12,16,0)', C.bg]} style={{ height: 30 }} />
        <View style={{ backgroundColor: C.bg, paddingHorizontal: 20, paddingBottom: Math.max(insets.bottom, 14) + 4 }}>
          <GlowButton label={mode === 'rig' ? 'Rig model' : mode === 'texture' ? 'Retexture' : 'Generate'} sub={`${PROVIDER_NAME[provider]} · ${est}`} icon="zap" onPress={go} busy={busy} />
        </View>
      </View>
    </View>
  );
}
