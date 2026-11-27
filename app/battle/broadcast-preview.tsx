import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { BattleQuestion } from '../../src/components/battle/BattleQuestion';
import { BattleScene } from '../../src/components/battle/BattleScene';
import { BoosterDock } from '../../src/components/battle/BoosterDock';
import { combatCues } from '../../src/components/battle/combatFeedback';
import { AppText } from '../../src/components/ui';
import { SceneAction, SigilButton, worldColors } from '../../src/components/world/SceneControls';
import { WorldIcon } from '../../src/components/world/WorldIcon';
import { getFighter } from '../../src/data/fighters';
import { QUESTIONS } from '../../src/data/questions';
import { REVEAL_MS } from '../../src/features/battle/store';
import { BATTLE_RULES, createBattle, selectBattleView, step, type BattleAction, type BattleState, type BattleView, type FighterView, type Side } from '../../src/game/battle';
import { useSceneMotion } from '../../src/hooks/useBattleMotion';
import { routes } from '../../src/navigation/routes';
import { volt } from '../../src/theme';
import { cutline } from '../../src/theme/cutline';

const city = require('../../assets/images/arenas/overline-city.png');
const eclipse = require('../../assets/images/arenas/overline-eclipse.png');
const platform = require('../../assets/images/arenas/overline-platform.png');
const teal = '#ACFFE4';
const amber = '#FFBB91';
const categories = ['science', 'sports', 'space', 'technology', 'geography'] as const;
const hpTicks = [1, 2, 3, 4, 5, 6, 7];
const questionIds = ['sci-e1', 'sci-m1', 'spo-e2', 'spo-m1', 'spa-e1', 'spa-m3', 'tec-m1', 'tec-m2', 'geo-e1', 'geo-e2'];
const bank = QUESTIONS.filter((question) => questionIds.includes(question.id));

function practiceBattle(at: number) {
  return createBattle({
    matchId: 'overline-study', seed: 7, categoryIds: categories,
    player: { name: 'You', level: 3, fighterId: 'arcane', boosterIds: ['50-50', 'extra-time', 'mind-shield'] },
    opponent: { name: 'Training rival', level: 3, fighterId: 'shadow', boosterIds: ['mind-shield', 'double-damage', 'streak-saver'] },
  }, at, { control: 'ai', bank, rules: { ...BATTLE_RULES, startingHp: 36 } });
}

const standby = selectBattleView(practiceBattle(0), 0);

type Practice = { id: number; battle: BattleState; now: number; advanceAt: number | null; error: string | null };

function move(session: Practice, action: BattleAction): Practice {
  const result = step(session.battle, action);
  return {
    id: session.id, battle: result.state, now: action.atMs,
    advanceAt: result.state.phase === 'resolved' ? session.advanceAt ?? action.atMs + REVEAL_MS : null,
    error: !result.ok ? result.error.message : action.type === 'tick' && result.state.phase === session.battle.phase ? session.error : null,
  };
}

export default function BroadcastPreview() {
  const router = useRouter();
  const [session, setSession] = useState<Practice | null>(null);
  const sequence = useRef(0);
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { enabled: motion, ready: motionReady } = useSceneMotion();
  const active = session !== null && session.battle.phase !== 'finished';
  const usableHeight = height - insets.top - insets.bottom;
  const short = usableHeight < 685 || fontScale > 1.15;
  const roomy = usableHeight >= 775 && width < 670 && !short;
  const stageHeight = Math.round(Math.max(96, Math.min(338, usableHeight * (short ? .215 : .365))));
  const moonSize = Math.round(Math.min(238, stageHeight * .74));
  const deckWidth = Math.min(742, width - insets.left - insets.right - 20);
  const view = session ? selectBattleView(session.battle, session.now) : standby;
  const question = view.question;
  if (!question) throw Error('A practice duel requires a question.');
  useFocusEffect(useCallback(() => {
    if (!active) return;
    const timer = setInterval(() => setSession(previous => {
      if (!previous || previous.battle.phase === 'finished') return previous;
      const now = Math.max(Date.now(), previous.now);
      return move(previous, { type: previous.advanceAt !== null && now >= previous.advanceAt ? 'advance' : 'tick', atMs: now });
    }), 100);
    return () => clearInterval(timer);
  }, [active]));

  const start = () => {
    const now = Date.now();
    setSession({ id: ++sequence.current, battle: practiceBattle(now), now, advanceAt: null, error: null });
  };
  const close = () => { if (router.canGoBack()) router.back(); else router.replace(routes.arena); };
  const cues = combatCues(view);
  const attack = cues[0];
  const status = statusCopy(view, session !== null);
  const command = session && !view.outcome ? undefined : <SceneAction label={session ? 'Replay sparring' : 'Start sparring'}
    icon="deploy" variant="signal" onPress={start} style={styles.start} />;
  return <SafeAreaView testID="overline-preview" edges={['top', 'bottom', 'left', 'right']} style={styles.safe}>
    <View pointerEvents="none" aria-hidden style={styles.sky}>
      <Image source={city} resizeMode="stretch" style={styles.image} accessible={false} />
      <Image source={eclipse} resizeMode="contain" accessible={false}
        style={[styles.moon, { width: moonSize, height: moonSize, top: insets.top + 51 + stageHeight * .44 - moonSize / 2 }]} />
      <Crossing motion={motion} />
    </View>
    <View style={styles.screen}>
      <View style={styles.masthead}>
        <SigilButton icon="back" label="Exit Overline preview" onPress={close} />
        <View style={styles.station}>
          <AppText style={styles.kicker} numberOfLines={1}>Practice duel</AppText>
          <AppText accessibilityRole="header" maxFontSizeMultiplier={1.15} style={styles.title} numberOfLines={1}>THE OVERLINE</AppText>
        </View>
        <SigilButton icon="close" label="Reset sparring" disabled={!session} onPress={() => setSession(null)} />
      </View>
      <View style={[styles.stage, { height: stageHeight }]}>
        <View pointerEvents="none" aria-hidden style={StyleSheet.absoluteFill}>
          <Image source={platform} resizeMode="stretch" style={styles.image} accessible={false} />
          {attack ? <ImpactConduit key={`${session?.id}-${attack.key}`} side={attack.attacker}
            duration={Math.max(180, attack.contactMs)} motion={motion} /> : null}
        </View>
        <BattleScene key={session?.id ?? 'standby'} view={view} fill openBackdrop motionReady={motionReady} motionEnabled={motion} />
        <View pointerEvents="none" aria-hidden style={styles.floorCue}><View style={styles.floorLeft} /><View style={styles.floorRight} /></View>
      </View>
      <View style={[styles.console, { width: deckWidth }]}>
        <View pointerEvents="none" aria-hidden style={styles.consoleWell} />
        <View style={styles.healthRow}>
          <HealthLane fighter={view.player} />
          <View style={styles.exchange}>
            <AppText allowFontScaling={false} style={styles.exchangeLabel}>EXCHANGE</AppText>
            <AppText allowFontScaling={false} style={styles.exchangeIndex}>{String(view.questionNumber).padStart(2, '0')}</AppText>
          </View>
          <HealthLane fighter={view.opponent} />
        </View>
        <View style={styles.uplink} pointerEvents="none" aria-hidden><View style={styles.leftConnector} /><View style={styles.rightConnector} /></View>
        <BattleQuestion question={session ? question : { ...question, status: 'abandoned', remainingMs: 0 }}
          motionEnabled={motion} onAnswer={(index) => setSession(previous => previous
            ? move(previous, { type: 'answer', side: 'player', optionIndex: index, atMs: Math.max(Date.now(), previous.now) })
            : previous)} contentWidth={deckWidth - 2} compact overline={short ? 'tight' : roomy ? 'roomy' : 'regular'} />
        <View testID="overline-status" style={styles.status}>
          <WorldIcon name={status.icon} size={14} color={status.tint} />
          <AppText numberOfLines={1} maxFontSizeMultiplier={1.25} accessibilityRole={session?.error ? 'alert' : undefined}
            accessibilityLiveRegion={session?.error ? 'assertive' : 'polite'}
            style={[styles.statusCopy, { color: session?.error ? amber : status.tint }]}>{session?.error ?? status.caption}</AppText>
        </View>
        <BoosterDock view={view} condensed motionEnabled={motion} command={command}
          onActivate={(id) => setSession(previous => previous
            ? move(previous, { type: 'activateBooster', side: 'player', boosterId: id, atMs: Math.max(Date.now(), previous.now) })
            : previous)} />
      </View>
      {!short ? <View style={styles.footer}><AppText style={styles.footerText}>Practice does not affect your record.</AppText></View> : null}
    </View>
  </SafeAreaView>;
}

function statusCopy(view: BattleView, begun: boolean) {
  if (!begun) return { icon: 'info', caption: 'Practice match. No rewards.', tint: cutline.muted } as const;
  if (view.outcome) return { icon: 'equip', caption: view.outcome.winner === 'player' ? 'Practice victory'
    : 'Practice defeat', tint: view.outcome.winner === 'player' ? cutline.confirm : cutline.warning } as const;
  if (view.reveal) {
    const cues = combatCues(view);
    const dealt = cues.filter(cue => cue.attacker === 'player').reduce((total, cue) => total + cue.damage, 0);
    const taken = cues.filter(cue => cue.attacker === 'opponent').reduce((total, cue) => total + cue.damage, 0);
    const blocked = cues.some(cue => cue.blocked);
    return { icon: blocked ? 'mind-shield' : dealt || taken ? 'deploy' : 'ban',
      caption: dealt || taken ? `Damage dealt: ${dealt} · Taken: ${taken}` : blocked ? 'Blocked. No damage.' : 'No hit this exchange.',
      tint: dealt ? cutline.confirm : taken ? cutline.warning : cutline.muted } as const;
  }
  if (view.question?.status === 'locked') return { icon: 'lock', caption: 'Locked. Waiting for your rival.', tint: cutline.white } as const;
  if (!view.question?.remainingMs) return { icon: 'ban', caption: 'Time is up.', tint: cutline.warning } as const;
  return { icon: 'arena', caption: view.question.opponentLocked ? 'Your rival has answered.' : 'Choose an answer', tint: cutline.white } as const;
}

function HealthLane({ fighter }: { fighter: FighterView }) {
  const left = fighter.side === 'player';
  const tint = left ? cutline.lime : cutline.red;
  const fighterName = getFighter(fighter.fighterId).name;
  return <View style={[styles.health, !left && styles.rival]}>
    <View style={styles.callSign}>
      <AppText maxFontSizeMultiplier={1.15} numberOfLines={1} style={[styles.fighterName, { color: tint }]}>{fighterName.toUpperCase()}</AppText>
      <AppText allowFontScaling={false} style={styles.hp}>{fighter.hp}</AppText>
    </View>
    <View accessible accessibilityRole="progressbar" accessibilityLabel={`${fighterName} health`}
      accessibilityValue={{ min: 0, max: fighter.maxHp, now: fighter.hp }} style={[styles.healthTrack, !left && styles.rivalTrack]}>
      <View style={[styles.healthFill, { width: `${fighter.hp / fighter.maxHp * 100}%`, backgroundColor: tint }]} />
      <View style={styles.hpTicks} pointerEvents="none" aria-hidden>
        {hpTicks.map(tick => <View key={tick} style={styles.hpTick} />)}
      </View>
    </View>
  </View>;
}

function Crossing({ motion }: { motion: boolean }) {
  const position = useSharedValue(.45);
  useEffect(() => {
    cancelAnimation(position);
    position.set(motion ? 0 : .45);
    if (motion) position.set(withRepeat(withTiming(1, { duration: 13_500, easing: Easing.linear }), -1));
    return () => cancelAnimation(position);
  }, [motion, position]);
  const style = useAnimatedStyle(() => {
    const p = position.get();
    return { left: `${p * 108 - 6}%`, opacity: motion ? Math.sin(p * Math.PI) * .62 : .28 };
  }, [motion]);
  return <Animated.View style={[styles.crossing, style]} />;
}

function ImpactConduit({ side, motion, duration }: { side: Side; motion: boolean; duration: number }) {
  const burst = useSharedValue(0);
  useEffect(() => {
    if (motion) burst.set(withTiming(1, { duration, easing: Easing.out(Easing.cubic) }));
    return () => cancelAnimation(burst);
  }, [burst, duration, motion]);
  const energy = useAnimatedStyle(() => {
    const p = burst.get();
    return { opacity: motion ? .8 * Math.sin(Math.PI * p) : 0, transform: [{ translateY: -82 * p }, { skewX: '-13deg' }] };
  }, [motion]);
  return <Animated.View testID="overline-contact-conduit"
    style={[styles.conduit, side === 'player' ? styles.sendLeft : styles.sendRight, energy]} />;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#0A1322', overflow: 'hidden' },
  sky: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  moon: { position: 'absolute', alignSelf: 'center' },
  crossing: { position: 'absolute', top: '28%', width: 46, height: 2, backgroundColor: '#83D4D9A0',
    borderRightWidth: 6, borderRightColor: '#E5FFF1' },
  screen: { flex: 1, minHeight: 0, alignItems: 'center', width: '100%', overflow: 'hidden' },
  masthead: { minHeight: 51, width: '100%', maxWidth: 1120, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', paddingHorizontal: 10, paddingTop: 1, zIndex: 1 },
  station: { alignItems: 'center', flex: 1, minWidth: 0, justifyContent: 'center' },
  kicker: { color: teal, fontFamily: volt.font.technical, fontSize: 8, lineHeight: 12, letterSpacing: .9 },
  title: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 28, lineHeight: 29, letterSpacing: 1.2 },
  stage: { alignSelf: 'center', width: '100%', maxWidth: 1600, overflow: 'hidden' },
  floorCue: { position: 'absolute', bottom: 1, left: '12%', right: '12%', height: 2, flexDirection: 'row', gap: 5 },
  floorLeft: { flex: 1, backgroundColor: '#5E9E9B' },
  floorRight: { flex: 1, backgroundColor: '#A28072' },
  conduit: { position: 'absolute', bottom: 8, height: 68, width: 8, borderLeftWidth: 2, borderLeftColor: '#FFF8EA' },
  sendLeft: { left: '14%', backgroundColor: teal },
  sendRight: { right: '14%', backgroundColor: amber },
  console: { minWidth: 0, paddingTop: 5, gap: 4, paddingBottom: 5 },
  consoleWell: { ...StyleSheet.absoluteFill, backgroundColor: '#0C0D0CE8' },
  healthRow: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 6 },
  health: { flex: 1, minWidth: 0, gap: 4, paddingVertical: 5, paddingHorizontal: 7, backgroundColor: cutline.panel,
    borderWidth: 1, borderLeftWidth: 3, borderColor: cutline.rule, borderLeftColor: cutline.lime },
  rival: { borderRightColor: cutline.red, borderRightWidth: 3, borderLeftWidth: 1, borderLeftColor: cutline.rule },
  callSign: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 3 },
  fighterName: { flex: 1, fontFamily: volt.font.display, fontSize: 12, lineHeight: 15, letterSpacing: .35 },
  hp: { fontFamily: volt.font.display, color: cutline.white, fontSize: 13, lineHeight: 15, fontVariant: ['tabular-nums'] },
  healthTrack: { height: 4, backgroundColor: cutline.rule },
  rivalTrack: { alignItems: 'flex-end' },
  healthFill: { height: '100%' },
  hpTicks: { ...StyleSheet.absoluteFill, flexDirection: 'row', justifyContent: 'space-evenly' },
  hpTick: { width: 1, backgroundColor: cutline.ink },
  exchange: { alignItems: 'center', justifyContent: 'center', width: 55, minHeight: 36, backgroundColor: cutline.paper,
    borderBottomWidth: 1, borderColor: cutline.rule },
  exchangeLabel: { color: cutline.printMuted, fontFamily: volt.font.technical, fontSize: 7, lineHeight: 10, letterSpacing: .4 },
  exchangeIndex: { color: cutline.ink, fontFamily: volt.font.display, fontSize: 22, lineHeight: 23, fontVariant: ['tabular-nums'] },
  uplink: { height: 3, flexDirection: 'row', justifyContent: 'space-between' },
  leftConnector: { height: 1, width: 21, backgroundColor: cutline.edge, transform: [{ skewX: '-25deg' }] },
  rightConnector: { height: 1, width: 21, backgroundColor: cutline.edge, transform: [{ skewX: '-25deg' }] },
  status: { minHeight: 24, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 7,
    backgroundColor: cutline.panel, borderBottomWidth: 1, borderColor: cutline.rule },
  statusCopy: { flex: 1, fontSize: 11, lineHeight: 13 },
  start: { alignSelf: 'center', width: '100%', maxWidth: 380, minHeight: 48 },
  footer: { width: '100%', maxWidth: 742, flex: 1, minHeight: 0, justifyContent: 'center', paddingHorizontal: 10 },
  footerText: { color: '#A6BECF', textAlign: 'center', fontFamily: volt.font.technical, fontSize: 9, lineHeight: 13, letterSpacing: .9 },
});
