// One font everywhere (Inter), applied by these drop-in replacements for React Native's Text and TextInput.
// - fontWeight picks the matching Inter file (Android can't fake weights of a custom font well)
// - text is never smaller than 12px
// - font scaling follows the phone setting, capped so layouts don't break
import React from 'react';
import { Platform, StyleSheet, Text as RNText, TextInput as RNTextInput, type TextInputProps, type TextProps, type TextStyle } from 'react-native';

export const FONT_FAMILY = {
  400: 'Inter_400Regular',
  500: 'Inter_500Medium',
  600: 'Inter_600SemiBold',
  700: 'Inter_700Bold',
} as const;

export const MIN_TEXT = 12;
const MAX_SCALE = 1.35;
const web = Platform.OS === 'web';

function weightOf(w: TextStyle['fontWeight']): 400 | 500 | 600 | 700 {
  if (w === 'bold') return 700;
  const n = Number(w ?? 400) || 400;
  if (n >= 700) return 700;
  if (n >= 600) return 600;
  if (n >= 500) return 500;
  return 400;
}

/** Style overrides that apply the font, or null when the style already uses another family (e.g. monospace). */
function fontFix(style: TextProps['style']): TextStyle | null {
  const f = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  if (f.fontFamily && !f.fontFamily.startsWith('Inter')) return f.fontSize != null && f.fontSize < MIN_TEXT ? { fontSize: MIN_TEXT } : null;
  const fix: Record<string, unknown> = { fontFamily: FONT_FAMILY[weightOf(f.fontWeight)] };
  // native: the file carries the weight; web keeps the number so the browser doesn't synthesise bold
  if (!web && f.fontWeight != null) fix.fontWeight = 'normal';
  if (f.fontSize != null && f.fontSize < MIN_TEXT) {
    fix.fontSize = MIN_TEXT;
    if (f.lineHeight != null && f.lineHeight < MIN_TEXT + 4) fix.lineHeight = MIN_TEXT + 4;
  }
  return fix as TextStyle;
}

// React 19: `ref` is a normal prop, so it passes through ...rest
export function Text({ style, maxFontSizeMultiplier, ...rest }: TextProps) {
  const fix = fontFix(style);
  return <RNText maxFontSizeMultiplier={maxFontSizeMultiplier ?? MAX_SCALE} {...rest} style={fix ? [style, fix] : style} />;
}

function TextInputImpl({ style, maxFontSizeMultiplier, ...rest }: TextInputProps) {
  const fix = fontFix(style);
  return <RNTextInput maxFontSizeMultiplier={maxFontSizeMultiplier ?? MAX_SCALE} {...rest} style={fix ? [style, fix] : style} />;
}
export const TextInput = TextInputImpl as unknown as typeof RNTextInput;
// keep RN's focus helpers (used to scroll the focused field above the keyboard)
(TextInput as unknown as { State: unknown }).State = (RNTextInput as unknown as { State: unknown }).State;
