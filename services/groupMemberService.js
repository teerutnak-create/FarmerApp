// ทะเบียนสมาชิกวิสาหกิจในฐานข้อมูล (ตาราง group_members)
// บัญชีจริง: ใช้ตารางนี้เป็นแหล่งข้อมูลเดียวว่าใครเป็นสมาชิก (ระบบเบิกสินค้าเช็กจากตรงนี้)
// บัญชีทดลอง / ผู้สมัครที่ไม่มีบัญชีจริง: ใช้ข้อมูลเครือข่ายในเครื่อง (memberIds) เหมือนเดิม
import { supabase } from '../supabase';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isRealAccountId = (id) => UUID.test(String(id || ''));
const isDemoActor = (actor) => !actor?.id || Boolean(actor.isDemo || actor.isLocal);

const rpc = async (fn, args) => {
  const { error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message || 'บันทึกสมาชิกไม่สำเร็จ');
};

// ให้ฐานข้อมูลรู้ด้วย เมื่อเจ้าหน้าที่บัญชีจริงทำรายการกับเกษตรกรที่มีบัญชีจริง (ไม่งั้นข้ามไป)
const shouldSync = (actor, farmerId) => !isDemoActor(actor) && isRealAccountId(farmerId);

export const syncMemberAdd = async (actor, farmerId, { memberCode = null, status = null } = {}) => {
  if (!shouldSync(actor, farmerId)) return;
  await rpc('set_group_member', { p_farmer_id: farmerId, p_member_code: memberCode || null, p_status: status || null });
};

export const syncMemberStatus = async (actor, farmerId, status) => {
  if (!shouldSync(actor, farmerId)) return;
  await rpc('set_group_member_status', { p_farmer_id: farmerId, p_status: status });
};

export const syncMemberRemove = async (actor, farmerId, reason = '') => {
  if (!shouldSync(actor, farmerId)) return;
  await rpc('remove_group_member', { p_farmer_id: farmerId, p_reason: reason || '' });
};

// รายชื่อสมาชิกที่ยังอยู่ในกลุ่ม · netState ใช้กับบัญชีทดลอง
export async function listActiveMembers(user, netState) {
  if (isDemoActor(user)) {
    const info = netState?.memberInfo || {};
    return (netState?.memberIds || []).map((id) => ({
      farmer_id: id,
      member_code: info[id]?.memberCode || null,
      status: info[id]?.status || null,
      active: true,
    }));
  }
  const { data, error } = await supabase
    .from('group_members')
    .select('farmer_id, member_code, status, active, joined_at')
    .eq('active', true);
  if (error) throw new Error(error.message || 'โหลดรายชื่อสมาชิกไม่สำเร็จ');
  return data || [];
}

// สมาชิกภาพของตัวเองในฐานข้อมูล: แถวสมาชิก · null = ไม่ได้เป็นสมาชิก · undefined = บัญชีทดลอง (ให้ใช้ข้อมูลในเครื่อง)
export async function getMyMembership(user) {
  if (isDemoActor(user) || !isRealAccountId(user.id)) return undefined;
  const { data, error } = await supabase
    .from('group_members')
    .select('farmer_id, member_code, status')
    .eq('farmer_id', user.id)
    .eq('active', true)
    .maybeSingle();
  if (error) throw new Error(error.message || 'ตรวจสอบสถานะสมาชิกไม่สำเร็จ');
  return data || null;
}
