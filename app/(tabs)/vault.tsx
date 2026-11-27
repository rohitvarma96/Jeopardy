import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { CHESTS, CHEST_FAMILIES, chestFamilyFor } from '../../src/assets/chests';
import { RewardChest } from '../../src/components/player/RewardChest';
import { AppText } from '../../src/components/ui';
import { CutlinePoster } from '../../src/components/world/CutlinePoster';
import { SceneAction, SceneText, SigilButton, worldColors } from '../../src/components/world/SceneControls';
import { SceneTabs } from '../../src/components/world/SceneTabs';
import { WorldIcon } from '../../src/components/world/WorldIcon';
import { WorldScene } from '../../src/components/world/WorldScene';
import { usePlayerStore } from '../../src/store/player-store';
import { routes } from '../../src/navigation/routes';
import { volt } from '../../src/theme';
import { cutline } from '../../src/theme/cutline';

export default function Vault() {
  const router = useRouter();
  const player = usePlayerStore();
  const [selected, setSelected] = useState(0);
  const [practiceSelected, setPracticeSelected] = useState(0);
  const [section, setSection] = useState<'earned' | 'practice' | null>(null);
  const pending = player.matches.filter((match) => match.capsule && !match.capsule.opened);
  const practice = section === 'practice' || (section === null && pending.length === 0);
  const index = Math.min(selected, Math.max(0, pending.length - 1));
  const record = pending[index];
  const family = CHEST_FAMILIES[practiceSelected];
  const preview = () => router.push({ pathname: routes.chestForge, params: { family, discovery: '1' } });
  const displayed = practice ? family : record ? chestFamilyFor(record.seed, record.matchId) : null;
  const earned = () => {
    if (record) router.push({ pathname: routes.rewards, params: { matchId: record.matchId } });
    else router.navigate(routes.arena);
  };
  return <WorldScene title="Vault" tab footer={<SceneAction label={practice ? 'Preview chest' : record ? 'Inspect chest' : 'Back to Arena'}
    accessibilityLabel={practice ? `Open practice ${CHESTS[family].name}` : record ? 'Inspect earned chest' : 'Enter Arena'}
    icon={practice || record ? 'vault' : 'arena'} disabled={player.status !== 'ready'}
    onPress={practice ? preview : earned} />}>
    {player.status === 'ready' ? <>
      <SceneTabs label="Vault chest types" items={[
        { id: 'earned', label: 'Earned', accessibilityLabel: 'Earned chests', count: pending.length },
        { id: 'practice', label: 'Practice', accessibilityLabel: 'Practice chests', count: CHEST_FAMILIES.length },
      ] as const} selected={practice ? 'practice' : 'earned'} onSelect={setSection} />
      <View style={styles.exhibit}>
        <CutlinePoster tone={displayed ? 'signal' : 'graphite'} word={displayed ? 'VAULT' : undefined} />
        <View style={styles.heading}>
          <AppText style={styles.headline}>{displayed ? CHESTS[displayed].name : 'No earned chests'}</AppText>
          <SceneText>{practice ? 'Practice only. No rewards.'
            : `${pending.length} unopened ${pending.length === 1 ? 'chest' : 'chests'}`}</SceneText>
        </View>
        {displayed ? <RewardChest key={displayed} family={displayed} opened={false} preview={practice} caption={false} onOpen={practice ? preview : earned} />
          : <View style={styles.empty}>
            <WorldIcon name="vault" size={76} color={worldColors.muted} />
            <SceneText muted>Finish a duel to earn a chest.</SceneText>
          </View>}
      </View>
      <View style={styles.selector}>
        <SigilButton icon="back" label={practice ? 'Previous practice chest' : 'Previous earned chest'}
          disabled={practice ? practiceSelected === 0 : index === 0}
          onPress={() => practice ? setPracticeSelected(practiceSelected - 1) : setSelected(index - 1)} />
        <SceneText>{practice ? `${practiceSelected + 1} of ${CHEST_FAMILIES.length}` : record ? `${index + 1} of ${pending.length}` : 'None to open'}</SceneText>
        <SigilButton icon="next" label={practice ? 'Next practice chest' : 'Next earned chest'}
          disabled={practice ? practiceSelected === 3 : index >= pending.length - 1}
          onPress={() => practice ? setPracticeSelected(practiceSelected + 1) : setSelected(index + 1)} />
      </View>
      {!practice ? <SceneText muted style={styles.odds}>Drop rates: 70% common, 25% rare, 5% epic.</SceneText> : null}
    </> : null}
  </WorldScene>;
}
const styles = StyleSheet.create({
  exhibit: { flex: 1, minHeight: 0, overflow: 'hidden', marginTop: 6, backgroundColor: cutline.panel },
  heading: { gap: 2, paddingHorizontal: 10, paddingVertical: 8 },
  headline: { fontFamily: volt.font.display, fontSize: 37, lineHeight: 38, color: worldColors.paper, textTransform: 'uppercase' },
  empty: { flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center', gap: 22 },
  selector: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  odds: { fontSize: 11, lineHeight: 15 },
});
