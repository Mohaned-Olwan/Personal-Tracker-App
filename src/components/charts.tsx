import React, { useEffect, useState } from 'react';
import Reanimated, { useAnimatedProps, useSharedValue, withSpring } from 'react-native-reanimated';
import { View } from 'react-native';
import { Text } from '@/components/typography';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { tint, useTheme } from '@/lib/theme';
import { useReduceMotion } from './motion';

const AnimatedCircle = Reanimated.createAnimatedComponent(Circle);

/** Smooth progress ring that animates to its value. */
export function ProgressRing({
  size = 120,
  stroke = 12,
  progress,
  color,
  track,
  children,
}: {
  size?: number;
  stroke?: number;
  progress: number;
  color?: string;
  track?: string;
  children?: React.ReactNode;
}) {
  const c = useTheme();
  const reduce = useReduceMotion();
  const target = Math.max(0, Math.min(1, progress));
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const col = color ?? c.accent;
  const p = useSharedValue(reduce ? target : 0);
  useEffect(() => {
    p.value = reduce ? target : withSpring(target, { damping: 20, stiffness: 90, overshootClamping: true });
  }, [target, reduce, p]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: circ * (1 - p.value) }));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(target * 100) }}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    >
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track ?? tint(col, 0.15)} strokeWidth={stroke} fill="none" />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={col}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circ} ${circ}`}
          animatedProps={props}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {children}
    </View>
  );
}

/** Area/line chart with gradient fill, optional goal line. Points oldest → newest; nulls are gaps. */
export function AreaChart({
  points,
  color,
  height = 140,
  goal,
  format = (v: number) => String(Math.round(v)),
  labels,
}: {
  points: (number | null)[];
  color?: string;
  height?: number;
  goal?: number | null;
  format?: (v: number) => string;
  labels?: string[];
}) {
  const c = useTheme();
  const [w, setW] = useState(0);
  const col = color ?? c.accent;
  const vals = points.filter((v): v is number => v != null);
  if (!vals.length)
    return (
      <View style={{ height: 60, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: c.muted }}>Nothing logged yet</Text>
      </View>
    );
  const all = goal != null ? [...vals, goal] : vals;
  let min = Math.min(...all);
  let max = Math.max(...all);
  const pad = (max - min) * 0.15 || Math.max(1, max * 0.1);
  min -= pad;
  max += pad;
  const H = height;
  const n = points.length;
  const x = (i: number) => (n <= 1 ? w / 2 : (i / (n - 1)) * (w - 8) + 4);
  const y = (v: number) => H - ((v - min) / (max - min)) * H;

  // connect the logged points (days with nothing logged are skipped, not drawn as zero)
  const pts = points.map((v, i) => (v == null ? null : { x: x(i), y: y(v) })).filter((q): q is { x: number; y: number } => !!q);
  let line = '';
  pts.forEach((q, k) => {
    if (k === 0) line = `M${q.x},${q.y}`;
    else {
      const pv = pts[k - 1];
      const cx = (pv.x + q.x) / 2;
      line += ` C${cx},${pv.y} ${cx},${q.y} ${q.x},${q.y}`;
    }
  });
  const area = pts.length ? `${line} L${pts[pts.length - 1].x},${H} L${pts[0].x},${H} Z` : '';
  const lastI = points.length - 1 - [...points].reverse().findIndex((v) => v != null);
  const lastVal = vals[vals.length - 1];
  const gid = `g${col.replace(/[^a-z0-9]/gi, '')}`;

  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 ? (
        <Svg width={w} height={H + 4}>
          <Defs>
            <LinearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={col} stopOpacity={0.35} />
              <Stop offset="1" stopColor={col} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          {goal != null ? (
            <Line x1={0} x2={w} y1={y(goal)} y2={y(goal)} stroke={c.muted} strokeDasharray="5 5" strokeWidth={1} />
          ) : null}
          <Path d={area} fill={`url(#${gid})`} />
          <Path d={line} stroke={col} strokeWidth={2.5} fill="none" strokeLinecap="round" />
          {lastI >= 0 ? <Circle cx={x(lastI)} cy={y(lastVal)} r={4.5} fill={col} stroke={c.dark ? '#000' : '#fff'} strokeWidth={2} /> : null}
        </Svg>
      ) : (
        <View style={{ height: H + 4 }} />
      )}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
        <Text style={{ color: c.muted, fontSize: 11 }}>{labels?.[0] ?? ''}</Text>
        <Text style={{ color: c.muted, fontSize: 11 }}>
          {goal != null ? `goal ${format(goal)} · ` : ''}min {format(Math.min(...vals))} · max {format(Math.max(...vals))}
        </Text>
        <Text style={{ color: c.muted, fontSize: 11 }}>{labels?.[labels.length - 1] ?? ''}</Text>
      </View>
    </View>
  );
}

/** Rounded bar chart with optional target line; negative values go below zero. */
export function BarChart({
  data,
  color,
  height = 130,
  goal,
  format = (v: number) => String(Math.round(v)),
}: {
  data: { label: string; value: number }[];
  color?: string;
  height?: number;
  goal?: number | null;
  format?: (v: number) => string;
}) {
  const c = useTheme();
  const [w, setW] = useState(0);
  const col = color ?? c.accent;
  const max = Math.max(0, goal ?? 0, ...data.map((d) => d.value)) || 1;
  const min = Math.min(0, ...data.map((d) => d.value));
  const span = max - min || 1;
  const H = height;
  const zero = H - (-min / span) * H;
  const n = data.length;
  const gap = n > 20 ? 2 : 6;
  const bw = n ? Math.max(2, (w - gap * (n - 1)) / n) : 0;
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 ? (
        <Svg width={w} height={H}>
          {data.map((d, i) => {
            const h = (Math.abs(d.value) / span) * H;
            const neg = d.value < 0;
            const yy = neg ? zero : zero - h;
            return (
              <Rect
                key={i}
                x={i * (bw + gap)}
                y={yy}
                width={bw}
                height={Math.max(d.value ? 2 : 0, h)}
                rx={Math.min(5, bw / 2)}
                fill={neg ? c.danger : goal != null && d.value > goal ? c.warn : col}
                opacity={i === n - 1 ? 1 : 0.75}
              />
            );
          })}
          {goal != null ? (
            <Line x1={0} x2={w} y1={zero - (goal / span) * H} y2={zero - (goal / span) * H} stroke={c.muted} strokeDasharray="5 5" />
          ) : null}
          {min < 0 ? <Line x1={0} x2={w} y1={zero} y2={zero} stroke={c.border} /> : null}
        </Svg>
      ) : (
        <View style={{ height: H }} />
      )}
      {n <= 14 ? (
        <View style={{ flexDirection: 'row', gap, marginTop: 8 }}>
          {data.map((d, i) => (
            <Text key={i} style={{ width: bw, textAlign: 'center', color: c.muted, fontSize: 10 }} numberOfLines={1}>
              {d.label}
            </Text>
          ))}
        </View>
      ) : null}
      <Text style={{ color: c.muted, fontSize: 11, marginTop: 4, textAlign: 'right' }}>
        {goal != null ? `target ${format(goal)} · ` : ''}peak {format(Math.max(...data.map((d) => d.value), 0))}
      </Text>
    </View>
  );
}

/** Donut split (e.g. protein / carbs / fat calories). */
export function Donut({
  parts,
  size = 110,
  stroke = 16,
  children,
}: {
  parts: { value: number; color: string }[];
  size?: number;
  stroke?: number;
  children?: React.ReactNode;
}) {
  const c = useTheme();
  const total = parts.reduce((a, p) => a + Math.max(0, p.value), 0);
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  let offset = 0;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.cardAlt} strokeWidth={stroke} fill="none" />
        {total > 0
          ? parts.map((p, i) => {
              const len = (Math.max(0, p.value) / total) * circ;
              const el = (
                <Circle
                  key={i}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  stroke={p.color}
                  strokeWidth={stroke}
                  fill="none"
                  strokeDasharray={`${Math.max(0, len - 2)} ${circ}`}
                  strokeDashoffset={-offset}
                  transform={`rotate(-90 ${size / 2} ${size / 2})`}
                />
              );
              offset += len;
              return el;
            })
          : null}
      </Svg>
      {children}
    </View>
  );
}
