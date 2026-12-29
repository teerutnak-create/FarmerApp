// บัญชีทดลอง (ของจริงต้องตรวจที่เซิร์ฟเวอร์)
export const USERS = [
  {
    id: 'f001',
    login: '0811111111',
    pin: '1234',
    name: 'ลุงสมหมาย',
    role: 'farmer',
    dob: '12/04/2498', // วัน/เดือน/ปีเกิด (พ.ศ.)
    age: 71,          // อายุ (ปี)
  },
  {
    id: 'f002',
    login: '0822222222',
    pin: '1234',
    name: 'ป้าสมศรี',
    role: 'farmer',
    dob: '25/08/2505',
    age: 64,
  },
  {
    id: 'f003',
    login: '0833333333',
    pin: '1234',
    name: 'ลุงบุญมี',
    role: 'farmer',
    dob: '05/11/2501',
    age: 67,
  },
  {
    id: 'o001',
    login: 'officer01',
    pin: '9999',
    name: 'เจ้าหน้าที่สมศรี',
    role: 'officer',
    committeeStatus: 'active', // ควบสองบทบาท: ICS + กรรมการวิสาหกิจ
    village: 'บ้านโนนสำราญ', // หมู่บ้านของผู้ตรวจ (ห้ามตรวจหมู่บ้านเดียวกัน)
    dob: '18/02/2533',
    age: 36,
  },
  {
    id: 'o002',
    login: 'officer02',
    pin: '9999',
    name: 'เจ้าหน้าที่วิชัย',
    role: 'officer', // ICS อย่างเดียว: ไม่เห็นระบบเบิก
    village: 'บ้านผักไหม',
    dob: '09/07/2530',
    age: 39,
  },
  {
    id: 'c001',
    login: 'committee01',
    pin: '9999',
    name: 'กรรมการประยูร',
    role: 'committee', // กรรมการวิสาหกิจอย่างเดียว: ดูแลระบบเบิก ไม่เห็นงานตรวจแปลง
    committeeStatus: 'active',
    dob: '21/03/2510',
    age: 59,
  },
];