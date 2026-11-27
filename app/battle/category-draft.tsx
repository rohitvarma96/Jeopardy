import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { categoryCrests } from '../../src/assets/relay-units';
import { AppText } from '../../src/components/ui';
import { PressTravel, RelayGlint, RelaySeal, RelayStroke } from '../../src/components/ui/RelayFeedback';
import { UnitArt, UnitSelection } from '../../src/components/ui/RelayUnit';
import { SceneAction, SceneText, worldColors } from '../../src/components/world/SceneControls';
import { WorldIcon } from '../../src/components/world/WorldIcon';
import { WorldScene } from '../../src/components/world/WorldScene';
import { PrintHeadline } from '../../src/components/world/PrintHeadline';
import { CATEGORIES, getCategory } from '../../src/data/categories';
import { availableCategories } from '../../src/features/category-draft/draft';
import { useMatchSetupStore } from '../../src/features/match-setup/store';
import type { CategoryId } from '../../src/game/types/match';
import { exitPreview } from '../../src/navigation/exitPreview';
import { routes } from '../../src/navigation/routes';
import { cutline } from '../../src/theme/cutline';

export default function CategoryDraft() {
  const router = useRouter();
  const match = useMatchSetupStore((state) => state.match);
  const draft = useMatchSetupStore((state) => state.draft);
  const [choice, setChoice] = useState<CategoryId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { height, fontScale } = useWindowDimensions();
  const compact = height < 720 || fontScale >= 1.5;
  const leave = useCallback(() => {
    useMatchSetupStore.getState().reset();
    exitPreview(routes.arena);
  }, []);
  useFocusEffect(useCallback(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { leave(); return true; });
    return () => subscription.remove();
  }, [leave]));
  const complete = draft?.stage === 'complete';
  const available = draft ? availableCategories(draft) : [];
  const proceed = () => {
    const prepared = useMatchSetupStore.getState().prepareSavedEquipment();
    if (!prepared.ok) { setError(prepared.errors.join(' ')); return; }
    router.replace(routes.versus);
  };
  const commit = () => {
    if (!choice || !draft) throw new Error('Choose an available category before committing the draft.');
    if (draft.stage === 'ban') useMatchSetupStore.getState().ban(choice);
    else useMatchSetupStore.getState().pick(choice);
    setChoice(null);
  };
  return <WorldScene title="Category draft" utilities={false} onBack={leave} backLabel="Cancel draft"
    footer={match && draft ? <SceneAction label={complete ? 'Enter arena' : draft.stage === 'ban' ? 'Ban' : 'Pick'}
      accessibilityLabel={complete ? 'Enter arena' : draft.stage === 'ban' ? 'Confirm ban' : 'Confirm pick'}
      icon={complete ? 'deploy' : draft.stage === 'ban' ? 'ban' : 'pick'}
      variant="signal" style={complete ? styles.enter : styles.commit}
      disabled={!complete && choice === null} onPress={complete ? proceed : commit} /> : undefined}>
    <Stack.Screen options={{ gestureEnabled: false }} />
    {!match || !draft ? <View style={styles.center}><SceneText>Find an opponent before drafting categories.</SceneText>
      <SceneAction label="Arena home" icon="arena" onPress={leave} /></View> : <>
      <View style={styles.heading}>
        <PrintHeadline label={complete ? 'Categories set' : draft.stage === 'ban' ? 'Ban a category' : 'Pick a category'}
          compact={compact} accent={draft.stage === 'ban' ? cutline.red : cutline.lime} />
        <SceneText muted>{complete ? 'Five categories are in play.' : `Against ${match.opponent.name}`}</SceneText>
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Category crests" style={[styles.grid, !compact && styles.spaciousGrid]}>
        {CATEGORIES.map((category) => {
          const art = categoryCrests[category.id];
          const banned = category.id === draft.playerBan || category.id === draft.opponentBan;
          const picked = category.id === draft.playerPick || category.id === draft.opponentPick;
          const included = draft.categories.some((entry) => entry.categoryId === category.id);
          const selected = choice === category.id;
          const status = banned ? 'BANNED' : picked ? 'PICKED' : complete && included ? 'IN MIX' : selected ? 'SELECTED' : '';
          const unavailable = complete || !available.includes(category.id);
          return <Pressable key={category.id} accessibilityRole="radio" accessibilityLabel={`${category.name}${status ? `. ${status}` : ''}`}
            aria-checked={selected || (complete && included)} accessibilityState={{ checked: selected || (complete && included), disabled: unavailable }}
            disabled={unavailable} onPress={() => setChoice(category.id)}
            style={({ pressed }) => [styles.category, (selected || complete && included) && styles.selected, banned && styles.banned,
              picked && styles.picked, pressed && !unavailable && styles.contact]}>
            {({ pressed }) => <>
              {picked ? <RelayGlint color={worldColors.confirmed} /> : null}
              <PressTravel pressed={pressed && !unavailable} pointerEvents="none">
                <UnitArt art={art} size={compact ? 27 : 36} drawSize={compact ? 46 : 54} aboveLabel
                  dormant={banned || complete && !included} />
              </PressTravel>
              <AppText allowFontScaling={false} style={styles.categoryName}>{category.name}</AppText>
              <AppText allowFontScaling={false} style={[styles.categoryStatus, banned && styles.banText, picked && styles.pickText]}>{status || ' '}</AppText>
              {selected ? <UnitSelection color={worldColors.acid} /> : null}
              {banned ? <RelayStroke testID={`draft-ban-${category.id}`} style={styles.banLine} color={cutline.warning} /> : null}
              {picked ? <RelaySeal testID={`draft-pick-${category.id}`} style={styles.pickSeal}>
                <WorldIcon name="equip" size={14} color={worldColors.ink} />
              </RelaySeal> : null}
            </>}
          </Pressable>;
        })}
      </View>
      <View style={styles.inspection}>
        <AppText maxFontSizeMultiplier={1.2} style={styles.choice}>{choice ? getCategory(choice).name : complete ? 'Ready to duel' : 'No selection'}</AppText>
        <SceneText muted>{draft.playerBan && draft.opponentBan
          ? `Banned: ${getCategory(draft.playerBan).name} and ${getCategory(draft.opponentBan).name}.`
          : 'Banned categories cannot appear in the duel.'}</SceneText>
      </View>
      {error ? <><AppText accessibilityRole="alert" style={styles.error}>{error}</AppText>
        <SceneAction label="Repair equipment" icon="armory" variant="outline" onPress={() => { leave(); router.navigate(routes.armory); }} /></> : null}
    </>}
  </WorldScene>;
}
const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', gap: 20 },
  heading: { gap: 5, paddingBottom: 8 },
  grid: { flex: 1, minHeight: 0, flexDirection: 'row', flexWrap: 'wrap', columnGap: '2%', rowGap: 8, alignContent: 'center' },
  spaciousGrid: { paddingVertical: 10 },
  category: { width: '23.5%', minHeight: 84, paddingVertical: 8, alignItems: 'center', justifyContent: 'center', gap: 3, backgroundColor: cutline.panel, borderWidth: 1, borderColor: cutline.edge },
  selected: { borderColor: worldColors.acid, backgroundColor: '#242A19' },
  banned: { borderColor: '#8E4549', backgroundColor: '#211817' },
  picked: { borderColor: worldColors.confirmed, backgroundColor: '#1C2A20' },
  contact: { backgroundColor: cutline.raised },
  categoryName: { color: worldColors.paper, fontFamily: 'BarlowCondensed-ExtraBold', fontSize: 13, lineHeight: 14, textAlign: 'center' },
  categoryStatus: { color: cutline.muted, fontFamily: 'BarlowCondensed-ExtraBold', fontSize: 10, lineHeight: 11, letterSpacing: .3 },
  banLine: { position: 'absolute', top: '39%', left: '12%', width: '80%', height: 3, transform: [{ rotate: '-32deg' }] },
  banText: { color: cutline.warning },
  pickText: { color: worldColors.confirmed },
  pickSeal: { position: 'absolute', top: 3, right: 3, backgroundColor: worldColors.confirmed },
  inspection: { paddingVertical: 8, gap: 3, borderTopWidth: 1, borderColor: cutline.rule },
  choice: { fontFamily: 'BarlowCondensed-ExtraBold', color: worldColors.paper, fontSize: 26, lineHeight: 29 },
  commit: { width: '56%', minWidth: 168, maxWidth: 240, alignSelf: 'center' },
  enter: { width: '100%', maxWidth: 280, alignSelf: 'center' },
  error: { color: '#FFB7CF', fontSize: 12, lineHeight: 17 },
});
