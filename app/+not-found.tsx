import { Button, EmptyState, Screen } from '../src/components/ui';
import { exitPreview } from '../src/navigation/exitPreview';

export default function NotFound() {
  return (
    <Screen title="Page not found" description="" previewLabel={null}>
      <EmptyState icon="warning-outline" title="This screen isn't available"
        description="Return to Arena to keep playing."
        action={<Button label="Arena home" onPress={() => exitPreview()} />} />
    </Screen>
  );
}
