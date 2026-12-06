import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F, R } from '../theme';
import { BackWord, Glow } from '../components/Art';
import { Card, Field, GhostButton, Segmented, ToggleRow, tap } from '../components/ui';
import { CloudProvider, getForma, getHfToken, getKey, mask, setForma, MESHY_TEST_KEY, OPEN_PROVIDERS, OpenProvider, PROVIDER_NAME, setHfToken, setKey } from '../lib/keys';
import { connect, findDep } from '../lib/gradio';
import { ENGINES, OPEN_SPACE_DEFAULTS } from '../lib/opensource';
import { getBalance } from '../lib/api';
import { check as checkForma } from '../lib/forma';
import { useStore } from '../lib/store';

const INFO: Record<CloudProvider, { name: string; color: string; url: string; where: string; hint: string }> = {
  meshy: {
    name: 'Meshy', color: C.meshy, url: 'https://www.meshy.ai/settings/api',
    where: 'meshy.ai → Settings → API keys',
    hint: 'Uses the credits on your Meshy account. API access needs a paid Meshy plan.',
  },
  tripo: {
    name: 'Tripo', color: C.tripo, url: 'https://developers.tripo3d.ai/en/keys',
    where: 'developers.tripo3d.ai → API keys',
    hint: 'Uses your Tripo API platform credits, which are separate from Tripo Studio subscription credits.',
  },
};

function KeyCard({ p, onChanged }: { p: CloudProvider; onChanged: () => void }) {
  const info = INFO[p];
  const [saved, setSaved] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(false);
  const [checking, setChecking] = useState(false);
  const [bal, setBal] = useState<number | null | undefined>(undefined);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    const k = await getKey(p);
    setSaved(k);
    if (k) {
      try { setBal(await getBalance(p)); setErr(null); } catch (e: any) { setBal(undefined); setErr(String(e?.message || e)); }
    } else { setBal(undefined); setErr(null); }
  }, [p]);
  useEffect(() => { load(); }, [load]);

  const save = async (value: string) => {
    const v = value.trim();
    if (!v) return;
    if (p === 'meshy' && v !== MESHY_TEST_KEY && !v.startsWith('msy_')) { setErr('Meshy keys start with msy_. Did you paste your Tripo key here?'); return; }
    if (p === 'tripo' && v.startsWith('msy_')) { setErr('That is a Meshy key (starts with msy_). Paste your Tripo key here.'); return; }
    setChecking(true);
    setErr(null);
    const before = saved;
    try {
      await setKey(p, v);
      let b: number | null = null;
      try { b = await getBalance(p); } catch (e) { if (v !== MESHY_TEST_KEY) throw e; }
      setBal(b);
      setSaved(v);
      setEditing(false);
      setDraft('');
      onChanged();
    } catch (e: any) {
      await setKey(p, before);
      setErr(String(e?.message || e));
    } finally {
      setChecking(false);
    }
  };

  const remove = () => Alert.alert(`Remove ${info.name} key?`, 'Models you already made stay in your library.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: async () => { await setKey(p, null); setSaved(null); setBal(undefined); onChanged(); } },
  ]);

  return (
    <View style={{ borderRadius: R.xl, overflow: 'hidden', borderWidth: 1, borderColor: C.line2 }}>
      <LinearGradient colors={['#20202A', '#15151B']} style={{ padding: 18 }}>
        <Glow color={info.color} size={260} opacity={0.18} style={{ top: -120, right: -100 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14 }}>
          <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: info.color, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
            <Text style={{ color: '#0C0C10', fontFamily: F.displayHeavy, fontSize: 17 }}>{info.name[0]}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.text, fontFamily: F.display, fontSize: 17 }}>{info.name}</Text>
            <Text style={{ color: saved ? C.green : C.mute, fontFamily: F.medium, fontSize: 12.5, marginTop: 2 }}>
              {saved ? (saved === MESHY_TEST_KEY ? 'Test mode, free sample results' : 'Connected') : 'Not connected'}
            </Text>
          </View>
          {saved && (
            <View style={{ alignItems: 'flex-end' }}>
              {bal === undefined && !err ? <ActivityIndicator color={info.color} /> : (
                <>
                  <Text style={{ color: C.text, fontFamily: F.display, fontSize: 18 }}>{bal == null ? '·' : Math.round(bal).toLocaleString()}</Text>
                  <Text style={{ color: C.mute, fontFamily: F.medium, fontSize: 11 }}>credits</Text>
                </>
              )}
            </View>
          )}
        </View>

        {saved && !editing ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.3)', borderRadius: R.md, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 12 }}>
            <Feather name="lock" size={14} color={C.mute} />
            <Text style={{ flex: 1, color: C.sub, fontFamily: F.medium, fontSize: 13.5, marginLeft: 8 }}>{mask(saved)}</Text>
            <Pressable onPress={() => { tap(); setEditing(true); }} hitSlop={8}><Text style={{ color: C.accent, fontFamily: F.semi, fontSize: 13 }}>Change</Text></Pressable>
          </View>
        ) : (
          <View style={{ gap: 10, marginBottom: 12 }}>
            <Field value={draft} onChangeText={setDraft} placeholder={p === 'meshy' ? 'msy_…' : 'tsk_…'} autoCapitalize="none" autoCorrect={false} secureTextEntry />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable onPress={() => save(draft)} disabled={checking || !draft.trim()} style={{ flex: 1, borderRadius: R.pill, backgroundColor: C.accent, paddingVertical: 12, alignItems: 'center', opacity: draft.trim() ? 1 : 0.5 }}>
                {checking ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontFamily: F.semi, fontSize: 14 }}>Check & save</Text>}
              </Pressable>
              {editing && <GhostButton label="Cancel" onPress={() => { setEditing(false); setDraft(''); setErr(null); }} />}
            </View>
            {p === 'meshy' && !saved && (
              <Pressable onPress={() => save(MESHY_TEST_KEY)} hitSlop={6}>
                <Text style={{ color: C.sub, fontFamily: F.medium, fontSize: 12.5 }}>No key yet? <Text style={{ color: C.meshy }}>Try Meshy test mode</Text> (free sample models)</Text>
              </Pressable>
            )}
          </View>
        )}
        {err && <Text style={{ color: C.danger, fontFamily: F.regular, fontSize: 12.5, marginBottom: 10 }}>{err}</Text>}
        {saved && bal === 0 && <Text style={{ color: C.accent, fontFamily: F.regular, fontSize: 12.5, marginBottom: 10, lineHeight: 18 }}>This key works, but its API balance is 0, so jobs will be refused. {p === 'tripo' ? 'Tripo API credits are separate from the credits in the Tripo Studio website; top them up on the Tripo developer platform.' : 'Top up credits on your Meshy account.'}</Text>}

        <Text style={{ color: C.mute, fontFamily: F.regular, fontSize: 12.5, lineHeight: 18 }}>{info.hint}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12 }}>
          <Pressable onPress={() => Linking.openURL(info.url)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
            <Feather name="external-link" size={13} color={C.text} />
            <Text style={{ color: C.text, fontFamily: F.medium, fontSize: 12.5 }}>Get a key: {info.where}</Text>
          </Pressable>
          {saved && <Pressable onPress={remove} hitSlop={8}><Feather name="trash-2" size={16} color={C.mute} /></Pressable>}
        </View>
      </LinearGradient>
    </View>
  );
}

function FreeEngines() {
  const { settings, setSettings } = useStore();
  const [token, setToken] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(false);
  const [testing, setTesting] = useState<OpenProvider | null>(null);
  const [report, setReport] = useState<Partial<Record<OpenProvider, { ok: boolean; text: string }>>>({});
  useEffect(() => { getHfToken().then(setToken); }, []);

  const saveToken = async (v: string | null) => {
    await setHfToken(v);
    setToken(v && v.trim() ? v.trim() : null);
    setDraft('');
    setEditing(false);
  };

  const test = async (p: OpenProvider) => {
    setTesting(p);
    try {
      const space = await connect(settings.spaces[p], token);
      const missing = ENGINES[p].steps.filter((s) => !s.optional && !findDep(space, s.names)).map((s) => s.names[0]);
      setReport((r) => ({ ...r, [p]: missing.length ? { ok: false, text: 'Reachable, but this version is missing: ' + missing.join(', ') } : { ok: true, text: 'Ready to use' } }));
    } catch (e: any) {
      setReport((r) => ({ ...r, [p]: { ok: false, text: String(e?.message || e) } }));
    } finally {
      setTesting(null);
    }
  };

  return (
    <View style={{ borderRadius: R.xl, overflow: 'hidden', borderWidth: 1, borderColor: C.line2 }}>
      <LinearGradient colors={['#1B2620', '#14161A']} style={{ padding: 18 }}>
        <Glow color={C.green} size={260} opacity={0.16} style={{ top: -120, right: -100 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
          <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
            <Feather name="cpu" size={19} color="#0C0C10" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.text, fontFamily: F.display, fontSize: 17 }}>Free engines</Text>
            <Text style={{ color: C.green, fontFamily: F.medium, fontSize: 12.5, marginTop: 2 }}>TRELLIS · Stable Fast 3D · TripoSR</Text>
          </View>
        </View>
        <Text style={{ color: C.mute, fontFamily: F.regular, fontSize: 12.5, lineHeight: 18, marginBottom: 14 }}>
          Open-source models that run on public Hugging Face Spaces. No account or credits needed, but they share free GPUs, so they can queue and daily limits apply. A free Hugging Face token raises your limit.
        </Text>

        <Text style={{ color: C.sub, fontFamily: F.medium, fontSize: 12, letterSpacing: 0.6, marginBottom: 8 }}>HUGGING FACE TOKEN (OPTIONAL)</Text>
        {token && !editing ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.3)', borderRadius: R.md, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 6 }}>
            <Feather name="lock" size={14} color={C.mute} />
            <Text style={{ flex: 1, color: C.sub, fontFamily: F.medium, fontSize: 13.5, marginLeft: 8 }}>{mask(token)}</Text>
            <Pressable onPress={() => setEditing(true)} hitSlop={8}><Text style={{ color: C.accent, fontFamily: F.semi, fontSize: 13, marginRight: 14 }}>Change</Text></Pressable>
            <Pressable onPress={() => saveToken(null)} hitSlop={8}><Feather name="trash-2" size={16} color={C.mute} /></Pressable>
          </View>
        ) : (
          <View style={{ gap: 8, marginBottom: 6 }}>
            <Field value={draft} onChangeText={setDraft} placeholder="hf_…" autoCapitalize="none" autoCorrect={false} secureTextEntry />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable onPress={() => saveToken(draft)} disabled={!draft.trim()} style={{ flex: 1, borderRadius: R.pill, backgroundColor: C.accent, paddingVertical: 12, alignItems: 'center', opacity: draft.trim() ? 1 : 0.5 }}>
                <Text style={{ color: '#fff', fontFamily: F.semi, fontSize: 14 }}>Save token</Text>
              </Pressable>
              {editing && <GhostButton label="Cancel" onPress={() => { setEditing(false); setDraft(''); }} />}
            </View>
          </View>
        )}
        <Pressable onPress={() => Linking.openURL('https://huggingface.co/settings/tokens')} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 18 }}>
          <Feather name="external-link" size={13} color={C.text} />
          <Text style={{ color: C.text, fontFamily: F.medium, fontSize: 12.5 }}>Get a free token: huggingface.co → Settings → Access Tokens (Read)</Text>
        </Pressable>

        {OPEN_PROVIDERS.map((p) => {
          const r = report[p];
          const changed = settings.spaces[p] !== OPEN_SPACE_DEFAULTS[p];
          return (
            <View key={p} style={{ marginBottom: 14 }}>
              <Text style={{ color: C.sub, fontFamily: F.medium, fontSize: 12, letterSpacing: 0.6, marginBottom: 8 }}>{PROVIDER_NAME[p].toUpperCase()} SPACE</Text>
              <Field value={settings.spaces[p]} onChangeText={(v) => setSettings({ spaces: { ...settings.spaces, [p]: v.trim() } })} autoCapitalize="none" autoCorrect={false} />
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 14 }}>
                <Pressable onPress={() => test(p)} disabled={testing === p} hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  {testing === p ? <ActivityIndicator size="small" color={C.green} /> : <Feather name="activity" size={13} color={C.green} />}
                  <Text style={{ color: C.green, fontFamily: F.semi, fontSize: 12.5 }}>Test</Text>
                </Pressable>
                {changed && (
                  <Pressable onPress={() => setSettings({ spaces: { ...settings.spaces, [p]: OPEN_SPACE_DEFAULTS[p] } })} hitSlop={6}>
                    <Text style={{ color: C.sub, fontFamily: F.medium, fontSize: 12.5 }}>Reset to default</Text>
                  </Pressable>
                )}
                {r && <Text style={{ flex: 1, color: r.ok ? C.green : C.danger, fontFamily: F.regular, fontSize: 12 }}>{r.text}</Text>}
              </View>
            </View>
          );
        })}
        <Text style={{ color: C.mute, fontFamily: F.regular, fontSize: 12, lineHeight: 17 }}>
          Space too busy or asleep? Duplicate the Space into your own Hugging Face account and paste its address here (for example yourname/TRELLIS) to get your own private queue.
        </Text>
      </LinearGradient>
    </View>
  );
}

function ForgeCard({ onChanged }: { onChanged: () => void }) {
  const [saved, setSaved] = useState<{ url: string; token: string } | null>(null);
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => { getForma().then(setSaved); }, []);

  const save = async () => {
    const u = url.trim().replace(/\/+$/, '');
    const t = token.trim();
    if (!/^https:\/\//i.test(u)) { setMsg({ ok: false, text: 'The address must start with https:// (it is printed when you run modal deploy).' }); return; }
    if (!t) { setMsg({ ok: false, text: 'Paste the token you set as FORMA_TOKEN on the server.' }); return; }
    setBusy(true); setMsg(null);
    try {
      await checkForma(u, t);
      await setForma(u, t);
      setSaved({ url: u, token: t });
      setEditing(false); setUrl(''); setToken('');
      setMsg({ ok: true, text: 'Connected. Forma Engine is ready.' });
      onChanged();
    } catch (e: any) {
      setMsg({ ok: false, text: String(e?.message || e) });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    await setForma(null, null);
    setSaved(null); setMsg(null); onChanged();
  };

  return (
    <View style={{ borderRadius: R.xl, overflow: 'hidden', borderWidth: 1, borderColor: C.line2 }}>
      <LinearGradient colors={['#2A1A12', '#14161A']} style={{ padding: 18 }}>
        <Glow color={C.accent} size={260} opacity={0.2} style={{ top: -120, right: -100 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
          <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
            <Feather name="server" size={19} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.text, fontFamily: F.display, fontSize: 17 }}>Forma Engine</Text>
            <Text style={{ color: saved ? C.green : C.sub, fontFamily: F.medium, fontSize: 12.5, marginTop: 2 }}>{saved ? 'Connected to your server' : 'Your own 3D generator on your own GPU'}</Text>
          </View>
        </View>
        <Text style={{ color: C.mute, fontFamily: F.regular, fontSize: 12.5, lineHeight: 18, marginBottom: 14 }}>
          Runs open-source Hunyuan3D on a GPU in your own Modal account, with Forma's picture clean-up, mesh cleanup and texture painting. Pay-per-second (about 5 cents a model), no subscription, nothing shared with Meshy or Tripo. Setup steps are in the repo: backend/README.md.
        </Text>
        {saved && !editing ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.3)', borderRadius: R.md, paddingHorizontal: 14, paddingVertical: 12 }}>
            <Feather name="link" size={14} color={C.mute} />
            <Text numberOfLines={1} style={{ flex: 1, color: C.sub, fontFamily: F.medium, fontSize: 13, marginLeft: 8 }}>{saved.url.replace(/^https:\/\//, '')}</Text>
            <Pressable onPress={() => setEditing(true)} hitSlop={8}><Text style={{ color: C.accent, fontFamily: F.semi, fontSize: 13, marginRight: 14 }}>Change</Text></Pressable>
            <Pressable onPress={remove} hitSlop={8}><Feather name="trash-2" size={16} color={C.mute} /></Pressable>
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            <Field label="Server address" value={url} onChangeText={setUrl} placeholder="https://yourname--forma-engine-api.modal.run" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
            <Field label="Token" value={token} onChangeText={setToken} placeholder="the FORMA_TOKEN you chose" autoCapitalize="none" autoCorrect={false} secureTextEntry />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable onPress={save} disabled={busy || !url.trim() || !token.trim()} style={{ flex: 1, borderRadius: R.pill, backgroundColor: C.accent, paddingVertical: 12, alignItems: 'center', opacity: !busy && url.trim() && token.trim() ? 1 : 0.5 }}>
                {busy ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontFamily: F.semi, fontSize: 14 }}>Test and save</Text>}
              </Pressable>
              {editing && <GhostButton label="Cancel" onPress={() => { setEditing(false); setUrl(''); setToken(''); setMsg(null); }} />}
            </View>
          </View>
        )}
        {msg && <Text style={{ color: msg.ok ? C.green : C.danger, fontFamily: F.regular, fontSize: 12.5, lineHeight: 18, marginTop: 10 }}>{msg.text}</Text>}
      </LinearGradient>
    </View>
  );
}

export default function Keys() {
  const insets = useSafeAreaInsets();
  const { settings, setSettings, refreshKeys, refreshBalances } = useStore();
  const changed = () => { refreshKeys(); refreshBalances(); };
  useFocusEffect(useCallback(() => { refreshKeys(); }, [refreshKeys]));
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: 150, paddingHorizontal: 20, gap: 16 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={{ height: 96, justifyContent: 'flex-end' }}>
          <BackWord word="keys." size={100} style={{ top: -6, left: -6, right: 0 }} />
          <Text style={{ color: C.text, fontFamily: F.displayHeavy, fontSize: 28 }}>Your keys</Text>
          <Text style={{ color: C.sub, fontFamily: F.regular, fontSize: 13.5, marginTop: 2 }}>Your own engine, your Meshy or Tripo account, or the free engines.</Text>
        </View>

        <Card style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
          <Feather name="shield" size={18} color={C.green} style={{ marginTop: 2 }} />
          <Text style={{ flex: 1, color: C.sub, fontFamily: F.regular, fontSize: 13, lineHeight: 19 }}>
            Keys and tokens are stored in your phone's secure storage and only sent to the service they belong to: Meshy, Tripo, or your own Forma Engine server. There's no Forma company server in the middle.
          </Text>
        </Card>

        <ForgeCard onChanged={changed} />
        <KeyCard p="meshy" onChanged={changed} />
        <KeyCard p="tripo" onChanged={changed} />
        <FreeEngines />

        <Card style={{ paddingVertical: 8 }}>
          <View style={{ paddingVertical: 10 }}>
            <Text style={{ color: C.text, fontFamily: F.semi, fontSize: 15, marginBottom: 10 }}>Default provider</Text>
            <Segmented<CloudProvider> value={settings.defaultProvider} onChange={(v) => setSettings({ defaultProvider: v })} options={[{ value: 'meshy', label: 'Meshy', dot: C.meshy }, { value: 'tripo', label: 'Tripo', dot: C.tripo }]} />
          </View>
          <ToggleRow title="Keep models on this phone" sub="Downloads each finished GLB so it outlives the provider's expiring links" value={settings.autoSave} onChange={(v) => setSettings({ autoSave: v })} />
        </Card>

        <Text style={{ color: C.mute, fontFamily: F.regular, fontSize: 12, textAlign: 'center' }}>Forma 0.1 · not affiliated with Meshy or Tripo</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
