import { useState } from 'react';
import * as AppleAuthentication from 'expo-apple-authentication';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { PlayerAvatar } from '../src/components/player/PlayerAvatar';
import { PlayerDataNotice } from '../src/components/player/PlayerDataNotice';
import { AppText, Button, Card, IconSlot, LoadingState, Screen, SelectableCard } from '../src/components/ui';
import { PagedItems } from '../src/components/ui/PagedItems';
import { normalizeUsername, PLAYER_AVATARS, usernameError } from '../src/data/player';
import type { AvatarId, PlayerSettings } from '../src/game/types/player';
import { routes } from '../src/navigation/routes';
import { runningCodeLabel } from '../src/services/app-updates';
import { grantSampleMatch } from '../src/services/progression';
import { useTestTools } from '../src/services/test-tools';
import { useAccountStore } from '../src/store/account-store';
import { usePlayerStore } from '../src/store/player-store';
import { colors, layout, radii, spacing, typography } from '../src/theme';

export default function Settings() {
  const player = usePlayerStore();
  const [draftName, setDraftName] = useState<string | null>(null);
  const [draftAvatar, setDraftAvatar] = useState<AvatarId | null>(null);
  const [busy, setBusy] = useState<'identity' | 'preference' | null>(null);
  const [notice, setNotice] = useState('');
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
      description="Your name and avatar are saved to your account. Preferences stay on this device."
      backHref={routes.career}
      previewLabel={null}
      footer={player.status === 'ready' ? <Button label="Save identity" loading={busy === 'identity'} disabled={!changed || problem !== null || busy !== null} onPress={async () => {
        setBusy('identity');
        setNotice('');
        try {
          if (await player.saveIdentity(username, avatarId)) {
            setDraftName(null); setDraftAvatar(null); setNotice('Identity saved.');
          }
        } finally { setBusy(null); }
      }} /> : null}
      pages={player.status === 'ready' ? [
      { id: 'identity', label: 'Name', content: <Card title="Player identity" style={styles.page}>
        <PlayerAvatar username={username} avatarId={avatarId} />
        <AppText variant="label" nativeID="player-name-label">Player name</AppText>
        <TextInput
          accessibilityLabel="Player name"
          accessibilityHint="Between 2 and 24 characters. Use Save identity to apply changes."
          value={username}
          onChangeText={(value) => { setDraftName(value); setNotice(''); }}
          editable={busy === null}
          maxLength={24}
          autoCorrect={false}
          autoCapitalize="words"
          returnKeyType="done"
          selectionColor={colors.gold}
          style={styles.input}
        />
        {problem ? <AppText accessibilityRole="alert">{problem}</AppText> : null}
      </Card> },
      { id: 'avatar', label: 'Avatar', content: <>
        <AppText variant="label">Avatar</AppText>
        <PagedItems items={PLAYER_AVATARS} keyExtractor={(item) => item.id} label="Avatars" columns={2} itemHeight={104}
          renderItem={(avatar) => (
            <SelectableCard key={avatar.id} label={`${avatar.label} avatar`} selected={avatar.id === avatarId}
              disabled={busy !== null} onPress={() => { setDraftAvatar(avatar.id); setNotice(''); }} style={styles.avatarChoice}>
              <IconSlot name={avatar.icon} size="small" />
              <AppText variant="label">{avatar.label}</AppText>
            </SelectableCard>
          )} />
      </> },
      { id: 'account', label: 'Account', content: <AccountCard /> },
      { id: 'preferences', label: 'Preferences', content: <>
        <PagedItems items={[
          { key: 'soundEnabled', label: 'Sound effects', description: 'Future audio only. This prototype is silent.' },
          { key: 'reducedMotion', label: 'Reduce motion', description: 'Disable combat motion. System reduction always takes priority.' },
        ] as const} keyExtractor={(item) => item.key} label="Preferences" itemHeight={130}
          renderItem={(item) => <Preference label={item.label} description={item.description}
            value={player.settings[item.key]} disabled={busy !== null} onPress={() => void savePreference(item.key)} />} />
        {busy === 'preference' ? <LoadingState label="Saving preference..." /> : null}
        <AppText variant="caption" tone="secondary">Preferences save immediately.</AppText>
      </> },
      ] : undefined}
    >
      <PlayerDataNotice />
      {notice ? <AppText accessibilityLiveRegion="polite">{notice}</AppText> : null}
    </Screen>
  );
}

const PROVIDER_LABELS: Record<string, string> = { guest: 'This device', google: 'Google', apple: 'Apple' };

/** The online account behind this install: link Apple/Google, switch accounts, or delete it. */
function AccountCard() {
  const account = useAccountStore();
  const testTools = useTestTools();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const connecting = account.status === 'connecting' || account.status === 'idle';
  const online = account.status === 'online' && account.user !== null;
  const linkable = account.available.filter((provider) => !account.providers.includes(provider));
  const linked = account.providers.filter((provider) => provider !== 'guest');
  return <Card title="Online account" style={styles.page}>
    {account.user ? <>
      <AppText testID="account-username" variant="heading">{account.user.username}</AppText>
      <AppText tone="secondary">{linked.length
        ? `Signed in with ${linked.map((provider) => PROVIDER_LABELS[provider] ?? provider).join(' and ')}`
        : 'Guest account on this device. Link Apple or Google to keep it if you change phones.'}</AppText>
    </> : null}
    <AppText testID="account-status" accessibilityLiveRegion="polite" tone={online ? 'accent' : 'secondary'}>
      {online ? 'Connected' : connecting ? 'Connecting...' : account.error}
    </AppText>
    {account.status === 'offline' || account.status === 'error'
      ? <Button label="Retry connection" variant="secondary" onPress={() => void account.connect()} /> : null}

    {account.conflict ? <View testID="account-conflict" style={styles.notice}>
      <AppText accessibilityRole="alert">
        {`That account is already used by ${account.conflict.existingUsername ?? 'another player'}. Switch to it? This device's guest progress stays with the guest.`}
      </AppText>
      <View style={styles.row}>
        <Button label={`Switch to ${account.conflict.existingUsername ?? 'that account'}`} loading={account.busy}
          onPress={() => void account.switchAccount()} />
        <Button label="Cancel" variant="secondary" disabled={account.busy} onPress={account.cancelSwitch} />
      </View>
    </View> : null}

    {online && !account.conflict && linkable.includes('apple') ? <AppleAuthentication.AppleAuthenticationButton
      testID="link-apple" buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
      buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE} cornerRadius={radii.medium}
      style={styles.appleButton} onPress={() => void account.signInWith('apple')} /> : null}
    {online && !account.conflict && linkable.includes('google')
      ? <Button label="Link Google account" variant="secondary" loading={account.busy} onPress={() => void account.signInWith('google')} />
      : null}
    {online && account.error ? <AppText accessibilityRole="alert">{account.error}</AppText> : null}
    {testTools && online ? <SampleMatch /> : null}

    {online && !confirmDelete ? <Button label="Delete account" variant="secondary" disabled={account.busy}
      onPress={() => setConfirmDelete(true)} /> : null}
    {online && confirmDelete ? <View testID="account-delete-confirm" style={styles.notice}>
      <AppText accessibilityRole="alert">
        Delete your online account? This removes the account, its Apple and Google sign-in links and its match
        history. It cannot be undone.
      </AppText>
      <View style={styles.row}>
        <Button label="Delete permanently" loading={account.busy}
          onPress={async () => { if (await account.deleteAccount()) setConfirmDelete(false); }} />
        <Button label="Keep account" variant="secondary" disabled={account.busy} onPress={() => setConfirmDelete(false)} />
      </View>
    </View> : null}
    <AppText testID="running-code" variant="caption" tone="secondary">{runningCodeLabel()}</AppText>
  </Card>;
}

/**
 * Development builds, and builds on a non-production server (useTestTools): until online matches exist (Phase 7), this asks the
 * staging server for a finished match against a bot with real rewards, so XP, coins, chests and
 * Career can be tried. The production server refuses it.
 */
function SampleMatch() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  return <View testID="sample-match" style={styles.notice}>
    <AppText variant="caption" tone="secondary">Testing: rewards before online matches</AppText>
    <Button label="Add a test match win" variant="secondary" loading={busy} onPress={async () => {
      setBusy(true);
      setMessage('');
      try {
        const { match } = await grantSampleMatch('win');
        await usePlayerStore.getState().refresh();
        setMessage(`Test win saved: +${match.xp} XP, +${match.coins} coins and a chest in the Vault.`);
      } catch (error) {
        setMessage(error instanceof Error ? error.message : 'The server did not add a test match.');
      } finally {
        setBusy(false);
      }
    }} />
    {message ? <AppText accessibilityLiveRegion="polite">{message}</AppText> : null}
  </View>;
}

function Preference({ label, description, value, disabled, onPress }: {
  label: string; description: string; value: boolean; disabled: boolean; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityHint={description}
      accessibilityState={{ checked: value, disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.preference, pressed && !disabled && styles.pressed]}>
      <View style={styles.preferenceText}>
        <AppText variant="label">{label}</AppText>
        <AppText variant="caption" tone="secondary">{description}</AppText>
      </View>
      <AppText variant="label" tone="accent">{value ? 'On' : 'Off'}</AppText>
      <IconSlot name={value ? 'checkmark-circle' : 'ellipse-outline'} size="small" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: layout.touchTarget, color: colors.text, backgroundColor: colors.background,
    borderColor: colors.textSecondary, borderWidth: 1, borderRadius: radii.medium,
    padding: spacing.small, fontSize: typography.body,
  },
  avatars: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.small },
  avatarChoice: { minWidth: 0 },
  page: { flex: 1, minHeight: 0, gap: spacing.small, padding: spacing.small, justifyContent: 'space-evenly' },
  preference: { minHeight: layout.touchTarget, flexDirection: 'row', alignItems: 'center', gap: spacing.small, paddingVertical: spacing.small },
  preferenceText: { flex: 1, minWidth: 0, gap: spacing.xsmall },
  pressed: { opacity: 0.8 },
  notice: { gap: spacing.small, padding: spacing.small, borderRadius: radii.medium, borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.small },
  appleButton: { height: layout.touchTarget, width: '100%' },
});
