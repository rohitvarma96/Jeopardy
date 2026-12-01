import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';

import { WorldNav } from '../../src/components/world/WorldNav';
import { routes } from '../../src/navigation/routes';
import { useAccountStore } from '../../src/store/account-store';

export const unstable_settings = { anchor: 'arena' };

export default function TabLayout() {
  // First launch on a device that can offer Apple/Google sign-in: choose how to play first.
  const welcome = useAccountStore((state) => state.status === 'welcome');
  if (welcome) return <Redirect href={routes.welcome} />;
  return (
    <Tabs
      backBehavior="initialRoute"
      tabBar={(props) => <WorldNav {...props} />}
      screenOptions={{
        headerShown: false,
        animation: 'none',
      }}
    >
      <Tabs.Screen name="arena" options={{ title: 'Arena' }} />
      <Tabs.Screen name="brawlers" options={{ title: 'Brawlers' }} />
      <Tabs.Screen name="armory" options={{ title: 'Armory' }} />
      <Tabs.Screen name="vault" options={{ title: 'Vault' }} />
      <Tabs.Screen name="career" options={{ title: 'Career' }} />
    </Tabs>
  );
}
