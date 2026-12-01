import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Modal, Platform, Pressable, ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Text, TextInput } from '@/components/typography';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MONTH_NAMES, prettyDate, today } from '@/lib/date';
import { solid, useTheme } from '@/lib/theme';
import { DialogCard, ModalBackdrop, tap } from './motion';

/**
 * Wheel pickers (iOS-style) that work the same on Android, iPhone and desktop.
 * DateField = day / month / year wheels. TimeField = hour / minute / AM-PM wheels.
 */

const ITEM_H = 44;
const VISIBLE = 5;

export function WheelColumn({
  items,
  index,
  onChange,
  width = 80,
}: {
  items: string[];
  index: number;
  onChange: (i: number) => void;
  width?: number;
}) {
  const c = useTheme();
  const ref = useRef<{ scrollTo: (o: { x?: number; y?: number; animated?: boolean }) => void } | null>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [live, setLive] = useState(index);
  const last = useRef(index);

  useEffect(() => {
    // jump to the current value when opened / when the list changes
    const t = setTimeout(() => ref.current?.scrollTo({ y: index * ITEM_H, animated: false }), 0);
    setLive(index);
    last.current = index;
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length]);

  const commit = (y: number) => {
    const i = Math.max(0, Math.min(items.length - 1, Math.round(y / ITEM_H)));
    ref.current?.scrollTo({ y: i * ITEM_H, animated: true });
    if (i !== last.current) {
      last.current = i;
      onChange(i);
    }
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    const i = Math.max(0, Math.min(items.length - 1, Math.round(y / ITEM_H)));
    if (i !== live) {
      setLive(i);
      tap('light');
    }
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(() => commit(y), Platform.OS === 'web' ? 140 : 220);
  };

  return (
    <View style={{ width, height: ITEM_H * VISIBLE }}>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: ITEM_H * 2,
          left: 4,
          right: 4,
          height: ITEM_H,
          borderRadius: 12,
          backgroundColor: c.accentSoft,
        }}
      />
      <ScrollView
        ref={ref as never}
        showsVerticalScrollIndicator={false}
        snapToInterval={ITEM_H}
        decelerationRate="fast"
        onScroll={onScroll}
        scrollEventThrottle={16}
        onMomentumScrollEnd={(e) => commit(e.nativeEvent.contentOffset.y)}
        contentContainerStyle={{ paddingVertical: ITEM_H * 2 }}
        nestedScrollEnabled
      >
        {items.map((label, i) => {
          const d = Math.abs(i - live);
          return (
            <Pressable
              key={`${label}-${i}`}
              onPress={() => {
                ref.current?.scrollTo({ y: i * ITEM_H, animated: true });
                setLive(i);
                last.current = i;
                onChange(i);
              }}
              style={{ height: ITEM_H, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text
                style={{
                  color: d === 0 ? c.text : c.muted,
                  fontSize: d === 0 ? 20 : 17,
                  fontWeight: d === 0 ? '600' : '400',
                  opacity: d === 0 ? 1 : d === 1 ? 0.7 : 0.35,
                  fontVariant: ['tabular-nums'],
                }}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** Bottom sheet with Cancel / Done. */
export function PickerSheet({
  visible,
  title,
  onClose,
  onDone,
  children,
  extra,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  onDone: () => void;
  children: React.ReactNode;
  extra?: React.ReactNode;
}) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (visible) {
      v.setValue(0);
      Animated.timing(v, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
    }
  }, [visible, v]);
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <ModalBackdrop onPress={onClose} />
        <Animated.View
          accessibilityViewIsModal
          style={{
            backgroundColor: solid(c),
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            paddingBottom: insets.bottom + 14,
            paddingTop: 8,
            width: '100%',
            maxWidth: 560,
            alignSelf: 'center',
            transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [380, 0] }) }],
          }}
        >
          <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: c.border, marginBottom: 8 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 8 }}>
            <Pressable accessibilityRole="button" onPress={onClose} hitSlop={12} style={{ minHeight: 44, justifyContent: 'center' }}>
              <Text style={{ color: c.muted, fontWeight: '500', fontSize: 15 }}>Cancel</Text>
            </Pressable>
            <Text style={{ flex: 1, textAlign: 'center', color: c.text, fontWeight: '600', fontSize: 16 }}>{title}</Text>
            <Pressable accessibilityRole="button" onPress={onDone} hitSlop={12} style={{ minHeight: 44, justifyContent: 'center' }}>
              <Text style={{ color: c.accent, fontWeight: '600', fontSize: 15 }}>Done</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'center', paddingVertical: 8 }}>{children}</View>
          {extra ? <View style={{ paddingHorizontal: 20, paddingTop: 4 }}>{extra}</View> : null}
        </Animated.View>
      </View>
    </Modal>
  );
}

/* ---------- field shell (looks like a text field, opens a sheet) ---------- */

function FieldShell({
  label,
  text,
  placeholder,
  icon,
  onPress,
  onClear,
}: {
  label?: string;
  text: string | null;
  placeholder: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  onPress: () => void;
  onClear?: () => void;
}) {
  const c = useTheme();
  return (
    <View style={{ gap: 8, flex: 1 }}>
      {label ? (
        <Text style={{ fontSize: 12, fontWeight: '500', color: c.muted }}>{label}</Text>
      ) : null}
      <Pressable
        onPress={onPress}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          borderWidth: 1,
          borderColor: c.border,
          backgroundColor: c.input,
          borderRadius: 12,
          minHeight: 48,
          paddingHorizontal: 16,
          opacity: pressed ? 0.75 : 1,
        })}
      >
        <Ionicons name={icon} size={18} color={text ? c.accent : c.muted} />
        <Text style={{ flex: 1, color: text ? c.text : c.muted, fontSize: 15, fontWeight: text ? '600' : '400' }}>
          {text ?? placeholder}
        </Text>
        {text && onClear ? (
          <Pressable onPress={onClear} hitSlop={10}>
            <Ionicons name="close-circle" size={18} color={c.muted} />
          </Pressable>
        ) : (
          <Ionicons name="chevron-down" size={16} color={c.muted} />
        )}
      </Pressable>
    </View>
  );
}

/* ---------- date ---------- */

const daysIn = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
const p2 = (n: number) => String(n).padStart(2, '0');

export function DateField({
  label,
  value,
  onChange,
  placeholder = 'Pick a date',
  minYear,
  maxYear,
  defaultValue,
  clearable,
}: {
  label?: string;
  value: string | null;
  onChange: (ymd: string | null) => void;
  placeholder?: string;
  minYear?: number;
  maxYear?: number;
  /** where the wheels start when value is empty */
  defaultValue?: string;
  clearable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const now = new Date();
  const y0 = minYear ?? now.getFullYear() - 5;
  const y1 = maxYear ?? now.getFullYear() + 5;
  const years = useMemo(() => Array.from({ length: y1 - y0 + 1 }, (_, i) => String(y0 + i)), [y0, y1]);
  const start = (value || defaultValue || today()).split('-').map(Number);
  const [y, setY] = useState(start[0]);
  const [m, setM] = useState(start[1] - 1);
  const [d, setD] = useState(start[2]);

  const openSheet = () => {
    const s = (value || defaultValue || today()).split('-').map(Number);
    setY(Math.min(y1, Math.max(y0, s[0])));
    setM(s[1] - 1);
    setD(s[2]);
    setOpen(true);
  };
  const dim = daysIn(y, m);
  const days = useMemo(() => Array.from({ length: dim }, (_, i) => String(i + 1)), [dim]);
  const dd = Math.min(d, dim);

  return (
    <>
      <FieldShell
        label={label}
        text={value ? prettyDate(value) : null}
        placeholder={placeholder}
        icon="calendar-outline"
        onPress={openSheet}
        onClear={clearable ? () => onChange(null) : undefined}
      />
      <PickerSheet
        visible={open}
        title={label ?? 'Date'}
        onClose={() => setOpen(false)}
        onDone={() => {
          setOpen(false);
          onChange(`${y}-${p2(m + 1)}-${p2(dd)}`);
        }}
      >
        <WheelColumn items={days} index={dd - 1} onChange={(i) => setD(i + 1)} width={70} />
        <WheelColumn items={MONTH_NAMES} index={m} onChange={setM} width={140} />
        <WheelColumn items={years} index={Math.max(0, y - y0)} onChange={(i) => setY(y0 + i)} width={90} />
      </PickerSheet>
    </>
  );
}

/* ---------- time ---------- */

/** "21:30" → "9:30 PM" */
export function fmt12(hhmm: string | null | undefined): string {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  const ap = h >= 12 ? 'PM' : 'AM';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${p2(m || 0)} ${ap}`;
}

const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1));
const AMPM = ['AM', 'PM'];

export function TimeField({
  label,
  value,
  onChange,
  placeholder = 'Pick a time',
  minuteStep = 5,
  clearable,
  defaultValue = '22:00',
}: {
  label?: string;
  value: string | null;
  onChange: (hhmm: string | null) => void;
  placeholder?: string;
  minuteStep?: number;
  clearable?: boolean;
  defaultValue?: string;
}) {
  const c = useTheme();
  const [open, setOpen] = useState(false);
  const minutes = useMemo(
    () => Array.from({ length: Math.ceil(60 / minuteStep) }, (_, i) => p2(i * minuteStep)),
    [minuteStep],
  );
  const [h12, setH12] = useState(10);
  const [mi, setMi] = useState(0);
  const [ap, setAp] = useState(1);

  const openSheet = () => {
    const [h, m] = (value || defaultValue).split(':').map(Number);
    setH12(h % 12 === 0 ? 12 : h % 12);
    setMi(Math.round((m || 0) / minuteStep) % minutes.length);
    setAp(h >= 12 ? 1 : 0);
    setOpen(true);
  };

  return (
    <>
      <FieldShell
        label={label}
        text={value ? fmt12(value) : null}
        placeholder={placeholder}
        icon="time-outline"
        onPress={openSheet}
        onClear={clearable ? () => onChange(null) : undefined}
      />
      <PickerSheet
        visible={open}
        title={label ?? 'Time'}
        onClose={() => setOpen(false)}
        onDone={() => {
          setOpen(false);
          const h24 = (h12 % 12) + (ap === 1 ? 12 : 0);
          onChange(`${p2(h24)}:${minutes[mi]}`);
        }}
      >
        <WheelColumn items={HOURS} index={h12 - 1} onChange={(i) => setH12(i + 1)} width={70} />
        <View style={{ justifyContent: 'center' }}>
          <Text style={{ fontSize: 22, fontWeight: '500', color: c.muted }}>:</Text>
        </View>
        <WheelColumn items={minutes} index={mi} onChange={setMi} width={70} />
        <WheelColumn items={AMPM} index={ap} onChange={setAp} width={70} />
      </PickerSheet>
    </>
  );
}

/* ---------- list picker (searchable), used for time zones ---------- */

export function ListPicker({
  label,
  value,
  options,
  onChange,
  render,
}: {
  label?: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
  render?: (v: string) => string;
}) {
  const c = useTheme();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const shown = options.filter((o) => (render ? render(o) : o).toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <FieldShell label={label} text={render ? render(value) : value} placeholder="Choose" icon="globe-outline" onPress={() => setOpen(true)} />
      <Modal visible={open} transparent animationType="none" onRequestClose={() => setOpen(false)} statusBarTranslucent>
        <View style={{ flex: 1, justifyContent: 'center', padding: 20 }}>
          <ModalBackdrop onPress={() => setOpen(false)} />
          <DialogCard
            style={{
              backgroundColor: solid(c),
              borderRadius: 22,
              maxHeight: '80%',
              width: '100%',
              maxWidth: 520,
              alignSelf: 'center',
              overflow: 'hidden',
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12 }}>
              <Ionicons name="search" size={18} color={c.muted} />
              <TextInput
                value={q}
                onChangeText={setQ}
                placeholder="Search city or region"
                placeholderTextColor={c.muted}
                autoFocus
                style={{ flex: 1, color: c.text, fontSize: 15, paddingVertical: 8 }}
              />
              <Pressable onPress={() => setOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={22} color={c.text} />
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled">
              {shown.map((o) => (
                <Pressable
                  key={o}
                  onPress={() => {
                    onChange(o);
                    setOpen(false);
                    setQ('');
                  }}
                  style={({ pressed }) => ({
                    paddingHorizontal: 20,
                    paddingVertical: 12,
                    backgroundColor: o === value ? c.accentSoft : pressed ? c.cardAlt : 'transparent',
                  })}
                >
                  <Text style={{ color: o === value ? c.accent : c.text, fontWeight: o === value ? '600' : '400' }}>
                    {render ? render(o) : o}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </DialogCard>
        </View>
      </Modal>
    </>
  );
}
