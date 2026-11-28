import { Slot } from 'expo-router';
import { AppShell } from '@/components/AppShell';

// Every main screen renders inside the shell (top bar + sidebar).
export default function AppLayout() {
  return (
    <AppShell>
      <Slot />
    </AppShell>
  );
}
