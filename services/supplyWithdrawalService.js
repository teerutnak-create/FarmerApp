import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../supabase';

const DEMO_STORAGE_KEY = 'supply_withdrawals_demo_v1';
const isDemoAccount = (user) => !user?.id || Boolean(user.isDemo || user.isLocal);

const readDemoRows = async () => {
  const raw = await AsyncStorage.getItem(DEMO_STORAGE_KEY);
  const parsed = raw ? JSON.parse(raw) : [];
  return Array.isArray(parsed) ? parsed : [];
};

const writeDemoRows = async (rows) => {
  await AsyncStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(rows));
};

export async function listSupplyWithdrawals({ user, role }) {
  if (isDemoAccount(user)) {
    const rows = await readDemoRows();
    const sorted = [...rows].sort((a, b) => Date.parse(b.withdrawn_at || 0) - Date.parse(a.withdrawn_at || 0));
    return role === 'officer' ? sorted : sorted.filter((row) => row.farmer_id === user?.id);
  }

  let query = supabase
    .from('supply_withdrawals')
    .select('id, farmer_id, group_id, item_summary, total_amount, note, receipt_photo_url, withdrawn_at, created_by, created_at')
    .order('withdrawn_at', { ascending: false });

  if (role !== 'officer') {
    query = query.eq('farmer_id', user.id);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function createSupplyWithdrawal({
  user,
  farmerId,
  farmerName,
  itemSummary,
  totalAmount,
  note,
  receiptPhotoUrl,
}) {
  const trimmedSummary = String(itemSummary || '').trim();
  if (!farmerId) throw new Error('กรุณาเลือกเกษตรกร');
  if (!trimmedSummary) throw new Error('กรุณาระบุรายการสินค้าและจำนวนที่เบิก');

  const parsedAmount = totalAmount !== '' && totalAmount !== null && totalAmount !== undefined
    ? Number(totalAmount)
    : null;
  if (parsedAmount !== null && (!Number.isFinite(parsedAmount) || parsedAmount < 0)) {
    throw new Error('ยอดเงินต้องเป็นตัวเลขที่ไม่ติดลบ');
  }

  if (isDemoAccount(user)) {
    const now = new Date().toISOString();
    const newRow = {
      id: `demo-wd-${Date.now()}`,
      farmer_id: farmerId,
      farmer_name: farmerName || '',
      group_id: 'pakmai',
      item_summary: trimmedSummary,
      total_amount: parsedAmount,
      note: String(note || '').trim(),
      receipt_photo_url: receiptPhotoUrl || null,
      withdrawn_at: now,
      created_by: user?.id || 'demo-officer',
      created_at: now,
    };
    const rows = await readDemoRows();
    await writeDemoRows([newRow, ...rows]);
    return newRow;
  }

  const { data, error } = await supabase
    .from('supply_withdrawals')
    .insert({
      farmer_id: farmerId,
      group_id: user.groupId || 'pakmai',
      item_summary: trimmedSummary,
      total_amount: parsedAmount,
      note: String(note || '').trim(),
      receipt_photo_url: receiptPhotoUrl || null,
      created_by: user.id,
    })
    .select('id, farmer_id, group_id, item_summary, total_amount, note, receipt_photo_url, withdrawn_at, created_by, created_at')
    .single();

  if (error) throw error;
  return data;
}

export async function deleteSupplyWithdrawal({ user, id }) {
  if (isDemoAccount(user)) {
    const rows = await readDemoRows();
    await writeDemoRows(rows.filter((row) => row.id !== id));
    return;
  }

  const { error } = await supabase.from('supply_withdrawals').delete().eq('id', id);
  if (error) throw error;
}
