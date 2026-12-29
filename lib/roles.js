// บทบาทของผู้ใช้ (ตรงกับคอลัมน์ role + committee_status ในตาราง profiles)
//   ICS อย่างเดียว          role 'officer'
//   ควบ ICS + กรรมการ       role 'officer'   + committeeStatus 'active'
//   กรรมการวิสาหกิจอย่างเดียว  role 'committee' + committeeStatus 'active'
//   สมัครไว้ รออนุมัติ         role 'committee' + committeeStatus อื่น
export const isIcsOfficer = (user) => user?.role === 'officer' || user?.type === 'officer';

export const isCommittee = (user) =>
  ['officer', 'committee'].includes(user?.role) && user?.committeeStatus === 'active';

export const isDualRole = (user) => isIcsOfficer(user) && isCommittee(user);

export const isCommitteePending = (user) => user?.role === 'committee' && !isCommittee(user);

export const isStaff = (user) => isIcsOfficer(user) || user?.role === 'committee';

export const ROLE_LABEL = {
  farmer: 'เกษตรกร',
  ics: 'เจ้าหน้าที่ ICS',
  committee: 'กรรมการวิสาหกิจ',
  both: 'ICS + กรรมการวิสาหกิจ',
  pending: 'รออนุมัติเป็นกรรมการ',
};

export const roleKey = (user) => {
  if (isDualRole(user)) return 'both';
  if (isCommittee(user)) return 'committee';
  if (isCommitteePending(user)) return 'pending';
  return isIcsOfficer(user) ? 'ics' : 'farmer';
};
