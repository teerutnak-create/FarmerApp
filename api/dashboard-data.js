import { fetchDitRicePrice } from '../lib/ditPriceList.js';
import { fetchTmdForecast } from '../lib/tmdWeather.js';

const CACHE_DURATION_MS = 15 * 60 * 1000;
let cachedData = null;
let cachedAt = 0;
let pendingRequest = null;

async function loadDashboardData() {
  const [priceResult, weatherResult] = await Promise.allSettled([
    fetchDitRicePrice(AbortSignal.timeout(8000)),
    fetchTmdForecast('Sri Saked'),
  ]);

  if (priceResult.status === 'rejected') {
    console.error('Official DIT price source is unavailable');
  }
  if (weatherResult.status === 'rejected') {
    console.error('Official TMD weather source is unavailable');
  }

  const price = priceResult.status === 'fulfilled' ? priceResult.value : null;
  const weather = weatherResult.status === 'fulfilled' ? weatherResult.value : null;

  return {
    prices: price
      ? [{
          name: price.name,
          sellType: price.sellType,
          unit: price.unit,
          date: price.date,
          dateISO: price.dateISO,
          minimum: price.minimum,
          maximum: price.maximum,
          average: price.average,
        }]
      : [],
    priceStatus: price ? 'live' : 'unavailable',
    weather: weather
      ? {
          province: weather.province,
          provinceEnglish: weather.provinceEnglish,
          updatedAt: weather.updatedAt,
          forecasts: weather.forecasts,
        }
      : null,
    weatherStatus: weather ? 'live' : 'unavailable',
  };
}

function getDashboardData() {
  if (cachedData && Date.now() - cachedAt < CACHE_DURATION_MS) {
    return Promise.resolve(cachedData);
  }
  if (pendingRequest) return pendingRequest;

  pendingRequest = loadDashboardData()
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

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', process.env.ALLOWED_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Accept, Content-Type');
  res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=900, stale-while-revalidate=900');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    return res.status(200).json(await getDashboardData());
  } catch {
    console.error('Dashboard data API failed');
    return res.status(500).json({ error: 'Official dashboard data is unavailable' });
  }
}
