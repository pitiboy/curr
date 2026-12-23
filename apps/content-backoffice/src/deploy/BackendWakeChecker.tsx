import { useEffect } from 'react';

import { STRAPI_URL } from '../config';
import { probeWakeReady, redirectToWakeLanding } from './wakeBootstrap';

async function checkBackendOnResume(): Promise<void> {
  const probe = await probeWakeReady(STRAPI_URL);
  if (probe === 'bootstrapping') {
    redirectToWakeLanding();
  }
}

export function BackendWakeChecker() {
  useEffect(() => {
    if (import.meta.env.DEV) {
      return;
    }

    const onResume = () => {
      if (document.visibilityState !== 'visible') {
        return;
      }
      void checkBackendOnResume();
    };

    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('focus', onResume);
    return () => {
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('focus', onResume);
    };
  }, []);

  return null;
}
