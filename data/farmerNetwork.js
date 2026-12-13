// ข้อมูลตัวอย่างสำหรับต้นแบบ "เครือข่ายเกษตรกร" (ยังไม่เชื่อมฐานข้อมูลจริง)
// เปิดเผยเฉพาะข้อมูลการเกษตร: พื้นที่ปลูก พืช สถานะมาตรฐาน และผลผลิตรายล็อต
// ไม่มีเบอร์โทร วันเกิด ที่อยู่ พิกัดแปลง หรือรายได้

export const HOME_GROUP = {
  id: 'pakmai',
  name: 'กลุ่มวิสาหกิจชุมชน ต.ผักไหม',
  area: 'อ.ห้วยทับทัน จ.ศรีสะเกษ',
};

// กองกลางแยกตามพืช: targetTons = เป้าที่ต้องรวบรวมเพื่อขายหรือส่งออกในฤดูนี้
export const POOL_SEASON_YEAR = '2569';
export const POOLS = [
  { key: 'rice', crop: 'ข้าวหอมมะลิ 105', icon: '🌾', targetTons: 100 },
  { key: 'soy', crop: 'ถั่วเหลือง', icon: '🫘', targetTons: 20 },
];

// gap: 'passed' ผ่านรับรอง | 'pending' รอตรวจ | 'expired' หมดอายุ
// lots: ผลผลิตรายล็อต (kg = น้ำหนักรวม, moisture = ความชื้นข้าวเปลือก %, grade = เกรดคุณภาพ)
export const NETWORK_FARMERS = [
  {
    id: 'f001', name: 'ลุงสมหมาย', area: 'ต.ผักไหม จ.ศรีสะเกษ', crops: ['ข้าวหอมมะลิ 105'],
    rai: 12, gap: 'passed', gapUntil: '2027-09',
    lots: [
      { lot: 'LOT-F001-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 5280, kgPerRai: 440, grade: 'A', moisture: 14 },
      { lot: 'LOT-F001-2568-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2568', kg: 4920, kgPerRai: 410, grade: 'A', moisture: 14.5 },
    ],
  },
  {
    id: 'f002', name: 'ป้าสมศรี', area: 'ต.ผักไหม จ.ศรีสะเกษ', crops: ['ข้าวหอมมะลิ 105', 'ถั่วเหลือง'],
    rai: 8, gap: 'passed', gapUntil: '2027-03',
    lots: [
      { lot: 'LOT-F002-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 3360, kgPerRai: 420, grade: 'A', moisture: 14.2 },
      { lot: 'LOT-F002-2569-2', crop: 'ถั่วเหลือง', season: 'นาปรัง 2569', kg: 1100, kgPerRai: 275, grade: 'B', moisture: 12 },
    ],
  },
  {
    id: 'f003', name: 'ลุงบุญมี', area: 'ต.ผักไหม จ.ศรีสะเกษ', crops: ['ข้าวหอมมะลิ 105'],
    rai: 15, gap: 'pending', gapUntil: null,
    lots: [
      { lot: 'LOT-F003-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 5850, kgPerRai: 390, grade: 'B', moisture: 15 },
    ],
  },
  {
    id: 'x101', name: 'นายประเสริฐ ใจดี', area: 'อ.กันทรารมย์ จ.ศรีสะเกษ', crops: ['ข้าวหอมมะลิ 105'],
    rai: 20, gap: 'passed', gapUntil: '2027-11',
    lots: [
      { lot: 'LOT-X101-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 9000, kgPerRai: 450, grade: 'A', moisture: 13.8 },
    ],
  },
  {
    id: 'x102', name: 'นางมาลี ศรีสุข', area: 'อ.เกษตรวิสัย จ.ร้อยเอ็ด', crops: ['ข้าวหอมมะลิ 105'],
    rai: 25, gap: 'passed', gapUntil: '2028-01',
    lots: [
      { lot: 'LOT-X102-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 11500, kgPerRai: 460, grade: 'A', moisture: 13.9 },
      { lot: 'LOT-X102-2568-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2568', kg: 10750, kgPerRai: 430, grade: 'A', moisture: 14.1 },
    ],
  },
  {
    id: 'x103', name: 'นายสมชาย ทองดี', area: 'อ.ปทุมรัตต์ จ.ร้อยเอ็ด', crops: ['ข้าวหอมมะลิ 105'],
    rai: 18, gap: 'expired', gapUntil: '2026-06',
    lots: [
      { lot: 'LOT-X103-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 6840, kgPerRai: 380, grade: 'B', moisture: 15.5 },
    ],
  },
  {
    id: 'x104', name: 'นางบัวผัน แก้วมณี', area: 'อ.ท่าตูม จ.สุรินทร์', crops: ['ข้าวหอมมะลิ 105', 'ถั่วเหลือง'],
    rai: 14, gap: 'passed', gapUntil: '2027-07',
    lots: [
      { lot: 'LOT-X104-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 6020, kgPerRai: 430, grade: 'A', moisture: 14 },
      { lot: 'LOT-X104-2569-2', crop: 'ถั่วเหลือง', season: 'นาปรัง 2569', kg: 1680, kgPerRai: 280, grade: 'A', moisture: 11.8 },
    ],
  },
  {
    id: 'x105', name: 'นายทองใบ บุญมา', area: 'อ.ชุมพลบุรี จ.สุรินทร์', crops: ['ข้าวหอมมะลิ 105'],
    rai: 10, gap: 'pending', gapUntil: null,
    lots: [
      { lot: 'LOT-X105-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 3900, kgPerRai: 390, grade: 'B', moisture: 14.8 },
    ],
  },
  {
    id: 'x106', name: 'นางสาวอรุณี พรมมา', area: 'อ.มหาชนะชัย จ.ยโสธร', crops: ['ข้าวหอมมะลิ 105'],
    rai: 16, gap: 'passed', gapUntil: '2027-12',
    lots: [
      { lot: 'LOT-X106-2569-1', crop: 'ข้าวหอมมะลิ 105', season: 'นาปี 2569', kg: 7200, kgPerRai: 450, grade: 'A', moisture: 13.7 },
    ],
  },
  {
    id: 'x107', name: 'นายวิชัย คำแก้ว', area: 'อ.เมือง จ.อุบลราชธานี', crops: ['ถั่วเหลือง'],
    rai: 9, gap: 'passed', gapUntil: '2027-05',
    lots: [
      { lot: 'LOT-X107-2569-1', crop: 'ถั่วเหลือง', season: 'นาปรัง 2569', kg: 2610, kgPerRai: 290, grade: 'A', moisture: 11.5 },
    ],
  },
];

// สมาชิกเริ่มต้นของกลุ่ม ต.ผักไหม
export const DEFAULT_MEMBER_IDS = ['f001', 'f002', 'f003'];
