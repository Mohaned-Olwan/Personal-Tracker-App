import React from 'react';
import { View } from 'react-native';
import { Text } from '@/components/typography';
import { useTheme } from '@/lib/theme';

/**
 * Segmented progress ring (no SVG needed): N small ticks around a circle,
 * the first `progress × N` lit in the accent colour.
 */
export function Ring({
  size = 44,
  progress,
  color,
  label,
  bold,
  ticks = 24,
}: {
  size?: number;
  progress: number;
  color?: string;
  label?: string;
  bold?: boolean;
  ticks?: number;
}) {
  const c = useTheme();
  const col = color ?? c.accent;
  const lit = Math.round(Math.max(0, Math.min(1, progress)) * ticks);
  const r = size / 2 - 3;
  const tickLen = Math.max(4, size * 0.11);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {Array.from({ length: ticks }, (_, i) => {
        const a = (i / ticks) * Math.PI * 2 - Math.PI / 2;
        const cx = size / 2 + Math.cos(a) * (r - tickLen / 2);
        const cy = size / 2 + Math.sin(a) * (r - tickLen / 2);
        return (
          <View
            key={i}
            style={{
              position: 'absolute',
              left: cx - 1.5,
              top: cy - tickLen / 2,
              width: 3,
              height: tickLen,
              borderRadius: 2,
              backgroundColor: i < lit ? col : c.border,
              transform: [{ rotate: `${a + Math.PI / 2}rad` }],
            }}
          />
        );
      })}
      {label != null ? (
        <Text style={{ color: c.text, fontWeight: bold ? '600' : '400', fontSize: size * 0.3 }}>{label}</Text>
      ) : null}
    </View>
  );
}
