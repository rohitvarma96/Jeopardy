import { useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { CATEGORIES, getCategory } from '../../data/categories';
import type { SeatSnapshot } from '../../features/online-match/protocol';
import { useSecondsLeft } from '../../features/online-match/source';
import { useOnlineMatchStore } from '../../features/online-match/store';
import type { CategoryId } from '../../game/types/match';
import { volt } from '../../theme';
import { cutline } from '../../theme/cutline';
import { AppText } from '../ui';
import { PrintHeadline } from '../world/PrintHeadline';
import { SceneAction, SceneText, worldColors } from '../world/SceneControls';
import { WorldIcon } from '../world/WorldIcon';

/**
 * The online draft: both players ban at the same time, then pick at the same time, each against a
 * 10-second clock (the server chooses for anyone who does not). The rival's choice stays hidden
 * until the stage closes; you only see that they have locked in.
 */
export function OnlineDraft({ snapshot }: { snapshot: SeatSnapshot }) {
  const draft = snapshot.draft!;
  const rival = snapshot.rival?.name ?? 'Rival';
  const error = useOnlineMatchStore((state) => state.error);
  const [choice, setChoice] = useState<CategoryId | null>(null);
  const seconds = useSecondsLeft(draft.endsAt);
  const { height, fontScale } = useWindowDimensions();
  const compact = height < 720 || fontScale >= 1.5;
  const banning = draft.stage === 'ban';
  const mine = banning ? draft.myBan : draft.myPick;
  const banned = [draft.myBan, draft.rivalBan].filter((id): id is CategoryId => id !== null && !banning);
  const status = mine
    ? draft.rivalLocked ? 'Both locked in.' : `Locked in. Waiting for ${rival}...`
    : draft.rivalLocked ? `${rival} has chosen. Your move.` : `Choose before the clock runs out, or one is chosen for you.`;

  return <View style={styles.body}>
    <View style={styles.heading}>
      <PrintHeadline label={banning ? 'BAN ONE.' : 'PICK ONE.'} compact={compact} accent={banning ? cutline.red : cutline.lime} />
      <View style={styles.headRow}>
        <SceneText muted>{`YOU / VS / ${rival}`}</SceneText>
        <AppText accessibilityLabel={`${seconds} seconds left`} style={[styles.clock, seconds <= 3 && styles.urgent]}>{seconds}</AppText>
      </View>
    </View>
    <View style={styles.grid}>
      {CATEGORIES.map((category) => {
        const isBanned = banned.includes(category.id);
        const locked = category.id === mine;
        const selected = !mine && choice === category.id;
        const available = draft.options.includes(category.id) && !mine;
        const label = locked ? banning ? 'YOUR BAN' : 'YOUR PICK' : isBanned ? 'BANNED' : selected ? 'SELECTED' : ' ';
        return <Pressable key={category.id} accessibilityRole="radio"
          accessibilityLabel={`${category.name}${label.trim() ? `. ${label.toLowerCase()}` : ''}`}
          accessibilityState={{ checked: selected || locked, disabled: !available }} disabled={!available}
          onPress={() => setChoice(category.id)}
          style={[styles.category, (selected || (locked && !banning)) && styles.selected, (isBanned || (locked && banning)) && styles.banned]}>
          <WorldIcon name={category.id} size={compact ? 27 : 34}
            color={isBanned || (locked && banning) ? '#FF7FAB' : selected || locked ? worldColors.acid : worldColors.paper} />
          <AppText allowFontScaling={false} style={styles.name}>{category.name === 'Movies & TV' ? 'SCREEN' : category.name.toUpperCase()}</AppText>
          <AppText allowFontScaling={false} style={[styles.mark, (isBanned || (locked && banning)) && styles.pinkMark]}>{label}</AppText>
        </Pressable>;
      })}
    </View>
    <View style={styles.footer}>
      <AppText maxFontSizeMultiplier={1.2} style={styles.choice}>
        {mine ? getCategory(mine).name.toUpperCase() : choice ? getCategory(choice).name.toUpperCase() : banning ? 'CHOOSE A BAN' : 'CHOOSE A PICK'}
      </AppText>
      <SceneText muted>{status}</SceneText>
      {error ? <AppText accessibilityRole="alert" style={styles.error}>{error.message}</AppText> : null}
      <SceneAction label={mine ? 'Locked' : banning ? 'Ban' : 'Pick'} accessibilityLabel={banning ? 'Confirm ban' : 'Confirm pick'}
        icon={banning ? 'ban' : 'pick'} variant="signal" style={styles.commit} disabled={!!mine || choice === null}
        onPress={() => {
          if (!choice) return;
          if (banning) useOnlineMatchStore.getState().ban(choice);
          else useOnlineMatchStore.getState().pick(choice);
        }} />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  body: { flex: 1, minHeight: 0, gap: 8 },
  heading: { gap: 4 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  clock: { color: worldColors.acid, fontFamily: volt.font.display, fontSize: 34, lineHeight: 36, minWidth: 44, textAlign: 'right' },
  urgent: { color: worldColors.pink },
  grid: { flex: 1, minHeight: 0, flexDirection: 'row', flexWrap: 'wrap', columnGap: '2%', rowGap: 8, alignContent: 'center' },
  category: { width: '23.5%', minHeight: 84, paddingVertical: 8, alignItems: 'center', justifyContent: 'center', gap: 3, backgroundColor: '#10131ADD', borderWidth: 1, borderColor: '#748398' },
  selected: { borderWidth: 2, borderColor: worldColors.acid, backgroundColor: '#EEFA3614' },
  banned: { opacity: 0.7, borderColor: worldColors.pink, backgroundColor: '#FF287B16' },
  name: { color: worldColors.paper, fontSize: 8, lineHeight: 12, textAlign: 'center' },
  mark: { color: worldColors.acid, fontSize: 7, lineHeight: 10, fontFamily: volt.font.technical },
  pinkMark: { color: '#FF7FAB' },
  footer: { gap: 6 },
  choice: { fontFamily: volt.font.display, color: worldColors.acid, fontSize: 26, lineHeight: 29 },
  error: { color: '#FFB7CF', fontSize: 12, lineHeight: 17 },
  commit: { width: '56%', minWidth: 168, maxWidth: 240, alignSelf: 'center' },
});
