import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { PlayerAvatar } from '../src/components/player/PlayerAvatar';
import { AccountPanel } from '../src/components/settings/AccountPanel';
import { SettingsHeading, SettingsNotice, ToggleRow } from '../src/components/settings/SettingsParts';
import { AppText } from '../src/components/ui';
import { SceneAction, SceneTabs, SceneText, worldColors } from '../src/components/world/SceneControls';
import { WorldScene } from '../src/components/world/WorldScene';
import { normalizeUsername, PLAYER_AVATARS, usernameError } from '../src/data/player';
import type { AvatarId, PlayerSettings } from '../src/game/types/player';
import { routes } from '../src/navigation/routes';
import { usePlayerStore } from '../src/store/player-store';
import { volt } from '../src/theme';

type SettingsTab = 'profile' | 'account' | 'preferences';
const TABS = [
  { id: 'profile', label: 'Profile' },
  { id: 'account', label: 'Account' },
  { id: 'preferences', label: 'Preferences' },
] as const;

const PREFERENCES = [
  { key: 'reducedMotion', label: 'Reduce motion', description: "Calmer battles: less shaking and flashing. If your phone's own Reduce Motion is on, the game always follows it." },
  { key: 'soundEnabled', label: 'Sound effects', description: 'For sounds still to come. The game is silent for now.' },
] as const;

/**
 * Settings: three tabs under one title, each a single fixed screen. Profile (name and avatar, saved
 * to the account with one button), Account (sign-in, tester tools, deletion) and Preferences (saved
 * at once, on this phone only). Unsaved profile edits survive switching tabs.
 */
export default function Settings() {
  const router = useRouter();
  const player = usePlayerStore();
  const [tab, setTab] = useState<SettingsTab>('profile');
  const [draftName, setDraftName] = useState<string | null>(null);
  const [draftAvatar, setDraftAvatar] = useState<AvatarId | null>(null);
  const [busy, setBusy] = useState<'profile' | 'preference' | null>(null);
  const [notice, setNotice] = useState<{ tab: SettingsTab; text: string } | null>(null);
  const username = draftName ?? player.profile.username;
  const avatarId = draftAvatar ?? player.avatarId;
  const problem = usernameError(username);
  const changed = normalizeUsername(username) !== player.profile.username || avatarId !== player.avatarId;
  const leave = () => router.canGoBack() ? router.back() : router.replace(routes.arena);

  const saveProfile = async () => {
    setBusy('profile');
    setNotice(null);
    try {
      if (await player.saveIdentity(username, avatarId)) {
        setDraftName(null);
        setDraftAvatar(null);
        setNotice({ tab: 'profile', text: 'Profile saved.' });
      }
    } finally { setBusy(null); }
  };
  const togglePreference = async (key: keyof PlayerSettings) => {
    setBusy('preference');
    setNotice(null);
    try {
      if (await player.saveSettings({ ...player.settings, [key]: !player.settings[key] })) setNotice({ tab: 'preferences', text: 'Preference saved.' });
    } finally { setBusy(null); }
  };

  return <WorldScene title="Settings" utilities={false} onBack={leave} backLabel="Back"
    footer={tab === 'profile' && player.status === 'ready' ? <SceneAction label="Save profile" icon="equip"
      disabled={!changed || problem !== null || busy !== null} loading={busy === 'profile'} onPress={saveProfile} /> : null}>
    <SceneTabs label="Settings sections" tabs={TABS} selected={tab} onSelect={(next) => { setTab(next); setNotice(null); }} />
    <View testID={`settings-${tab}`} style={styles.panel}>
      {tab === 'profile' ? <>
        <View style={styles.identity}>
          <PlayerAvatar username={username} avatarId={avatarId} appearance="volt" />
          <View style={styles.identityCopy}>
            <AppText numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.name}>{normalizeUsername(username) || 'Your name'}</AppText>
            <SceneText muted>{changed ? 'Not saved yet' : 'How opponents see you'}</SceneText>
          </View>
        </View>

        <View style={styles.group}>
          <SettingsHeading nativeID="player-name-label">Player name</SettingsHeading>
          <TextInput accessibilityLabel="Player name" accessibilityHint="Between 2 and 24 characters. Use Save profile to apply changes."
            value={username} onChangeText={(value) => { setDraftName(value); setNotice(null); }}
            editable={busy === null} maxLength={24} autoCorrect={false} autoCapitalize="words" returnKeyType="done"
            selectionColor={worldColors.acid} style={styles.input} />
          {problem ? <SettingsNotice problem>{problem}</SettingsNotice> : <SceneText muted style={styles.hint}>2 to 24 characters</SceneText>}
        </View>

        <View style={styles.group}>
          <SettingsHeading>Avatar</SettingsHeading>
          <View accessibilityRole="radiogroup" accessibilityLabel="Avatars" style={styles.avatars}>
            {PLAYER_AVATARS.map((avatar) => {
              const selected = avatar.id === avatarId;
              return <Pressable key={avatar.id} accessibilityRole="radio" accessibilityLabel={`${avatar.label} avatar`}
                accessibilityState={{ checked: selected, disabled: busy !== null }} disabled={busy !== null}
                onPress={() => { setDraftAvatar(avatar.id); setNotice(null); }}
                style={({ pressed }) => [styles.avatar, selected && styles.avatarSelected, pressed && styles.pressed]}>
                <Ionicons name={avatar.icon} size={26} color={selected ? worldColors.ink : worldColors.acid} />
                <AppText allowFontScaling={false} style={[styles.avatarLabel, selected && styles.avatarLabelSelected]}>{avatar.label.toUpperCase()}</AppText>
              </Pressable>;
            })}
          </View>
        </View>
      </> : tab === 'account' ? <AccountPanel /> : <>
        {PREFERENCES.map((item) => <ToggleRow key={item.key} label={item.label} description={item.description}
          value={player.settings[item.key]} disabled={busy !== null} onPress={() => void togglePreference(item.key)} />)}
        <SceneText muted style={styles.hint}>Preferences save straight away and stay on this phone.</SceneText>
      </>}
      {notice?.tab === tab ? <SettingsNotice>{notice.text}</SettingsNotice> : null}
    </View>
  </WorldScene>;
}

const styles = StyleSheet.create({
  panel: { flex: 1, minHeight: 0, gap: 18 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  identityCopy: { flex: 1, minWidth: 0 },
  name: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 30, lineHeight: 33 },
  group: { gap: 8 },
  input: {
    minHeight: 52, paddingHorizontal: 14, color: worldColors.paper, fontSize: 17,
    backgroundColor: '#10131AEE', borderWidth: 1, borderColor: '#677183', borderLeftWidth: 3, borderLeftColor: worldColors.pink,
  },
  hint: { fontSize: 12, lineHeight: 17 },
  avatars: { flexDirection: 'row', gap: 8 },
  avatar: {
    flex: 1, minHeight: 76, alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: '#10131ADD', borderWidth: 1, borderColor: '#677183',
  },
  avatarSelected: { backgroundColor: worldColors.acid, borderColor: worldColors.acid },
  avatarLabel: { color: worldColors.paper, fontFamily: volt.font.technical, fontSize: 9, letterSpacing: 0.5 },
  avatarLabelSelected: { color: worldColors.ink },
  pressed: { transform: [{ translateY: 2 }], opacity: 0.85 },
});
