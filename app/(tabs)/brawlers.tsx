import { useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { humanFighters } from '../../src/assets/human-fighters';
import { getCollectible } from '../../src/data/collectibles';
import { FIGHTERS, getFighter } from '../../src/data/fighters';
import { usePlayerStore } from '../../src/store/player-store';
import type { FighterId } from '../../src/game/types/fighter';
import { volt } from '../../src/theme';
import { cutline } from '../../src/theme/cutline';
import { AppText } from '../../src/components/ui';
import { RelayGlint, RelaySeal, RelayStroke } from '../../src/components/ui/RelayFeedback';
import { BrawlerStage, hasAuthoredPerformance } from '../../src/components/world/BrawlerStage';
import { CutlinePoster } from '../../src/components/world/CutlinePoster';
import { SceneAction, SceneText, SigilButton, worldColors } from '../../src/components/world/SceneControls';
import { WorldIcon } from '../../src/components/world/WorldIcon';
import { WorldOverlay } from '../../src/components/world/WorldOverlay';
import { WorldScene } from '../../src/components/world/WorldScene';

export default function Brawlers() {
  const player = usePlayerStore();
  const [choice, setChoice] = useState<FighterId | null>(null);
  const [details, setDetails] = useState(false);
  const [saving, setSaving] = useState(false);
  const write = useRef(false);
  const [sealed, setSealed] = useState<FighterId | null>(null);
  const { height, fontScale } = useWindowDimensions();
  const selected = choice ?? player.fighterId;
  const fighter = getFighter(selected);
  const owned = player.collectionIds.includes(`fighter:${selected}`);
  const equipped = selected === player.fighterId;
  const rarity = getCollectible(`fighter:${selected}`).rarity;
  const compact = height < 720 || fontScale >= 1.5;
  return <WorldScene title="Brawlers" tab footer={<View style={styles.actions}>
    <SigilButton icon="info" label="Inspect Brawler details" onPress={() => setDetails(true)} />
    <SceneAction label={!owned ? 'Locked' : equipped ? 'Equipped' : 'Equip Brawler'} icon={!owned ? 'lock' : 'equip'}
      accessibilityLabel={!owned ? 'Locked' : equipped ? 'Equipped' : `Equip ${fighter.name}`}
      disabled={player.status !== 'ready' || !owned || equipped} loading={saving} style={styles.equip}
      onPress={async () => {
        if (write.current) return;
        write.current = true;
        setSealed(null);
        setSaving(true);
        try {
          if (await player.saveFighter(selected)) setSealed(selected);
        } finally { write.current = false; setSaving(false); }
      }} />
  </View>}>
    {player.status === 'ready' ? <>
      <View style={styles.profile}>
        <CutlinePoster tone="signal" word={`0${FIGHTERS.indexOf(fighter) + 1}`} compact={compact} style={styles.poster} />
        <View style={styles.heading}>
          <View style={styles.headingCopy}>
            <AppText maxFontSizeMultiplier={1.2} style={[styles.name, compact && styles.compactName]}>{fighter.name.toUpperCase()}</AppText>
            <AppText maxFontSizeMultiplier={1.2} style={styles.status}>{rarity.charAt(0).toUpperCase() + rarity.slice(1)} · {owned ? equipped ? 'Equipped' : 'Owned' : 'Locked'}</AppText>
          </View>
          <View style={styles.headingMark}>
            <WorldIcon name={equipped ? 'equip' : owned ? 'brawlers' : 'lock'}
              color={cutline.white} size={28} />
            {sealed === selected && equipped ? <RelaySeal testID="brawler-equip-seal" style={styles.equipSeal}>
              <WorldIcon name="equip" size={28} color={worldColors.ink} />
            </RelaySeal> : null}
          </View>
        </View>
        <BrawlerStage fighterId={selected} interactive={hasAuthoredPerformance(selected)} animated={hasAuthoredPerformance(selected) && !details} />
      </View>
      <View style={styles.bio}>
        <AppText maxFontSizeMultiplier={1.2} style={styles.passive}>{fighter.passive.name}</AppText>
        {!compact ? <SceneText muted>{fighter.role}</SceneText> : null}
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Brawler portraits" style={styles.rail}>
        {FIGHTERS.map((entry) => {
          const collected = player.collectionIds.includes(`fighter:${entry.id}`);
          return <Pressable key={entry.id} accessibilityRole="radio" accessibilityLabel={entry.name}
            accessibilityHint={collected ? 'Owned Brawler. Inspect before equipping.' : 'Locked Brawler. Inspect how to collect.'}
            aria-checked={selected === entry.id} accessibilityState={{ checked: selected === entry.id, disabled: saving }} disabled={saving}
            onPress={() => { setChoice(entry.id); setSealed(null); }}
            style={({ pressed }) => [styles.portrait, selected === entry.id && styles.selected, pressed && !saving && styles.contact]}>
            <Image source={humanFighters[entry.id].source} accessible={false} resizeMode="cover"
              style={[styles.portraitArt, !collected && { opacity: 0.65 }]} />
            {sealed === entry.id && player.fighterId === entry.id ? <RelayGlint color={worldColors.confirmed} /> : null}
            {(!collected || player.fighterId === entry.id) ? <View style={styles.portraitState}>
              <WorldIcon name={collected ? 'equip' : 'lock'} size={12} color={collected ? cutline.lime : cutline.white} />
            </View> : null}
            {selected === entry.id ? <RelayStroke style={styles.notch} color={worldColors.acid} /> : null}
          </Pressable>;
        })}
      </View>
    </> : null}
    {details ? <WorldOverlay title={fighter.name} onClose={() => setDetails(false)}>
      <AppText style={styles.detailHeading}>{fighter.passive.name}</AppText>
      <SceneText>{fighter.passive.description}</SceneText>
      <SceneText muted>{fighter.role}. {owned ? 'Rarity does not affect combat.' : 'Find this Brawler in an earned chest.'}</SceneText>
    </WorldOverlay> : null}
  </WorldScene>;
}
const styles = StyleSheet.create({
  profile: { flex: 1, minHeight: 0, overflow: 'hidden' },
  poster: { top: 0 },
  heading: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingHorizontal: 10, paddingVertical: 6 },
  headingCopy: { flex: 1 },
  headingMark: { width: 33, height: 33, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: cutline.glassRule, backgroundColor: cutline.glass },
  equipSeal: { ...StyleSheet.absoluteFill, backgroundColor: worldColors.confirmed },
  name: { fontFamily: volt.font.display, color: cutline.white, fontSize: 48, lineHeight: 46, letterSpacing: -.7 },
  compactName: { fontSize: 32, lineHeight: 33 },
  status: { color: cutline.muted, fontSize: 12, lineHeight: 16 },
  bio: { minHeight: 28, paddingVertical: 4, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 5 },
  passive: { color: cutline.white, fontFamily: volt.font.display, fontSize: 19, lineHeight: 21 },
  rail: { flexDirection: 'row', gap: 2 },
  portrait: { flex: 1, minWidth: 48, height: 64, borderWidth: 1, borderColor: cutline.rule, backgroundColor: cutline.raised, overflow: 'hidden' },
  selected: { borderColor: worldColors.acid, backgroundColor: '#363C2D' },
  contact: { opacity: .78 },
  notch: { position: 'absolute', bottom: 0, left: 0, width: '55%', height: 3 },
  portraitArt: { position: 'absolute', top: -4, left: 0, width: '100%', height: 145 },
  portraitState: { position: 'absolute', right: 2, bottom: 2, backgroundColor: worldColors.ink },
  actions: { flexDirection: 'row', gap: 8 },
  equip: { flex: 1 },
  detailHeading: { color: worldColors.acid, fontFamily: volt.font.display, fontSize: 30 },
});
