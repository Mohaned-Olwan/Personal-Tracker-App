// Bank SMS → Money "To review" inbox. Optional and off by default (profiles.sms_enabled).
//
// Android: the kai-sms native module reads SMS only from the senders the user ticked. New SMS are sent by the
//          background receiver straight away (personal link), or queued and sent the next time the app opens.
// iPhone:  no app can read SMS on iOS, so a Shortcuts automation posts each bank SMS to the user's personal link.
// Parsing happens on the server (supabase/functions/ingest-sms). Raw SMS text is never stored.
import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import KaiSms, { type SmsMessage, type SmsSender } from '../../modules/kai-sms';
import { supabase } from './supabase';

export type { SmsSender };

export const smsReadable = Platform.OS === 'android' && !!KaiSms;
const LAST_SYNC = 'kai.sms.lastSync';

export async function askSmsPermission(): Promise<boolean> {
  if (!smsReadable) return false;
  const r = await PermissionsAndroid.requestMultiple([PermissionsAndroid.PERMISSIONS.READ_SMS, PermissionsAndroid.PERMISSIONS.RECEIVE_SMS]);
  return r[PermissionsAndroid.PERMISSIONS.READ_SMS] === PermissionsAndroid.RESULTS.GRANTED;
}

export async function hasSmsPermission(): Promise<boolean> {
  if (!smsReadable) return false;
  return PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_SMS);
}

export async function listSmsSenders(days = 90): Promise<SmsSender[]> {
  if (!smsReadable) return [];
  return KaiSms!.listSenders(days);
}

/** A personal link that lets a phone send SMS without being signed in (iPhone Shortcuts, Android background). */
export async function newSmsKey(): Promise<{ key: string; url: string }> {
  const { data, error } = await supabase.functions.invoke('ingest-sms', { body: { action: 'new_key' } });
  if (error || !data?.url) throw new Error(error?.message ?? 'Could not make a link');
  return data;
}

export async function revokeSmsKey() {
  const { data } = await supabase.auth.getUser();
  if (data.user) await supabase.from('sms_keys').delete().eq('user_id', data.user.id);
}

/** Tell the background receiver what to do. postUrl lets it send new SMS even when the app is closed. */
export function configureReceiver(enabled: boolean, senders: string[], postUrl: string | null) {
  if (!smsReadable) return;
  KaiSms!.setConfig(enabled, senders, postUrl);
}

export type Progress = (done: number, total: number) => void;
const CHUNK = 20; // small batches: steady progress, and unknown formats (AI) never make one request too slow

async function post(messages: SmsMessage[], reimport = false, onProgress?: Progress): Promise<{ added: number; unparsed: number; restored: number }> {
  let added = 0, unparsed = 0, restored = 0;
  onProgress?.(0, messages.length);
  for (let i = 0; i < messages.length; i += CHUNK) {
    const { data, error } = await supabase.functions.invoke('ingest-sms', { body: { messages: messages.slice(i, i + CHUNK), reimport } });
    onProgress?.(Math.min(messages.length, i + CHUNK), messages.length);
    if (error) throw new Error(error.message);
    added += data?.added ?? 0;
    unparsed += data?.unparsed ?? 0;
    restored += data?.restored ?? 0;
  }
  return { added, unparsed, restored };
}

/**
 * Sends new SMS from the chosen senders to the inbox: everything since the last sync (first time: `firstDays`),
 * plus anything the background receiver queued. Safe to call often; the server ignores duplicates.
 */
export async function syncSms(senders: string[], firstDays = 30, reimport = false, onProgress?: Progress): Promise<{ added: number; unparsed: number; restored: number; read: number }> {
  if (!smsReadable || !senders.length || !(await hasSmsPermission())) return { added: 0, unparsed: 0, restored: 0, read: 0 };
  const last = Number((await AsyncStorage.getItem(LAST_SYNC)) ?? 0);
  const since = last || Date.now() - firstDays * 86_400_000;
  const now = Date.now();
  const [read, queued] = await Promise.all([KaiSms!.readMessages(senders, since), KaiSms!.drainQueue()]);
  const seen = new Set<string>();
  const all = [...read, ...queued].filter((m) => {
    const k = `${m.sender}|${m.at}|${m.body.length}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const r = all.length ? await post(all, reimport, onProgress) : { added: 0, unparsed: 0, restored: 0 };
  await AsyncStorage.setItem(LAST_SYNC, String(now));
  return { ...r, read: all.length };
}

/**
 * Re-read the last `days` days (Settings → "Last 30/90 days"). Anything you dismissed, or added and later deleted
 * from Entries, goes back to To review. Items still in Entries are not duplicated.
 */
export async function importPast(senders: string[], days: number, onProgress?: Progress) {
  await AsyncStorage.removeItem(LAST_SYNC);
  return syncSms(senders, days, true, onProgress);
}

/** Paste a message by hand (any platform). */
export async function sendPasted(body: string) {
  const { data, error } = await supabase.functions.invoke('ingest-sms', { body: { body, source: 'paste' } });
  if (error) throw new Error(error.message);
  return data as { added: number; unparsed: number };
}

/** Android: send queued/new bank SMS whenever the app opens or comes back to the front. */
export function useSmsAutoSync(enabled: boolean, senders: string[] | undefined) {
  const key = (senders ?? []).join('|');
  React.useEffect(() => {
    if (!smsReadable || !enabled || !senders?.length) return;
    const run = () => syncSms(senders).catch(() => {});
    run();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && run());
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key]);
}
