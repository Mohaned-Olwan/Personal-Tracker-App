import Constants from 'expo-constants';
import React from 'react';
import { Btn, Card, confirmAsync, H2, Muted, notify, Screen } from '@/components/ui';
import { ProfileForm } from '@/components/ProfileForm';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/types';

export default function ProfileScreen() {
  const { session, profile, setProfile, signOut } = useAuth();

  return (
    <Screen>
      <Card>
        <H2>Your profile</H2>
        <Muted>{session?.user.email}</Muted>
        <ProfileForm
          initial={profile ?? {}}
          submitLabel="Save changes"
          onSubmit={async (draft) => {
            const { data, error } = await supabase
              .from('profiles')
              .update({ ...draft, updated_at: new Date().toISOString() })
              .eq('user_id', session!.user.id)
              .select()
              .single();
            if (error) throw error;
            setProfile(data as Profile);
            notify('Saved');
          }}
        />
      </Card>
      <Btn
        title="Log out"
        icon="log-out-outline"
        variant="danger"
        onPress={async () => {
          if (await confirmAsync('Log out?', undefined, 'Log out')) await signOut();
        }}
      />
      <Muted style={{ textAlign: 'center' }}>v{Constants.expoConfig?.version ?? '1.0.0'}</Muted>
    </Screen>
  );
}
