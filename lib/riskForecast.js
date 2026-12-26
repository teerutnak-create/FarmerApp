// ประเมินความเสี่ยงเบื้องต้นจากความชื้นดิน พยากรณ์ 7 วัน และบันทึกการปลูก
// เกณฑ์เป็นค่าเริ่มต้น ยังไม่ได้สอบเทียบกับพื้นที่จริง ควรให้เจ้าหน้าที่เกษตรตรวจก่อนใช้
export const RISK_LIMITS = { dryMoisture: 30, staleMs: 60 * 60 * 1000, lowRainMm: 10 };

// ช่วงเก็บเกี่ยวของข้าวไวแสง [เดือน (0 = ม.ค.), วันแรก, วันสุดท้าย]
const HARVEST = { กข15: [10, 1, 15], 'หอมมะลิ 105': [10, 20, 30], กข6: [10, 20, 30] };

const row = (topic, level, reason) => ({ topic, level, reason });
const byDays = (n) => (n >= 3 ? 'high' : n >= 1 ? 'medium' : 'low');
const thaiDay = (date) => date.toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });

// พยากรณ์รายวันของ Open-Meteo { time: [], precipitation_sum: [], ... } → [{ date, rain, tmin, tmax, humidity }]
const toDays = (daily) => (daily?.time || []).map((time, i) => ({
  date: new Date(`${time}T00:00:00`),
  rain: daily.precipitation_sum?.[i] ?? null,
  tmin: daily.temperature_2m_min?.[i] ?? null,
  tmax: daily.temperature_2m_max?.[i] ?? null,
  humidity: daily.relative_humidity_2m_mean?.[i] ?? null,
}));

// บันทึก "ปลูก" ล่าสุด (ทั้งแบบแชทและแบบฟอร์ม) · วันที่ในบันทึกเป็น วว/ดด/พ.ศ.
export function findPlanting(logs = []) {
  return logs.map((log) => {
    const act = log.activities?.find((a) => a.name === 'ปลูก');
    if (!act && !String(log.activity || '').split(', ').includes('ปลูก')) return null;
    const [d, m, y] = String(log.date || '').split('/').map(Number);
    if (!d || !m || !y) return null;
    const text = `${act?.variety || ''} ${log.activityNote || ''}`;
    const variety = /กข\s*15/.test(text) ? 'กข15'
      : /กข\s*6(?!\d)/.test(text) ? 'กข6'
      : /มะลิ|105/.test(text) ? 'หอมมะลิ 105'
      : act?.variety || '';
    return { date: new Date(y - 543, m - 1, d), variety };
  }).filter(Boolean).sort((a, b) => b.date - a.date)[0] || null;
}

function harvestRow(planting, days, today) {
  const window = HARVEST[planting?.variety];
  if (!window) return row('เก็บเกี่ยว', 'unknown', planting ? 'ยังไม่มีเกณฑ์สำหรับพันธุ์นี้ หรือไม่ได้ระบุพันธุ์' : 'ยังไม่มีบันทึกการปลูก');
  const plantedMonth = planting.date.getMonth();
  if (plantedMonth < 4 || plantedMonth > 8) return row('เก็บเกี่ยว', 'unknown', 'ปลูกนอกฤดูนาปี ประมาณวันเก็บไม่ได้');
  const [month, first, last] = window;
  const year = planting.date.getFullYear();
  const start = new Date(year, month, first);
  const end = new Date(year, month, last);
  const range = `${planting.variety} ปกติเก็บ ${thaiDay(start)} – ${thaiDay(end)}`;
  if (today > end) return row('เก็บเกี่ยว', 'unknown', `เลยช่วงแล้ว (${range})`);
  if (today < start) return row('เก็บเกี่ยว', 'medium', `อีกประมาณ ${Math.ceil((start - today) / 86400000)} วัน (${range})`);
  const dry = days.filter((day) => day.rain !== null && day.rain < 1 && day.date >= today && day.date <= end);
  return row('เก็บเกี่ยว', 'high', `ถึงช่วงเก็บแล้ว · ${dry.length ? `วันที่คาดว่าไม่มีฝน: ${dry.map((day) => thaiDay(day.date)).join(', ')}` : 'ยังไม่พบวันที่ปลอดฝนในพยากรณ์'}`);
}

// sensor = { moisture, recordedAt } · คืนค่า [{ topic, level: high|medium|low|unknown, reason }]
// level ของแถว "เก็บเกี่ยว": high = ถึงช่วงเก็บ · medium = รอ
export function assessRisks({ sensor, daily, logs, now = new Date() }) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = toDays(daily).filter((day) => day.date >= today).slice(0, 7);
  const has = (...keys) => days.length > 0 && days.every((day) => keys.every((key) => day[key] !== null));
  const noForecast = 'ไม่มีข้อมูลพยากรณ์อากาศครบ';
  const rows = [];

  if (has('humidity', 'tmin')) {
    const n = days.filter((day) => day.humidity >= 85 && day.tmin >= 18 && day.tmin <= 25).length;
    rows.push(row('โรคไหม้ข้าว', byDays(n), `อากาศชื้นและกลางคืนเย็น ${n} จาก ${days.length} วัน`));
  } else rows.push(row('โรคไหม้ข้าว', 'unknown', noForecast));

  if (has('rain', 'tmax')) {
    const n = days.filter((day) => day.rain >= 10 && day.tmax >= 25 && day.tmax <= 34).length;
    rows.push(row('โรคขอบใบแห้ง', byDays(n), `ฝนมากและอากาศอุ่น ${n} จาก ${days.length} วัน`));
  } else rows.push(row('โรคขอบใบแห้ง', 'unknown', noForecast));

  const value = sensor?.moisture == null ? NaN : Number(sensor.moisture);
  const age = now - new Date(sensor?.recordedAt);
  if (!Number.isFinite(value)) rows.push(row('ข้าวขาดน้ำ', 'unknown', 'ไม่มีค่าจากเซนเซอร์'));
  else if (!(age <= RISK_LIMITS.staleMs)) rows.push(row('ข้าวขาดน้ำ', 'unknown', 'ค่าเซนเซอร์เก่าเกิน 1 ชั่วโมง'));
  else if (!has('rain')) rows.push(row('ข้าวขาดน้ำ', 'unknown', noForecast));
  else {
    const rain = days.reduce((sum, day) => sum + day.rain, 0);
    const n = Number(value < RISK_LIMITS.dryMoisture) + Number(rain < RISK_LIMITS.lowRainMm);
    rows.push(row('ข้าวขาดน้ำ', ['low', 'medium', 'high'][n], `ความชื้นดิน ${value.toFixed(0)}% · ฝนรวม ${days.length} วัน ${rain.toFixed(0)} มม.`));
  }

  rows.push(harvestRow(findPlanting(logs), days, today));
  return rows;
}
