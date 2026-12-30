// 🧪 เมนูทดสอบของแอปต้นแบบ: รีเซตบัญชีเกษตรกรของตัวเองให้เหมือนเพิ่งสมัคร
// บัญชีจริง: เรียก rpc reset_my_test_account (ลบในฐานข้อมูล) แล้วล้างข้อมูลในเครื่องตาม
// บัญชีทดลอง: ล้างเฉพาะข้อมูลในเครื่อง
// ⚠️ ก่อนเปิดใช้งานจริงให้ปิด SHOW_TEST_TOOLS และลบฟังก์ชันในฐานข้อมูลทิ้ง
import { Platform } from 'react-native';
import { supabase } from '../supabase';
import { isRealAccountId } from './groupMemberService';
import { dbResetMyApplications } from './groupNetworkService';
import { forgetFarmerLocally } from './farmerNetworkService';
import { clearLocalLogs } from './syncService';
import { resetDemoSupplyForFarmer } from './supplyWithdrawalService';
import { clearDemoReceipts } from './receiptService';

export const SHOW_TEST_TOOLS = true;

const DEMO_LOGS_KEY = 'app_logs';

const clearDemoLogs = (farmerId) => {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return 0;
  const raw = window.localStorage.getItem(DEMO_LOGS_KEY);
  if (!raw) return 0;
  let list = [];
  try { list = JSON.parse(raw); } catch { return 0; }
  if (!Array.isArray(list)) return 0;
  const kept = list.filter((log) => log.farmerId && log.farmerId !== farmerId);
  window.localStorage.setItem(DEMO_LOGS_KEY, JSON.stringify(kept));
  return list.length - kept.length;
};

// options: { membership, supply, logs } · membership บังคับล้างประวัติเบิกด้วย (คนนอกต้องไม่เกี่ยวกับระบบเบิก)
export async function resetMyTestAccount(user, { membership = false, supply = false, logs = false } = {}) {
  if (!user?.id) throw new Error('กรุณาเข้าสู่ระบบก่อน');
  if (user.role !== 'farmer') throw new Error('เมนูทดสอบนี้ใช้ได้เฉพาะบัญชีเกษตรกร');
  const doSupply = supply || membership;
  const real = !user.isDemo && !user.isLocal && isRealAccountId(user.id);
  const result = { withdrawals: 0, logs: 0, membership: 0 };

  if (real) {
    const { data, error } = await supabase.rpc('reset_my_test_account', {
      p_membership: membership,
      p_supply: doSupply,
      p_logs: logs,
    });
    if (error) {
      if (/reset_my_test_account/.test(error.message || '') && /(find|exist)/i.test(error.message || '')) {
        throw new Error('ฐานข้อมูลยังไม่มีเมนูทดสอบ · ให้รันไฟล์ 20261226170000_test_reset_self.sql ใน Supabase ก่อน');
      }
      throw new Error(error.message || 'รีเซตไม่สำเร็จ');
    }
    Object.assign(result, data || {});
    if (membership) await dbResetMyApplications();
    if (logs) await clearLocalLogs(user.id);
  } else {
    if (doSupply) result.withdrawals = await resetDemoSupplyForFarmer(user.id);
    if (logs) {
      result.logs = clearDemoLogs(user.id);
      await clearDemoReceipts(user.id);
    }
  }

  if (membership) await forgetFarmerLocally(user.id);
  return result;
}
