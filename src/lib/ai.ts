import { FunctionsHttpError } from '@supabase/supabase-js';
import { isOnline } from './offline';
import { supabase } from './supabase';

export type MacroEstimate = {
  meal_name: string;
  calories: number;
  protein: number;
  carb: number;
  fat: number;
  notes?: string;
};

export type ChatMessage = { role: 'user' | 'assistant'; content: string };

export async function invokeAi<T>(body: Record<string, unknown>): Promise<T> {
  // supabase.functions.invoke attaches the logged-in user's JWT automatically.
  if (!isOnline()) throw new Error("You're offline. AI needs an internet connection");
  const { data, error } = await supabase.functions.invoke('ai-assistant', { body });
  if (error) {
    let msg = error.message;
    if (error instanceof FunctionsHttpError) {
      try {
        const j = await error.context.json();
        msg = j?.error ?? j?.message ?? msg;
      } catch {
        /* keep default message */
      }
    }
    throw new Error(msg || 'AI request failed');
  }
  return data as T;
}

export async function estimateMacros(prompt: string, logDate: string): Promise<MacroEstimate> {
  const res = await invokeAi<{ estimate: MacroEstimate; saved: boolean }>({
    mode: 'estimate_macros',
    prompt,
    autoSave: false,
    logDate,
  });
  if (!res?.estimate) throw new Error('No estimate returned');
  return res.estimate;
}

export async function coachChat(prompt: string, history: ChatMessage[]): Promise<string> {
  const res = await invokeAi<{ reply: string }>({
    mode: 'chat',
    prompt,
    history: history.slice(-20),
  });
  return res?.reply ?? '';
}

export type GoalMetrics = {
  age: number | null;
  sex: string | null;
  height_cm: number | null;
  current_weight_kg: number | null;
  bmi: number | null;
  bmi_category: string | null;
  bmr: number | null;
  tdee: number | null;
  target_weight_kg: number | null;
  target_date: string | null;
  weeks_to_target: number | null;
  required_weekly_change_kg: number | null;
};

export type GoalResponse = {
  reply: string;
  plan: import('./types').CoachPlan | null;
  metrics: GoalMetrics;
  warnings: string[];
};

/** Goal-setting conversation. The server computes BMI/BMR/TDEE and safety-checks any plan. */
export async function goalSetup(prompt: string, history: ChatMessage[]): Promise<GoalResponse> {
  return invokeAi<GoalResponse>({ mode: 'goal_setup', prompt, history: history.slice(-24) });
}
