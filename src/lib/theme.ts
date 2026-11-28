import { useColorScheme } from 'react-native';

export type Palette = {
  bg: string;
  card: string;
  cardAlt: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  danger: string;
  dangerSoft: string;
  warn: string;
  info: string;
  input: string;
  dark: boolean;
};

const dark: Palette = {
  bg: '#0A0E13',
  card: '#121821',
  cardAlt: '#18202B',
  border: '#222C38',
  text: '#E9EEF4',
  muted: '#8794A3',
  accent: '#2DD4A3',
  accentText: '#04130E',
  accentSoft: 'rgba(45,212,163,0.14)',
  danger: '#F2665E',
  dangerSoft: 'rgba(242,102,94,0.14)',
  warn: '#F5B84A',
  info: '#6AA8FF',
  input: '#0E141C',
  dark: true,
};

const light: Palette = {
  bg: '#F4F6F8',
  card: '#FFFFFF',
  cardAlt: '#EEF2F5',
  border: '#DCE2E8',
  text: '#0E151D',
  muted: '#5E6B79',
  accent: '#0E9F77',
  accentText: '#FFFFFF',
  accentSoft: 'rgba(14,159,119,0.12)',
  danger: '#D6453D',
  dangerSoft: 'rgba(214,69,61,0.10)',
  warn: '#C98A12',
  info: '#2F6FD6',
  input: '#F8FAFB',
  dark: false,
};

export function useTheme(): Palette {
  return useColorScheme() === 'light' ? light : dark;
}

export const radius = { sm: 8, md: 12, lg: 16, pill: 999 };
export const space = (n: number) => n * 4;
