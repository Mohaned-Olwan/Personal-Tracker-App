import { Redirect } from 'expo-router';

/** Old address — Reminders became Notifications. */
export default function OldReminders() {
  return <Redirect href={'/notifications' as never} />;
}
