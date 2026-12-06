import React from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import { C, F, R } from '../theme';
import { Job, KIND_LABEL } from '../lib/types';
import { bestThumb } from '../lib/store';
import { ProviderBadge, tap } from './ui';

// Poster-style tile, like the "Special offers" row in the Steam reference.
export default function ModelCard({ job, cover, width, height, onPress, versions }: {
  job: Job; cover?: Job; width: number; height: number; onPress: () => void; versions?: number;
}) {
  const shown = cover || job;
  const thumb = bestThumb(shown) || bestThumb(job);
  const building = job.status === 'queued' || job.status === 'running';
  return (
    <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => ({ width, height, borderRadius: R.lg, overflow: 'hidden', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
      {thumb ? (
        <Image source={{ uri: thumb }} style={{ position: 'absolute', width: '100%', height: '100%' }} resizeMode="cover" blurRadius={building ? 6 : 0} />
      ) : (
        <LinearGradient colors={['#262632', '#14141A']} style={{ position: 'absolute', width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }}>
          <Feather name="box" size={34} color={C.mute} />
        </LinearGradient>
      )}
      <LinearGradient colors={['rgba(12,12,16,0)', 'rgba(12,12,16,0.15)', 'rgba(12,12,16,0.92)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '62%' }} />
      <View style={{ position: 'absolute', top: 10, left: 10, right: 10, flexDirection: 'row', justifyContent: 'space-between' }}>
        <ProviderBadge provider={job.provider} small />
        {job.seen === false && job.status === 'success' && <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: C.accent, marginTop: 4 }} />}
        {job.status === 'failed' && <Feather name="alert-triangle" size={15} color={C.danger} />}
      </View>
      <View style={{ position: 'absolute', left: 12, right: 12, bottom: 12 }}>
        <Text numberOfLines={1} style={{ color: C.text, fontFamily: F.semi, fontSize: 14.5 }}>{job.name}</Text>
        <Text numberOfLines={1} style={{ color: C.sub, fontFamily: F.regular, fontSize: 11.5, marginTop: 2 }}>
          {building ? `Building ${Math.round(job.progress)}%` : job.status === 'failed' ? 'Failed' : KIND_LABEL[shown.kind]}{versions && versions > 1 ? ` · ${versions} versions` : ''}
        </Text>
        {building && (
          <View style={{ height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.12)', marginTop: 8, overflow: 'hidden' }}>
            <View style={{ width: `${Math.max(4, job.progress)}%`, height: 3, backgroundColor: C.accent }} />
          </View>
        )}
      </View>
    </Pressable>
  );
}
