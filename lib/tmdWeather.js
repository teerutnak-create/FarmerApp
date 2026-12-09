const TMD_FORECAST_URL =
  'https://data.tmd.go.th/api/WeatherForecast7Days/v2/?uid=api&ukey=api12345';
const CACHE_DURATION_MS = 15 * 60 * 1000;

const cachedForecasts = new Map();

const readTag = (xml, tag) => {
  const escapedTag = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = String(xml || '').match(
    new RegExp(`<${escapedTag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escapedTag}>`, 'i')
  );
  return match?.[1]?.trim() || '';
};

const decodeXmlText = (value) => String(value || '')
  .replace(/&#x[0-9a-f]+;/gi, (entity) => {
    const codePoint = Number.parseInt(entity.slice(3, -1), 16);
    return codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : '';
  })
  .replace(/&#\d+;/g, (entity) => {
    const codePoint = Number.parseInt(entity.slice(2, -1), 10);
    return codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : '';
  })
  .replace(/&amp;/g, '&')
  .replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'")
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>');

const parseNumber = (xml, tag) => {
  const value = Number(decodeXmlText(readTag(xml, tag)));
  return Number.isFinite(value) ? value : null;
};

const normalizeProvince = (value) =>
  decodeXmlText(value).toLowerCase().replace(/[\s.-]+/g, '');

const dateValue = (value) => {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (!match) return Number.NaN;
  return new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1])).getTime();
};

export function parseTmdForecast(xml, provinceName = 'Surin') {
  const source = String(xml || '');
  const provinceBlocks = [...source.matchAll(/<Province(?:\s[^>]*)?>([\s\S]*?)<\/Province>/gi)];
  const province = provinceBlocks.find((match) =>
    normalizeProvince(readTag(match[1], 'ProvinceNameEnglish')) === normalizeProvince(provinceName)
  )?.[1];

  if (!province) {
    throw new Error(`TMD forecast does not contain province ${provinceName}`);
  }

  const forecastXml = readTag(province, 'SevenDaysForecast');
  const dateMatches = [...forecastXml.matchAll(/<ForecastDate(?:\s[^>]*)?>([\s\S]*?)<\/ForecastDate>/gi)];
  const forecasts = dateMatches.map((dateMatch, index) => {
    const start = dateMatch.index + dateMatch[0].length;
    const end = dateMatches[index + 1]?.index ?? forecastXml.length;
    const values = forecastXml.slice(start, end);

    return {
      date: decodeXmlText(dateMatch[1]),
      maximumTemperature: parseNumber(values, 'MaximumTemperature'),
      minimumTemperature: parseNumber(values, 'MinimumTemperature'),
      rainProbability: parseNumber(values, 'PercentRainCover'),
      summary: decodeXmlText(readTag(values, 'DescriptionThai')),
    };
  }).filter((forecast) =>
    !Number.isNaN(dateValue(forecast.date)) &&
    forecast.maximumTemperature !== null &&
    forecast.minimumTemperature !== null
  ).sort((left, right) => dateValue(left.date) - dateValue(right.date));

  if (!forecasts.length) {
    throw new Error(`TMD forecast for ${provinceName} contains no usable daily forecasts`);
  }

  return {
    province: decodeXmlText(readTag(province, 'ProvinceNameThai')),
    provinceEnglish: decodeXmlText(readTag(province, 'ProvinceNameEnglish')),
    updatedAt: decodeXmlText(readTag(readTag(source, 'header'), 'LastBuildDate')),
    forecasts,
  };
}

export async function fetchTmdForecast(provinceName = 'Surin') {
  const cached = cachedForecasts.get(provinceName);
  if (cached && Date.now() - cached.cachedAt < CACHE_DURATION_MS) {
    return cached.forecast;
  }

  const response = await fetch(TMD_FORECAST_URL, {
    headers: { Accept: 'application/xml, text/xml' },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    throw new Error(`TMD returned HTTP ${response.status}`);
  }

  const forecast = parseTmdForecast(await response.text(), provinceName);
  cachedForecasts.set(provinceName, { forecast, cachedAt: Date.now() });
  return forecast;
}
