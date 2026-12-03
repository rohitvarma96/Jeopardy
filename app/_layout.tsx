import { Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';

import { BrandLogo } from '../src/components/brand/BrandLogo';
import { InviteBanner } from '../src/components/online/InviteBanner';
import { useHubStore } from '../src/features/online-match/hub';
import { beginCareerSession } from '../src/features/progression/celebrations';
import { applyLaunchUpdate } from '../src/services/app-updates';
import { useAccountStore } from '../src/store/account-store';
import { usePlayerStore } from '../src/store/player-store';
import { colors, volt } from '../src/theme';
import { navigationTheme } from '../src/theme/navigation';

export { ErrorBoundary } from 'expo-router';

export const unstable_settings = { anchor: '(tabs)' };

// Results earned after this moment are "new" to Career, however late its route module loads.
beginCareerSession();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    'BarlowCondensed-ExtraBold': require('../assets/fonts/BarlowCondensed-ExtraBold.ttf'),
    'SpaceMono-Regular': require('../assets/fonts/SpaceMono-Regular.ttf'),
    Bangers: require('../assets/fonts/Bangers-Regular.ttf'),
  });
  const hydratePlayer = usePlayerStore((state) => state.hydrate);
  useEffect(() => {
    void hydratePlayer();
  }, [hydratePlayer]);
  // First launch creates this install's guest account; later launches restore it. The player store
  // follows the account and loads its progression from the server.
  useEffect(() => {
    void useAccountStore.getState().connect();
  }, []);
  // While the account is online, the player hub marks this player online and brings in challenges (Phase 8).
  useEffect(() => {
    const follow = (status: string) => (status === 'online' ? useHubStore.getState().start() : useHubStore.getState().stop());
    follow(useAccountStore.getState().status);
    return useAccountStore.subscribe((state, previous) => { if (state.status !== previous.status) follow(state.status); });
  }, []);
  // Store and TestFlight builds pick up over-the-air updates at launch (development builds skip this).
  useEffect(() => {
    void applyLaunchUpdate();
  }, []);

  if (fontError) throw fontError;
  if (!fontsLoaded) {
    // The logo is a bundled image, so the identity shows before any custom font is available.
    return <View style={styles.boot}>
      <View style={styles.bootPlate} />
      <BrandLogo width={240} />
      <ActivityIndicator accessibilityLabel="Loading Brain Brawlers fonts" color={volt.color.acid} />
    </View>;
  }

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <ThemeProvider value={navigationTheme}>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerShown: false,
            animation: 'none',
            contentStyle: { backgroundColor: colors.background },
          }}
        />
        <InviteBanner />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  boot: { flex: 1, backgroundColor: volt.color.ink, alignItems: 'center', justifyContent: 'center', gap: 28 },
  bootPlate: { position: 'absolute', width: '120%', height: 120, backgroundColor: '#FF287B1F', transform: [{ rotate: '-13deg' }] },
});
