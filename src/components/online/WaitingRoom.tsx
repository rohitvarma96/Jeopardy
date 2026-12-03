import { Share, StyleSheet, View } from 'react-native';

import type { SeatSnapshot } from '../../features/online-match/protocol';
import { useSecondsLeft } from '../../features/online-match/source';
import { API_BASE_URL } from '../../services/api';
import { volt } from '../../theme';
import { AppText } from '../ui';
import { SceneAction, SceneText, worldColors } from '../world/SceneControls';

/** The link a friend taps to join with a code: a page on the API that opens the app. */
export const inviteLink = (code: string) => `${API_BASE_URL}/c/${code}`;

export const shareInvite = (code: string) => Share.share({
  message: `Fight me in Brain Brawlers! Open ${inviteLink(code)} or enter the code ${code} under Friend Challenge.`,
});

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/**
 * Before the friend joins: the invite code to share (or, for a direct challenge, who was asked) and
 * how long the invite has left. The draft opens by itself the moment the friend joins.
 */
export function WaitingRoom({ snapshot }: { snapshot: SeatSnapshot }) {
  const seconds = useSecondsLeft(snapshot.expiresAt);
  const code = snapshot.code;
  return <View style={styles.body}>
    {code ? <>
      <SceneText muted>Send this code to your friend. They enter it under Friend Challenge, or tap the link.</SceneText>
      <View accessible accessibilityLabel={`Invite code ${code.split('').join(' ')}`} style={styles.codeBox}>
        <AppText allowFontScaling={false} style={styles.code}>{code}</AppText>
      </View>
      <SceneAction label="Share invite" icon="next" onPress={() => { void shareInvite(code); }} />
    </> : <>
      <AppText style={styles.headline}>CHALLENGE SENT.</AppText>
      <SceneText>{snapshot.invitee ? `Waiting for ${snapshot.invitee} to accept...` : 'Waiting for your friend to accept...'}</SceneText>
    </>}
    <SceneText muted>{seconds > 0 ? `The invite runs out in ${clock(seconds)}.` : 'The invite is running out...'}</SceneText>
  </View>;
}

const styles = StyleSheet.create({
  body: { flex: 1, minHeight: 0, justifyContent: 'center', gap: 18 },
  codeBox: { alignSelf: 'stretch', alignItems: 'center', paddingVertical: 18, backgroundColor: '#10131AEE', borderWidth: 2, borderColor: worldColors.acid },
  code: { color: worldColors.acid, fontFamily: volt.font.technical, fontSize: 44, lineHeight: 52, letterSpacing: 8 },
  headline: { color: worldColors.acid, fontFamily: volt.font.display, fontSize: 40, lineHeight: 42 },
});
