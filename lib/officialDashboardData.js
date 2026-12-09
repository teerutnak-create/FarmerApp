import { Platform } from 'react-native';

const CACHE_DURATION_MS = 15 * 60 * 1000;
const DEFAULT_API_BASE_URL = 'https://farmer-rho-lime.vercel.app';

let cachedData = null;
let cachedAt = 0;
let pendingRequest = null;

const toDashboardEndpoint = (value) => {
  const url = String(value || '').trim().replace(/\/+$/, '');
  if (/\/api\/dashboard-data$/i.test(url)) return url;
  if (/\/api\/[^/]+$/i.test(url)) return url.replace(/\/[^/]+$/, '/dashboard-data');
  if (/\/api$/i.test(url)) return `${url}/dashboard-data`;
  return `${url}/api/dashboard-data`;
};

const getDashboardEndpoints = () => {
  const configuredUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  const configuredEndpoint = configuredUrl ? toDashboardEndpoint(configuredUrl) : null;
  const productionEndpoint = `${DEFAULT_API_BASE_URL}/api/dashboard-data`;
  const endpoints = Platform.OS === 'web'
    ? ['/api/dashboard-data', configuredEndpoint, productionEndpoint]
    : [configuredEndpoint, productionEndpoint];
  return [...new Set(endpoints.filter(Boolean))];
};

const isDashboardData = (value) =>
  value &&
  Array.isArray(value.prices) &&
  ['live', 'unavailable'].includes(value.priceStatus) &&
  ['live', 'unavailable'].includes(value.weatherStatus);

const loadOfficialDashboardData = async () => {
  const endpoints = getDashboardEndpoints();
  for (let index = 0; index < endpoints.length; index += 1) {
    const response = await fetch(endpoints[index], {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      if (index < endpoints.length - 1 && [404, 405].includes(response.status)) continue;
      throw new Error(`Official dashboard API returned HTTP ${response.status}`);
    }

    const data = await response.json();
    if (!isDashboardData(data)) {
      throw new Error('Official dashboard API returned an invalid response');
    }
    return data;
  }

  throw new Error('Official dashboard API is not configured');
};

export async function getOfficialDashboardData() {
  if (cachedData && Date.now() - cachedAt < CACHE_DURATION_MS) {
    return cachedData;
  }
  if (pendingRequest) return pendingRequest;

  pendingRequest = loadOfficialDashboardData()
    .then((data) => {
      cachedData = data;
      cachedAt = Date.now();
      return data;
    })
    .finally(() => {
      pendingRequest = null;
    });

  return pendingRequest;
}
