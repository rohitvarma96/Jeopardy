import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { COMMIT_MS, span, useCommitProgress } from '../../src/components/world/CommitMotion';
import { FIGHTERS, getFighter } from '../../src/data/fighters';
import { brawlerRecord, careerMilestones, careerStats } from '../../src/features/progression/career';
import { freshCareerRecord, markCareerPresented, milestonesCompletedBy } from '../../src/features/progression/celebrations';
import type { MatchRecord } from '../../src/game/rewards';
import { usePlayerStore } from '../../src/store/player-store';
import { routes } from '../../src/navigation/routes';
import { volt } from '../../src/theme';
import { AppText } from '../../src/components/ui';
import { PagedItems } from '../../src/components/ui/PagedItems';
import { SceneText, SigilButton, worldColors } from '../../src/components/world/SceneControls';
import { WorldScene } from '../../src/components/world/WorldScene';
import { WorldIcon } from '../../src/components/world/WorldIcon';

type CareerSection = 'progress' | 'record' | 'milestones';
const resultWord = (winner: 'player' | 'opponent' | null) => winner === 'player' ? 'Victory' : winner === null ? 'Draw' : 'Defeat';

export default function Career() {
  const router = useRouter();
  const player = usePlayerStore();
  const [section, setSection] = useState<CareerSection>('progress');
  const [milestoneIndex, setMilestoneIndex] = useState(0);
  const stats = careerStats(player.matches);
  const owned = FIGHTERS.filter((fighter) => player.collectionIds.includes(`fighter:${fighter.id}`)).length;
  const milestones = careerMilestones(player.matches, owned);
  const milestone = milestones[milestoneIndex];
  const brawler = brawlerRecord(player.matches, player.fighterId);
  // Tabs stay mounted, so each focus decides afresh: a newly earned result is presented once,
  // and any later visit shows plain receipts.
  const [fresh, setFresh] = useState<MatchRecord | null>(null);
  const [completed, setCompleted] = useState<ReturnType<typeof milestonesCompletedBy>>([]);
  useFocusEffect(useCallback(() => {
    const state = usePlayerStore.getState();
    const record = state.status === 'ready' ? freshCareerRecord(state.matches) : null;
    if (record) markCareerPresented(record.matchId);
    const collected = FIGHTERS.filter((entry) => state.collectionIds.includes(`fighter:${entry.id}`)).length;
    setFresh(record);
    setCompleted(record ? milestonesCompletedBy(state.matches, collected) : []);
  }, []));
  const progress = useCommitProgress(fresh?.matchId ?? null, { duration: COMMIT_MS.career, delay: 150 });
  const { xp, xpForNextLevel: next, level } = player.profile;
  const after = xp / next;
  const before = fresh && fresh.levelBefore === fresh.levelAfter ? Math.max(0, xp - fresh.xp) / next : 0;
  const leveled = !!fresh && fresh.levelAfter > fresh.levelBefore;
  const fill = useAnimatedStyle(() => ({
    width: `${(fresh ? before + (after - before) * span(progress.get(), .1, .55) : after) * 100}%`,
  }));
  const medallion = useAnimatedStyle(() => {
    const p = leveled ? span(progress.get(), .45, .72) : 1;
    return { transform: [{ scale: 1.35 - p * .35 }, { rotate: '-4deg' }] };
  });
  const earned = useAnimatedStyle(() => ({ opacity: fresh ? span(progress.get(), 0, .25) : 0 }));
  const milestoneStamp = useAnimatedStyle(() => {
    const p = span(progress.get(), .62, .92);
    return { opacity: p, transform: [{ scale: 1.25 - p * .25 }, { rotate: '-2deg' }] };
  });
  return <WorldScene title="Career" tab>
    <View accessibilityRole="tablist" accessibilityLabel="Career sections" style={styles.sections}>
      {(['progress', 'record', 'milestones'] as const).map((id) => <Pressable key={id} accessibilityRole="tab"
        accessibilityLabel={id} accessibilityState={{ selected: section === id }} onPress={() => setSection(id)}
        style={[styles.section, section === id && styles.activeSection]}>
        <AppText allowFontScaling={false} style={styles.sectionText}>{id.toUpperCase()}</AppText>
      </Pressable>)}
    </View>
    {player.status === 'ready' ? section === 'progress' ? <View style={styles.progress}>
      <View style={styles.identity}>
        <Animated.View style={[styles.medallion, medallion]}><AppText style={styles.level}>{level}</AppText><AppText style={styles.levelLabel}>{leveled ? 'LEVEL UP' : 'LEVEL'}</AppText></Animated.View>
        <View style={styles.identityCopy}><AppText style={styles.name}>{player.profile.username}</AppText><SceneText muted>Rank: {player.profile.rank}</SceneText></View>
      </View>
      <View style={styles.xpRow}>
        <SceneText>{xp} / {next} XP to level {level + 1}</SceneText>
        {fresh ? <Animated.View style={earned}><AppText allowFontScaling={false} style={styles.earned}>+{fresh.xp} XP SAVED</AppText></Animated.View> : null}
      </View>
      <View accessible accessibilityRole="progressbar" accessibilityLabel={`XP to level ${level + 1}`}
        accessibilityValue={{ min: 0, max: next, now: xp }} style={styles.track}>
        <Animated.View testID="career-xp-fill" style={[styles.fill, fill]} />
      </View>
      <View style={styles.stats}>
        {[['Wins', stats.wins], ['Losses', stats.losses], ['Accuracy', stats.accuracy === null ? '--' : `${stats.accuracy}%`], ['Best combo', stats.bestCombo]].map(([label, value]) => <View key={label} style={styles.stat}>
          <AppText allowFontScaling={false} style={styles.statValue}>{value}</AppText><AppText maxFontSizeMultiplier={1.3} style={styles.statLabel}>{label}</AppText>
        </View>)}
      </View>
      <View style={styles.mastery}><WorldIcon name="brawlers" color={worldColors.pink} size={30} /><View style={styles.identityCopy}>
        <SceneText>{getFighter(player.fighterId).name} / {brawler.matches} played</SceneText><SceneText muted>{brawler.wins} wins / {owned} of 6 Brawlers collected</SceneText>
      </View></View>
      {completed.length ? <Animated.View accessible accessibilityLabel={`Milestone achieved: ${completed.map((entry) => entry.label).join(', ')}`}
        style={[styles.milestoneStamp, milestoneStamp]}>
        <WorldIcon name="equip" size={20} color={worldColors.ink} />
        <AppText allowFontScaling={false} style={styles.milestoneStampText}>MILESTONE / {completed.map((entry) => entry.label.toUpperCase()).join(' + ')}</AppText>
      </Animated.View>
        : <SceneText muted style={styles.disclaimer}>Records saved to your account. Milestones are recognition only, with no extra reward claims.</SceneText>}
    </View> : section === 'record' ? <View style={styles.record}>
      <AppText style={styles.sectionTitle}>MATCH RECORD</AppText>
      {player.matches.length ? <PagedItems items={player.matches.slice(0, 30)} keyExtractor={(match) => match.matchId} label="Records" itemHeight={70}
        renderItem={(match) => <Pressable accessibilityRole="button"
          accessibilityLabel={`${resultWord(match.outcome.winner)} vs ${match.fighters.opponent.name}, ${match.matchId}`}
          onPress={() => router.push({ pathname: routes.result, params: { matchId: match.matchId } })} style={styles.match}>
          <WorldIcon name="career" color={match.outcome.winner === 'player' ? worldColors.acid : match.outcome.winner === null ? worldColors.paper : worldColors.pink} />
          <View style={styles.identityCopy}><SceneText>{resultWord(match.outcome.winner).toUpperCase()} / {match.fighters.opponent.name}</SceneText>
            <SceneText muted>{match.fighters.player.score} damage / {match.xp} XP</SceneText></View>
          <WorldIcon name="next" size={18} />
        </Pressable>} /> : <SceneText>No completed matches yet. Your first duel starts the record.</SceneText>}
    </View> : <View style={styles.milestones}>
      <WorldIcon name={milestone.value >= milestone.goal ? 'equip' : 'career'} size={90} color={worldColors.acid} />
      <AppText style={styles.milestoneTitle}>{milestone.label}</AppText>
      <SceneText>{Math.min(milestone.value, milestone.goal)} / {milestone.goal} / {milestone.value >= milestone.goal ? 'ACHIEVED' : 'IN PROGRESS'}</SceneText>
      <SceneText muted>Permanent recognition from your saved record. No daily expiry, purchases or extra rewards.</SceneText>
      <View style={styles.milestoneNav}><SigilButton icon="back" label="Previous milestone" disabled={milestoneIndex === 0} onPress={() => setMilestoneIndex(milestoneIndex - 1)} />
        <SceneText>{milestoneIndex + 1} / {milestones.length}</SceneText>
        <SigilButton icon="next" label="Next milestone" disabled={milestoneIndex === milestones.length - 1} onPress={() => setMilestoneIndex(milestoneIndex + 1)} /></View>
    </View> : null}
  </WorldScene>;
}
const styles = StyleSheet.create({
  sections: { flexDirection: 'row', gap: 5, marginBottom: 12 },
  section: { flex: 1, minHeight: 48, justifyContent: 'center', alignItems: 'center', borderBottomWidth: 2, borderBottomColor: '#677183', backgroundColor: '#10131ACC' },
  activeSection: { borderBottomColor: worldColors.pink, backgroundColor: '#FF287B22' },
  sectionText: { color: worldColors.paper, fontSize: 9, fontFamily: volt.font.technical },
  progress: { flex: 1, minHeight: 0, justifyContent: 'space-evenly', gap: 6 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  identityCopy: { flex: 1, minWidth: 0 },
  medallion: { minWidth: 66, padding: 10, alignItems: 'center', backgroundColor: worldColors.paper, borderBottomWidth: 7, borderBottomColor: worldColors.pink, transform: [{ rotate: '-4deg' }] },
  level: { fontFamily: volt.font.display, fontSize: 42, lineHeight: 44, color: worldColors.ink },
  levelLabel: { color: worldColors.ink, fontSize: 8 },
  name: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 28, lineHeight: 30 },
  xpRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  earned: { color: worldColors.acid, fontFamily: volt.font.technical, fontSize: 9, lineHeight: 14 },
  milestoneStamp: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', maxWidth: '100%', paddingHorizontal: 8, paddingVertical: 4, backgroundColor: worldColors.acid },
  milestoneStampText: { color: worldColors.ink, fontFamily: 'Bangers', fontSize: 16, lineHeight: 19, letterSpacing: .5, flexShrink: 1 },
  track: { height: 6, backgroundColor: worldColors.ink },
  fill: { height: 6, backgroundColor: worldColors.acid },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: '2%', rowGap: 8 },
  stat: { width: '49%', minHeight: 54, borderLeftWidth: 2, borderLeftColor: worldColors.pink, paddingLeft: 10, backgroundColor: '#10131ABB' },
  statValue: { color: worldColors.acid, fontFamily: volt.font.display, fontSize: 29, lineHeight: 31 },
  statLabel: { color: worldColors.muted, fontSize: 10, lineHeight: 14 },
  mastery: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  disclaimer: { fontSize: 10, lineHeight: 15 },
  record: { flex: 1, minHeight: 0, gap: 10 },
  sectionTitle: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 30 },
  match: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#10131ADD', borderLeftWidth: 2, borderLeftColor: worldColors.pink, padding: 10 },
  milestones: { flex: 1, minHeight: 0, justifyContent: 'space-evenly', alignItems: 'flex-start', gap: 10 },
  milestoneTitle: { color: worldColors.paper, fontFamily: 'Bangers', fontSize: 38, lineHeight: 41 },
  milestoneNav: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
