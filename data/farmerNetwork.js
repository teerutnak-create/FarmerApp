// ข้อมูลตัวอย่างสำหรับต้นแบบ "เครือข่ายเกษตรกร" (ยังไม่เชื่อมฐานข้อมูลจริง)
// เปิดเผยเฉพาะข้อมูลการเกษตร: พื้นที่ปลูก พืช ขั้นในระบบ ICS และผลผลิตรายล็อต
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

// village: หมู่บ้าน (ใช้กันผู้ตรวจภายในตรวจหมู่บ้านเดียวกับตัวเอง)
// สมาชิกเท่านั้นที่มี: memberCode รหัสสมาชิก | joinedAt วันเซ็นสัญญาการผลิต
//   status สถานะในตาราง AFL (C / T1 / T2 / T3 / O) กำหนดโดยคณะกรรมการพิจารณาสถานะ | statusHistory ประวัติการเปลี่ยนสถานะ
//   ics ผลตรวจภายในรอบล่าสุด (lastInspectedAt, passed/total, followUp = สิ่งที่ต้องแก้และนัดตรวจซ้ำ)
//   icsHistory ประวัติการตรวจภายในแต่ละครั้ง ใหม่สุดอยู่บน
// ผลตรวจและสถานะเป็นข้อมูลภายในกลุ่ม ไม่ใช่ใบรับรอง (ใบรับรองเกษตรอินทรีย์ออกโดยหน่วยรับรองภายนอก CB)
// คนนอกกลุ่มไม่มีข้อมูลเหล่านี้ ต้องยื่นใบสมัครและผ่านขั้นตอนรับสมาชิก 5 ขั้นก่อน
// place: ที่ตั้งแปลงหลัก (ต่อไปจะอ่านจากพิกัด GPS ของแปลง) | distanceKm: ระยะทางโดยประมาณจากศูนย์กลุ่ม
// lots: ผลผลิตรายล็อต (kg = น้ำหนักรวม, moisture = ความชื้นข้าวเปลือก %)
export const NETWORK_FARMERS = [
  {
    id: 'f001', name: 'ลุงสมหมาย', area: 'ต.ผักไหม อ.ห้วยทับทัน จ.ศรีสะเกษ',
    place: { subdistrict: 'ผักไหม', district: 'ห้วยทับทัน', province: 'ศรีสะเกษ' }, distanceKm: 0, plots: 2, crops: ['ข้าวหอมมะลิ 105'],
    rai: 12,
    village: 'บ้านผักไหม', memberCode: 'PKM-2566-0012', joinedAt: '2023-06-15', status: 'O',
    statusHistory: [
      { status: 'O', at: '2025-12-15', note: 'CB (CERES) ตรวจรับรองแล้ว' },
      { status: 'T2', at: '2024-12-12' },
      { status: 'T1', at: '2023-12-10', note: 'สถานะเบื้องต้นหลังรับเข้ากลุ่ม' },
    ],
    ics: { lastInspectedAt: '2026-11-28', passed: 10, total: 10 },
    icsHistory: [
      { at: '2026-11-28', passed: 10, total: 10 },
      { at: '2025-11-20', passed: 10, total: 10 },
      { at: '2024-11-18', passed: 10, total: 10 },
      { at: '2023-06-15', passed: 8, total: 10, note: 'ตรวจครั้งแรกหลังรับเข้ากลุ่ม · แนะนำให้ทำแนวกันชนและเริ่มจดสมุดบันทึก' },
    ],
    lots: [
      { lot: 'LOT-F001-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 5280, kgPerRai: 440, moisture: 14 },
      { lot: 'LOT-F001-2568-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2568', kg: 4920, kgPerRai: 410, moisture: 14.5 },
    ],
  },
  {
    id: 'f002', name: 'ป้าสมศรี', area: 'ต.ผักไหม อ.ห้วยทับทัน จ.ศรีสะเกษ',
    place: { subdistrict: 'ผักไหม', district: 'ห้วยทับทัน', province: 'ศรีสะเกษ' }, distanceKm: 2, plots: 2, crops: ['ข้าวหอมมะลิ 105', 'ถั่วเหลือง'],
    rai: 8,
    village: 'บ้านโนนสำราญ', memberCode: 'PKM-2567-0027', joinedAt: '2024-03-10', status: 'T2',
    statusHistory: [
      { status: 'T2', at: '2025-12-15' },
      { status: 'T1', at: '2024-12-12', note: 'สถานะเบื้องต้นหลังรับเข้ากลุ่ม' },
    ],
    ics: { lastInspectedAt: '2026-11-25', passed: 10, total: 10 },
    icsHistory: [
      { at: '2026-11-25', passed: 10, total: 10 },
      { at: '2025-11-12', passed: 10, total: 10 },
      { at: '2024-03-10', passed: 9, total: 10, note: 'ตรวจครั้งแรกหลังรับเข้ากลุ่ม · ให้ซื้อเมล็ดถั่วเหลืองที่ไม่คลุกสาร' },
    ],
    lots: [
      { lot: 'LOT-F002-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 3360, kgPerRai: 420, moisture: 14.2 },
      { lot: 'LOT-F002-2569-2', crop: 'ถั่วเหลือง', season: 'นาปรัง 2569', kg: 1100, kgPerRai: 275, moisture: 12 },
    ],
  },
  {
    id: 'f003', name: 'ลุงบุญมี', area: 'ต.แขม อ.อุทุมพรพิสัย จ.ศรีสะเกษ',
    place: { subdistrict: 'แขม', district: 'อุทุมพรพิสัย', province: 'ศรีสะเกษ' }, distanceKm: 20, plots: 1, crops: ['ข้าวหอมมะลิ 105'],
    rai: 15,
    village: 'บ้านแขม', memberCode: 'PKM-2568-0035', joinedAt: '2025-10-20', status: 'T1',
    statusHistory: [
      { status: 'T1', at: '2025-12-15', note: 'สถานะเบื้องต้นหลังรับเข้ากลุ่ม' },
    ],
    ics: {
      lastInspectedAt: '2026-12-02', passed: 9, total: 10,
      followUp: 'พบขวดสารเคมีเก็บใต้ถุนบ้านรวมกับกระสอบเมล็ดพันธุ์ ต้องนำออกจากพื้นที่ นัดตรวจซ้ำ',
    },
    icsHistory: [
      { at: '2026-12-02', passed: 9, total: 10, note: 'ข้อ 1 ยังไม่ผ่าน: พบขวดสารเคมีใต้ถุนบ้าน' },
      { at: '2025-10-20', passed: 7, total: 10, note: 'ตรวจครั้งแรกหลังรับเข้ากลุ่ม · แนะนำเรื่องแนวกันชนและการแจ้งปัจจัยการผลิต' },
    ],
    lots: [
      { lot: 'LOT-F003-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 5850, kgPerRai: 390, moisture: 15 },
    ],
  },
  {
    id: 'x101', name: 'นายประเสริฐ ใจดี', area: 'ต.ดูน อ.กันทรารมย์ จ.ศรีสะเกษ',
    place: { subdistrict: 'ดูน', district: 'กันทรารมย์', province: 'ศรีสะเกษ' }, distanceKm: 40, plots: 2, crops: ['ข้าวหอมมะลิ 105'],
    rai: 20,
    village: 'บ้านดูน',
    lots: [
      { lot: 'LOT-X101-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 9000, kgPerRai: 450, moisture: 13.8 },
    ],
  },
  {
    id: 'x102', name: 'นางมาลี ศรีสุข', area: 'ต.กำแพง อ.อุทุมพรพิสัย จ.ศรีสะเกษ',
    place: { subdistrict: 'กำแพง', district: 'อุทุมพรพิสัย', province: 'ศรีสะเกษ' }, distanceKm: 22, plots: 3, crops: ['ข้าวหอมมะลิ 105'],
    rai: 25,
    village: 'บ้านกำแพง',
    lots: [
      { lot: 'LOT-X102-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 11500, kgPerRai: 460, moisture: 13.9 },
      { lot: 'LOT-X102-2568-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2568', kg: 10750, kgPerRai: 430, moisture: 14.1 },
    ],
  },
  {
    id: 'x103', name: 'นายสมชาย ทองดี', area: 'ต.ดู่ อ.ปรางค์กู่ จ.ศรีสะเกษ',
    place: { subdistrict: 'ดู่', district: 'ปรางค์กู่', province: 'ศรีสะเกษ' }, distanceKm: 25, plots: 2, crops: ['ข้าวหอมมะลิ 105'],
    rai: 18,
    village: 'บ้านดู่',
    lots: [
      { lot: 'LOT-X103-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 6840, kgPerRai: 380, moisture: 15.5 },
    ],
  },
  {
    id: 'x104', name: 'นางบัวผัน แก้วมณี', area: 'ต.หนองแค อ.ราษีไศล จ.ศรีสะเกษ',
    place: { subdistrict: 'หนองแค', district: 'ราษีไศล', province: 'ศรีสะเกษ' }, distanceKm: 45, plots: 2, crops: ['ข้าวหอมมะลิ 105', 'ถั่วเหลือง'],
    rai: 14,
    village: 'บ้านหนองแค',
    lots: [
      { lot: 'LOT-X104-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 6020, kgPerRai: 430, moisture: 14 },
      { lot: 'LOT-X104-2569-2', crop: 'ถั่วเหลือง', season: 'นาปรัง 2569', kg: 1680, kgPerRai: 280, moisture: 11.8 },
    ],
  },
  {
    id: 'x105', name: 'นายทองใบ บุญมา', area: 'ต.ห้วยเหนือ อ.ขุขันธ์ จ.ศรีสะเกษ',
    place: { subdistrict: 'ห้วยเหนือ', district: 'ขุขันธ์', province: 'ศรีสะเกษ' }, distanceKm: 55, plots: 1, crops: ['ข้าวหอมมะลิ 105'],
    rai: 10,
    village: 'บ้านห้วยเหนือ',
    lots: [
      { lot: 'LOT-X105-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 3900, kgPerRai: 390, moisture: 14.8 },
    ],
  },
  {
    id: 'x106', name: 'นางสาวอรุณี พรมมา', area: 'ต.ทุ่งกุลา อ.ท่าตูม จ.สุรินทร์',
    place: { subdistrict: 'ทุ่งกุลา', district: 'ท่าตูม', province: 'สุรินทร์' }, distanceKm: 90, plots: 2, crops: ['ข้าวหอมมะลิ 105'],
    rai: 16,
    village: 'บ้านทุ่งกุลา',
    lots: [
      { lot: 'LOT-X106-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 7200, kgPerRai: 450, moisture: 13.7 },
    ],
  },
  {
    id: 'x107', name: 'นายวิชัย คำแก้ว', area: 'ต.ขามป้อม อ.เขื่องใน จ.อุบลราชธานี',
    place: { subdistrict: 'ขามป้อม', district: 'เขื่องใน', province: 'อุบลราชธานี' }, distanceKm: 85, plots: 1, crops: ['ถั่วเหลือง'],
    rai: 9,
    village: 'บ้านขามป้อม',
    lots: [
      { lot: 'LOT-X107-2569-1', crop: 'ถั่วเหลือง', season: 'นาปรัง 2569', kg: 2610, kgPerRai: 290, moisture: 11.5 },
    ],
  },
];

// สมาชิกเริ่มต้นของกลุ่ม ต.ผักไหม
export const DEFAULT_MEMBER_IDS = ['f001', 'f002', 'f003'];
