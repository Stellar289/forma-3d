import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F, R } from '../theme';
import { BackWord, Glow } from '../components/Art';
import ModelCard from '../components/ModelCard';
import { GlowButton, Tag } from '../components/ui';
import { familyOf, latestDone, roots, useStore } from '../lib/store';
import { isOpen } from '../lib/keys';

type Filter = 'all' | 'building' | 'rigged' | 'meshy' | 'tripo' | 'free' | 'failed';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'building', label: 'Building' }, { id: 'rigged', label: 'Rigged' },
  { id: 'meshy', label: 'Meshy' }, { id: 'tripo', label: 'Tripo' }, { id: 'free', label: 'Free engines' }, { id: 'failed', label: 'Failed' },
];

export default function Library() {
  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { jobs } = useStore();
  const [filter, setFilter] = useState<Filter>('all');
  const cardW = (width - 40 - 12) / 2;

  const list = useMemo(() => {
    return roots(jobs).filter((r) => {
      const fam = familyOf(jobs, r.rootId);
      switch (filter) {
        case 'building': return fam.some((j) => j.status === 'queued' || j.status === 'running');
        case 'rigged': return fam.some((j) => j.kind === 'rig' && j.status === 'success');
        case 'meshy': return r.provider === 'meshy';
        case 'tripo': return r.provider === 'tripo';
        case 'free': return isOpen(r.provider);
        case 'failed': return r.status === 'failed';
        default: return true;
      }
    });
  }, [jobs, filter]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Glow color={C.violet} size={420} opacity={0.16} style={{ top: -180, left: -140 }} />
      <FlatList
        data={list}
        keyExtractor={(j) => j.id}
        numColumns={2}
        columnWrapperStyle={{ gap: 12, paddingHorizontal: 20 }}
        contentContainerStyle={{ gap: 12, paddingBottom: 140, paddingTop: insets.top + 10 }}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={{ marginBottom: 6 }}>
            <View style={{ height: 96, justifyContent: 'flex-end', paddingHorizontal: 20 }}>
              <BackWord word="library." size={96} style={{ top: -4, left: 14, right: 0 }} />
              <Text style={{ color: C.text, fontFamily: F.displayHeavy, fontSize: 28 }}>Library</Text>
              <Text style={{ color: C.sub, fontFamily: F.regular, fontSize: 13.5, marginTop: 2 }}>{roots(jobs).length} models · saved on this phone</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, gap: 6, marginTop: 16, marginBottom: 6 }}>
              {FILTERS.map((f) => <Tag key={f.id} label={f.label} active={filter === f.id} onPress={() => setFilter(f.id)} />)}
            </ScrollView>
          </View>
        }
        ListEmptyComponent={
          <View style={{ marginHorizontal: 20, marginTop: 30, borderRadius: R.xl, borderWidth: 1, borderColor: C.line, backgroundColor: C.card, padding: 28, alignItems: 'center' }}>
            <View style={{ width: 60, height: 60, borderRadius: 20, backgroundColor: C.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
              <Feather name="box" size={26} color={C.accent} />
            </View>
            <Text style={{ color: C.text, fontFamily: F.semi, fontSize: 16 }}>{filter === 'all' ? 'Nothing here yet' : 'No models match'}</Text>
            <Text style={{ color: C.sub, fontFamily: F.regular, fontSize: 13.5, textAlign: 'center', marginTop: 6, marginBottom: 18 }}>Generate from a prompt, a photo, or four character views.</Text>
            {filter === 'all' && <GlowButton label="Create" onPress={() => nav.navigate('Create', {})} style={{ minWidth: 180 }} />}
          </View>
        }
        renderItem={({ item }) => (
          <ModelCard
            job={item}
            cover={latestDone(jobs, item.rootId)}
            versions={familyOf(jobs, item.rootId).length}
            width={cardW}
            height={cardW * 1.3}
            onPress={() => nav.navigate('Model', { rootId: item.rootId })}
          />
        )}
      />
    </View>
  );
}
