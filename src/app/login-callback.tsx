import * as Linking from 'expo-linking';
import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { Loading } from '@/components/ui';
import { completeAuthFromUrl, useAuth } from '@/lib/auth';

// Android can deliver personaltracker://login-callback?code=... as a deep link
// that Expo Router opens as this route. Finish the exchange here, then hand
// control back to the root layout's guards (onboarding or dashboard).
export default function LoginCallback() {
  const url = Linking.useLinkingURL();
  const { status } = useAuth();
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (url && /[?#&](code|access_token|error)=/.test(url)) {
      completeAuthFromUrl(url)
        .catch((e) => console.warn('OAuth callback failed', e?.message))
        .finally(() => setDone(true));
    } else {
      setDone(true);
    }
  }, [url]);

  if (done && status !== 'loading') return <Redirect href="/" />;
  return <Loading />;
}
