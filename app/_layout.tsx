import { Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';

import { usePlayerStore } from '../src/store/player-store';
import { useBattleStore } from '../src/features/battle/store';
import { RelayMotion } from '../src/components/ui/RelayFeedback';
import { useMotionPreference } from '../src/hooks/useReducedMotion';
import { colors } from '../src/theme';
import { navigationTheme } from '../src/theme/navigation';
import { BrandLogo } from '../src/components/brand/BrandLogo';

export { ErrorBoundary } from 'expo-router';

export const unstable_settings = { anchor: '(tabs)' };

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    'BarlowCondensed-ExtraBold': require('../assets/fonts/BarlowCondensed-ExtraBold.ttf'),
    'SpaceMono-Regular': require('../assets/fonts/SpaceMono-Regular.ttf'),
    Bangers: require('../assets/fonts/Bangers-Regular.ttf'),
  });
  const hydratePlayer = usePlayerStore((state) => state.hydrate);
  const preference = useMotionPreference();
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    void hydratePlayer();
  }, [hydratePlayer]);
  useEffect(() => {
    const claim = () => {
      const battle = useBattleStore.getState().battle;
      if (battle?.outcome) void usePlayerStore.getState().claimMatch(battle);
    };
    claim();
    return useBattleStore.subscribe(claim);
  }, []);

  if (fontError) throw fontError;
  if (!fontsLoaded) {
    return <View style={{ flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', gap: 18 }}>
      <BrandLogo width={184} />
      <ActivityIndicator accessibilityLabel="Loading Brain Brawlers" color={colors.primary} />
    </View>;
  }

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <ThemeProvider value={navigationTheme}>
        <StatusBar style="light" />
        <RelayMotion.Provider value={active && !preference.reduced}>
          <Stack
            screenOptions={{
              headerShown: false,
              animation: 'none',
              contentStyle: { backgroundColor: colors.background },
            }}
          />
        </RelayMotion.Provider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
