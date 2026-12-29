// มอบ/ถอนบทบาทเจ้าหน้าที่ในกลุ่ม (ทำได้เฉพาะกรรมการวิสาหกิจ)
// บัญชีจริง: rpc set_staff_role (supabase/migrations/20261229200000_enterprise_committee_role.sql)
// บัญชีทดลอง: จำลองกติกาเดียวกันในเครื่อง
import { supabase } from '../supabase';
import { USERS } from '../data/users';
import { saveDemoRole, withDemoRole } from '../lib/demoStaffRoles';
import { isCommittee, isCommitteePending, isStaff } from '../lib/roles';

const isDemoActor = (actor) => !actor?.id || Boolean(actor.isDemo || actor.isLocal);

const MODES = {
  ics: { role: 'officer', committeeStatus: 'none' },
  committee: { role: 'committee', committeeStatus: 'active' },
  both: { role: 'officer', committeeStatus: 'active' },
  reject: { role: 'farmer', committeeStatus: 'none' },
};

const toThaiError = (error, fallback) => {
  const message = String(error?.message || '');
  if (/set_staff_role|committee_status/.test(message)) {
    return new Error('ฐานข้อมูลยังไม่มีบทบาทกรรมการวิสาหกิจ · ให้รันไฟล์ 20261229200000_enterprise_committee_role.sql ใน Supabase ก่อน');
  }
  return new Error(message || fallback);
};

export async function listStaff(actor) {
  let staff;
  if (isDemoActor(actor)) {
    staff = (await Promise.all(USERS.map(withDemoRole))).filter(isStaff);
  } else {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, phone, login_identifier, role, committee_status')
      .in('role', ['officer', 'committee'])
      .order('full_name');
    if (error) throw toThaiError(error, 'โหลดรายชื่อเจ้าหน้าที่ไม่สำเร็จ');
    staff = (data || []).map((p) => ({
      id: p.id,
      name: p.full_name,
      login: p.login_identifier,
      phone: p.phone || '',
      role: p.role,
      committeeStatus: p.committee_status || 'none',
    }));
  }
  // คำขอที่รออนุมัติขึ้นก่อน
  return staff.sort((a, b) => Number(isCommitteePending(b)) - Number(isCommitteePending(a)));
}

// mode: 'ics' | 'committee' | 'both' | 'reject'
export async function setStaffRole(actor, targetId, mode) {
  if (!MODES[mode]) throw new Error('บทบาทไม่ถูกต้อง');
  if (isDemoActor(actor)) {
    if (!isCommittee(actor)) throw new Error('เฉพาะกรรมการวิสาหกิจเท่านั้น');
    if (targetId === actor.id) throw new Error('เปลี่ยนบทบาทของตัวเองไม่ได้ ให้กรรมการคนอื่นเปลี่ยนให้');
    await saveDemoRole(targetId, MODES[mode]);
    return;
  }
  const { error } = await supabase.rpc('set_staff_role', { p_profile_id: targetId, p_mode: mode });
  if (error) throw toThaiError(error, 'เปลี่ยนบทบาทไม่สำเร็จ');
}
