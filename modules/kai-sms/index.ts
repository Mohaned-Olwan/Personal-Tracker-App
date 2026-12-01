// Android-only native module. On web/iOS this resolves to null; use src/lib/sms.ts instead of importing this directly.
import { requireOptionalNativeModule } from 'expo';

export type SmsSender = { address: string; count: number; last: number; sample: string };
export type SmsMessage = { sender: string; body: string; at: number };

type KaiSmsNative = {
  listSenders(days: number): Promise<SmsSender[]>;
  readMessages(senders: string[], sinceMs: number): Promise<SmsMessage[]>;
  setConfig(enabled: boolean, senders: string[], postUrl: string | null): void;
  drainQueue(): Promise<SmsMessage[]>;
};

export default requireOptionalNativeModule<KaiSmsNative>('KaiSms');
