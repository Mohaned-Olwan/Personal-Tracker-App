import type Ionicons from '@expo/vector-icons/Ionicons';
import type React from 'react';
import type { Profile } from './types';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export type NavItem = {
  path: string; // route path inside (app)
  title: string;
  icon: IconName;
  /** Return false to hide this screen for the current user. */
  show?: (p: Profile | null) => boolean;
};

export type NavSection = { label: string; items: NavItem[] };

export const NAV: NavSection[] = [
  {
    label: 'Overview',
    items: [
      { path: '/', title: 'Today', icon: 'pulse' },
      { path: '/coach', title: 'Kai', icon: 'sparkles' },
      { path: '/reminders', title: 'Reminders', icon: 'notifications' },
    ],
  },
  {
    label: 'Track',
    items: [
      { path: '/nutrition', title: 'Food', icon: 'nutrition' },
      { path: '/habits', title: 'Habits', icon: 'flame' },
      { path: '/prayers', title: 'Prayers', icon: 'moon', show: (p) => p?.religion === 'muslim' },
      { path: '/training', title: 'Training & Sleep', icon: 'barbell' },
      { path: '/body', title: 'Weight & Body', icon: 'body' },
      { path: '/period', title: 'Cycle', icon: 'water', show: (p) => p?.gender === 'female' },
    ],
  },
  {
    label: 'Plan',
    items: [
      { path: '/tasks', title: 'Tasks', icon: 'checkbox' },
      { path: '/finance', title: 'Finance', icon: 'wallet' },
      { path: '/notes', title: 'Notes', icon: 'document-text' },
    ],
  },
];

export const SETTINGS_ITEM: NavItem = { path: '/settings', title: 'Settings', icon: 'settings' };

export function visibleNav(p: Profile | null): NavSection[] {
  return NAV.map((s) => ({ ...s, items: s.items.filter((i) => !i.show || i.show(p)) })).filter((s) => s.items.length);
}

export function titleFor(pathname: string): string {
  const all = [...NAV.flatMap((s) => s.items), SETTINGS_ITEM];
  const hit = all.find((i) => i.path === pathname) ?? all.find((i) => i.path !== '/' && pathname.startsWith(i.path));
  return hit?.title ?? 'Today';
}
