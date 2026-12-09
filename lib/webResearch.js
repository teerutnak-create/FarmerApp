const RESEARCH_TIMEOUT_MS = 7000;
const DIT_REQUEST_TIMEOUT_MS = 30000;
const DIT_CATALOG_CACHE_MS = 6 * 60 * 60 * 1000;
const MAX_RESULTS = 5;
const CURRENT_PRICE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const REFERENCE_LOCATION = { latitude: 14.8743, longitude: 103.8397 };
const DIT_API_BASE = 'https://dataapi.moc.go.th';
let ditProductCatalogCache = null;
let ditProductCatalogCacheExpiresAt = 0;

export function isRicePriceQuery(query) {
  return /ราคาข้าว|ข้าววันนี้|รับซื้อข้าว|ซื้อข้าว|ขายข้าว|ราคาข้าวเปลือก|rice price|paddy price/i.test(
    String(query || '')
  );
}

export function isPriceQuestion(query) {
  return /ราคา|เท่าไหร่|กี่บาท|price/i.test(String(query || ''));
}

export function isAgriculturalPriceQuery(query) {
  return (
    isPriceQuestion(query) &&
    /ข้าว|พืช|ผลผลิต|เกษตร|มันสำปะหลัง|มันเส้น|อ้อย|ข้าวโพด|ยางพารา|ปาล์ม|ถั่ว|ผลไม้|ผัก|มะ|แตง|กล้วย|ส้ม|ลำไย|ทุเรียน|มังคุด|เงาะ|พริก|หอม|กระเทียม|กาแฟ|โกโก้|ชา|งา|rice|crop|produce/i.test(
      String(query || '')
    )
  );
}

export function getPublicResearchFailureMessage(query) {
  if (isAgriculturalPriceQuery(query) || isRicePriceQuery(query)) {
    return '\n\nขณะนี้เชื่อมต่อแหล่งข้อมูลราคาพืชผลไม่ได้ กรุณาลองใหม่ภายหลัง ระบบไม่สามารถยืนยันราคาได้ในขณะนี้';
  }
  return '\n\nขณะนี้ค้นข้อมูลจากเว็บภายนอกไม่ได้ กรุณาลองใหม่อีกครั้งภายหลัง';
}

export function isNearbyPlaceQuery(query) {
  const text = String(query || '');
  return (
    /โรงสี|จุดขาย|จุดรับซื้อ|จุดรับส่ง|ส่งของ|ไปรษณีย์|ตลาด|ร้านขายปุ๋ย|nearby|ใกล้เคียง|รอบหมู่บ้าน/i.test(text) ||
    (/รับซื้อข้าว/i.test(text) && /ใกล้|ที่ไหน|บริเวณ|รอบ|จุดรับซื้อ/i.test(text))
  );
}

function isGeneralWebSearchQuery(query) {
  return /ค้นหา|ค้นข้อมูล|เว็บไซต์|เว็ปไซต์|เว็บไซต|เว็บไหน|แหล่งที่มา|ลิงก์|ข้อมูลล่าสุด|ข่าวล่าสุด|จากเว็บ|เว็บไซต์ภายนอก|latest|recent news|source|website|search the web/i.test(
    String(query || '')
  );
}

function isRelevantSearchResult(query, content) {
  const stopWords = new Set([
    'website', 'websites', 'search', 'source', 'sources', 'link', 'links',
    'please', 'find', 'latest', 'information', 'official', 'info', 'where',
  ]);
  const terms = String(query || '')
    .match(/[a-z0-9]{3,}/gi)
    ?.map((term) => term.toLowerCase())
    .filter((term) => !stopWords.has(term)) || [];
  if (!terms.length) return true;

  const normalizedContent = String(content || '').toLowerCase();
  return terms.some((term) => normalizedContent.includes(term));
}

function isCurrentPriceSource(pubDate) {
  const timestamp = Date.parse(pubDate || '');
  const now = Date.now();
  return Number.isFinite(timestamp) &&
    timestamp >= now - CURRENT_PRICE_MAX_AGE_MS &&
    timestamp <= now + 5 * 60 * 1000;
}

export function shouldSearchPublicWeb(query) {
  return (
    isPriceQuestion(query) ||
    isRicePriceQuery(query) ||
    isNearbyPlaceQuery(query) ||
    isGeneralWebSearchQuery(query)
  );
}

export function getResearchQuery(messages = []) {
  const latest = String(messages[messages.length - 1]?.content || '').trim();
  if (!latest) return '';

  const isSourceFollowUp =
    /เว็บไซต์|เว็ปไซต์|เว็บไซต|เว็บไหน|ลิงก์|แหล่งที่มา|แหล่งข่าว|source|website|link/i.test(latest);
  if (!isSourceFollowUp) return latest;

  const previousUserQuestion = [...messages]
    .slice(0, -1)
    .reverse()
    .find((message) => message?.role === 'user' && String(message.content || '').trim());
  if (!previousUserQuestion) return latest;

  return `${String(previousUserQuestion.content).trim()} ${latest}`.slice(0, 500);
}

async function fetchJson(url, signal, timeoutMs = RESEARCH_TIMEOUT_MS) {
  const timeout = AbortSignal.timeout(timeoutMs);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: requestSignal,
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function fetchText(url, signal) {
  const timeout = AbortSignal.timeout(RESEARCH_TIMEOUT_MS);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const response = await fetch(url, {
    headers: {
      Accept: 'application/rss+xml, application/xml, text/xml',
      'User-Agent': 'FarmerApp/1.0 (public information lookup)',
    },
    signal: requestSignal,
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

function getBangkokDate(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function longestSharedSubstringLength(left, right) {
  const leftChars = Array.from(left);
  const rightChars = Array.from(right);
  let longest = 0;
  let previous = new Array(rightChars.length + 1).fill(0);

  for (let leftIndex = 1; leftIndex <= leftChars.length; leftIndex += 1) {
    const current = new Array(rightChars.length + 1).fill(0);
    for (let rightIndex = 1; rightIndex <= rightChars.length; rightIndex += 1) {
      if (leftChars[leftIndex - 1] === rightChars[rightIndex - 1]) {
        current[rightIndex] = previous[rightIndex - 1] + 1;
        longest = Math.max(longest, current[rightIndex]);
      }
    }
    previous = current;
  }

  return longest;
}

function formatPrice(value) {
  return Number(value).toLocaleString('th-TH', {
    maximumFractionDigits: 2,
  });
}

export async function fetchDitMarketPrices(query, signal, timeoutMs = DIT_REQUEST_TIMEOUT_MS) {
  let catalog = ditProductCatalogCacheExpiresAt > Date.now()
    ? ditProductCatalogCache
    : null;
  if (!catalog) {
    catalog = await fetchJson(
      `${DIT_API_BASE}/gis-products`,
      signal,
      timeoutMs
    );
    if (Array.isArray(catalog)) {
      ditProductCatalogCache = catalog;
      ditProductCatalogCacheExpiresAt = Date.now() + DIT_CATALOG_CACHE_MS;
    }
  }
  if (!Array.isArray(catalog)) {
    throw new Error('กรมการค้าภายในส่งรายการสินค้าในรูปแบบที่ไม่รู้จัก');
  }

  const queryForMatch = String(query || '')
    .toLowerCase()
    .replace(/ราคา|เท่าไหร่|กี่บาท|วันนี้|ตอนนี้|ปัจจุบัน|เท่าไร|price|today|current/gi, '')
    .replace(/[\s()[\]{}.,:;!?'"“”‘’/-]+/g, '');
  let candidates = catalog
    .filter((product) =>
      product?.product_id &&
      product?.product_name &&
      /พืช|ผัก|ผลไม้|ข้าว/i.test(
        `${product.category_name || ''} ${product.product_name}`
      )
    )
    .map((product) => {
      const productName = String(product.product_name)
        .toLowerCase()
        .replace(/ราคา|ราคาขาย|เกษตรกรขายได้|[\s()[\]{}.,:;!?'"“”‘’/-]+/gi, '');
      const matchLength = longestSharedSubstringLength(queryForMatch, productName);
      const name = String(product.product_name);
      const priority =
        (/เกษตรกรขายได้/i.test(name) ? 3 : 0) +
        (/ข้าวเปลือก/i.test(name) ? 2 : 0) +
        (/ขายส่ง/i.test(String(product.sell_type || '')) ? 1 : 0);
      return { product, matchLength, priority };
    })
    .filter((candidate) => candidate.matchLength >= 3)
    .sort((left, right) =>
      right.matchLength - left.matchLength ||
      right.priority - left.priority ||
      String(left.product.product_name).localeCompare(String(right.product.product_name), 'th')
    );
  const asksForMilledRice =
    /ข้าวสาร|ข้าวขาว|ข้าวกล้อง|ปลายข้าว|ข้าวหอมมะลิ\s*100/i.test(query);
  if (asksForMilledRice) {
    const milledRiceCandidates = candidates.filter(({ product }) =>
      /ข้าวสาร|ข้าวขาว|ข้าวกล้อง|ปลายข้าว|หอมมะลิ\s*100/i.test(String(product.product_name))
    );
    if (milledRiceCandidates.length) candidates = milledRiceCandidates;
  } else if (/ข้าว|rice/i.test(query)) {
    const paddyRiceCandidates = candidates.filter(({ product }) =>
      /ข้าวเปลือก/i.test(String(product.product_name))
    );
    if (paddyRiceCandidates.length) candidates = paddyRiceCandidates;
  }
  candidates = candidates.slice(0, 3);

  if (!candidates.length) return [];

  const today = getBangkokDate();
  const [year, month, day] = today.split('-').map(Number);
  const fromDate = new Date(Date.UTC(year, month - 1, day - 6))
    .toISOString()
    .slice(0, 10);
  let failedPriceRequests = 0;
  const priceRows = await Promise.all(candidates.map(async ({ product }) => {
    const url = new URL(`${DIT_API_BASE}/gis-product-prices`);
    url.searchParams.set('product_id', product.product_id);
    url.searchParams.set('from_date', fromDate);
    url.searchParams.set('to_date', today);

    try {
      const result = await fetchJson(url.toString(), signal, timeoutMs);
      const prices = Array.isArray(result?.price_list)
        ? result.price_list
          .filter((price) =>
            /^\d{4}-\d{2}-\d{2}/.test(String(price.date || '')) &&
            String(price.date).slice(0, 10) >= fromDate &&
            String(price.date).slice(0, 10) <= today &&
            Number.isFinite(Number(price.price_min)) &&
            Number.isFinite(Number(price.price_max))
          )
          .sort((left, right) =>
            String(left.date).localeCompare(String(right.date))
          )
        : [];
      const latestPrice = prices[prices.length - 1];
      if (!latestPrice) return null;

      return {
        name: result.product_name || product.product_name,
        sellType: result.category_name || product.sell_type || 'ไม่ระบุประเภท',
        unit: result.unit || 'ไม่ระบุหน่วย',
        date: String(latestPrice.date).slice(0, 10),
        minimum: Number(latestPrice.price_min),
        maximum: Number(latestPrice.price_max),
        source: url.toString(),
      };
    } catch (error) {
      if (signal?.aborted) throw error;
      failedPriceRequests += 1;
      console.error(`Fetching DIT market price for ${product.product_id} failed:`, error);
      return null;
    }
  }));
  const availablePrices = priceRows.filter(Boolean);
  if (!availablePrices.length && failedPriceRequests > 0) {
    throw new Error('กรมการค้าภายในไม่สามารถส่งข้อมูลราคาพืชผลได้ในขณะนี้');
  }
  if (!availablePrices.length) return [];

  return availablePrices;
}

async function searchDitMarketPrices(query, signal) {
  const availablePrices = await fetchDitMarketPrices(query, signal);
  if (!availablePrices.length) return '';

  return [
    'ข้อมูลราคาอ้างอิงจากกรมการค้าภายใน (ข้อมูลตลาด ไม่ใช่ข้อเสนอซื้อเฉพาะหน้าแปลง)',
    ...availablePrices.map((price) =>
      `- ${price.name}: ${formatPrice(price.minimum)}-${formatPrice(price.maximum)} ${price.unit} (${price.sellType}, วันที่ ${price.date})\n  แหล่ง: ${price.source}`
    ),
  ].join('\n');
}

function decodeXml(value) {
  return String(value || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/<[^>]*>/g, '')
    .trim();
}

async function searchNews(query, signal, riceOnly = true) {
  const freshnessFilter = riceOnly
    ? ` after:${new Date(Date.now() - CURRENT_PRICE_MAX_AGE_MS).toISOString().slice(0, 10)}`
    : '';
  const rssUrl =
    `https://news.google.com/rss/search?q=${encodeURIComponent(`${query}${freshnessFilter}`)}&hl=th&gl=TH&ceid=TH:th`;
  const xml = await fetchText(rssUrl, signal);
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, 5);
  return items.map((match) => {
    const item = match[1];
    const title = decodeXml(item.match(/<title>([\s\S]*?)<\/title>/i)?.[1]);
    const link = decodeXml(item.match(/<link>([\s\S]*?)<\/link>/i)?.[1]);
    const pubDate = decodeXml(item.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1]);
    const isRiceRelated =
      /ข้าว|rice|โรงสี|รับซื้อ|เปลือก/i.test(title);
    const isThailandRelated = /ไทย|thailand|thai/i.test(title);
    const isRecent = !riceOnly || isCurrentPriceSource(pubDate);
    return title && (!riceOnly || (isRiceRelated && isThailandRelated)) && isRecent
      ? `- ${title}${pubDate ? ` (${pubDate})` : ''}${link ? `\n  แหล่ง: ${link}` : ''}`
      : null;
  }).filter(Boolean);
}

async function searchBing(query, signal, riceOnly = true) {
  const freshnessFilter = riceOnly
    ? ` after:${new Date(Date.now() - CURRENT_PRICE_MAX_AGE_MS).toISOString().slice(0, 10)}`
    : '';
  const rssUrl = `https://www.bing.com/search?format=rss&q=${encodeURIComponent(`${query}${freshnessFilter}`)}`;
  const xml = await fetchText(rssUrl, signal);
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, 5).map((match) => {
    const item = match[1];
    const title = decodeXml(item.match(/<title>([\s\S]*?)<\/title>/i)?.[1]);
    const link = decodeXml(item.match(/<link>([\s\S]*?)<\/link>/i)?.[1]);
    const description = decodeXml(item.match(/<description>([\s\S]*?)<\/description>/i)?.[1]);
    const pubDate = decodeXml(item.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1]);
    const isRiceRelated = /ข้าว|rice|โรงสี|รับซื้อ|เปลือก/i.test(`${title} ${description}`);
    const isThailandRelated = /ไทย|thailand|thai/i.test(`${title} ${description}`);
    const relevant = riceOnly || isRelevantSearchResult(query, `${title} ${description}`);
    const isRecent = !riceOnly || isCurrentPriceSource(pubDate);
    return title && (!riceOnly || (isRiceRelated && isThailandRelated)) && relevant && isRecent
      ? `- ${title}${description ? `: ${description}` : ''}${pubDate ? ` (${pubDate})` : ''}${link ? `\n  แหล่ง: ${link}` : ''}`
      : null;
  }).filter(Boolean);
}

async function geocodePlace(place, signal) {
  const timeout = AbortSignal.timeout(RESEARCH_TIMEOUT_MS);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const url =
    `https://nominatim.openstreetmap.org/search?format=jsonv2&accept-language=th&countrycodes=th&limit=3&q=${encodeURIComponent(place)}`;
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'FarmerApp/1.0 (public place lookup)',
    },
    signal: requestSignal,
  });
  if (!response.ok) throw new Error(`Nominatim HTTP ${response.status}`);
  const rows = await response.json();
  return Array.isArray(rows) ? rows : [];
}

async function findNearbyPlaceContext(query, signal) {
  const placeMatch = query.match(/(?:ที่|บริเวณ|ใกล้(?:เคียง)?|รอบ|อำเภอ|ตำบล|หมู่บ้าน|จังหวัด)\s*([ก-๙A-Za-z0-9\s.-]{2,40})/u);
  const placeName = placeMatch?.[1]?.trim();
  let lat = REFERENCE_LOCATION.latitude;
  let lng = REFERENCE_LOCATION.longitude;
  let locationLabel = 'จุดอ้างอิงกลางแอป ต.ผักไหม';

  if (placeName) {
    const places = await geocodePlace(placeName, signal);
    if (places[0]) {
      lat = Number(places[0].lat);
      lng = Number(places[0].lon);
      locationLabel = places[0].display_name || placeName;
    }
  }

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return '';

  const radius = 25000;
  const q = `
[out:json][timeout:8];
(
  nwr["name"~"รับซื้อข้าว|โรงสี|rice mill|ข้าวเปลือก",i](around:${radius},${lat},${lng});
  nwr["shop"~"rice|farm|agrarian",i](around:${radius},${lat},${lng});
  nwr["industrial"~"mill",i](around:${radius},${lat},${lng});
);
out center 12;`;
  const timeout = AbortSignal.timeout(RESEARCH_TIMEOUT_MS);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const response = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body: new URLSearchParams({ data: q }),
    signal: requestSignal,
  });
  if (!response.ok) throw new Error(`Overpass HTTP ${response.status}`);
  const data = await response.json();
  const places = (data.elements || []).slice(0, 12).map((item) => {
    const tags = item.tags || {};
    const name = tags.name || tags['name:th'] || 'ไม่ระบุชื่อ';
    const address = [tags['addr:housenumber'], tags['addr:street'], tags['addr:suburb'], tags['addr:district']]
      .filter(Boolean).join(' ');
    const phone = tags.phone || tags['contact:phone'] || '';
    const website = tags.website || tags['contact:website'] || '';
    const latitude = item.lat || item.center?.lat;
    const longitude = item.lon || item.center?.lon;
    const mapUrl = Number.isFinite(Number(latitude)) && Number.isFinite(Number(longitude))
      ? `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=15/${latitude}/${longitude}`
      : '';
    return [
      `- ${name}`,
      address ? `  ที่อยู่: ${address}` : '',
      phone ? `  โทร: ${phone}` : '',
      website ? `  เว็บไซต์: ${website}` : '',
      mapUrl ? `  แผนที่: ${mapUrl}` : '',
    ].filter(Boolean).join('\n');
  });

  return places.length
    ? `\n\nจุดรับซื้อ/โรงสีที่พบจาก OpenStreetMap รอบ ${locationLabel} (รัศมีประมาณ 25 กม.; ข้อมูลไม่ยืนยันวันรับซื้อ):\n${places.join('\n')}`
    : `\n\nไม่พบจุดรับซื้อ/โรงสีที่ระบุชื่อในฐานข้อมูล OpenStreetMap รอบ ${locationLabel} ภายใน 25 กม.; ห้ามเดาชื่อร้านหรือรับรองว่ารับซื้อจริง`;
}

export async function searchPublicWeb(query, signal) {
  const cleanQuery = String(query || '').trim().slice(0, 300);
  if (!cleanQuery) return '';
  const sections = [];

  if (
    (isPriceQuestion(cleanQuery) || isRicePriceQuery(cleanQuery)) &&
    !isNearbyPlaceQuery(cleanQuery)
  ) {
    const marketPrices = await searchDitMarketPrices(cleanQuery, signal);
    if (marketPrices) return `\n\n${marketPrices}`;
    if (isAgriculturalPriceQuery(cleanQuery) || isRicePriceQuery(cleanQuery)) {
      return '\n\nไม่พบราคาพืชผลที่มีตัวเลขและวันที่ภายใน 7 วันที่ผ่านมาในข้อมูลกรมการค้าภายใน จึงไม่ควรใช้ข่าวเก่าหรือเดาราคา กรุณาระบุชื่อพืชผลหรือพันธุ์ให้ชัดเจน';
    }
    return '';
  }

  const asksAboutRicePrice = isRicePriceQuery(cleanQuery);
  const asksAboutNearbyPlace = isNearbyPlaceQuery(cleanQuery);
  if (asksAboutRicePrice && !asksAboutNearbyPlace) {
    try {
      let newsResults = await searchNews('ราคาข้าวเปลือกไทยวันนี้', signal);
      if (!newsResults.length) {
        newsResults = await searchNews('Thailand paddy rice price today', signal);
      }
      if (newsResults.length) {
        sections.push(`ข้อมูลข่าว/รายงานราคาข้าวจาก Google News RSS:\n${newsResults.join('\n')}`);
      } else {
        let bingResults = await searchBing('ราคาข้าวเปลือกไทยวันนี้', signal);
        if (!bingResults.length) {
          bingResults = await searchBing('Thailand paddy rice price today', signal);
        }
        if (bingResults.length) {
          sections.push(`ข้อมูลผลค้นหาราคาข้าวจาก Bing RSS:\n${bingResults.join('\n')}`);
        }
      }
    } catch (error) {
      if (signal?.aborted) throw error;
    }
  }

  if (asksAboutNearbyPlace) {
    try {
      const placeContext = await findNearbyPlaceContext(cleanQuery, signal);
      if (placeContext) sections.push(placeContext.trim());
    } catch (error) {
      if (signal?.aborted) throw error;
    }
  }

  if (sections.length) {
    return `\n\n${sections.join('\n\n')}`;
  }

  if (asksAboutRicePrice || asksAboutNearbyPlace) {
    return '';
  }

  if (isGeneralWebSearchQuery(cleanQuery)) {
    try {
      const results = await searchBing(cleanQuery, signal, false);
      if (results.length) {
        return `\n\nผลค้นเว็บจาก Bing RSS:\n${results.join('\n')}`;
      }
    } catch (error) {
      if (signal?.aborted) throw error;
    }

    try {
      const results = (await searchNews(cleanQuery, signal, false))
        .filter((result) => isRelevantSearchResult(cleanQuery, result));
      if (results.length) {
        return `\n\nผลค้นข่าวจาก Google News RSS:\n${results.join('\n')}`;
      }
    } catch (error) {
      if (signal?.aborted) throw error;
    }

    return '';
  }

  try {
    const ddgUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(cleanQuery)}&format=json&no_html=1&skip_disambig=1`;
    const ddg = await fetchJson(ddgUrl, signal);
    const results = [];

    if (ddg.AbstractText) {
      results.push(`- ${ddg.AbstractText}${ddg.AbstractURL ? `\n  แหล่ง: ${ddg.AbstractURL}` : ''}`);
    }

    const collectTopics = (topics) => {
      for (const topic of topics || []) {
        if (results.length >= MAX_RESULTS) return;
        if (topic.Topics) {
          collectTopics(topic.Topics);
        } else if (topic.Text && topic.FirstURL) {
          results.push(`- ${topic.Text}\n  แหล่ง: ${topic.FirstURL}`);
        }
      }
    };
    collectTopics(ddg.RelatedTopics);

    if (results.length) {
      return `\n\nข้อมูลค้นหาเว็บจาก DuckDuckGo (อาจไม่ครอบคลุมข่าวสด):\n${results.join('\n')}`;
    }
  } catch (error) {
    if (signal?.aborted) throw error;
  }

  const wikiUrl =
    `https://th.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(cleanQuery)}&srlimit=5&format=json&origin=*`;
  const wiki = await fetchJson(wikiUrl, signal);
  const results = (wiki.query?.search || []).map((item) => {
    const excerpt = String(item.snippet || '').replace(/<[^>]*>/g, '').replace(/&quot;/g, '"').trim();
    return `- ${item.title}${excerpt ? `: ${excerpt}` : ''}\n  แหล่ง: https://th.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, '_'))}`;
  });

  return results.length
    ? `\n\nข้อมูลค้นหาเว็บจากวิกิพีเดียภาษาไทย:\n${results.join('\n')}`
    : '';
}
