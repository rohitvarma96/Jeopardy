import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { PlayerAvatar } from '../src/components/player/PlayerAvatar';
import { PlayerDataNotice } from '../src/components/player/PlayerDataNotice';
import { AccountPanel } from '../src/components/settings/AccountPanel';
import { AppText, Button, IconSlot, LoadingState, Screen, SelectableCard } from '../src/components/ui';
import { PagedItems } from '../src/components/ui/PagedItems';
import { SceneTabs } from '../src/components/world/SceneTabs';
import { normalizeUsername, PLAYER_AVATARS, usernameError } from '../src/data/player';
import type { AvatarId, PlayerSettings } from '../src/game/types/player';
import { routes } from '../src/navigation/routes';
import { usePlayerStore } from '../src/store/player-store';
import { layout, spacing, typography, volt } from '../src/theme';
import { cutline } from '../src/theme/cutline';

const sections = [
  { id: 'identity', label: 'Name' }, { id: 'avatar', label: 'Avatar' }, { id: 'account', label: 'Account' },
  { id: 'preferences', label: 'Preferences' },
] as const;
const preferences = [
  { key: 'soundEnabled', label: 'Sound effects', description: 'Saved for future audio. Duels are currently silent.' },
  { key: 'reducedMotion', label: 'Reduce motion', description: 'Limit animations. Your device setting always applies.' },
] as const;

export default function Settings() {
  const player = usePlayerStore();
  const [section, setSection] = useState<typeof sections[number]['id']>('identity');
  const [draftName, setDraftName] = useState<string | null>(null);
  const [draftAvatar, setDraftAvatar] = useState<AvatarId | null>(null);
  const [busy, setBusy] = useState<'identity' | 'preference' | null>(null);
  const [notice, setNotice] = useState('');
  const [nameFocused, setNameFocused] = useState(false);
  const username = draftName ?? player.profile.username;
  const avatarId = draftAvatar ?? player.avatarId;
  const problem = usernameError(username);
  const changed = normalizeUsername(username) !== player.profile.username || avatarId !== player.avatarId;
  const savePreference = async (key: keyof PlayerSettings) => {
    setBusy('preference');
    setNotice('');
    try {
      if (await player.saveSettings({ ...player.settings, [key]: !player.settings[key] })) setNotice('Preference saved.');
    } finally { setBusy(null); }
  };

  return (
    <Screen
      title="Settings"
      description="Your name and avatar save to your account. Preferences stay on this phone."
      backHref={routes.career}
      previewLabel={null}
      footer={player.status === 'ready' && (section === 'identity' || section === 'avatar') ? <Button label="Save identity" loading={busy === 'identity'} disabled={!changed || problem !== null || busy !== null} onPress={async () => {
        setBusy('identity');
        setNotice('');
        try {
          if (await player.saveIdentity(username, avatarId)) {
            setDraftName(null); setDraftAvatar(null); setNotice('Identity saved.');
          }
        } finally { setBusy(null); }
      }} /> : null}
    >
      <PlayerDataNotice />
      {player.status === 'ready' ? <>
        <SceneTabs label="Settings sections" items={sections} selected={section} onSelect={setSection} />
        {section === 'identity' ? <View style={styles.page}>
          <View style={styles.identity}>
            <PlayerAvatar username={username} avatarId={avatarId} />
            <AppText variant="heading" style={styles.preview} numberOfLines={2}>{username.trim() || 'Player'}</AppText>
          </View>
          <AppText variant="label" nativeID="player-name-label">Player name</AppText>
          <TextInput
            accessibilityLabel="Player name"
            accessibilityHint="Between 2 and 24 characters. Use Save identity to apply changes."
            value={username}
            onChangeText={(value) => { setDraftName(value); setNotice(''); }}
            onFocus={() => setNameFocused(true)} onBlur={() => setNameFocused(false)}
            editable={busy === null}
            maxLength={24}
            autoCorrect={false}
            autoCapitalize="words"
            returnKeyType="done"
            selectionColor={cutline.lime}
            style={[styles.input, nameFocused && styles.inputFocus]}
          />
          {problem ? <AppText accessibilityRole="alert" style={styles.error}>{problem}</AppText> : null}
        </View> : section === 'avatar'
          ? <PagedItems items={PLAYER_AVATARS} keyExtractor={(item) => item.id} label="Avatars" columns={2} itemHeight={89}
            renderItem={(avatar) => (
              <SelectableCard label={`${avatar.label} avatar`} selected={avatar.id === avatarId}
                disabled={busy !== null} onPress={() => { setDraftAvatar(avatar.id); setNotice(''); }} style={styles.avatarChoice}>
                <IconSlot name={avatar.icon} size="small" />
                <AppText variant="label">{avatar.label}</AppText>
              </SelectableCard>
            )} />
          : section === 'account' ? <View style={styles.page}><AccountPanel /></View>
          : <View style={styles.page}>
            {preferences.map(item => <Preference key={item.key} label={item.label} description={item.description}
              value={player.settings[item.key]} disabled={busy !== null} onPress={() => void savePreference(item.key)} />)}
            {busy === 'preference' ? <LoadingState label="Saving preference..." /> : null}
          </View>}
      </> : null}
      {notice ? <AppText accessibilityLiveRegion="polite">{notice}</AppText> : null}
    </Screen>
  );
}

function Preference({ label, description, value, disabled, onPress }: {
  label: string; description: string; value: boolean; disabled: boolean; onPress: () => void;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityHint={description}
      aria-checked={value} accessibilityState={{ checked: value, disabled }} disabled={disabled} onPress={onPress}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={({ pressed }) => [styles.preference, pressed && !disabled && styles.pressed, focused && styles.preferenceFocus]}>
      <View style={styles.preferenceText}>
        <AppText variant="label">{label}</AppText>
        <AppText variant="caption" tone="secondary">{description}</AppText>
      </View>
      <View style={[styles.toggle, value && styles.toggleOn]} pointerEvents="none" aria-hidden>
        <View style={[styles.thumb, value && styles.thumbOn]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: layout.touchTarget, color: cutline.white, backgroundColor: cutline.panel,
    borderColor: cutline.edge, borderWidth: 1,
    padding: spacing.small, fontSize: typography.body,
  },
  inputFocus: { borderColor: cutline.lime },
  error: { color: cutline.warning },
  avatarChoice: { minWidth: 0, padding: 6, gap: 3 },
  page: { flex: 1, minHeight: 0, gap: spacing.small },
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.small, backgroundColor: cutline.panel, padding: 8 },
  preview: { color: cutline.white, fontFamily: volt.font.display, flex: 1, minWidth: 0 },
  preference: { minHeight: layout.touchTarget, flexDirection: 'row', alignItems: 'center', gap: spacing.small,
    padding: 7, borderWidth: 1, borderColor: cutline.rule, backgroundColor: cutline.panel },
  preferenceText: { flex: 1, minWidth: 0, gap: spacing.xsmall },
  preferenceFocus: { borderColor: cutline.white },
  pressed: { backgroundColor: cutline.raised },
  toggle: { width: 40, height: 23, borderWidth: 1, borderColor: cutline.edge, padding: 3, justifyContent: 'center' },
  toggleOn: { borderColor: cutline.lime, backgroundColor: cutline.lime },
  thumb: { width: 14, height: 14, backgroundColor: cutline.muted },
  thumbOn: { alignSelf: 'flex-end', backgroundColor: cutline.ink },
});
