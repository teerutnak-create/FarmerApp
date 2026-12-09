const DIT_PRODUCTS_URL = 'https://pricelist.dit.go.th/getdata.php?ID=R11000&TYPE=product';
const DIT_DAILY_PRICE_URL = 'https://pricelist.dit.go.th/main_price.php?seltime=day';
const RICE_PRODUCT_NAME = 'ข้าวเปลือกหอมมะลิ';
const RICE_CATEGORY_ID = 'R11000';
const PRODUCT_CACHE_MS = 6 * 60 * 60 * 1000;
const MAX_PRICE_AGE_DAYS = 3;

const THAI_MONTHS = {
  'มค': 1,
  'กพ': 2,
  'มีค': 3,
  'เมย': 4,
  'พค': 5,
  'มิย': 6,
  'กค': 7,
  'สค': 8,
  'กย': 9,
  'ตค': 10,
  'พย': 11,
  'ธค': 12,
};

let cachedProductId = null;
let productCacheExpiresAt = 0;

const pad = (value) => String(value).padStart(2, '0');

const decodeCodePoint = (value, radix) => {
  const codePoint = Number.parseInt(value, radix);
  return codePoint <= 0x10ffff && (codePoint < 0xd800 || codePoint > 0xdfff)
    ? String.fromCodePoint(codePoint)
    : '';
};

const decodeHtml = (value) => String(value || '')
  .replace(/&nbsp;|&#160;/gi, ' ')
  .replace(/&#x([0-9a-f]+);/gi, (_, value) => decodeCodePoint(value, 16))
  .replace(/&#(\d+);/g, (_, value) => decodeCodePoint(value, 10))
  .replace(/&amp;/gi, '&')
  .replace(/&quot;/gi, '"')
  .replace(/&#39;|&apos;/gi, "'");

const cellText = (value) => decodeHtml(
  String(value || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
).replace(/\s+/g, ' ').trim();

const parseThaiDate = (value) => {
  const match = /^(\d{1,2})\s+([\u0E00-\u0E7F.]+)\s+(\d{4})$/.exec(value);
  if (!match) return null;

  const month = THAI_MONTHS[match[2].replace(/\./g, '')];
  let year = Number(match[3]);
  if (year >= 2400) year -= 543;
  const day = Number(match[1]);
  if (!month) return null;

  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return {
    display: value,
    iso: `${year}-${pad(month)}-${pad(day)}`,
  };
};

export function parseDitPricePage(html) {
  const rows = [...String(html || '').matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
  const prices = rows.map((row) => {
    const cells = [...row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)]
      .map((cell) => cellText(cell[1]));
    if (cells.length < 3) return null;

    const date = parseThaiDate(cells[0]);
    const range = /([\d,]+(?:\.\d+)?)\s*[-–−]\s*([\d,]+(?:\.\d+)?)/.exec(cells[1]);
    if (!date || !range) return null;

    const minimum = Number(range[1].replace(/,/g, ''));
    const maximum = Number(range[2].replace(/,/g, ''));
    const average = Number(cells[2].replace(/,/g, ''));
    if (
      !Number.isFinite(minimum) ||
      !Number.isFinite(maximum) ||
      minimum < 0 ||
      maximum < minimum
    ) {
      return null;
    }

    return {
      date: date.display,
      dateISO: date.iso,
      minimum,
      maximum,
      average: Number.isFinite(average) ? average : null,
    };
  }).filter(Boolean).sort((left, right) => left.dateISO.localeCompare(right.dateISO));

  return prices[prices.length - 1] || null;
}

const getBangkokDate = (date) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
};

const getDateRange = (now) => {
  const parts = getBangkokDate(now);
  const end = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)));
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 6);

  const format = (date) => ({
    iso: date.toISOString().slice(0, 10),
    form: `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}/${date.getUTCFullYear() + 543}`,
  });

  return { start: format(start), end: format(end) };
};

async function getRiceProductId(signal) {
  if (cachedProductId && productCacheExpiresAt > Date.now()) return cachedProductId;

  const response = await fetch(DIT_PRODUCTS_URL, {
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!response.ok) throw new Error(`DIT product catalog returned HTTP ${response.status}`);

  const products = await response.json();
  if (!Array.isArray(products)) throw new Error('DIT product catalog has an invalid format');
  const product = products.find(
    (item) => String(item.product_name || '').trim() === RICE_PRODUCT_NAME
  );
  if (!product?.product_id) throw new Error('DIT rice product was not found');

  cachedProductId = String(product.product_id);
  productCacheExpiresAt = Date.now() + PRODUCT_CACHE_MS;
  return cachedProductId;
}

export async function fetchDitRicePrice(signal, now = new Date()) {
  const productId = await getRiceProductId(signal);
  const range = getDateRange(now);
  const response = await fetch(DIT_DAILY_PRICE_URL, {
    method: 'POST',
    headers: {
      Accept: 'text/html',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      day1: range.start.form,
      day2: range.end.form,
      protype: '2',
      progroup: RICE_CATEGORY_ID,
      proname: productId,
      seltime: 'day',
    }).toString(),
    signal,
  });
  if (!response.ok) throw new Error(`DIT daily price page returned HTTP ${response.status}`);

  const price = parseDitPricePage(await response.text());
  if (!price || price.dateISO < range.start.iso || price.dateISO > range.end.iso) return null;
  const ageInDays = (
    Date.parse(`${range.end.iso}T00:00:00Z`) -
    Date.parse(`${price.dateISO}T00:00:00Z`)
  ) / (24 * 60 * 60 * 1000);
  if (ageInDays > MAX_PRICE_AGE_DAYS) return null;

  return {
    name: RICE_PRODUCT_NAME,
    sellType: 'ขายส่ง • กรุงเทพมหานคร',
    unit: 'บาท/100 กก.',
    ...price,
  };
}
