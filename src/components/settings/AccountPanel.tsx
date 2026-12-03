import * as AppleAuthentication from 'expo-apple-authentication';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { routes } from '../../navigation/routes';
import { runningCodeLabel } from '../../services/app-updates';
import { grantSampleMatch } from '../../services/progression';
import { PROVIDER_NAMES } from '../../services/social-auth';
import { useTestTools } from '../../services/test-tools';
import { accountSummary, useAccountStore } from '../../store/account-store';
import { usePlayerStore } from '../../store/player-store';
import { volt } from '../../theme';
import { AppText } from '../ui';
import { cutline } from '../../theme/cutline';
import { SceneText } from '../world/SceneControls';
import { SettingsButton, SettingsHeading, SettingsNotice, ToggleRow } from './SettingsParts';

/**
 * Settings, Account: who this device plays as, linking Apple or Google so progress survives a new
 * phone, switching to an account that already exists, and deleting the account (Apple requires
 * in-app deletion). Tester tools sit here while the server is not production.
 */
export function AccountPanel() {
  const router = useRouter();
  const account = useAccountStore();
  const allowChallenges = usePlayerStore((state) => state.allowChallenges);
  const [savingChallenges, setSavingChallenges] = useState(false);
  const testTools = useTestTools();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const online = account.status === 'online' && account.user !== null;
  const summary = accountSummary(account);
  const linked = account.providers.filter((provider): provider is 'apple' | 'google' => provider === 'apple' || provider === 'google');
  const linkable = online && !account.conflict ? account.available.filter((provider) => !account.providers.includes(provider)) : [];

  if (online && confirmDelete) return <View testID="account-delete-confirm" style={styles.confirm}>
    <AppText style={styles.confirmTitle}>DELETE ACCOUNT?</AppText>
    <View accessibilityRole="alert">
      <SceneText>This permanently removes {account.user?.username}, its Apple and Google sign-in links and its match history.</SceneText>
    </View>
    <SceneText muted>It cannot be undone. This phone then starts again as a new guest.</SceneText>
    <View style={styles.group}>
      <SettingsButton label="Delete permanently" icon="close" tone="danger" loading={account.busy} onPress={async () => {
        if (!await account.deleteAccount()) return;
        setConfirmDelete(false);
        // A phone that can offer Apple or Google sign-in goes back to the first-launch choice.
        if (useAccountStore.getState().status === 'welcome') router.replace(routes.welcome);
      }} />
      <SettingsButton label="Keep account" icon="back" disabled={account.busy} onPress={() => setConfirmDelete(false)} />
    </View>
    {account.error ? <SettingsNotice problem>{account.error}</SettingsNotice> : null}
  </View>;

  return <View style={styles.panel}>
    <View style={styles.identity}>
      {account.user ? <AppText testID="account-username" numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.name}>{account.user.username}</AppText> : null}
      <View style={styles.statusRow}>
        <View style={[styles.dot, styles[summary.tone]]} />
        <AppText testID="account-status" accessibilityLiveRegion="polite" allowFontScaling={false} style={styles.status}>{summary.text}</AppText>
      </View>
      {online ? <SceneText muted>{linked.length
        ? `Signed in with ${linked.map((provider) => PROVIDER_NAMES[provider]).join(' and ')}`
        : 'Guest account on this phone. Link Apple or Google to keep your progress if you change phones.'}</SceneText> : null}
    </View>

    {account.status === 'offline' || account.status === 'error' ? <View style={styles.group}>
      {account.error ? <SettingsNotice problem>{account.error}</SettingsNotice> : null}
      <SettingsButton label="Retry connection" icon="next" onPress={() => void account.connect()} />
    </View> : null}

    {account.conflict ? <View testID="account-conflict" style={styles.group}>
      <SettingsNotice problem>
        {`That account already belongs to ${account.conflict.existingUsername ?? 'another player'}. Switch this phone to it? The guest's progress stays with the guest.`}
      </SettingsNotice>
      <SettingsButton label={`Switch to ${account.conflict.existingUsername ?? 'that account'}`} icon="next"
        loading={account.busy} onPress={() => void account.switchAccount()} />
      <SettingsButton label="Cancel" icon="back" disabled={account.busy} onPress={account.cancelSwitch} />
    </View> : null}

    {linkable.length ? <View style={styles.group}>
      <SettingsHeading>Keep your progress</SettingsHeading>
      {linkable.includes('apple') ? <AppleAuthentication.AppleAuthenticationButton testID="link-apple"
        buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE} cornerRadius={4}
        style={styles.apple} onPress={() => void account.signInWith('apple')} /> : null}
      {linkable.includes('google') ? <SettingsButton label="Continue with Google" icon="next"
        loading={account.busy} onPress={() => void account.signInWith('google')} /> : null}
    </View> : null}
    {online && account.error ? <SettingsNotice problem>{account.error}</SettingsNotice> : null}

    {online ? <ToggleRow label="Allow challenges" value={allowChallenges} disabled={savingChallenges}
      description="Other players can find you by name and challenge you. Invite codes work either way."
      onPress={async () => {
        setSavingChallenges(true);
        try { await usePlayerStore.getState().saveAllowChallenges(!allowChallenges); } finally { setSavingChallenges(false); }
      }} /> : null}

    {testTools && online ? <SampleMatch /> : null}

    <View style={styles.bottom}>
      {online ? <SettingsButton label="Delete account" icon="close" tone="danger" disabled={account.busy}
        onPress={() => setConfirmDelete(true)} /> : null}
      <AppText testID="running-code" allowFontScaling={false} style={styles.code}>{runningCodeLabel()}</AppText>
    </View>
  </View>;
}

/**
 * Tester tools (development builds, or a non-production server): until online matches exist
 * (Phase 7), this asks the staging server for a finished match against a bot with real rewards, so
 * XP, coins, chests and Career can be tried. The production server refuses it.
 */
function SampleMatch() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  return <View testID="sample-match" style={styles.group}>
    <SettingsHeading>Testing</SettingsHeading>
    <SettingsButton label="Add a test match win" icon="equip" loading={busy} onPress={async () => {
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
    {message ? <SettingsNotice>{message}</SettingsNotice> : null}
  </View>;
}

const styles = StyleSheet.create({
  panel: { flex: 1, minHeight: 0, gap: 12 },
  identity: { gap: 6 },
  name: { color: cutline.white, fontFamily: volt.font.display, fontSize: 26, lineHeight: 29 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  online: { backgroundColor: cutline.lime },
  connecting: { backgroundColor: cutline.muted },
  offline: { backgroundColor: cutline.red },
  status: { color: cutline.white, fontFamily: volt.font.technical, fontSize: 10, lineHeight: 14, letterSpacing: 0.8 },
  group: { gap: 8 },
  apple: { height: 50, width: '100%' },
  bottom: { marginTop: 'auto', gap: 10 },
  code: { color: cutline.muted, fontFamily: volt.font.technical, fontSize: 9, lineHeight: 13, letterSpacing: 0.4, textAlign: 'center' },
  confirm: { flex: 1, minHeight: 0, justifyContent: 'center', gap: 14 },
  confirmTitle: { color: cutline.red, fontFamily: volt.font.display, fontSize: 34, lineHeight: 36 },
});
