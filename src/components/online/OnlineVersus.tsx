import { Asset } from 'expo-asset';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { humanFighters } from '../../assets/human-fighters';
import { battleAssets } from '../../assets/registry';
import { getCategory } from '../../data/categories';
import { getFighter } from '../../data/fighters';
import type { SeatSnapshot } from '../../features/online-match/protocol';
import { useSecondsLeft } from '../../features/online-match/source';
import { useOnlineMatchStore } from '../../features/online-match/store';
import type { FighterId } from '../../game/types/fighter';
import { volt } from '../../theme';
import { AppText } from '../ui';
import { BrawlerStage } from '../world/BrawlerStage';
import { SceneText, worldColors } from '../world/SceneControls';
import { WorldIcon } from '../world/WorldIcon';

function Banner({ fighterId, name, label, rival }: { fighterId: FighterId; name: string; label: string; rival: boolean }) {
  return <View style={[styles.banner, rival && styles.rivalBanner]}>
    <BrawlerStage fighterId={fighterId} mirror={rival} />
    <SceneText>{getFighter(fighterId).name}</SceneText>
    <AppText numberOfLines={1} style={styles.player}>{name}</AppText>
    <AppText style={styles.label}>{label}</AppText>
  </View>;
}

/**
 * VS: both phones load the arena, then tell the server they are ready. The battle starts the
 * moment both are, or after 10 seconds at most, so a slow phone cannot hold the other up.
 */
export function OnlineVersus({ snapshot }: { snapshot: SeatSnapshot }) {
  const vs = snapshot.vs!;
  const rival = snapshot.rival!;
  const [loaded, setLoaded] = useState(false);
  const seconds = useSecondsLeft(vs.startsBy);
  const fighters = `${snapshot.me.fighterId}/${rival.fighterId}`;
  useEffect(() => {
    let mounted = true;
    const [mine, theirs] = fighters.split('/') as [FighterId, FighterId];
    const sources = [battleAssets.arena.source, humanFighters[mine].source, humanFighters[theirs].source];
    // Ready either way: a failed download still lets the battle start with what is cached.
    void Promise.all(sources.map((source) => Asset.fromModule(source).downloadAsync())).catch((reason: unknown) => {
      console.warn('Online VS assets did not all load.', reason);
    }).finally(() => {
      if (!mounted) return;
      setLoaded(true);
      useOnlineMatchStore.getState().ready();
    });
    return () => { mounted = false; };
  }, [fighters]);

  return <View style={styles.body}>
    <AppText style={styles.title}>THE FIGHT IS ON.</AppText>
    <View style={styles.banners}>
      <Banner fighterId={snapshot.me.fighterId} name={snapshot.me.name} label="YOU" rival={false} />
      <View style={styles.vs}><AppText style={styles.vsText}>VS</AppText></View>
      <Banner fighterId={rival.fighterId} name={rival.name} label={vs.rivalReady ? 'READY' : 'LOADING'} rival />
    </View>
    <View accessible accessibilityLabel={`Categories: ${vs.categories.map((entry) => getCategory(entry.categoryId).name).join(', ')}`} style={styles.belt}>
      {vs.categories.map((entry) => <View key={entry.categoryId} style={styles.crest}>
        <WorldIcon name={entry.categoryId} size={22} color={entry.source === 'opponent' ? worldColors.pink : worldColors.acid} />
        <AppText allowFontScaling={false} style={styles.source}>{entry.source === 'player' ? 'YOU' : entry.source === 'opponent' ? 'RIVAL' : 'SYS'}</AppText>
      </View>)}
    </View>
    <SceneText muted>{!loaded ? 'Loading the arena...' : vs.rivalReady ? 'Both ready. Fight!'
      : `Waiting for ${rival.name}. Starting in ${seconds} s at most.`}</SceneText>
  </View>;
}

const styles = StyleSheet.create({
  body: { flex: 1, minHeight: 0, gap: 10 },
  title: { color: worldColors.acid, fontFamily: volt.font.display, fontSize: 34, lineHeight: 36 },
  banners: { flex: 1, minHeight: 0, flexDirection: 'row', gap: 8 },
  banner: { flex: 1, minWidth: 0, gap: 4, backgroundColor: '#10131A66', borderBottomWidth: 3, borderBottomColor: worldColors.acid, padding: 6 },
  rivalBanner: { borderBottomColor: worldColors.pink },
  player: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 18, lineHeight: 21 },
  label: { color: worldColors.acid, fontFamily: volt.font.technical, fontSize: 9, lineHeight: 15 },
  vs: { justifyContent: 'center' },
  vsText: { color: worldColors.acid, fontFamily: 'Bangers', fontSize: 38, textShadowColor: worldColors.ink, textShadowOffset: { width: 3, height: 3 }, textShadowRadius: 1 },
  belt: { flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  crest: { flex: 1, alignItems: 'center', gap: 3, paddingVertical: 8, backgroundColor: '#10131ADD', borderWidth: 1, borderColor: '#677183' },
  source: { color: worldColors.muted, fontFamily: volt.font.technical, fontSize: 8 },
});
