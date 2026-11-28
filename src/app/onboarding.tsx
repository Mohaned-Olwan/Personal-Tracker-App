import React from 'react';
import { Card, H1, Muted, Screen } from '@/components/ui';
import { ProfileForm } from '@/components/ProfileForm';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/types';

export default function Onboarding() {
  const { session, setProfile } = useAuth();
  const meta = session?.user.user_metadata ?? {};
  const googleName: string = meta.full_name ?? meta.name ?? '';

  return (
    <Screen>
      <H1>Let's set your baseline</H1>
      <Muted>
        Targets drive every progress bar in the app. Set them honestly — you can change them later in Profile.
      </Muted>
      <Card>
        <ProfileForm
          initial={{ name: googleName }}
          submitLabel="Start tracking"
          onSubmit={async (draft) => {
            const { data, error } = await supabase
              .from('profiles')
              .insert({ user_id: session!.user.id, ...draft })
              .select()
              .single();
            if (error) throw error;
            setProfile(data as Profile);
          }}
        />
      </Card>
    </Screen>
  );
}
