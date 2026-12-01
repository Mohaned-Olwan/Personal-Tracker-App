import React, { useState } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/typography';
import { useTheme } from '@/lib/theme';

/**
 * Dependency-free line chart: dots joined by rotated 2px bars.
 * points: chronological [label, value]; optional dashed goal line.
 */
export function LineChart({
  points,
  color,
  height = 150,
  goal,
  format = (v: number) => String(v),
}: {
  points: { label: string; value: number }[];
  color?: string;
  height?: number;
  goal?: number | null;
  format?: (v: number) => string;
}) {
  const c = useTheme();
  const [w, setW] = useState(0);
  const col = color ?? c.accent;
  if (!points.length) return null;

  const vals = points.map((p) => p.value).concat(goal != null ? [goal] : []);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const pad = (max - min) * 0.15 || 1;
  const lo = min - pad;
  const hi = max + pad;
  const H = height;
  const step = points.length > 1 ? w / (points.length - 1) : 0;
  const y = (v: number) => H - ((v - lo) / (hi - lo)) * H;
  const xy = points.map((p, i) => ({ x: points.length > 1 ? i * step : w / 2, y: y(p.value) }));

  return (
    <View>
      <View style={{ height: H }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        {goal != null && w ? (
          <View style={{ position: 'absolute', left: 0, right: 0, top: y(goal), flexDirection: 'row', gap: 4, overflow: 'hidden' }}>
            {Array.from({ length: Math.ceil(w / 10) }, (_, i) => (
              <View key={i} style={{ width: 6, height: 1.5, backgroundColor: c.muted, opacity: 0.7 }} />
            ))}
          </View>
        ) : null}
        {w
          ? xy.slice(1).map((p, i) => {
              const a = xy[i];
              const dx = p.x - a.x;
              const dy = p.y - a.y;
              const len = Math.sqrt(dx * dx + dy * dy);
              const ang = Math.atan2(dy, dx);
              return (
                <View
                  key={`l${i}`}
                  style={{
                    position: 'absolute',
                    left: (a.x + p.x) / 2 - len / 2,
                    top: (a.y + p.y) / 2 - 1.25,
                    width: len,
                    height: 2.5,
                    borderRadius: 2,
                    backgroundColor: col,
                    transform: [{ rotate: `${ang}rad` }],
                  }}
                />
              );
            })
          : null}
        {w
          ? xy.map((p, i) => (
              <View
                key={`d${i}`}
                style={{
                  position: 'absolute',
                  left: p.x - (i === xy.length - 1 ? 6 : 3.5),
                  top: p.y - (i === xy.length - 1 ? 6 : 3.5),
                  width: i === xy.length - 1 ? 12 : 7,
                  height: i === xy.length - 1 ? 12 : 7,
                  borderRadius: 6,
                  backgroundColor: i === xy.length - 1 ? col : c.card,
                  borderWidth: 2,
                  borderColor: col,
                }}
              />
            ))
          : null}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
        <Text style={{ color: c.muted, fontSize: 11 }}>{points[0].label}</Text>
        <Text style={{ color: c.muted, fontSize: 11 }}>
          {format(min)} – {format(max)}
          {goal != null ? `  ·  goal ${format(goal)}` : ''}
        </Text>
        <Text style={{ color: c.muted, fontSize: 11 }}>{points[points.length - 1].label}</Text>
      </View>
    </View>
  );
}
