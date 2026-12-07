import { createClient } from '@supabase/supabase-js';

const DAY_MS = 24 * 60 * 60 * 1000;
const STALE_AFTER_MS = 2 * 60 * 1000;

export async function getSensorContext() {
  const supabaseUrl = process.env.SUPABASE_URL || 'https://rymgsrvsziaijrnafvyx.supabase.co';
  const serviceRoleKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    'sb_publishable_R1mQbFjN9ZTyFQ7zfhGLVA_QYt7UEuK';
  if (!supabaseUrl || !serviceRoleKey) {
    return '\n\nข้อมูลเซนเซอร์ ESP32/DHT11: ยังไม่ได้ตั้งค่าการเชื่อมต่อฐานข้อมูลเซนเซอร์ ห้ามคาดเดาค่าปัจจุบัน';
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const since = new Date(Date.now() - DAY_MS).toISOString();
  const { data, error } = await supabase
    .from('sensor_readings')
    .select('device_id, plot_id, moisture, temperature, humidity, lux, rain, recorded_at')
    .gte('recorded_at', since)
    .order('recorded_at', { ascending: false })
    .limit(500);

  if (error) throw new Error(error.message);
  if (!data || data.length === 0) {
    return '\n\nข้อมูลความชื้น ESP32: ไม่พบค่าที่บันทึกใน 24 ชั่วโมงล่าสุด ห้ามคาดเดาค่าปัจจุบัน';
  }

  const readingsByLocation = new Map();
  for (const reading of data) {
    const moisture = Number(reading.moisture);
    if (!Number.isFinite(moisture)) continue;

    const location = reading.plot_id || `อุปกรณ์ ${reading.device_id}`;
    if (!readingsByLocation.has(location)) {
      readingsByLocation.set(location, { latest: reading, values: [] });
    }
    readingsByLocation.get(location).values.push(moisture);
  }

  const summaries = [];
  for (const [location, group] of readingsByLocation) {
    const values = group.values;
    const chronological = data
      .filter((reading) => (reading.plot_id || `อุปกรณ์ ${reading.device_id}`) === location)
      .filter((reading) => Number.isFinite(Number(reading.moisture)))
      .sort((a, b) => new Date(a.recorded_at) - new Date(b.recorded_at));
    const growthSeries = chronological.map((reading) => ({
      time: reading.recorded_at,
      moisture: Number(reading.moisture),
    }));
    const trend = growthSeries.length > 1
      ? growthSeries[growthSeries.length - 1].moisture - growthSeries[0].moisture
      : 0;
    const elapsedHours = growthSeries.length > 1
      ? Math.max((new Date(growthSeries[growthSeries.length - 1].time) - new Date(growthSeries[0].time)) / 3600000, 0.1)
      : 0;
    const hourlyChange = elapsedHours > 0 ? trend / elapsedHours : 0;
    const latestTime = new Date(group.latest.recorded_at);
    const isStale = Date.now() - latestTime.getTime() > STALE_AFTER_MS;
    const average = values.reduce((sum, value) => sum + value, 0) / values.length;
    const latestAt = latestTime.toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' });

    const extra = [];
    if (Number.isFinite(Number(group.latest.temperature))) extra.push(`อุณหภูมิ ${Number(group.latest.temperature).toFixed(1)}°C`);
    if (Number.isFinite(Number(group.latest.humidity))) extra.push(`ความชื้นอากาศ ${Number(group.latest.humidity).toFixed(1)}%`);
    if (Number.isFinite(Number(group.latest.lux))) extra.push(`แสง ${Number(group.latest.lux).toFixed(0)} lux`);
    if (group.latest.rain !== null && group.latest.rain !== undefined) extra.push(group.latest.rain ? 'ฝน/น้ำชื้น' : 'ไม่ฝน');

    summaries.push(
      `- ${location}: ล่าสุด ${Number(group.latest.moisture).toFixed(1)}% เวลา ${latestAt}` +
        (extra.length ? ` (${extra.join(', ')})` : '') +
        `${isStale ? ' (ข้อมูลเก่ากว่า 2 นาที อาจไม่ใช่ค่าปัจจุบัน)' : ''}; ` +
        `ย้อนหลัง 24 ชม. เฉลี่ย ${average.toFixed(1)}%, ต่ำสุด ${Math.min(...values).toFixed(1)}%, ` +
        `สูงสุด ${Math.max(...values).toFixed(1)}%, จำนวน ${values.length} ค่า; ` +
        `แนวโน้มความชื้นดินรวม ${trend >= 0 ? '+' : ''}${trend.toFixed(1)} จุดในช่วงข้อมูล, ` +
        `อัตราเปลี่ยนเฉลี่ย ${hourlyChange >= 0 ? '+' : ''}${hourlyChange.toFixed(2)} จุดต่อชั่วโมง`
    );
  }

  if (summaries.length === 0) {
    return '\n\nข้อมูลความชื้น ESP32: ข้อมูลที่ได้รับไม่ใช่ตัวเลขที่ใช้ได้ ห้ามคาดเดาค่าปัจจุบัน';
  }

  return `\n\nข้อมูลความชื้นจาก ESP32 (24 ชั่วโมงล่าสุด):\n${summaries.join('\n')}\nใช้ค่าล่าสุดเมื่อตอบคำถาม และแจ้งเมื่อข้อมูลเก่า ห้ามแต่งค่าที่ไม่มีในข้อมูล`;
}
