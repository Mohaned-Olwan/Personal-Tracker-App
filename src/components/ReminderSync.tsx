import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { useAuth } from '@/lib/auth';
import { scheduleNative } from '@/lib/reminders';

/**
 * Android/iOS app only: keeps the next 7 days of local reminders scheduled
 * (re-runs when reminder settings change and every time the app comes back
 * to the foreground) and opens the right screen when a reminder is tapped.
 */
export function ReminderSync() {
  const { profile } = useAuth();
  const key = profile
    ? JSON.stringify([
        profile.religion, profile.notif_prayers, profile.notif_food, profile.notif_weight,
        profile.food_reminder_times, profile.wake_time, profile.latitude, profile.longitude, profile.name,
        profile.hidden_tabs, profile.notif_water, profile.water_interval_min, profile.water_goal_ml,
        profile.notif_tasks, profile.notif_habits, profile.notif_meds, profile.gender,
      ])
    : '';

  useEffect(() => {
    if (Platform.OS === 'web' || !profile) return;
    scheduleNative(profile).catch(() => {});
    const sub = AppState.addEventListener('change', (s) => s === 'active' && scheduleNative(profile).catch(() => {}));
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let cleanup = () => {};
    import('expo-notifications').then((N) => {
      N.setNotificationHandler({
        handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
      });
      const s = N.addNotificationResponseReceivedListener((r) => {
        const url = r.notification.request.content.data?.url;
        if (typeof url === 'string') router.navigate(url as never);
      });
      cleanup = () => s.remove();
    });
    return () => cleanup();
  }, []);

  return null;
}
