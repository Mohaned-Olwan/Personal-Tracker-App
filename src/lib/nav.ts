import type Ionicons from '@expo/vector-icons/Ionicons';
import type React from 'react';
import type { Profile } from './types';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** Modules the user can switch off in Settings → Tabs. Hiding one hides its tab, home card, insights and notifications. */
export type ModuleKey =
  | 'coach' | 'insights' | 'notifications'
  | 'nutrition' | 'water' | 'habits' | 'prayers' | 'meds' | 'training' | 'sleep' | 'body' | 'period'
  | 'tasks' | 'learning' | 'finance' | 'notes';

export type NavItem = {
  path: string; // route path inside (app)
  title: string;
  icon: IconName;
  /** Present on modules the user may hide. */
  key?: ModuleKey;
  /** Return false when this module never applies to the user (e.g. Cycle for men). */
  applies?: (p: Profile | null) => boolean;
};

export type NavSection = { label: string; items: NavItem[] };

export const NAV: NavSection[] = [
  {
    label: 'Overview',
    items: [
      { path: '/', title: 'Today', icon: 'home' },
      { path: '/coach', title: 'Kai', icon: 'sparkles', key: 'coach' },
      { path: '/insights', title: 'Insights', icon: 'analytics', key: 'insights' },
      { path: '/notifications', title: 'Notifications', icon: 'notifications', key: 'notifications' },
    ],
  },
  {
    label: 'Body & mind',
    items: [
      { path: '/nutrition', title: 'Food', icon: 'restaurant', key: 'nutrition' },
      { path: '/water', title: 'Water', icon: 'water', key: 'water' },
      { path: '/habits', title: 'Habits', icon: 'flame', key: 'habits' },
      { path: '/prayers', title: 'Prayers', icon: 'moon', key: 'prayers', applies: (p) => p?.religion === 'muslim' },
      { path: '/meds', title: 'Medicines', icon: 'medkit', key: 'meds' },
      { path: '/training', title: 'Training', icon: 'barbell', key: 'training' },
      { path: '/sleep', title: 'Sleep', icon: 'bed', key: 'sleep' },
      { path: '/body', title: 'Weight & Body', icon: 'body', key: 'body' },
      { path: '/period', title: 'Cycle', icon: 'flower', key: 'period', applies: (p) => p?.gender === 'female' },
    ],
  },
  {
    label: 'Life & work',
    items: [
      { path: '/tasks', title: 'To do', icon: 'checkbox', key: 'tasks' },
      { path: '/learning', title: 'Learning', icon: 'school', key: 'learning' },
      { path: '/finance', title: 'Money', icon: 'wallet', key: 'finance' },
      { path: '/notes', title: 'Notes', icon: 'document-text', key: 'notes' },
    ],
  },
];

export const SETTINGS_ITEM: NavItem = { path: '/settings', title: 'Settings', icon: 'settings' };

/** True when a module applies to this user and they haven't switched it off. */
/** Today, Kai, Insights and Notifications are the core of the app: always on, never in the on/off lists. */
export const CORE_MODULES: ModuleKey[] = ['coach', 'insights', 'notifications'];

export function moduleOn(p: Profile | null, key: ModuleKey): boolean {
  if (CORE_MODULES.includes(key)) return true;
  const item = NAV.flatMap((s) => s.items).find((i) => i.key === key);
  if (item?.applies && !item.applies(p)) return false;
  return !(p?.hidden_tabs ?? []).includes(key);
}

/** Modules this user could switch on/off (excludes ones that never apply). */
export function toggleableModules(p: Profile | null): NavItem[] {
  return NAV.flatMap((s) => s.items).filter((i) => i.key && !CORE_MODULES.includes(i.key) && (!i.applies || i.applies(p)));
}

export function visibleNav(p: Profile | null): NavSection[] {
  return NAV.map((s) => ({ ...s, items: s.items.filter((i) => !i.key || moduleOn(p, i.key)) })).filter(
    (s) => s.items.length,
  );
}

export function titleFor(pathname: string): string {
  const all = [...NAV.flatMap((s) => s.items), SETTINGS_ITEM];
  const hit = all.find((i) => i.path === pathname) ?? all.find((i) => i.path !== '/' && pathname.startsWith(i.path));
  return hit?.title ?? 'Today';
}
