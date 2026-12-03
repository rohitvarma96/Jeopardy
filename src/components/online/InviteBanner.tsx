import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useHubStore } from '../../features/online-match/hub';
import { useNow } from '../../features/online-match/source';
import { useOnlineMatchStore } from '../../features/online-match/store';
import { routes } from '../../navigation/routes';
import { volt } from '../../theme';
import { AppText } from '../ui';
import { worldColors } from '../world/SceneControls';

/**
 * A friend's challenge, on top of whatever screen is open, with how long it has left (Phase 8).
 * Accept goes straight to the match; Decline tells the friend. Hidden while a match is under way.
 */
export function InviteBanner() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const invites = useHubStore((state) => state.invites);
  const offset = useHubStore((state) => state.offset);
  const busy = useHubStore((state) => state.busy);
  const error = useHubStore((state) => state.error);
  const playing = useOnlineMatchStore((state) => ['draft', 'vs', 'battle'].includes(state.snapshot?.status ?? ''));
  const now = useNow(invites.length > 0);
  const invite = invites.find((entry) => entry.expiresAt - offset > now);
  if (playing || (!invite && !error)) return null;
  if (!invite) return <Pressable accessibilityRole="alert" onPress={() => useHubStore.getState().dismissError()}
    style={[styles.banner, { top: insets.top + 6 }]}>
    <AppText style={styles.text}>{error}</AppText>
  </Pressable>;
  const seconds = Math.max(0, Math.ceil((invite.expiresAt - offset - now) / 1000));
  const accept = async () => {
    const online = useOnlineMatchStore.getState();
    // Answering a challenge withdraws this player's own waiting invite, if any.
    if (online.snapshot?.status === 'waiting') online.leave();
    const matchId = await useHubStore.getState().accept(invite);
    if (matchId) router.push({ pathname: routes.onlineMatch, params: { matchId } });
  };
  return <View testID="invite-banner" accessibilityRole="alert" accessibilityLiveRegion="assertive"
    style={[styles.banner, { top: insets.top + 6 }]}>
    <View style={styles.copy}>
      <AppText numberOfLines={1} style={styles.title}>{`${invite.from.name.toUpperCase()} CHALLENGES YOU`}</AppText>
      <AppText style={styles.text}>{`Level ${invite.from.level} · friendly match · ${seconds} s to answer`}</AppText>
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel={`Decline ${invite.from.name}'s challenge`} disabled={busy !== null}
      onPress={() => useHubStore.getState().decline(invite)} style={({ pressed }) => [styles.decline, pressed && styles.pressed]}>
      <AppText style={styles.declineText}>NO</AppText>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={`Accept ${invite.from.name}'s challenge`} disabled={busy !== null}
      onPress={() => void accept()} style={({ pressed }) => [styles.accept, pressed && styles.pressed]}>
      <AppText style={styles.acceptText}>{busy === invite.id ? '...' : 'FIGHT'}</AppText>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute', left: 10, right: 10, zIndex: 50, elevation: 50, flexDirection: 'row', alignItems: 'center', gap: 8,
    padding: 10, backgroundColor: worldColors.ink, borderWidth: 1, borderColor: worldColors.pink, borderLeftWidth: 4,
  },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 19, lineHeight: 22 },
  text: { color: worldColors.muted, fontSize: 12, lineHeight: 16 },
  decline: { minWidth: 48, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#677183' },
  declineText: { color: worldColors.paper, fontFamily: volt.font.technical, fontSize: 11 },
  accept: { minWidth: 64, minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: worldColors.acid },
  acceptText: { color: worldColors.ink, fontFamily: volt.font.display, fontSize: 19 },
  pressed: { opacity: 0.8, transform: [{ translateY: 1 }] },
});
