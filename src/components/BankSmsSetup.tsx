// Settings → Bank SMS. Off by default; manual entry always keeps working.
import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Platform, Pressable, Share, Switch, Text, View } from 'react-native';
import { toast } from '@/components/motion';
import { Btn, Card, Check, H2, Muted, notify, Row } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  askSmsPermission, configureReceiver, hasSmsPermission, importPast, listSmsSenders, newSmsKey, revokeSmsKey, smsReadable, type SmsSender,
} from '@/lib/sms';
import { supabase } from '@/lib/supabase';
import { tint, useTheme } from '@/lib/theme';

const URL_KEY = 'kai.sms.url';
const isAndroidWeb = Platform.OS === 'web' && typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
const APK = 'https://github.com/Mohaned-Olwan/Personal-Tracker-App/releases/download/apk-latest/Kai.apk';
const APK_SMS = 'https://github.com/Mohaned-Olwan/Personal-Tracker-App/releases/download/apk-latest/Kai-SMS.apk';

async function copy(text: string) {
  try {
    if (Platform.OS === 'web' && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      toast('Link copied', { icon: 'copy' });
      return;
    }
  } catch {
    /* fall through to the share sheet */
  }
  await Share.share({ message: text });
}

export function BankSmsSetup({ compact = false }: { compact?: boolean }) {
  const c = useTheme();
  const { profile, updateProfile } = useAuth();
  const on = !!profile?.sms_enabled;

  const setOn = async (v: boolean) => {
    try {
      if (v && smsReadable && !(await askSmsPermission())) {
        return notify('Permission needed', 'Allow Kai to read SMS so it can find your bank messages. Only the senders you pick are read.');
      }
      await updateProfile({ sms_enabled: v });
      if (!v) {
        configureReceiver(false, [], null);
        await AsyncStorage.removeItem(URL_KEY);
        await revokeSmsKey().catch(() => {});
        toast('Bank SMS off. Your saved entries stay', { icon: 'checkmark-circle' });
      } else toast('Bank SMS on', { icon: 'checkmark-circle' });
    } catch (e: any) {
      notify('Could not save', e?.message);
    }
  };

  return (
    <Card>
      <Row gap={12}>
        <View style={{ flex: 1 }}>
          <H2>Bank SMS</H2>
          <Muted>
            Turns your bank's purchase and transfer texts into income and spending for you to confirm. Optional: leave it off and enter everything by hand.
          </Muted>
        </View>
        <Switch value={on} onValueChange={setOn} trackColor={{ true: c.accent, false: c.cardAlt }} thumbColor={c.dark ? '#fff' : undefined} />
      </Row>
      {on ? (smsReadable ? <AndroidSetup /> : Platform.OS === 'android' ? <AndroidLite /> : isAndroidWeb ? <AndroidWeb /> : <IphoneSetup />) : null}
      {on && !compact ? (
        <Muted style={{ fontSize: 12 }}>
          Privacy: the full message is never saved. Kai keeps only the amount, merchant, date and a short masked preview. OTPs and promotions are skipped.
        </Muted>
      ) : null}
    </Card>
  );
}

/* ---------------- Android app: pick senders, import, background ---------------- */
function AndroidSetup() {
  const c = useTheme();
  const { profile, updateProfile } = useAuth();
  const [senders, setSenders] = useState<SmsSender[] | null>(null);
  const [picked, setPicked] = useState<string[]>(profile?.sms_senders ?? []);
  const [busy, setBusy] = useState(false);
  const [perm, setPerm] = useState(true);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    (async () => {
      const ok = await hasSmsPermission();
      setPerm(ok);
      if (ok) setSenders(await listSmsSenders(120));
    })();
  }, []);

  const save = async (list: string[]) => {
    setPicked(list);
    try {
      await updateProfile({ sms_senders: list });
      let url = await AsyncStorage.getItem(URL_KEY);
      if (!url && list.length) {
        url = (await newSmsKey()).url; // lets new SMS reach Kai even when the app is closed
        await AsyncStorage.setItem(URL_KEY, url);
      }
      configureReceiver(true, list, url);
    } catch (e: any) {
      notify('Could not save', e?.message);
    }
  };

  const toggle = (a: string) => save(picked.includes(a) ? picked.filter((x) => x !== a) : [...picked, a]);

  const [prog, setProg] = useState<{ done: number; total: number; days: number } | null>(null);
  const runImport = async (days: number) => {
    setBusy(true);
    setProg({ done: 0, total: 0, days });
    try {
      const r = await importPast(picked, days, (done, total) => setProg({ done, total, days }));
      toast(r.read ? `Checked ${r.read} messages${r.restored ? `, ${r.restored} brought back` : ''}. See Money → To review` : 'No messages from these senders in that period', { icon: 'mail-unread' });
    } catch (e: any) {
      notify('Import failed', e?.message);
    } finally {
      setBusy(false);
      setProg(null);
    }
  };

  if (!perm) {
    return (
      <Btn title="Allow reading SMS" icon="lock-open-outline" onPress={async () => {
        const ok = await askSmsPermission();
        setPerm(ok);
        if (ok) setSenders(await listSmsSenders(120));
      }} />
    );
  }

  // likely banks first: senders whose sample mentions money
  const money = /(egp|usd|eur|sar|aed|inr|kes|ngn|\ble\b|جم|جنيه|ريال|درهم|₹|\$|€|£|debited|credited|purchase|card|خصم|إيداع|ايداع|تحويل|بطاقة|حساب)/i;
  const sorted = (senders ?? []).slice().sort((a, b) => Number(money.test(b.sample)) - Number(money.test(a.sample)) || b.count - a.count);
  const shown = showAll ? sorted : sorted.slice(0, 12);

  return (
    <View style={{ gap: 10 }}>
      <ImportProgress p={prog} />
      <Text style={{ color: c.text, fontWeight: '600' }}>1. Tick your bank and wallet senders</Text>
      <Muted>Only these are read. Everything else on your phone is ignored.</Muted>
      {!senders ? <ActivityIndicator color={c.accent} /> : null}
      {senders && !senders.length ? <Muted>No SMS found in the last 4 months.</Muted> : null}
      {shown.map((s) => (
        <Pressable key={s.address} onPress={() => toggle(s.address)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', padding: 10, borderRadius: 12, backgroundColor: picked.includes(s.address) ? tint(c.accent, 0.12) : c.cardAlt }}>
          <Check checked={picked.includes(s.address)} onPress={() => toggle(s.address)} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.text, fontWeight: '600' }}>{s.address} <Text style={{ color: c.muted, fontWeight: '400' }}>· {s.count}</Text></Text>
            <Text style={{ color: c.muted, fontSize: 12 }} numberOfLines={1}>{s.sample}</Text>
          </View>
        </Pressable>
      ))}
      {sorted.length > 12 ? <Btn small variant="ghost" title={showAll ? 'Show fewer' : `Show all ${sorted.length}`} onPress={() => setShowAll(!showAll)} /> : null}
      {picked.length ? (
        <>
          <Text style={{ color: c.text, fontWeight: '600' }}>2. Bring in past messages (optional)</Text>
          <Row gap={8}>
            <Btn small title="Last 30 days" icon="download-outline" style={{ flex: 1 }} onPress={() => runImport(30)} disabled={busy} />
            <Btn small title="Last 90 days" variant="ghost" style={{ flex: 1 }} onPress={() => runImport(90)} disabled={busy} />
          </Row>
          <Muted style={{ fontSize: 12 }}>From now on, new messages from these senders show up in Money → To review automatically, even when Kai is closed.</Muted>
        </>
      ) : null}
    </View>
  );
}

/** Full-screen progress while past messages are read and sent. */
function ImportProgress({ p }: { p: { done: number; total: number; days: number } | null }) {
  const c = useTheme();
  const pct = p && p.total ? Math.round((p.done / p.total) * 100) : 0;
  return (
    <Modal visible={!!p} transparent animationType="fade" onRequestClose={() => {}}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <View style={{ backgroundColor: c.bg, borderRadius: 20, padding: 24, width: '100%', maxWidth: 360, gap: 14, borderWidth: 1, borderColor: c.border }}>
          <Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>Importing the last {p?.days} days</Text>
          <Text style={{ color: c.accent, fontSize: 40, fontWeight: '700', textAlign: 'center' }}>{p?.total ? `${pct}%` : '…'}</Text>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: c.cardAlt, overflow: 'hidden' }}>
            <View style={{ height: 8, width: `${pct}%`, backgroundColor: c.accent }} />
          </View>
          <Muted style={{ textAlign: 'center' }}>
            {!p?.total ? 'Reading your bank messages…' : `${p.done} of ${p.total} messages`}
          </Muted>
          <Muted style={{ textAlign: 'center', fontSize: 12 }}>Keep Kai open until it finishes.</Muted>
        </View>
      </View>
    </Modal>
  );
}

/** Kai.apk (no SMS permission, installs everywhere): point to Kai-SMS.apk. */
function AndroidLite() {
  return (
    <View style={{ gap: 8 }}>
      <Muted>
        This version of Kai doesn't read SMS, so it installs on every phone. To read bank messages automatically, install Kai-SMS.apk over it:
        your data stays. Some phones (like Honor) block apps that read SMS; there, paste bank messages in Money → To review instead.
      </Muted>
      <Btn title="Download Kai-SMS.apk" icon="logo-android" onPress={() => Linking.openURL(APK_SMS)} />
    </View>
  );
}

function AndroidWeb() {
  return (
    <View style={{ gap: 8 }}>
      <Muted>Browsers can't read SMS. Install the Kai Android app to read your bank messages automatically. Until then, you can paste messages in Money → To review.</Muted>
      <Btn title="Download the Android app (with SMS)" icon="logo-android" onPress={() => Linking.openURL(APK_SMS)} />
    </View>
  );
}

/* ---------------- iPhone: personal link + Shortcuts automation ---------------- */
function IphoneSetup() {
  const c = useTheme();
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [hasLink, setHasLink] = useState(false);
  useEffect(() => {
    supabase.from('sms_keys').select('created_at').maybeSingle().then(({ data }) => setHasLink(!!data));
  }, []);

  const make = async () => {
    setBusy(true);
    try {
      const r = await newSmsKey();
      setUrl(r.url);
      await copy(r.url);
    } catch (e: any) {
      notify('Could not make the link', e?.message);
    } finally {
      setBusy(false);
    }
  };

  const Step = ({ n, children }: { n: number; children: React.ReactNode }) => (
    <Row gap={10} style={{ alignItems: 'flex-start' }}>
      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: tint(c.accent, 0.18), alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: c.accent, fontWeight: '700', fontSize: 12 }}>{n}</Text>
      </View>
      <Text style={{ color: c.text, flex: 1, lineHeight: 20 }}>{children}</Text>
    </Row>
  );
  const B = ({ children }: { children: React.ReactNode }) => <Text style={{ fontWeight: '700' }}>{children}</Text>;

  return (
    <View style={{ gap: 12 }}>
      <Muted>iPhones don't let apps read SMS, so the iPhone's own Shortcuts app sends each bank message to your private Kai link. Set it up once, takes about 2 minutes.</Muted>
      {!url ? (
        <>
          {hasLink ? <Muted style={{ fontSize: 12 }}>You already have a link set up. Only make a new one if you lost it: the old one will stop working.</Muted> : null}
          <Btn title={hasLink ? 'Make a new private link' : 'Create my private link'} icon="link-outline" variant={hasLink ? 'ghost' : undefined} onPress={make} disabled={busy} />
        </>
      ) : (
        <View style={{ backgroundColor: c.cardAlt, borderRadius: 12, padding: 12, gap: 8 }}>
          <Text style={{ color: c.muted, fontSize: 12 }} numberOfLines={2}>{url}</Text>
          <Row gap={8}>
            <Btn small title="Copy link" icon="copy-outline" style={{ flex: 1 }} onPress={() => copy(url)} />
            <Btn small title="Open Shortcuts" icon="open-outline" variant="ghost" style={{ flex: 1 }} onPress={() => Linking.openURL('shortcuts://').catch(() => notify('Open the Shortcuts app from your home screen'))} />
          </Row>
          <Muted style={{ fontSize: 12 }}>Keep this link private: anyone with it can add items to your review list (they can't see anything).</Muted>
        </View>
      )}
      <Step n={1}>In <B>Shortcuts</B>, tap <B>Automation</B> at the bottom, then <B>+</B> (or <B>New Automation</B>).</Step>
      <Step n={2}>Choose <B>Message</B>. Tap <B>Sender</B> and pick your bank (e.g. NBE, CIB, HSBC). Then tap <B>Run Immediately</B> and <B>Next</B>.</Step>
      <Step n={3}>Tap <B>New Blank Automation</B>, search for <B>Get Contents of URL</B> and add it.</Step>
      <Step n={4}>Tap <B>URL</B> and paste your link. Tap <B>Show More</B> (the <B>›</B> arrow) and set <B>Method</B> to <B>POST</B>, <B>Request Body</B> to <B>JSON</B>.</Step>
      <Step n={5}>Tap <B>Add new field → Text</B>. Key: <B>body</B>. Value: tap it and choose <B>Shortcut Input</B>, then tap that and pick <B>Content</B>. Add another Text field, key <B>sender</B>, value <B>Shortcut Input → Sender</B>.</Step>
      <Step n={6}>Tap <B>Done</B>. Next time your bank texts you, the transaction appears in <B>Money → To review</B>. Repeat for each bank.</Step>
      {url ? (
        <Pressable onPress={make}>
          <Row gap={6}><Ionicons name="refresh" size={14} color={c.muted} /><Muted style={{ fontSize: 12 }}>Make a new link (the old one stops working)</Muted></Row>
        </Pressable>
      ) : null}
    </View>
  );
}
