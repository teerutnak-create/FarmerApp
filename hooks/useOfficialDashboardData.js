import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { getOfficialDashboardData } from '../lib/officialDashboardData';

export default function useOfficialDashboardData(enabled = true) {
  const [data, setData] = useState(null);

  useEffect(() => {
    if (!enabled) return undefined;

    let active = true;
    const refresh = () => {
      getOfficialDashboardData()
        .then((result) => {
          if (active) setData(result);
        })
        .catch((error) => {
          console.error('Loading official dashboard data failed:', error);
          if (active) {
            setData({
              prices: [],
              priceStatus: 'unavailable',
              weather: null,
              weatherStatus: 'unavailable',
            });
          }
        });
    };
    refresh();
    const timer = setInterval(refresh, 15 * 60 * 1000);
    const appStateSubscription = Platform.OS === 'web'
      ? null
      : AppState.addEventListener('change', (state) => {
        if (state === 'active') refresh();
      });
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      active = false;
      clearInterval(timer);
      appStateSubscription?.remove();
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [enabled]);

  return enabled ? data : null;
}
