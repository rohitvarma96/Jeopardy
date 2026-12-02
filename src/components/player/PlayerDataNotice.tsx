import { usePlayerStore } from '../../store/player-store';
import { AppText, Button, LoadingState, Panel } from '../ui';

/** Loading, and any problem reaching the server for the player's progression, with a retry. */
export function PlayerDataNotice() {
  const status = usePlayerStore((state) => state.status);
  const error = usePlayerStore((state) => state.error);
  const sync = usePlayerStore((state) => state.sync);
  if (status === 'idle' || status === 'loading') return <LoadingState label="Loading your progression..." />;
  if (!error) return null;
  return (
    <Panel>
      <AppText accessibilityRole="alert">{error}</AppText>
      {sync === 'offline' ? <Button label="Retry" onPress={() => void usePlayerStore.getState().refresh()} /> : null}
    </Panel>
  );
}
