import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { humanFighters } from '../../src/assets/human-fighters';
import { careerInsignia } from '../../src/assets/relay-broadcast';
import { AppText } from '../../src/components/ui';
import { PagedItems } from '../../src/components/ui/PagedItems';
import { PressTravel } from '../../src/components/ui/RelayFeedback';
import { CutlinePoster } from '../../src/components/world/CutlinePoster';
import { SceneAction, SigilButton, worldColors } from '../../src/components/world/SceneControls';
import { SceneTabs } from '../../src/components/world/SceneTabs';
import { WorldIcon } from '../../src/components/world/WorldIcon';
import { WorldScene } from '../../src/components/world/WorldScene';
import { FIGHTERS, getFighter } from '../../src/data/fighters';
import { brawlerRecord, careerMilestones, careerStats } from '../../src/features/progression/career';
import type { RewardRecord } from '../../src/game/rewards';
import type { FighterId } from '../../src/game/types/fighter';
import type { PlayerProfile } from '../../src/game/types/player';
import { useBattleMotion } from '../../src/hooks/useBattleMotion';
import { routes } from '../../src/navigation/routes';
import { usePlayerStore } from '../../src/store/player-store';
import { volt } from '../../src/theme';
import { cutline } from '../../src/theme/cutline';

const sections = [
  { id: 'progress', label: 'Progress', accessibilityLabel: 'progress', icon: 'arena' },
  { id: 'record', label: 'Record', accessibilityLabel: 'record', icon: 'career' },
  { id: 'milestones', label: 'Milestones', accessibilityLabel: 'milestones', icon: 'equip' },
] as const;
type CareerSection = typeof sections[number]['id'];

export default function Career() {
  const router = useRouter();
  const { status, profile, matches, collectionIds, fighterId } = usePlayerStore();
  const [section, setSection] = useState<CareerSection>('progress');
  const [milestoneIndex, setMilestoneIndex] = useState(0);
  const { width, height, fontScale } = useWindowDimensions();
  const motion = useBattleMotion();
  const compact = height < 720 || fontScale >= 1.5;
  const wide = width >= 850 && fontScale < 1.5;
  const owned = FIGHTERS.filter((fighter) => collectionIds.includes(`fighter:${fighter.id}`)).length;
  const medals = careerMilestones(matches, owned);
  return <WorldScene title="Career" tab>
    <SceneTabs label="Career sections" items={sections} selected={section} onSelect={setSection} />
    {status !== 'ready' ? null : section === 'progress'
      ? <Dossier profile={profile} fighterId={fighterId} matches={matches} owned={owned} compact={compact} wide={wide} />
      : section === 'record' ? <View style={styles.record}>
        <View style={styles.sectionHeader}>
          <AppText accessibilityRole="header" style={styles.heading}>Duel history</AppText>
          <AppText style={styles.headerChip}>{matches.length} saved</AppText>
        </View>
        {matches.length ? <PagedItems items={matches.slice(0, 30)} keyExtractor={(match) => match.matchId} label="Records" itemHeight={70}
          renderNavigation={({ page, total, previous, next }) => <CareerPager
            page={page} total={total} label="Records" previous={previous} next={next} />}
          renderItem={(match) => <ArchiveEntry match={match} motion={motion}
            onPress={() => router.push({ pathname: routes.result, params: { matchId: match.matchId, from: 'archive' } })} />}
        /> : <View style={styles.empty}>
          <CutlinePoster tone="graphite" />
          <View style={styles.emptyMark}><Image source={careerInsignia['first-duel'].etched} resizeMode="contain" style={styles.emblem} accessible={false} aria-hidden /></View>
          <View style={styles.emptyCopy}>
            <AppText accessibilityRole="header" style={styles.display}>No duels yet</AppText>
            <AppText style={styles.bodyText}>Your first completed duel will appear here.</AppText>
          </View>
          <SceneAction label="Back to Arena" icon="arena" variant="outline" style={styles.emptyAction}
            onPress={() => router.navigate(routes.arena)} />
        </View>}
      </View> : <View style={styles.milestones}>
        <View style={styles.sectionHeader}>
          <AppText accessibilityRole="header" style={styles.heading}>Milestones</AppText>
          <AppText style={styles.headerChip}>{medals.filter(({ value, goal }) => value >= goal).length} of {medals.length} earned</AppText>
        </View>
        <Milestone medal={medals[milestoneIndex]} />
        <CareerPager page={milestoneIndex} total={medals.length} label="milestone"
          previous={() => setMilestoneIndex(index => Math.max(0, index - 1))}
          next={() => setMilestoneIndex(index => Math.min(medals.length - 1, index + 1))} />
      </View>}
  </WorldScene>;
}

function Dossier({ profile, fighterId, matches, owned, compact, wide }: {
  profile: PlayerProfile; fighterId: FighterId; matches: readonly RewardRecord[]; owned: number;
  compact: boolean; wide: boolean;
}) {
  const stats = careerStats(matches);
  const brawler = brawlerRecord(matches, fighterId);
  const level = String(profile.level).padStart(2, '0');
  const fighter = getFighter(fighterId);
  const paint = humanFighters[fighterId];
  const latest = matches[0];
  return <View style={[styles.dossier, wide && styles.wideDossier]}>
    <View testID="career-dossier" style={[styles.hero, compact && styles.compactHero]}>
      <CutlinePoster tone="signal" word={level} compact={compact} />
      <View style={styles.heroArt} pointerEvents="none" aria-hidden>
        <View style={[styles.fighterPaint, { aspectRatio: paint.width / paint.height }]}>
          <Image source={paint.source} resizeMode="stretch" style={styles.foil} accessible={false} />
        </View>
      </View>
      <View style={styles.heroCopy}>
        <AppText style={styles.printLabel}>Player profile</AppText>
        <View style={styles.heroIdentity}>
          <AppText accessibilityRole="header" maxFontSizeMultiplier={1.2} numberOfLines={2}
            style={[styles.playerName, compact && styles.compactPlayer]}>{profile.username}</AppText>
          <AppText numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.rank}>Demo rank: {profile.rank}</AppText>
        </View>
        <View style={styles.levelPlate}>
          <AppText allowFontScaling={false} style={styles.levelLabel}>Level</AppText>
          <AppText allowFontScaling={false} numberOfLines={1} style={styles.level}>{level}</AppText>
        </View>
      </View>
    </View>
    <View style={[styles.dossierData, wide && styles.wideData]}>
      <View style={styles.plate}>
        <View style={styles.inline}>
          <AppText style={styles.eyebrow}>Level {profile.level + 1} progress</AppText>
          <AppText style={styles.xp}>{profile.xp} / {profile.xpForNextLevel} XP</AppText>
        </View>
        <CareerGauge label={`XP to level ${profile.level + 1}`} now={profile.xp} goal={profile.xpForNextLevel} accent={cutline.lime} />
        {latest ? <AppText style={styles.caption} numberOfLines={1}>Last duel: +{latest.xp} XP</AppText> : null}
      </View>
      <View style={styles.ledger}>
        <Readout label="Wins" value={stats.wins} color={cutline.confirm} />
        <Readout label="Losses" value={stats.losses} />
        <Readout label="Accuracy" value={stats.accuracy === null ? '--' : `${stats.accuracy}%`} />
        <Readout label="Best combo" value={`x${stats.bestCombo}`} />
      </View>
      <View style={styles.mastery}>
        <View style={styles.copy}>
          <AppText numberOfLines={1} style={styles.eyebrow}>Equipped Brawler</AppText>
          <AppText numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.fighterName}>{fighter.name}</AppText>
          <AppText maxFontSizeMultiplier={1.2} style={styles.caption}>{brawler.matches} played · {brawler.wins} won</AppText>
        </View>
        <View style={styles.roster}><AppText style={styles.readout} allowFontScaling={false}>{owned}/{FIGHTERS.length}</AppText>
          <AppText style={styles.caption}>Collected</AppText></View>
      </View>
    </View>
  </View>;
}

function Readout({ label, value, color = worldColors.paper }: { label: string; value: number | string; color?: string }) {
  return <View accessible accessibilityLabel={`${label}: ${value}`} style={styles.stat}>
    <AppText allowFontScaling={false} numberOfLines={1} style={[styles.readout, { color }]}>{value}</AppText>
    <AppText numberOfLines={1} style={styles.statLabel} allowFontScaling={false}>{label}</AppText>
  </View>;
}

function CareerGauge({ label, now, goal, accent }: { label: string; now: number; goal: number; accent: string }) {
  return <View accessible accessibilityRole="progressbar" accessibilityLabel={label}
    accessibilityValue={{ min: 0, max: goal, now }} style={styles.gauge}>
    <View style={[styles.gaugeFill, { width: `${now / goal * 100}%`, backgroundColor: accent }]} />
    <View style={styles.dividers} pointerEvents="none" aria-hidden>{[1, 2, 3, 4, 5, 6, 7].map(i => <View key={i} style={styles.divider} />)}</View>
  </View>;
}

function ArchiveEntry({ match, onPress, motion }: { match: RewardRecord; onPress: () => void; motion: boolean }) {
  const [focused, setFocused] = useState(false);
  const won = match.outcome.winner === 'player';
  const accent = won ? cutline.confirm : cutline.warning;
  const opponent = match.fighters.opponent;
  return <Pressable accessibilityRole="button"
    accessibilityLabel={`${won ? 'Victory' : 'Defeat'} vs ${opponent.name}, ${match.matchId}`}
    accessibilityHint={`${match.outcome.reason === 'forfeit' ? 'Forfeit. ' : ''}${match.fighters.player.score} damage, ${match.xp} XP. Open saved result.`}
    onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    style={({ pressed }) => [styles.match, { borderLeftColor: accent }, focused && styles.matchFocus, pressed && styles.matchContact]}>
    {({ pressed }) => <>
      <View style={styles.mugshot} pointerEvents="none" aria-hidden>
        <Image source={humanFighters[opponent.fighterId].source} resizeMode="cover" style={styles.mugshotArt} accessible={false} />
      </View>
      <View style={styles.copy}>
        <AppText style={[styles.eyebrow, { color: accent }]}>
          {match.outcome.reason === 'forfeit' ? 'Forfeit' : won ? 'Victory' : 'Defeat'}
        </AppText>
        <AppText numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.fighterName}>{opponent.name}</AppText>
      </View>
      <View style={styles.matchScore}><AppText numberOfLines={1} style={styles.xp}>+{match.xp} XP</AppText>
        <AppText numberOfLines={1} style={styles.caption}>{match.fighters.player.score} damage</AppText></View>
      <PressTravel kind="next" pressed={pressed} motionEnabled={motion} pointerEvents="none" aria-hidden>
        <WorldIcon name="next" size={17} color={accent} />
      </PressTravel>
    </>}
  </Pressable>;
}

function Milestone({ medal }: { medal: ReturnType<typeof careerMilestones>[number] }) {
  const data = careerInsignia[medal.id];
  const earned = medal.value >= medal.goal;
  const progress = Math.min(medal.value, medal.goal);
  const accent = earned ? cutline.confirm : cutline.muted;
  return <View style={styles.exhibit}>
    <View style={styles.insignia} pointerEvents="none" aria-hidden>
      <CutlinePoster tone="graphite" />
      <Image source={earned ? data.earned : data.etched} resizeMode="contain" style={styles.emblem} accessible={false} />
    </View>
    <View style={styles.medalData}>
      <View style={styles.inline}>
        <AppText accessibilityLiveRegion="polite" style={[styles.eyebrow, { color: accent }]}>{earned ? 'Earned' : 'In progress'}</AppText>
        <AppText style={styles.xp}>{progress} / {medal.goal}</AppText>
      </View>
      <AppText accessibilityRole="header" numberOfLines={2} style={styles.display}>{medal.label}</AppText>
      <AppText style={styles.bodyText}>{data.goal}</AppText>
      <CareerGauge label={`${medal.label} progress`} now={progress} goal={medal.goal} accent={accent} />
    </View>
  </View>;
}

function CareerPager({ page, total, label, previous, next }: {
  page: number; total: number; label: string; previous: () => void; next: () => void;
}) {
  return <View style={styles.pager}>
    <SigilButton icon="back" label={`Previous ${label}`} disabled={page === 0} onPress={previous} />
    <View style={styles.pagerIndex}>
      <AppText accessibilityLiveRegion="polite" style={styles.pageNumber}>
        {String(page + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
      </AppText>
      <AppText style={styles.caption}>{label}</AppText>
    </View>
    <SigilButton icon="next" label={`Next ${label}`} disabled={page === total - 1} onPress={next} />
  </View>;
}

const styles = StyleSheet.create({
  foil: { width: '100%', height: '100%' },
  dossier: { flex: 1, minHeight: 0, gap: 7, marginTop: 6 },
  wideDossier: { flexDirection: 'row', gap: 17 },
  hero: { flex: 1, minHeight: 164, overflow: 'hidden', justifyContent: 'center' },
  compactHero: { minHeight: 133 },
  heroArt: { position: 'absolute', top: 0, bottom: 0, right: 0, width: '57%', overflow: 'hidden' },
  fighterPaint: { position: 'absolute', top: '4%', right: '-8%', width: '113%', maxWidth: 430 },
  heroCopy: { width: '56%', height: '100%', justifyContent: 'space-between', padding: 10, paddingRight: 0, gap: 4 },
  heroIdentity: { marginTop: 'auto', gap: 2 },
  playerName: { color: cutline.white, fontFamily: volt.font.display, fontSize: 51, lineHeight: 48, textTransform: 'uppercase' },
  compactPlayer: { fontSize: 32, lineHeight: 31 },
  rank: { color: cutline.muted, fontSize: 12, lineHeight: 15 },
  printLabel: { color: cutline.muted, fontFamily: volt.font.technical, fontSize: 11, lineHeight: 15 },
  levelPlate: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 7, backgroundColor: cutline.raised, marginTop: 4 },
  levelLabel: { color: cutline.white, fontSize: 11, lineHeight: 14 },
  level: { color: cutline.lime, fontFamily: volt.font.display, fontSize: 30, lineHeight: 32 },
  dossierData: { gap: 6 },
  wideData: { width: '40%', justifyContent: 'center', gap: 12 },
  plate: { backgroundColor: cutline.panel, paddingVertical: 8, paddingHorizontal: 10, gap: 5, borderColor: cutline.rule, borderWidth: 1 },
  inline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  eyebrow: { color: cutline.muted, fontSize: 11, lineHeight: 14 },
  xp: { color: cutline.white, textAlign: 'right', fontFamily: volt.font.display, fontSize: 16, lineHeight: 17 },
  gauge: { height: 7, backgroundColor: cutline.rule, overflow: 'hidden' },
  gaugeFill: { height: '100%' },
  dividers: { ...StyleSheet.absoluteFill, flexDirection: 'row', justifyContent: 'space-evenly' },
  divider: { width: 1, backgroundColor: cutline.ink },
  ledger: { flexDirection: 'row', borderTopWidth: 1, borderBottomWidth: 1, borderColor: cutline.rule },
  stat: { flex: 1, minWidth: 0, justifyContent: 'center', alignItems: 'center', paddingVertical: 6, paddingHorizontal: 2 },
  readout: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 26, lineHeight: 29 },
  statLabel: { color: cutline.muted, fontSize: 11, lineHeight: 14 },
  mastery: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: cutline.panel, paddingHorizontal: 8, paddingVertical: 4 },
  copy: { flex: 1, minWidth: 0 },
  fighterName: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 20, lineHeight: 21, textTransform: 'uppercase' },
  caption: { color: cutline.muted, fontSize: 11, lineHeight: 14 },
  roster: { alignItems: 'center', paddingHorizontal: 6, borderLeftWidth: 1, borderLeftColor: cutline.rule, minWidth: 60 },
  record: { flex: 1, minHeight: 0, gap: 7, paddingTop: 8 },
  sectionHeader: { flexDirection: 'row', alignItems: 'flex-end', gap: 7 },
  heading: { flex: 1, color: worldColors.paper, fontFamily: volt.font.display, fontSize: 36, lineHeight: 37, textTransform: 'uppercase' },
  headerChip: { color: cutline.muted, fontSize: 12, lineHeight: 16, paddingBottom: 4 },
  empty: { flex: 1, minHeight: 0, alignItems: 'center', padding: 9, gap: 7, overflow: 'hidden' },
  emptyMark: { flex: 1, minHeight: 0, width: '100%', alignItems: 'center', justifyContent: 'center' },
  emptyCopy: { alignItems: 'center' },
  bodyText: { color: cutline.muted, fontSize: 13, lineHeight: 18 },
  emptyAction: { alignSelf: 'center', width: '78%', maxWidth: 300 },
  match: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: cutline.rule,
    borderLeftWidth: 3, backgroundColor: cutline.panel, overflow: 'hidden', padding: 6 },
  matchFocus: { borderColor: worldColors.paper },
  matchContact: { opacity: .8 },
  mugshot: { width: 47, height: 47, overflow: 'hidden', borderColor: cutline.edge, borderWidth: 1, backgroundColor: cutline.raised },
  mugshotArt: { width: '100%', height: '184%' },
  matchScore: { alignItems: 'flex-end' },
  milestones: { flex: 1, minHeight: 0, gap: 7, paddingTop: 8 },
  exhibit: { flex: 1, minHeight: 0, overflow: 'hidden' },
  insignia: { flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center' },
  emblem: { width: '76%', height: '96%', maxWidth: 272, maxHeight: 272 },
  medalData: { padding: 10, gap: 3, backgroundColor: cutline.panel },
  display: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 31, lineHeight: 33, textTransform: 'uppercase' },
  pager: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    borderTopWidth: 1, borderColor: cutline.rule },
  pagerIndex: { alignItems: 'center' },
  pageNumber: { color: cutline.white, fontFamily: volt.font.technical, fontSize: 13, lineHeight: 18 },
});
