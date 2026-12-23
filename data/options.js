// ตัวเลือกต่างๆ ในฟอร์ม (แก้ข้อความที่นี่ได้เลย)
export const PLOTS = [
  'แปลงหลัก',
  'แปลงที่ 2',
  'แปลงผักไหม',
  'แปลงอื่น',
  'แปลงไม่ขอรับรอง',
];

export const ACTIVITIES = [
  { key: 'เตรียมดิน', icon: '🚜' },
  { key: 'ปลูก', icon: '🌱' },
  { key: 'ใส่ปุ๋ย', icon: '🧺' },
  { key: 'กำจัดวัชพืช', icon: '🌿' },
  { key: 'ให้น้ำ', icon: '💧' },
];

export const INPUTS = [
  { key: 'ปุ๋ยหมัก', unit: 'กก.' },
  { key: 'แหนแดง', unit: 'กก.' },
  { key: 'ปุ๋ยคอก', unit: 'กก.' },
  { key: 'ปอเทือง/ปุ๋ยพืชสด', unit: 'กก.' },
  { key: 'เมล็ดพันธุ์', unit: 'กก.' },
];

export const INPUT_SOURCES = ['ทำเอง', 'ธนาคารปุ๋ยหมัก', 'กลุ่ม/สหกรณ์', 'ซื้อ'];
export const QUANTITY_PRESETS = ['5 กก.', '25 กก.', '50 กก.', '10 ลิตร'];
export const SEED_TREATMENT_OPTIONS = ['ไม่คลุก', 'คลุกยา'];
export const GMO_OPTIONS = ['ไม่ใช่ GMO', 'ไม่แน่ใจ'];
export const MACHINERY_OPTIONS = ['ไม่ใช้', 'รถไถ', 'รถดำนา/หยอด', 'เครื่องพ่น', 'โดรน', 'รถเกี่ยว'];

export const RISK_TYPES = [
  'ปนเปื้อนจากแปลงข้างเคียง',
  'เผาตอซัง/เศษวัสดุ',
  'ชะล้างหน้าดิน/น้ำท่วมขัง',
  'ศัตรูพืช/โรคระบาด',
  'อุปกรณ์/รถเกี่ยวไม่สะอาด',
  'อื่นๆ',
];
export const RISK_LEVELS = ['ต่ำ', 'ปานกลาง', 'สูง'];

export const SOURCES = ['ทำเอง', 'ธนาคารปุ๋ยหมัก', 'ซื้อ'];
export const WATER = ['บ่อ', 'ธนาคารน้ำใต้ดิน', 'โซลาร์', 'น้ำฝน'];
export const WATER_LEVEL = ['ต่ำ', 'กลาง', 'สูง'];
export const PESTS = ['ไม่พบ', 'พบแมลง', 'พบโรค'];
export const LABOR = ['ทำเองในครอบครัว', 'จ้างแรงงาน', 'แทรกเตอร์', 'โดรน'];