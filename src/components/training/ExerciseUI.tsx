import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, BackHandler, FlatList, Image, Modal, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/typography';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Btn, Chip, Field, Muted, Row } from '@/components/ui';
import { BODY_PARTS, cap, EQUIPMENT, fetchExercise, searchExercises, useExerciseIndex, type ExRow, type Exercise } from '@/lib/exercises';
import { openLink } from '@/lib/learning';
import { tint, useTheme } from '@/lib/theme';
import { isTimedName } from '@/lib/splits';
import { useHeaderInset } from '@/components/headerInset';

const BLUE = '#818CF8';

/** Two public-domain photos played in a loop, so it reads like a GIF. */
export function ExerciseVisual({ photos, size = 180 }: { photos?: string[]; size?: number }) {
  const [f, setF] = useState(0);
  useEffect(() => {
    if (!photos || photos.length < 2) return;
    const t = setInterval(() => setF((x) => (x + 1) % photos.length), 800);
    return () => clearInterval(t);
  }, [photos]);
  if (!photos?.length)
    return (
      <View style={{ width: size, height: size * 0.66, borderRadius: 12, backgroundColor: tint(BLUE, 0.12), alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="barbell" size={size / 5} color={BLUE} />
      </View>
    );
  return (
    <View style={{ width: size, height: size * 0.66, borderRadius: 12, overflow: 'hidden', backgroundColor: '#fff' }}>
      {photos.map((u, i) => (
        <Image key={u} source={{ uri: u }} resizeMode="contain" style={{ position: 'absolute', width: '100%', height: '100%', opacity: i === f ? 1 : 0 }} accessibilityLabel="Exercise demo" />
      ))}
    </View>
  );
}

/** Small thumbnail that loads its first photo lazily. */
export function ExerciseThumb({ row, size = 48 }: { row: ExRow; size?: number }) {
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    if (row[5]) fetchExercise(row[0]).then((e) => on && setUri(e.photos?.[0] ?? null)).catch(() => {});
    return () => {
      on = false;
    };
  }, [row]);
  return uri ? (
    <Image source={{ uri }} style={{ width: size, height: size, borderRadius: 10, backgroundColor: '#fff' }} resizeMode="cover" />
  ) : (
    <View style={{ width: size, height: size, borderRadius: 10, backgroundColor: tint(BLUE, 0.12), alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name="barbell" size={size / 2.4} color={BLUE} />
    </View>
  );
}

function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  // Android back closes the sheet (stays on the same tab) instead of leaving the screen
  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, onClose]);
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} presentationStyle="fullScreen" statusBarTranslucent>
      {/* glass themes have a transparent screen colour; a modal needs the solid base colour or it shows white */}
      <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top }}>
        <Row style={{ paddingHorizontal: 16, paddingVertical: 12, justifyContent: 'space-between', borderBottomWidth: 1, borderColor: c.border }}>
          <Text style={{ color: c.text, fontSize: 18, fontWeight: '500', flex: 1 }} numberOfLines={1}>
            {title}
          </Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close">
            <Ionicons name="close" size={24} color={c.text} />
          </Pressable>
        </Row>
        {children}
      </View>
    </Modal>
  );
}

/** Full details for one exercise: moving photos, muscles, equipment, steps, credit. */
export function ExerciseDetail({ id, onClose, action }: { id: string | null; onClose: () => void; action?: { label: string; icon: React.ComponentProps<typeof Ionicons>['name']; onPress: (e: Exercise) => void } }) {
  const c = useTheme();
  const [e, setE] = useState<Exercise | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setE(null);
    setErr(null);
    if (id) fetchExercise(id).then(setE).catch((x) => setErr(x?.message ?? 'Could not load'));
  }, [id]);
  return (
    <Sheet visible={!!id} onClose={onClose} title={e?.name ?? 'Exercise'}>
      {!e && !err ? <ActivityIndicator color={c.accent} style={{ marginTop: 32 }} /> : null}
      {err ? <Muted style={{ padding: 16 }}>{err}</Muted> : null}
      {e ? (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 16, maxWidth: 640, width: '100%', alignSelf: 'center' }}>
          <View style={{ alignItems: 'center' }}>
            <ExerciseVisual photos={e.photos} size={320} />
          </View>
          {e.animation ? <Chip icon="play-circle-outline" label={e.photos ? 'Watch the full animation' : 'Watch the animation'} onPress={() => openLink(e.animation!)} /> : null}
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            <Chip icon="locate-outline" label={`Target: ${cap(e.target)}`} active />
            <Chip icon="body-outline" label={cap(e.bodyPart)} />
            <Chip icon="barbell-outline" label={cap(e.equipment)} />
          </Row>
          {e.secondary.length ? <Muted>Also works: {e.secondary.map(cap).join(', ')}</Muted> : null}
          {action ? <Btn title={action.label} icon={action.icon} onPress={() => action.onPress(e)} /> : null}
          {e.steps.length ? (
            <View style={{ gap: 10 }}>
              <Text style={{ color: c.text, fontSize: 16, fontWeight: '500' }}>How to do it</Text>
              {e.steps.map((s, i) => (
                <Row key={i} gap={12} style={{ alignItems: 'flex-start' }}>
                  <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: c.accent, fontSize: 12, fontWeight: '500' }}>{i + 1}</Text>
                  </View>
                  <Text style={{ color: c.text, fontSize: 14, lineHeight: 21, flex: 1 }}>{s}</Text>
                </Row>
              ))}
            </View>
          ) : null}
          <Text style={{ color: c.muted, fontSize: 11 }}>{e.credit}. Animations are © Gym visual and open on GitHub.</Text>
        </ScrollView>
      ) : null}
    </Sheet>
  );
}

/** Searchable list of the whole library, with body-part and equipment filters. Used by the tab and the picker. */
export function ExerciseBrowser({ onPick, pickLabel, header }: { onPick: (r: ExRow) => void; pickLabel?: string; header?: React.ReactNode }) {
  const c = useTheme();
  const { rows, error } = useExerciseIndex();
  const [q, setQ] = useState('');
  const [part, setPart] = useState<string | null>(null);
  const [equip, setEquip] = useState<string | null>(null);
  const list = useMemo(() => (rows ? searchExercises(rows, q, part, equip, 120) : []), [rows, q, part, equip]);
  // as a full tab it sits under the floating top bar, so start below it (the picker sheet has its own header)
  const inset = useHeaderInset();
  const top = header ? inset : 0;

  return (
    <FlatList
      data={list}
      keyExtractor={(r) => r[0]}
      keyboardShouldPersistTaps="handled"
      scrollIndicatorInsets={{ top }}
      contentContainerStyle={{ padding: 16, paddingTop: 16 + top, gap: 8, paddingBottom: 40, maxWidth: 760, width: '100%', alignSelf: 'center' }}
      initialNumToRender={14}
      windowSize={7}
      ListHeaderComponent={
        <View style={{ gap: 10, marginBottom: 4 }}>
          {header}
          <Field value={q} onChangeText={setQ} placeholder={`Search ${rows ? rows.length.toLocaleString() : ''} exercises: bench, squat, curl…`} autoCorrect={false} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
            <Chip label="All muscles" active={!part} onPress={() => setPart(null)} />
            {BODY_PARTS.map((p) => <Chip key={p} label={cap(p)} active={part === p} onPress={() => setPart(part === p ? null : p)} />)}
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
            <Chip label="Any equipment" active={!equip} onPress={() => setEquip(null)} />
            {EQUIPMENT.map((p) => <Chip key={p} label={cap(p)} active={equip === p} onPress={() => setEquip(equip === p ? null : p)} />)}
          </ScrollView>
          {!rows && !error ? <ActivityIndicator color={c.accent} style={{ marginTop: 16 }} /> : null}
          {error ? <Muted>{error}. Check your connection and try again.</Muted> : null}
          {rows && !list.length ? <Muted>No exercises match. Try a shorter word.</Muted> : null}
        </View>
      }
      renderItem={({ item: r }) => (
        <Pressable
          onPress={() => onPick(r)}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: pressed ? c.cardAlt : c.card })}
        >
          <ExerciseThumb row={r} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.text, fontWeight: '500' }} numberOfLines={2}>
              {r[1]}
            </Text>
            <Text style={{ color: c.muted, fontSize: 12 }}>
              {cap(r[2])} · {cap(r[4])}
            </Text>
          </View>
          {pickLabel ? <Text style={{ color: c.accent, fontWeight: '500' }}>{pickLabel}</Text> : <Ionicons name="chevron-forward" size={16} color={c.muted} />}
        </Pressable>
      )}
    />
  );
}

/** Full-screen picker: choose from the library, or keep a custom name. */
export function ExercisePicker({ visible, onClose, onPick, recent }: { visible: boolean; onClose: () => void; onPick: (x: { id?: string; name: string; timed?: boolean }) => void; recent?: string[] }) {
  const [custom, setCustom] = useState('');
  return (
    <Sheet visible={visible} onClose={onClose} title="Pick an exercise">
      <ExerciseBrowser
        pickLabel="Add"
        onPick={(r) => onPick({ id: r[0], name: r[1], timed: r[3] === 'cardio' || isTimedName(r[1]) || undefined })}
        header={
          <View style={{ gap: 10 }}>
            {recent?.length ? (
              <Row gap={8} style={{ flexWrap: 'wrap' }}>
                {recent.slice(0, 8).map((n) => <Chip key={n} label={n} icon="time-outline" onPress={() => onPick({ name: n })} />)}
              </Row>
            ) : null}
            <Row gap={8}>
              <Field containerStyle={{ flex: 1 }} value={custom} onChangeText={setCustom} placeholder="Or type your own name" />
              <Btn small title="Use" variant="secondary" onPress={() => custom.trim() && onPick({ name: custom.trim() })} />
            </Row>
          </View>
        }
      />
    </Sheet>
  );
}
