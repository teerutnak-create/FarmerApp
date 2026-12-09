import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const source = await readFile(new URL('../lib/webResearch.js', import.meta.url), 'utf8');
const moduleUrl = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const {
  getPublicResearchFailureMessage,
  getResearchQuery,
  fetchDitMarketPrices,
  isAgriculturalPriceQuery,
  isNearbyPlaceQuery,
  isRicePriceQuery,
  isPriceQuestion,
  searchPublicWeb,
  shouldSearchPublicWeb,
} = await import(moduleUrl);

const ditProducts = [
  {
    product_id: 'R11055',
    product_name: 'ข้าวเปลือกหอมมะลิ',
    category_name: 'ราคาขายส่งข้าว ผลิตภัณฑ์ข้าวและกระสอบป่าน',
    sell_type: 'ขายส่ง',
  },
  {
    product_id: 'R11029',
    product_name: 'ข้าวหอมมะลิ 100% ชั้น 1',
    category_name: 'ราคาขายส่งข้าว ผลิตภัณฑ์ข้าวและกระสอบป่าน',
    sell_type: 'ขายส่ง',
  },
  {
    product_id: 'W16031',
    product_name: 'มันสำปะหลัง ราคาเกษตรกรขายได้ (นครราชสีมา แป้ง 25%)',
    category_name: 'พืชไร่',
    sell_type: 'ขายส่ง',
  },
  {
    product_id: 'P13001',
    product_name: 'ผักคะน้า คละ',
    category_name: 'ผักสด',
    sell_type: 'ขายปลีก',
  },
  {
    product_id: 'P11001',
    product_name: 'สุกรชำแหละ เนื้อสัน',
    category_name: 'เนื้อสัตว์',
    sell_type: 'ขายปลีก',
  },
];

function installDitFetch(pricesByProduct = {}, requestedUrls = []) {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const parsedUrl = new URL(String(url));
    requestedUrls.push(parsedUrl);
    if (parsedUrl.pathname === '/gis-products') {
      return { ok: true, json: async () => ditProducts };
    }
    if (parsedUrl.pathname === '/gis-product-prices') {
      const productId = parsedUrl.searchParams.get('product_id');
      return {
        ok: true,
        json: async () => ({
          product_name: ditProducts.find((product) => product.product_id === productId)?.product_name,
          category_name: ditProducts.find((product) => product.product_id === productId)?.sell_type,
          unit: pricesByProduct[productId]?.unit || 'บาท/กก.',
          price_list: pricesByProduct[productId]?.price_list || [],
        }),
      };
    }
    throw new Error(`Unexpected URL: ${url}`);
  };
  return () => {
    globalThis.fetch = previousFetch;
  };
}

function getTodayInBangkok() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

test('rice price questions return current numeric DIT prices with unit and source', async () => {
  const requestedUrls = [];
  const restoreFetch = installDitFetch({
    R11055: {
      unit: 'บาท/ตัน',
      price_list: [{ date: `${getTodayInBangkok()}T00:00:00`, price_min: 15000, price_max: 18000 }],
    },
  }, requestedUrls);

  try {
    const context = await searchPublicWeb('ราคาข้าวหอมมะลิวันนี้เท่าไหร่');
    assert.match(context, /ข้าวเปลือกหอมมะลิ: 15,000-18,000 บาท\/ตัน/);
    assert.match(context, new RegExp(`วันที่ ${getTodayInBangkok()}`));
    assert.match(context, /https:\/\/dataapi\.moc\.go\.th\/gis-product-prices/);
    assert.equal(requestedUrls.some((url) => url.searchParams.get('product_id') === 'R11055'), true);
    assert.equal(requestedUrls.some((url) => url.searchParams.get('product_id') === 'R11029'), false);
    assert.equal(requestedUrls.some((url) => /nominatim|overpass/.test(url.href)), false);
  } finally {
    restoreFetch();
  }
});

test('DIT dashboard lookup returns current price records with source metadata', async () => {
  const restoreFetch = installDitFetch({
    R11055: {
      unit: 'บาท/ตัน',
      price_list: [{ date: `${getTodayInBangkok()}T00:00:00`, price_min: 15000, price_max: 18000 }],
    },
  });

  try {
    const prices = await fetchDitMarketPrices('ราคาข้าวเปลือกหอมมะลิ');
    assert.equal(prices.length, 1);
    assert.equal(prices[0].name, 'ข้าวเปลือกหอมมะลิ');
    assert.equal(prices[0].minimum, 15000);
    assert.equal(prices[0].maximum, 18000);
    assert.equal(prices[0].unit, 'บาท/ตัน');
    assert.match(prices[0].source, /dataapi\.moc\.go\.th\/gis-product-prices/);
  } finally {
    restoreFetch();
  }
});

test('DIT dashboard lookup returns no price record when the official price is stale', async () => {
  const staleDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const restoreFetch = installDitFetch({
    R11055: {
      unit: 'บาท/ตัน',
      price_list: [{ date: `${staleDate}T00:00:00`, price_min: 15000, price_max: 18000 }],
    },
  });

  try {
    const prices = await fetchDitMarketPrices('ราคาข้าวเปลือกหอมมะลิ');
    assert.deepEqual(prices, []);
  } finally {
    restoreFetch();
  }
});

test('explicit milled-rice questions do not return paddy prices', async () => {
  const restoreFetch = installDitFetch({
    R11029: {
      unit: 'บาท/100 กก.',
      price_list: [{ date: `${getTodayInBangkok()}T00:00:00`, price_min: 3690, price_max: 3700 }],
    },
  });

  try {
    const context = await searchPublicWeb('ราคาข้าวสารหอมมะลิวันนี้');
    assert.match(context, /ข้าวหอมมะลิ 100% ชั้น 1/);
    assert.match(context, /3,690-3,700 บาท\/100 กก\./);
    assert.doesNotMatch(context, /ข้าวเปลือกหอมมะลิ/);
  } finally {
    restoreFetch();
  }
});

test('price lookup also returns an available farm-sale crop such as cassava', async () => {
  const restoreFetch = installDitFetch({
    W16031: {
      unit: 'บาท/กก.',
      price_list: [{ date: `${getTodayInBangkok()}T00:00:00`, price_min: 3.5, price_max: 4.15 }],
    },
  });

  try {
    const context = await searchPublicWeb('ราคามันสำปะหลังวันนี้');
    assert.match(context, /มันสำปะหลัง/);
    assert.match(context, /3\.5-4\.15 บาท\/กก\./);
    assert.match(context, /เกษตรกรขายได้/);
  } finally {
    restoreFetch();
  }
});

test('price lookup rejects stale DIT records rather than presenting them as current', async () => {
  const staleDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const restoreFetch = installDitFetch({
    R11055: {
      unit: 'บาท/ตัน',
      price_list: [{ date: `${staleDate}T00:00:00`, price_min: 15000, price_max: 18000 }],
    },
  });

  try {
    const context = await searchPublicWeb('ราคาข้าวเปลือกวันนี้');
    assert.match(context, /ไม่พบราคาพืชผล/);
    assert.doesNotMatch(context, /15,000|old-rice/);
  } finally {
    restoreFetch();
  }
});

test('website follow-up carries the previous user question into web search', () => {
  const query = getResearchQuery([
    { role: 'user', content: 'ราคาข้าวปัจจุบันเท่าไหร่' },
    { role: 'assistant', content: 'ยังหาแหล่งยืนยันไม่ได้' },
    { role: 'user', content: 'เว็บไซต์ไม่มีหรอ' },
  ]);
  assert.match(query, /ราคาข้าวปัจจุบันเท่าไหร่/);
  assert.match(query, /เว็บไซต์ไม่มีหรอ/);
  assert.equal(isRicePriceQuery(query), true);
  assert.equal(isNearbyPlaceQuery(query), false);
  assert.equal(shouldSearchPublicWeb('เว็บไซต์ไม่มีหรอ'), true);
});

test('market-price intent covers crops beyond rice and generic produce-price requests', () => {
  assert.equal(isPriceQuestion('ราคามะม่วงวันนี้เท่าไหร่'), true);
  assert.equal(isAgriculturalPriceQuery('ราคามะม่วงวันนี้เท่าไหร่'), true);
  assert.equal(isAgriculturalPriceQuery('ราคาผลผลิตวันนี้'), true);
  assert.equal(shouldSearchPublicWeb('ราคามะม่วงวันนี้'), true);
});

test('external lookup failures show a user-facing message without internal instructions', () => {
  const priceFailure = getPublicResearchFailureMessage('ราคาข้าววันนี้');
  const webFailure = getPublicResearchFailureMessage('ค้นหาข้อมูล GAP จากเว็บไซต์');

  assert.match(priceFailure, /เชื่อมต่อแหล่งข้อมูลราคาพืชผลไม่ได้/);
  assert.match(webFailure, /ค้นข้อมูลจากเว็บภายนอกไม่ได้/);
  assert.doesNotMatch(priceFailure, /ห้ามแต่งแหล่งอ้างอิง/);
  assert.doesNotMatch(webFailure, /ห้ามแต่งแหล่งอ้างอิง/);
});

test('general website questions use Bing web results rather than Wikipedia fallback', async () => {
  const previousFetch = globalThis.fetch;
  const requestedUrls = [];
  globalThis.fetch = async (url) => {
    requestedUrls.push(String(url));
    if (String(url).includes('bing.com/search')) {
      return {
        ok: true,
        text: async () => '<rss><channel><item><title>เว็บไซต์ข้อมูล GAP เกษตร</title><link>https://example.com/agri</link><description>ข้อมูล GAP จากเว็บไซต์</description></item><item><title>เว็บไซต์ทั่วไป</title><link>https://example.com/site</link><description>คำอธิบายเว็บไซต์</description></item></channel></rss>',
      };
    }
    throw new Error(`Unexpected fallback request: ${url}`);
  };

  try {
    const context = await searchPublicWeb('เว็บไซต์ข้อมูล GAP มีที่ไหน');
    assert.match(context, /https:\/\/example\.com\/agri/);
    assert.doesNotMatch(context, /https:\/\/example\.com\/site/);
    assert.equal(requestedUrls.some((url) => url.includes('wikipedia.org')), false);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('nearby purchase-point query is distinct from a rice-price query', () => {
  assert.equal(isNearbyPlaceQuery('จุดรับซื้อข้าวใกล้ผักไหมอยู่ที่ไหน'), true);
  assert.equal(isRicePriceQuery('ราคาข้าวปัจจุบันเท่าไหร่'), true);
  assert.equal(isNearbyPlaceQuery('ราคาข้าวปัจจุบันเท่าไหร่'), false);
});

test('nearby place questions use place map data and never invent a phone or address', async () => {
  const previousFetch = globalThis.fetch;
  let requestCount = 0;
  globalThis.fetch = async (url, options) => {
    requestCount += 1;
    if (String(url).includes('nominatim.openstreetmap.org')) {
      return {
        ok: true,
        json: async () => [{
          lat: '14.8743',
          lon: '103.8397',
          display_name: 'ตำบลผักไหม อำเภอสุรินทร์',
        }],
      };
    }
    if (String(url).includes('overpass-api.de')) {
      assert.match(decodeURIComponent(options.body.toString()), /รับซื้อข้าว|โรงสี/);
      return {
        ok: true,
        json: async () => ({
          elements: [{
            lat: 14.875,
            lon: 103.840,
            tags: { name: 'โรงสีทดสอบ', website: 'https://example.com/mill' },
          }],
        }),
      };
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  try {
    const context = await searchPublicWeb('โรงสีรับซื้อข้าวใกล้ผักไหม');
    assert.match(context, /โรงสีทดสอบ/);
    assert.match(context, /OpenStreetMap/);
    assert.doesNotMatch(context, /089-\d{3}-\d{4}/);
  } finally {
    globalThis.fetch = previousFetch;
  }
  assert.equal(requestCount, 2);
});
