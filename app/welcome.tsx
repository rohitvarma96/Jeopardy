import * as AppleAuthentication from 'expo-apple-authentication';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { SceneAction, SceneText } from '../src/components/world/SceneControls';
import { WorldScene } from '../src/components/world/WorldScene';
import { routes } from '../src/navigation/routes';
import { useAccountStore } from '../src/store/account-store';

/**
 * First launch, when this device can offer Apple or Google sign-in (online plan, Phase 5):
 * play straight away as a guest, or continue with an account to bring progress across devices.
 * Functional VOLT screen; final visuals are a handoff to design.
 */
export default function Welcome() {
  const router = useRouter();
  const account = useAccountStore();
  const enter = () => router.replace(routes.arena);
  const signIn = async (provider: 'apple' | 'google') => {
    await account.signInWith(provider);
    if (useAccountStore.getState().status === 'online') enter();
  };
  return <WorldScene title="Welcome" utilities={false} notices={false} entrance={false}
    footer={<SceneAction label="Play now" accessibilityLabel="Play now as a guest" icon="deploy" disabled={account.busy}
      onPress={async () => { await account.playAsGuest(); enter(); }} />}>
    <View style={styles.body}>
      <SceneText>Answer fast, hit hard. Play now as a guest, and link an account later to keep your Brawlers on every device.</SceneText>
      <SceneText muted>Already have an account? Continue with it to pick up where you left off.</SceneText>
      {account.available.includes('apple') ? <AppleAuthentication.AppleAuthenticationButton
        testID="welcome-apple"
        buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
        cornerRadius={4} style={styles.apple} onPress={() => void signIn('apple')} /> : null}
      {account.available.includes('google') ? <SceneAction label="Continue with Google" icon="next" variant="outline"
        loading={account.busy} onPress={() => signIn('google')} /> : null}
      {account.error ? <View accessibilityRole="alert" accessibilityLiveRegion="polite"><SceneText>{account.error}</SceneText></View> : null}
    </View>
  </WorldScene>;
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'center', gap: 16 },
  apple: { height: 48, width: '100%' },
});
