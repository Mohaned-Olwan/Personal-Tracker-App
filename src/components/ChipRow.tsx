// Horizontal row of chips/buttons that scrolls: snaps to each item and fades at the edges so it's
// obvious there's more to swipe to. Fades only show on the side that has more content.
import { LinearGradient } from 'expo-linear-gradient';
import React, { useRef, useState } from 'react';
import { ScrollView, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { solid, useTheme } from '@/lib/theme';

export function ChipRow({
  children,
  gap = 8,
  padding = 0,
  style,
  bleed = 0,
  fadeColor,
}: {
  children: React.ReactNode;
  gap?: number;
  /** inner padding of the scroll content */
  padding?: number;
  style?: StyleProp<ViewStyle>;
  /** stretch to the screen edges by this much (negative margin) */
  bleed?: number;
  /** colour to fade into (defaults to the screen/card colour) */
  fadeColor?: string;
}) {
  const c = useTheme();
  const [w, setW] = useState(0);
  const [cw, setCw] = useState(0);
  const [x, setX] = useState(0);
  const offsets = useRef<number[]>([]);
  const [snaps, setSnaps] = useState<number[] | undefined>(undefined);
  const items = React.Children.toArray(children).filter(Boolean);
  const onItem = (k: number) => (e: LayoutChangeEvent) => {
    offsets.current[k] = e.nativeEvent.layout.x;
    if (offsets.current.filter((v) => v != null).length === items.length) {
      setSnaps(offsets.current.map((o) => Math.max(0, o - padding - bleed)));
    }
  };
  const base = fadeColor ?? (c.gradient ? solid(c) : c.bg);
  const transparent = base.startsWith('#') && base.length === 7 ? `${base}00` : 'transparent';
  const scrollable = cw > w + 1;
  const showL = scrollable && x > 4;
  const showR = scrollable && x < cw - w - 4;
  return (
    <View style={[{ marginHorizontal: -bleed }, style]} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        overScrollMode="never"
        decelerationRate="fast"
        snapToOffsets={snaps}
        snapToEnd
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={(cwid) => setCw(cwid)}
        onScroll={(e) => setX(e.nativeEvent.contentOffset.x)}
        scrollEventThrottle={32}
        contentContainerStyle={{ gap, padding, paddingHorizontal: padding + bleed }}
      >
        {items.map((ch, k) => (
          <View key={k} onLayout={onItem(k)}>
            {ch}
          </View>
        ))}
      </ScrollView>
      {showL ? <LinearGradient pointerEvents="none" colors={[base, transparent]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 24 }} /> : null}
      {showR ? <LinearGradient pointerEvents="none" colors={[transparent, base]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 32 }} /> : null}
    </View>
  );
}
