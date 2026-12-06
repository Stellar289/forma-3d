import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Image, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F, R } from '../theme';
import { BackWord, Glow } from '../components/Art';
import ModelViewer, { ViewerHandle } from '../components/ModelViewer';
import ImageSlot from '../components/ImageSlot';
import { Card, Field, GhostButton, GlowButton, IconBtn, ProgressRing, ProviderBadge, Pulse, Segmented, Sheet, Tag, ToggleRow, tap } from '../components/ui';
import { bestThumb, familyOf, sourceOf, useStore } from '../lib/store';
import { estimate } from '../lib/api';
import { animationLibrary, MESHY_CATEGORIES } from '../lib/meshy';
import { TRIPO_ANIMATIONS } from '../lib/tripo';
import { saveToFolder, shareModel } from '../lib/files';
import { asCloud, CloudProvider, isOpen, PROVIDER_NAME } from '../lib/keys';
import { AnimationChoice, Job, KIND_LABEL, PreparedImage, RigType } from '../lib/types';

const STAGES = ['Reading your input', 'Blocking out the shape', 'Sculpting details', 'Building topology', 'Painting textures', 'Finishing up'];

function versionLabel(j: Job) {
  if (j.kind === 'animate') return j.note || 'Animation';
  if (j.kind === 'rig') return 'Rigged';
  if (j.kind === 'texture') return 'Retextured';
  return 'Original';
}

export default function ModelScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { jobs, connected, start, update, removeFamily, removeJob, settings } = useStore();
  const rootId: string = route.params?.rootId;
  const family = useMemo(() => familyOf(jobs, rootId), [jobs, rootId]);
  const [selId, setSelId] = useState<string | undefined>(route.params?.jobId);
  const sel = family.find((j) => j.id === selId) || [...family].reverse().find((j) => j.status === 'success') || family[family.length - 1];
  const root = family[0];

  const [extra, setExtra] = useState<string | null>(null); // a clip url that came with a Meshy rig
  const [anims, setAnims] = useState<string[]>([]);
  const [anim, setAnim] = useState<string | null>(null);
  const [playing, setPlaying] = useState(true);
  const [rotate, setRotate] = useState(true);
  const viewer = useRef<ViewerHandle | null>(null);
  const [sheet, setSheet] = useState<null | 'texture' | 'rig' | 'animate' | 'export'>(null);

  // Follow a freshly started job.
  useEffect(() => { if (route.params?.jobId) setSelId(route.params.jobId); }, [route.params?.jobId]);
  useEffect(() => { setExtra(null); setAnims([]); setAnim(null); setPlaying(true); }, [sel?.id]);
  // Mark finished versions as seen.
  useEffect(() => { family.filter((j) => j.seen === false).forEach((j) => update(j.id, { seen: true })); }, [family.length, sel?.status]);

  if (!sel) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: C.sub, fontFamily: F.medium }}>This model was deleted.</Text>
        <GhostButton label="Back" onPress={() => nav.goBack()} style={{ marginTop: 16 }} />
      </View>
    );
  }

  const building = sel.status === 'queued' || sel.status === 'running';
  const viewerH = Math.round(height * 0.52);
  const word = (sel.name.split(/\s+/)[0] || 'model').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 9) + '.';
  const stage = STAGES[Math.min(STAGES.length - 1, Math.floor((sel.progress / 100) * STAGES.length))];
  const rigJob = sel.kind === 'rig' ? sel : sel.kind === 'animate' ? family.find((j) => j.id === sel.parentId) : undefined;
  const canUse = sel.status === 'success' && !!(sel.outputs?.glb || sel.outputs?.fbx);

  const del = () => {
    const isRoot = sel.id === root.id;
    Alert.alert(isRoot ? 'Delete this model?' : 'Delete this version?', isRoot ? 'All versions and saved files on this phone are removed. Your provider account is not touched.' : 'Only this version is removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        if (isRoot) { await removeFamily(root.id); nav.goBack(); } else { await removeJob(sel.id); setSelId(root.id); }
      } },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {/* Stage */}
      <View style={{ height: viewerH + insets.top }}>
        <LinearGradient colors={['#262630', '#15151B', C.bg]} style={{ position: 'absolute', width: '100%', height: '100%' }} />
        <Glow color={C.accent} size={width * 1.1} opacity={0.28} style={{ top: insets.top + viewerH * 0.08, left: -width * 0.05 }} />
        <BackWord word={word} size={width * 0.32} color="rgba(255,255,255,0.08)" style={{ top: insets.top + viewerH * 0.3, left: 8, right: 8, textAlign: 'center' }} />

        {canUse && !building && (
          <View style={{ position: 'absolute', top: insets.top + 56, left: 0, right: 0, bottom: 0 }}>
            <ModelViewer
              key={sel.id + (extra || '')}
              local={extra ? undefined : sel.local?.glb}
              remote={extra || sel.outputs?.glb}
              animation={anim}
              autoRotate={rotate}
              onAnimations={(a) => { setAnims(a); if (a.length && !anim) setAnim(a[0]); }}
              handleRef={viewer}
            />
          </View>
        )}
        {canUse && !sel.outputs?.glb && sel.outputs?.fbx && (
          <View style={{ position: 'absolute', top: insets.top + 80, left: 30, right: 30, bottom: 40, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: C.sub, fontFamily: F.medium, textAlign: 'center' }}>This version came back as FBX, which the preview can't show. Export it to open in Blender or a game engine.</Text>
          </View>
        )}

        {building && (
          <View style={{ position: 'absolute', top: insets.top + 56, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
            {bestThumb(sel) && <Image source={{ uri: bestThumb(sel) }} blurRadius={18} style={{ position: 'absolute', width: 220, height: 220, borderRadius: 110, opacity: 0.35 }} />}
            <ProgressRing value={sel.progress} size={150} label={sel.status === 'queued' ? 'In queue' : 'Building'} />
            <Pulse><Text style={{ color: C.text, fontFamily: F.semi, fontSize: 15, marginTop: 22 }}>{sel.stage || (sel.status === 'queued' ? `Waiting for ${PROVIDER_NAME[sel.provider]}` : stage)}</Text></Pulse>
            <Text style={{ color: C.mute, fontFamily: F.regular, fontSize: 12.5, marginTop: 6, textAlign: 'center', paddingHorizontal: 40 }}>{isOpen(sel.provider) ? 'Free engines run while Forma is open. You can leave this screen, but keep the app running.' : 'You can leave this screen. Forma keeps checking while the app is open.'}</Text>
          </View>
        )}

        {sel.status === 'failed' && (
          <View style={{ position: 'absolute', top: insets.top + 56, left: 24, right: 24, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 64, height: 64, borderRadius: 22, backgroundColor: 'rgba(255,84,112,0.14)', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
              <Feather name="alert-triangle" size={26} color={C.danger} />
            </View>
            <Text style={{ color: C.text, fontFamily: F.semi, fontSize: 16, marginBottom: 6 }}>This one didn't make it</Text>
            <Text style={{ color: C.sub, fontFamily: F.regular, fontSize: 13.5, textAlign: 'center' }}>{sel.error || 'The provider stopped the task.'}</Text>
          </View>
        )}

        {/* Top bar */}
        <View style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16, flexDirection: 'row', alignItems: 'center' }}>
          <IconBtn icon="arrow-left" onPress={() => nav.goBack()} />
          <View style={{ flex: 1 }} />
          {canUse && <IconBtn icon="refresh-cw" onPress={() => viewer.current?.reset()} style={{ marginRight: 8 }} />}
          {canUse && <IconBtn icon={rotate ? 'pause-circle' : 'rotate-cw'} onPress={() => setRotate((r) => !r)} style={{ marginRight: 8 }} />}
          {canUse && <IconBtn icon="share" onPress={() => setSheet('export')} />}
        </View>

        {/* Animation strip */}
        {canUse && anims.length > 0 && (
          <View style={{ position: 'absolute', bottom: 8, left: 0, right: 0 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 6, alignItems: 'center' }}>
              <Pressable onPress={() => { tap(); setPlaying((p) => { viewer.current?.play(!p); return !p; }); }} style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' }}>
                <Feather name={playing ? 'pause' : 'play'} size={15} color="#fff" />
              </Pressable>
              {anims.length > 1 && anims.map((a) => <Tag key={a} label={a.length > 18 ? a.slice(0, 18) + '…' : a} active={a === anim} onPress={() => setAnim(a)} />)}
            </ScrollView>
          </View>
        )}
      </View>

      {/* Info + actions */}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 14, paddingBottom: insets.bottom + 40 }} showsVerticalScrollIndicator={false}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <ProviderBadge provider={sel.provider} />
          <Text style={{ color: C.mute, fontFamily: F.medium, fontSize: 12.5 }}>{KIND_LABEL[sel.kind]} · {new Date(sel.createdAt).toLocaleDateString()}</Text>
        </View>
        <Text style={{ color: C.text, fontFamily: F.display, fontSize: 24, marginBottom: 4 }} numberOfLines={2}>{sel.name}</Text>
        {!!(root.prompt || sel.prompt) && <Text style={{ color: C.sub, fontFamily: F.regular, fontSize: 13.5, lineHeight: 19 }} numberOfLines={3}>“{sel.prompt || root.prompt}”</Text>}
        {!!sel.note && sel.note.startsWith('Auto-rig failed') && <Text style={{ color: C.danger, fontFamily: F.regular, fontSize: 12.5, marginTop: 6 }}>{sel.note}</Text>}

        {/* Versions */}
        {family.length > 1 && (
          <View style={{ marginTop: 18 }}>
            <Text style={{ color: C.sub, fontFamily: F.medium, fontSize: 12.5, letterSpacing: 0.6, marginBottom: 10 }}>VERSIONS</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {family.map((j) => {
                const on = j.id === sel.id;
                const b = j.status === 'queued' || j.status === 'running';
                return (
                  <Pressable key={j.id} onPress={() => { tap(); setSelId(j.id); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 5, paddingRight: 12, paddingVertical: 5, borderRadius: R.pill, backgroundColor: on ? C.card2 : C.card, borderWidth: 1, borderColor: on ? C.accent : C.line }}>
                    {bestThumb(j) ? <Image source={{ uri: bestThumb(j) }} style={{ width: 28, height: 28, borderRadius: 14 }} /> : <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: C.bg2 }} />}
                    <Text style={{ color: C.text, fontFamily: F.semi, fontSize: 12.5 }}>{versionLabel(j)}</Text>
                    {b && <ActivityIndicator size="small" color={C.accent} />}
                    {j.status === 'failed' && <Feather name="alert-triangle" size={12} color={C.danger} />}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* Clips that come with a Meshy rig */}
        {!!sel.outputs?.extras?.length && (
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 14, flexWrap: 'wrap' }}>
            <Tag label="T-pose" active={!extra} onPress={() => setExtra(null)} />
            {sel.outputs.extras.map((x) => <Tag key={x.label} label={x.label} active={extra === x.glb} onPress={() => setExtra(x.glb)} />)}
          </View>
        )}

        {/* Actions */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 20 }}>
          <Action icon="droplet" title="Retexture" sub="New look" disabled={!canUse || sel.kind === 'rig' || sel.kind === 'animate'} onPress={() => setSheet('texture')} />
          <Action icon="git-merge" title="Rig" sub="Add skeleton" disabled={!canUse || sel.kind === 'rig' || sel.kind === 'animate'} onPress={() => setSheet('rig')} />
          <Action icon="film" title="Animate" sub={rigJob ? 'Pick a move' : 'Rig it first'} disabled={!canUse || !rigJob} onPress={() => setSheet('animate')} />
          <Action icon="download" title="Export" sub="GLB · FBX · USDZ" disabled={!canUse} onPress={() => setSheet('export')} />
        </View>

        <GhostButton label={sel.id === root.id ? 'Delete model' : 'Delete this version'} icon="trash-2" danger onPress={del} style={{ marginTop: 22 }} />
      </ScrollView>

      <TextureSheet visible={sheet === 'texture'} onClose={() => setSheet(null)} job={sel} connected={connected} defaultProvider={asCloud(sel.provider, settings.defaultProvider)}
        onStart={async (provider, prompt, image, pbr) => {
          const j = await start(provider, { kind: 'texture', source: sourceOf(sel), prompt, image, pbr }, { name: sel.name, parent: sel, prompt: prompt || undefined });
          setSheet(null); setSelId(j.id);
        }} />
      <RigSheet visible={sheet === 'rig'} onClose={() => setSheet(null)} connected={connected} defaultProvider={asCloud(sel.provider, settings.defaultProvider)}
        onStart={async (provider, rigType, heightMeters) => {
          const j = await start(provider, { kind: 'rig', source: sourceOf(sel), rigType, heightMeters }, { name: sel.name, parent: sel, note: rigType === 'biped' ? 'Humanoid' : 'Four legs' });
          setSheet(null); setSelId(j.id);
        }} />
      {rigJob && (
        <AnimateSheet visible={sheet === 'animate'} onClose={() => setSheet(null)} rig={rigJob}
          onStart={async (action) => {
            const j = await start(rigJob.provider, { kind: 'animate', source: sourceOf(rigJob), action }, { name: sel.name, parent: rigJob, note: action.name });
            setSheet(null); setSelId(j.id);
          }} />
      )}
      <ExportSheet visible={sheet === 'export'} onClose={() => setSheet(null)} job={sel} extra={extra} />
    </View>
  );
}

function Action({ icon, title, sub, onPress, disabled }: { icon: keyof typeof Feather.glyphMap; title: string; sub: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable disabled={disabled} onPress={() => { tap(); onPress(); }} style={({ pressed }) => ({ width: '48.4%', opacity: disabled ? 0.4 : 1, backgroundColor: pressed ? C.card2 : C.card, borderRadius: R.lg, borderWidth: 1, borderColor: C.line, padding: 14 })}>
      <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: C.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
        <Feather name={icon} size={18} color={C.accent} />
      </View>
      <Text style={{ color: C.text, fontFamily: F.semi, fontSize: 15 }}>{title}</Text>
      <Text style={{ color: C.mute, fontFamily: F.regular, fontSize: 12, marginTop: 2 }}>{sub}</Text>
    </Pressable>
  );
}

function ProviderPick({ value, onChange, connected }: { value: CloudProvider; onChange: (p: CloudProvider) => void; connected: Record<string, boolean> }) {
  return (
    <Segmented<CloudProvider> value={value} onChange={onChange} options={[
      { value: 'meshy', label: 'Meshy', dot: C.meshy, sub: connected.meshy ? '' : 'no key' },
      { value: 'tripo', label: 'Tripo', dot: C.tripo, sub: connected.tripo ? '' : 'no key' },
    ]} />
  );
}

function useRun() {
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e: any) { Alert.alert('Could not start', String(e?.message || e)); } finally { setBusy(false); }
  };
  return { busy, run };
}

function TextureSheet({ visible, onClose, job, connected, defaultProvider, onStart }: {
  visible: boolean; onClose: () => void; job: Job; connected: Record<string, boolean>; defaultProvider: CloudProvider;
  onStart: (p: CloudProvider, prompt: string, image: PreparedImage | undefined, pbr: boolean) => Promise<void>;
}) {
  const [provider, setProvider] = useState<CloudProvider>(defaultProvider);
  const [prompt, setPrompt] = useState('');
  const [image, setImage] = useState<PreparedImage | undefined>();
  const [pbr, setPbr] = useState(true);
  const { busy, run } = useRun();
  useEffect(() => { if (visible) setProvider(defaultProvider); }, [visible]);
  return (
    <Sheet visible={visible} onClose={onClose} title="Retexture">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14 }}>
        <ProviderPick value={provider} onChange={setProvider} connected={connected} />
        <Field value={prompt} onChangeText={setPrompt} editable={!image} placeholder="Describe the new look: obsidian with glowing lava cracks" multiline style={{ minHeight: 84 }} />
        <ImageSlot value={image} onChange={setImage} height={120} icon="droplet" hint="Or a style picture" />
        <Card style={{ paddingVertical: 2 }}><ToggleRow title="PBR materials" value={pbr} onChange={setPbr} /></Card>
        <GlowButton label="Retexture" icon="zap" sub={`${PROVIDER_NAME[provider]} · ${estimate(provider, 'texture', 'best', true)}`} busy={busy}
          onPress={() => {
            if (!connected[provider]) return Alert.alert('No key', `Add your ${PROVIDER_NAME[provider]} key first.`);
            if (!image && prompt.trim().length < 3) return Alert.alert('Almost there', 'Describe the look or add a style picture.');
            run(() => onStart(provider, prompt.trim(), image, pbr));
          }} />
      </ScrollView>
    </Sheet>
  );
}

function RigSheet({ visible, onClose, connected, defaultProvider, onStart }: {
  visible: boolean; onClose: () => void; connected: Record<string, boolean>; defaultProvider: CloudProvider;
  onStart: (p: CloudProvider, t: RigType, h?: number) => Promise<void>;
}) {
  const [provider, setProvider] = useState<CloudProvider>(defaultProvider);
  const [rigType, setRigType] = useState<RigType>('biped');
  const [h, setH] = useState('');
  const { busy, run } = useRun();
  useEffect(() => { if (visible) setProvider(defaultProvider); }, [visible]);
  return (
    <Sheet visible={visible} onClose={onClose} title="Auto-rig">
      <View style={{ gap: 14 }}>
        <ProviderPick value={provider} onChange={setProvider} connected={connected} />
        <Segmented<RigType> value={rigType} onChange={setRigType} options={[{ value: 'biped', label: 'Humanoid' }, { value: 'quadruped', label: 'Four legs' }]} />
        {provider === 'meshy' && <Field label="Height in meters (optional)" value={h} onChangeText={setH} keyboardType="decimal-pad" placeholder="1.8" />}
        <Text style={{ color: C.mute, fontFamily: F.regular, fontSize: 12.5 }}>Rigging works on characters standing upright, ideally in a T or A pose. Animations are added after this.</Text>
        <GlowButton label="Rig model" icon="git-merge" sub={`${PROVIDER_NAME[provider]} · ${estimate(provider, 'rig', 'best', false)}`} busy={busy}
          onPress={() => {
            if (!connected[provider]) return Alert.alert('No key', `Add your ${PROVIDER_NAME[provider]} key first.`);
            const n = parseFloat(h.replace(',', '.'));
            run(() => onStart(provider, rigType, Number.isFinite(n) && n > 0 ? n : undefined));
          }} />
      </View>
    </Sheet>
  );
}

function AnimateSheet({ visible, onClose, rig, onStart }: { visible: boolean; onClose: () => void; rig: Job; onStart: (a: AnimationChoice) => Promise<void> }) {
  const quad = (rig.note || '').startsWith('Four');
  const [list, setList] = useState<AnimationChoice[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string>('WalkAndRun');
  const [picked, setPicked] = useState<AnimationChoice | null>(null);
  const { busy, run } = useRun();

  useEffect(() => {
    if (!visible) return;
    if (rig.provider === 'tripo') { setList(TRIPO_ANIMATIONS[quad ? 'quadruped' : 'biped']); return; }
    let alive = true;
    setLoading(true); setErr(null);
    const t = setTimeout(async () => {
      try {
        const rows = await animationLibrary(q.trim() ? { search: q.trim() } : { category: cat });
        if (!alive) return;
        setList(rows.filter((r) => !r.rigType || (quad ? r.rigType === 'quadruped' : r.rigType !== 'quadruped')).slice(0, 80));
      } catch (e: any) { if (alive) setErr(String(e?.message || e)); }
      finally { if (alive) setLoading(false); }
    }, q ? 400 : 0);
    return () => { alive = false; clearTimeout(t); };
  }, [visible, q, cat, rig.provider, quad]);

  return (
    <Sheet visible={visible} onClose={onClose} title="Animate">
      {rig.provider === 'meshy' && (
        <View style={{ gap: 10, marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderRadius: R.pill, paddingHorizontal: 14, borderWidth: 1, borderColor: C.line }}>
            <Feather name="search" size={16} color={C.mute} />
            <TextInput value={q} onChangeText={setQ} placeholder="Search moves: wave, dance, punch" placeholderTextColor={C.mute} selectionColor={C.accent} style={{ flex: 1, color: C.text, fontFamily: F.regular, fontSize: 15, paddingVertical: 11, marginLeft: 8 }} />
          </View>
          {!q && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {MESHY_CATEGORIES.map((c) => <Tag key={c} label={c.replace(/([a-z])([A-Z])/g, '$1 $2')} active={c === cat} onPress={() => setCat(c)} />)}
            </ScrollView>
          )}
        </View>
      )}
      {loading ? <ActivityIndicator color={C.accent} style={{ marginVertical: 30 }} /> : err ? (
        <Text style={{ color: C.danger, fontFamily: F.regular, marginVertical: 20 }}>{err}</Text>
      ) : (
        <FlatList
          data={list}
          keyExtractor={(a) => a.id}
          numColumns={2}
          style={{ maxHeight: 330 }}
          columnWrapperStyle={{ gap: 8 }}
          contentContainerStyle={{ gap: 8 }}
          ListEmptyComponent={<Text style={{ color: C.sub, fontFamily: F.regular, marginVertical: 20 }}>No moves found.</Text>}
          renderItem={({ item }) => {
            const on = picked?.id === item.id;
            return (
              <Pressable onPress={() => { tap(); setPicked(item); }} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: R.md, backgroundColor: on ? C.accentSoft : C.card, borderWidth: 1, borderColor: on ? C.accent : C.line }}>
                <Feather name="film" size={14} color={on ? C.accent : C.mute} />
                <Text numberOfLines={1} style={{ flex: 1, color: C.text, fontFamily: F.medium, fontSize: 13.5 }}>{item.name}</Text>
              </Pressable>
            );
          }}
        />
      )}
      <GlowButton style={{ marginTop: 16 }} label={picked ? `Animate: ${picked.name}`.slice(0, 26) : 'Pick a move'} icon="film" disabled={!picked} busy={busy}
        sub={`${PROVIDER_NAME[rig.provider]} · ${estimate(rig.provider, 'animate', 'best', false)}`}
        onPress={() => picked && run(() => onStart(picked))} />
    </Sheet>
  );
}

function ExportSheet({ visible, onClose, job, extra }: { visible: boolean; onClose: () => void; job: Job; extra: string | null }) {
  const [working, setWorking] = useState<string | null>(null);
  const files: { ext: string; label: string; src?: string; note: string }[] = [
    { ext: 'glb', label: 'GLB', src: extra || job.local?.glb || job.outputs?.glb, note: 'Web, Unity, Godot, three.js, AR' },
    { ext: 'fbx', label: 'FBX', src: extra ? undefined : job.outputs?.fbx, note: 'Blender, Unreal, Maya, Mixamo' },
    { ext: 'usdz', label: 'USDZ', src: extra ? undefined : job.outputs?.usdz, note: 'Apple AR Quick Look' },
    { ext: 'obj', label: 'OBJ', src: extra ? undefined : job.outputs?.obj, note: 'Universal mesh, 3D printing' },
  ];
  const go = async (f: typeof files[number], how: 'share' | 'save') => {
    if (!f.src) return;
    setWorking(f.ext + how);
    try {
      const name = job.name + (extra ? '_clip' : '');
      if (how === 'share') await shareModel(f.src, name, f.ext);
      else { const ok = await saveToFolder(f.src, name, f.ext); if (ok) Alert.alert('Saved', `${f.label} saved to the folder you picked.`); }
    } catch (e: any) {
      Alert.alert('Export failed', String(e?.message || e));
    } finally { setWorking(null); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Export">
      <View style={{ gap: 10 }}>
        {files.map((f) => (
          <View key={f.ext} style={{ flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: R.md, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, opacity: f.src ? 1 : 0.4 }}>
            <View style={{ width: 52, height: 36, borderRadius: 10, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
              <Text style={{ color: C.accent, fontFamily: F.display, fontSize: 11 }}>{f.label}</Text>
            </View>
            <Text style={{ flex: 1, color: C.sub, fontFamily: F.regular, fontSize: 12.5 }}>{f.src ? f.note : 'Not provided for this version'}</Text>
            {f.src && (
              <>
                <Pressable onPress={() => go(f, 'save')} hitSlop={6} style={{ padding: 8 }}>
                  {working === f.ext + 'save' ? <ActivityIndicator color={C.accent} /> : <Feather name="download" size={19} color={C.text} />}
                </Pressable>
                <Pressable onPress={() => go(f, 'share')} hitSlop={6} style={{ padding: 8 }}>
                  {working === f.ext + 'share' ? <ActivityIndicator color={C.accent} /> : <Feather name="share-2" size={19} color={C.text} />}
                </Pressable>
              </>
            )}
          </View>
        ))}
        <Text style={{ color: C.mute, fontFamily: F.regular, fontSize: 12 }}>Download saves into a folder you pick. Share sends it to any app. Provider links expire after a few days; GLB files are kept on this phone.</Text>
      </View>
    </Sheet>
  );
}
