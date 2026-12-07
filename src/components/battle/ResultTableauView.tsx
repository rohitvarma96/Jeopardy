import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { getFighter } from '../../data/fighters';
import type { MatchRecord } from '../../game/rewards';
import type { PlayerProfile } from '../../game/types/player';
import { FighterArt } from '../fighters/FighterArt';
import { volt } from '../../theme';
import { cutline } from '../../theme/cutline';
import { AppText } from '../ui/AppText';
import { CutlinePoster } from '../world/CutlinePoster';
import { SceneText, worldColors } from '../world/SceneControls';

const clamp = (value: number) => {
  'worklet';
  return Math.max(0, Math.min(1, value));
};

const DECIDED_BY = { hp: 'HEALTH', correct: 'CORRECT ANSWERS', speed: 'SPEED' } as const;

export function ResultTableauView({ record, account, progress }: {
  record: MatchRecord; account?: PlayerProfile; progress: SharedValue<number>;
}) {
  const forfeit = record.outcome.reason === 'forfeit', won = record.outcome.winner === 'player';
  // Practice earns nothing and is not saved.
  const practice = record.mode === 'practice';
  // Friendly matches against a friend pay XP only (no coins or chest).
  const friendly = record.mode === 'friendly';
  const drew = record.outcome.winner === null;
  const [size, setSize] = useState({ width: 300, height: 240 });
  const fighter = getFighter(record.fighters[record.outcome.winner ?? 'player'].fighterId);
  const artHeight = Math.max(1, Math.min(size.height - 8, size.width * 1.4));
  const wordSize = Math.max(26, Math.min(82, size.width * .24, size.height * .3));
  const wordTop = Math.max(12, size.height - artHeight + artHeight * .29);
  const banner = useAnimatedStyle(() => {
    const p = clamp(progress.get() / .4);
    return { opacity: .35 + p * .65, transform: [{ translateX: (1 - p) * -36 }, { skewX: '-18deg' }] };
  });
  const portrait = useAnimatedStyle(() => {
    const p = clamp((progress.get() - .08) / .64);
    return { opacity: .3 + p * .7, transform: [{ translateX: (1 - p) * (won ? 26 : 9) }] };
  });
  const word = useAnimatedStyle(() => {
    const p = clamp((progress.get() - .08) / .3);
    return { opacity: .3 + p * .7, transform: [{ translateX: -16 * (1 - p) }] };
  });
  const receipt = useAnimatedStyle(() => ({
    opacity: .6 + clamp((progress.get() - .38) / .62) * .4,
    transform: [{ translateY: (1 - clamp((progress.get() - .38) / .62)) * 8 }],
  }));
  const after = account ? account.xp / account.xpForNextLevel : 0;
  const before = account && record.levelBefore === record.levelAfter
    ? Math.max(0, account.xp - record.xp) / account.xpForNextLevel : 0;
  const fill = useAnimatedStyle(() => ({
    width: `${(before + (after - before) * clamp((progress.get() - .45) / .55)) * 100}%`,
  }));
  const accuracy = Math.round(record.fighters.player.stats.correct / Math.max(1,
    record.fighters.player.stats.correct + record.fighters.player.stats.wrong + record.fighters.player.stats.timeouts) * 100);
  const title = forfeit ? won ? 'WON BY FORFEIT' : 'FORFEIT' : drew ? 'DRAW' : won ? 'VICTORY' : 'DEFEAT';
  const decided = record.outcome.reason === 'decision' ? `DECISION ON ${DECIDED_BY[record.outcome.decidedBy ?? 'hp']}`
    : record.outcome.reason === 'draw' ? 'LEVEL ON HP, CORRECT AND SPEED' : record.outcome.reason === 'knockout' ? 'KNOCKOUT' : null;
  return <View style={styles.root}>
    <View testID="result-tableau" style={styles.poster} onLayout={event => {
      const { width, height } = event.nativeEvent.layout;
      if (width > 0 && height > 0) setSize(current => current.width === width && current.height === height ? current : { width, height });
    }}>
      <CutlinePoster tone="signal" />
      <Animated.View pointerEvents="none" style={[styles.ink, {
        top: wordTop - 8, height: wordSize * 1.15,
        backgroundColor: '#F6F5ED27',
      }, banner]} />
      <View pointerEvents="none" style={styles.ground} />
      <Animated.View style={[styles.portrait, portrait]}>
        <FighterArt fighterId={fighter.id} height={artHeight} />
      </Animated.View>
      <Animated.View pointerEvents="none" style={[styles.headline, { top: wordTop }, word]}>
        <AppText accessibilityRole="header" accessibilityLabel={title} allowFontScaling={false}
          style={[styles.title, { fontSize: forfeit ? wordSize * .65 : wordSize, lineHeight: wordSize * 1.04 }]}>{title}</AppText>
      </Animated.View>
      <View style={styles.identity}>
        <AppText maxFontSizeMultiplier={1.2} style={styles.winnerName}>{fighter.name.toUpperCase()}</AppText>
        <AppText allowFontScaling={false} style={styles.micro}>{won || drew ? 'Your Brawler' : 'Rival Brawler'}</AppText>
        {decided ? <AppText testID="result-decision" allowFontScaling={false} style={styles.micro}>{decided}</AppText> : null}
      </View>
    </View>
    <SceneText>{won ? 'You defeated' : drew ? 'You drew with' : 'You lost to'} {record.fighters.opponent.name}</SceneText>
    <View style={styles.scoreboard}>
      {[['Damage', record.fighters.player.score], ['Accuracy', `${accuracy}%`], ['Best combo', record.fighters.player.bestCombo]].map(([label, value]) =>
        <View key={label} style={styles.stat}><AppText allowFontScaling={false} style={styles.value}>{value}</AppText>
          <AppText allowFontScaling={false} style={styles.micro}>{label}</AppText></View>)}
    </View>
    <Animated.View testID="saved-result-receipt" style={[styles.receipt, receipt]}>
      <SceneText>{practice ? 'Practice match' : friendly ? `Friendly match · +${record.xp} XP`
        : `${record.mode === 'open' ? 'Open challenge · ' : ''}+${record.xp} XP · +${record.coins} coins`}</SceneText>
      <AppText maxFontSizeMultiplier={1.2} style={styles.savedLevel}>{practice ? 'Practice: no rewards.' : forfeit ? 'No reward chest for forfeits.'
        : record.levelAfter > record.levelBefore ? `Level up: ${record.levelBefore} to ${record.levelAfter}`
        : friendly ? `Friendly: XP only · Level ${record.levelAfter}` : `Saved · Level ${record.levelAfter}`}</AppText>
      {account ? <View accessible accessibilityRole="progressbar" accessibilityLabel="Saved account XP"
        aria-valuemin={0} aria-valuemax={account.xpForNextLevel} aria-valuenow={account.xp}
        aria-valuetext={`Level ${account.level}: ${account.xp} of ${account.xpForNextLevel} XP`}
        accessibilityValue={{ min: 0, max: account.xpForNextLevel, now: account.xp, text: `Level ${account.level}: ${account.xp} of ${account.xpForNextLevel} XP` }}>
        <View style={styles.track}><Animated.View testID="saved-xp-fill" style={[styles.fill, fill]} /></View>
        <AppText allowFontScaling={false} style={styles.micro}>{account.xp} of {account.xpForNextLevel} XP to level {account.level + 1}</AppText>
      </View> : null}
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 0, gap: 7 },
  poster: { flex: 1, minHeight: 88, overflow: 'hidden' },
  ink: { position: 'absolute', left: '-7%', width: '87%' },
  ground: { position: 'absolute', bottom: 1, right: '9%', width: '62%', height: 7, borderRadius: 100, backgroundColor: '#050811B0' },
  portrait: { position: 'absolute', right: 0, top: 0, bottom: 0, width: '84%', alignItems: 'center', justifyContent: 'flex-end' },
  headline: { position: 'absolute', left: '3%', right: '2%' },
  title: { color: cutline.white, fontFamily: volt.font.display, letterSpacing: -1.5 },
  identity: { position: 'absolute', left: 0, bottom: '5%', maxWidth: '68%', padding: 6, borderLeftWidth: 2, borderLeftColor: cutline.lime, backgroundColor: cutline.ink },
  winnerName: { color: worldColors.paper, fontFamily: 'BarlowCondensed-ExtraBold', fontSize: 24, lineHeight: 26 },
  micro: { color: worldColors.muted, fontSize: 11, lineHeight: 14 },
  scoreboard: { flexDirection: 'row', gap: 6, borderTopWidth: 1, borderTopColor: cutline.rule, paddingTop: 6 },
  stat: { flex: 1, alignItems: 'center' },
  value: { color: worldColors.paper, fontFamily: 'BarlowCondensed-ExtraBold', fontSize: 27, lineHeight: 29 },
  receipt: { gap: 4, padding: 6, backgroundColor: cutline.panel },
  savedLevel: { color: cutline.muted, fontSize: 12, lineHeight: 15 },
  track: { height: 4, backgroundColor: cutline.rule, overflow: 'hidden', marginBottom: 3 },
  fill: { height: '100%', backgroundColor: worldColors.acid },
});
