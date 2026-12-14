// ข้อมูลตัวอย่างสำหรับต้นแบบ "เครือข่ายเกษตรกร" (ยังไม่เชื่อมฐานข้อมูลจริง)
// เปิดเผยเฉพาะข้อมูลการเกษตร: พื้นที่ปลูก พืช สถานะมาตรฐาน และผลผลิตรายล็อต
// ไม่มีเบอร์โทร วันเกิด ที่อยู่ พิกัดแปลง หรือรายได้

// ศูนย์กลางกลุ่มอยู่ที่ ต.ผักไหม แต่สมาชิกมาจากพื้นที่อื่นได้ (รวมผลผลิตให้กองใหญ่ขึ้น เพิ่มอำนาจต่อรอง)
export const HOME_GROUP = {
  id: 'pakmai',
  name: 'กลุ่มวิสาหกิจชุมชน ต.ผักไหม',
  area: 'อ.ห้วยทับทัน จ.ศรีสะเกษ',
  hq: 'ต.ผักไหม อ.ห้วยทับทัน จ.ศรีสะเกษ',
};

// ข้อความที่ตั้งแปลงจากข้อมูลตำแหน่ง
export const formatPlace = (place, { short = false } = {}) => {
  if (!place) return '';
  return short
    ? `ต.${place.subdistrict} จ.${place.province}`
    : `ต.${place.subdistrict} อ.${place.district} จ.${place.province}`;
};

// กองกลางแยกตามพืช: targetTons = เป้าที่ต้องรวบรวมเพื่อขายหรือส่งออกในฤดูนี้
export const POOL_SEASON_YEAR = '2569';
export const POOLS = [
  { key: 'rice', crop: 'ข้าวหอมมะลิ 105', icon: '🌾', targetTons: 100 },
  { key: 'soy', crop: 'ถั่วเหลือง', icon: '🫘', targetTons: 20 },
];

// gap: 'passed' ผ่านรับรอง | 'pending' รอตรวจ | 'expired' หมดอายุ
// renewal: คำขอต่ออายุที่ยื่นแล้ว (ใช้กับคนที่หมดอายุแต่รอการรับรองรอบใหม่)
// gapHistory: ประวัติการรับรองแต่ละรอบ ใหม่สุดอยู่บน (เลขที่ใบรับรองเป็นเลขตัวอย่าง)
// place: ที่ตั้งแปลงหลัก (ต่อไปจะอ่านจากพิกัด GPS ของแปลง) | distanceKm: ระยะทางโดยประมาณจากศูนย์กลุ่ม
// lots: ผลผลิตรายล็อต (kg = น้ำหนักรวม, moisture = ความชื้นข้าวเปลือก %)
export const NETWORK_FARMERS = [
  {
    id: 'f001', name: 'ลุงสมหมาย', area: 'ต.ผักไหม อ.ห้วยทับทัน จ.ศรีสะเกษ',
    place: { subdistrict: 'ผักไหม', district: 'ห้วยทับทัน', province: 'ศรีสะเกษ' }, distanceKm: 0, plots: 2, crops: ['ข้าวหอมมะลิ 105'],
    rai: 12, gap: 'passed', gapUntil: '2027-09',
    gapHistory: [
      { round: 3, from: '2024-09', until: '2027-09', result: 'passed', certNo: 'GAP-SSK-2567-0412' },
      { round: 2, from: '2021-09', until: '2024-09', result: 'passed', certNo: 'GAP-SSK-2564-0188' },
      { round: 1, from: '2018-09', until: '2021-09', result: 'passed', certNo: 'GAP-SSK-2561-0075' },
    ],
    lots: [
      { lot: 'LOT-F001-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 5280, kgPerRai: 440, moisture: 14 },
      { lot: 'LOT-F001-2568-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2568', kg: 4920, kgPerRai: 410, moisture: 14.5 },
    ],
  },
  {
    id: 'f002', name: 'ป้าสมศรี', area: 'ต.ผักไหม อ.ห้วยทับทัน จ.ศรีสะเกษ',
    place: { subdistrict: 'ผักไหม', district: 'ห้วยทับทัน', province: 'ศรีสะเกษ' }, distanceKm: 2, plots: 2, crops: ['ข้าวหอมมะลิ 105', 'ถั่วเหลือง'],
    rai: 8, gap: 'passed', gapUntil: '2027-03',
    gapHistory: [
      { round: 2, from: '2024-03', until: '2027-03', result: 'passed', certNo: 'GAP-SSK-2567-0109' },
      { round: 1, from: '2021-03', until: '2024-03', result: 'passed', certNo: 'GAP-SSK-2564-0033' },
    ],
    lots: [
      { lot: 'LOT-F002-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 3360, kgPerRai: 420, moisture: 14.2 },
      { lot: 'LOT-F002-2569-2', crop: 'ถั่วเหลือง', season: 'นาปรัง 2569', kg: 1100, kgPerRai: 275, moisture: 12 },
    ],
  },
  {
    id: 'f003', name: 'ลุงบุญมี', area: 'ต.แขม อ.อุทุมพรพิสัย จ.ศรีสะเกษ',
    place: { subdistrict: 'แขม', district: 'อุทุมพรพิสัย', province: 'ศรีสะเกษ' }, distanceKm: 20, plots: 1, crops: ['ข้าวหอมมะลิ 105'],
    rai: 15, gap: 'expired', gapUntil: '2026-10',
    renewal: {
      submittedAt: '2026-10-20',
      stage: 'อยู่ระหว่างตรวจประเมินรอบใหม่ (ตรวจแล้ว 4/5 หมวด นัดตรวจซ้ำหมวดวัตถุอันตราย)',
    },
    gapHistory: [
      { round: 2, from: '2023-10', until: '2026-10', result: 'passed', certNo: 'GAP-SSK-2566-0257' },
      { round: 1, from: '2020-10', until: '2023-10', result: 'passed', certNo: 'GAP-SSK-2563-0141' },
    ],
    lots: [
      { lot: 'LOT-F003-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 5850, kgPerRai: 390, moisture: 15 },
    ],
  },
  {
    id: 'x101', name: 'นายประเสริฐ ใจดี', area: 'ต.ดูน อ.กันทรารมย์ จ.ศรีสะเกษ',
    place: { subdistrict: 'ดูน', district: 'กันทรารมย์', province: 'ศรีสะเกษ' }, distanceKm: 40, plots: 2, crops: ['ข้าวหอมมะลิ 105'],
    rai: 20, gap: 'passed', gapUntil: '2027-11',
    gapHistory: [
      { round: 1, from: '2024-11', until: '2027-11', result: 'passed', certNo: 'GAP-SSK-2567-0533' },
    ],
    lots: [
      { lot: 'LOT-X101-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 9000, kgPerRai: 450, moisture: 13.8 },
    ],
  },
  {
    id: 'x102', name: 'นางมาลี ศรีสุข', area: 'ต.กำแพง อ.อุทุมพรพิสัย จ.ศรีสะเกษ',
    place: { subdistrict: 'กำแพง', district: 'อุทุมพรพิสัย', province: 'ศรีสะเกษ' }, distanceKm: 22, plots: 3, crops: ['ข้าวหอมมะลิ 105'],
    rai: 25, gap: 'passed', gapUntil: '2028-01',
    gapHistory: [
      { round: 2, from: '2025-01', until: '2028-01', result: 'passed', certNo: 'GAP-SSK-2568-0021' },
      { round: 1, from: '2022-01', until: '2025-01', result: 'passed', certNo: 'GAP-SSK-2565-0007' },
    ],
    lots: [
      { lot: 'LOT-X102-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 11500, kgPerRai: 460, moisture: 13.9 },
      { lot: 'LOT-X102-2568-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2568', kg: 10750, kgPerRai: 430, moisture: 14.1 },
    ],
  },
  {
    id: 'x103', name: 'นายสมชาย ทองดี', area: 'ต.ดู่ อ.ปรางค์กู่ จ.ศรีสะเกษ',
    place: { subdistrict: 'ดู่', district: 'ปรางค์กู่', province: 'ศรีสะเกษ' }, distanceKm: 25, plots: 2, crops: ['ข้าวหอมมะลิ 105'],
    rai: 18, gap: 'expired', gapUntil: '2026-06',
    gapHistory: [
      { round: 1, from: '2023-06', until: '2026-06', result: 'passed', certNo: 'GAP-SSK-2566-0198' },
    ],
    lots: [
      { lot: 'LOT-X103-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 6840, kgPerRai: 380, moisture: 15.5 },
    ],
  },
  {
    id: 'x104', name: 'นางบัวผัน แก้วมณี', area: 'ต.หนองแค อ.ราษีไศล จ.ศรีสะเกษ',
    place: { subdistrict: 'หนองแค', district: 'ราษีไศล', province: 'ศรีสะเกษ' }, distanceKm: 45, plots: 2, crops: ['ข้าวหอมมะลิ 105', 'ถั่วเหลือง'],
    rai: 14, gap: 'passed', gapUntil: '2027-07',
    gapHistory: [
      { round: 1, from: '2024-07', until: '2027-07', result: 'passed', certNo: 'GAP-SSK-2567-0310' },
    ],
    lots: [
      { lot: 'LOT-X104-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 6020, kgPerRai: 430, moisture: 14 },
      { lot: 'LOT-X104-2569-2', crop: 'ถั่วเหลือง', season: 'นาปรัง 2569', kg: 1680, kgPerRai: 280, moisture: 11.8 },
    ],
  },
  {
    id: 'x105', name: 'นายทองใบ บุญมา', area: 'ต.ห้วยเหนือ อ.ขุขันธ์ จ.ศรีสะเกษ',
    place: { subdistrict: 'ห้วยเหนือ', district: 'ขุขันธ์', province: 'ศรีสะเกษ' }, distanceKm: 55, plots: 1, crops: ['ข้าวหอมมะลิ 105'],
    rai: 10, gap: 'pending', gapUntil: null,
    gapHistory: [],
    lots: [
      { lot: 'LOT-X105-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 3900, kgPerRai: 390, moisture: 14.8 },
    ],
  },
  {
    id: 'x106', name: 'นางสาวอรุณี พรมมา', area: 'ต.ทุ่งกุลา อ.ท่าตูม จ.สุรินทร์',
    place: { subdistrict: 'ทุ่งกุลา', district: 'ท่าตูม', province: 'สุรินทร์' }, distanceKm: 90, plots: 2, crops: ['ข้าวหอมมะลิ 105'],
    rai: 16, gap: 'passed', gapUntil: '2027-12',
    gapHistory: [
      { round: 1, from: '2024-12', until: '2027-12', result: 'passed', certNo: 'GAP-SRN-2567-0094' },
    ],
    lots: [
      { lot: 'LOT-X106-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 7200, kgPerRai: 450, moisture: 13.7 },
    ],
  },
  {
    id: 'x107', name: 'นายวิชัย คำแก้ว', area: 'ต.ขามป้อม อ.เขื่องใน จ.อุบลราชธานี',
    place: { subdistrict: 'ขามป้อม', district: 'เขื่องใน', province: 'อุบลราชธานี' }, distanceKm: 85, plots: 1, crops: ['ถั่วเหลือง'],
    rai: 9, gap: 'passed', gapUntil: '2027-05',
    gapHistory: [
      { round: 2, from: '2024-05', until: '2027-05', result: 'passed', certNo: 'GAP-UBN-2567-0266' },
      { round: 1, from: '2021-05', until: '2024-05', result: 'passed', certNo: 'GAP-UBN-2564-0120' },
    ],
    lots: [
      { lot: 'LOT-X107-2569-1', crop: 'ถั่วเหลือง', season: 'นาปรัง 2569', kg: 2610, kgPerRai: 290, moisture: 11.5 },
    ],
  },
];

// สมาชิกเริ่มต้นของกลุ่ม ต.ผักไหม
export const DEFAULT_MEMBER_IDS = ['f001', 'f002', 'f003'];
