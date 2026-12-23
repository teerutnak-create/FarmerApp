// รายชื่อกลุ่มวิสาหกิจชุมชนที่ใช้แอป (ให้บัญชีใหม่เลือกส่งคำขอเข้าร่วม)
// ตอนนี้มีกลุ่มเดียว เพิ่มกลุ่มใหม่ได้ที่นี่ (หรือย้ายไปเป็นตาราง groups ใน Supabase)
import { HOME_GROUP } from './farmerNetwork';

export const ENTERPRISE_GROUPS = [
  {
    id: HOME_GROUP.id,
    name: HOME_GROUP.name,
    hq: HOME_GROUP.hq,
    subdistrict: 'ผักไหม',
    district: 'ห้วยทับทัน',
    province: 'ศรีสะเกษ',
    acceptsAnyArea: true, // รับสมาชิกได้ทุกอำเภอ/จังหวัด
  },
];

export const findGroup = (id) => ENTERPRISE_GROUPS.find((group) => group.id === id) || null;

// เรียงกลุ่มที่อยู่ใกล้พื้นที่ของผู้ใช้ก่อน: ตำบลเดียวกัน → อำเภอเดียวกัน → จังหวัดเดียวกัน → รับทุกพื้นที่
export const groupsNear = ({ subdistrict = '', district = '', province = '' } = {}) => {
  const clean = (text) => String(text || '').replace(/^(ต\.|ตำบล|อ\.|อำเภอ|จ\.|จังหวัด)\s*/, '').trim();
  const score = (group) => {
    if (subdistrict && clean(subdistrict) === group.subdistrict) return 0;
    if (district && clean(district) === group.district) return 1;
    if (province && clean(province) === group.province) return 2;
    return group.acceptsAnyArea ? 3 : 9;
  };
  const label = ['ตำบลเดียวกับคุณ', 'อำเภอเดียวกับคุณ', 'จังหวัดเดียวกับคุณ', 'รับสมาชิกทุกพื้นที่'];
  return ENTERPRISE_GROUPS
    .map((group) => ({ ...group, match: score(group), matchLabel: label[score(group)] || 'นอกพื้นที่' }))
    .filter((group) => group.match < 9)
    .sort((a, b) => a.match - b.match);
};
