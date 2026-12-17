import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { appVersion, storeUrl } from '../services/app-version';
import { colors } from '../theme';
import { BrandLogo } from './brand/BrandLogo';
import { AppText } from './ui/AppText';
import { Button } from './ui/Button';

/**
 * Shown instead of the whole app when the server no longer supports this build (online plan,
 * Phase 12): an old app must never meet content or a protocol it cannot handle. The look is a
 * working placeholder for the designer.
 */
export function UpdateRequired() {
  const [problem, setProblem] = useState<string | null>(null);
  const openStore = async () => {
    setProblem(null);
    try {
      await Linking.openURL(storeUrl());
    } catch {
      setProblem('Could not open the store. Update Brain Brawlers from your app store.');
    }
  };
  return <SafeAreaView style={styles.safe}>
    <View style={styles.body}>
      <BrandLogo width={184} />
      <AppText variant="title" style={styles.centered}>Update required</AppText>
      <AppText style={styles.centered}>
        This version of Brain Brawlers is too old to play online. Update to the latest version to keep playing.
      </AppText>
      <Button label="Update now" onPress={() => void openStore()} />
      {problem ? <AppText accessibilityRole="alert" style={styles.centered}>{problem}</AppText> : null}
      <AppText variant="caption" style={styles.centered}>Your version: {appVersion() ?? 'unknown'}</AppText>
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  body: { flex: 1, alignItems: 'stretch', justifyContent: 'center', gap: 20, padding: 24, maxWidth: 480, width: '100%', alignSelf: 'center' },
  centered: { textAlign: 'center' },
});
