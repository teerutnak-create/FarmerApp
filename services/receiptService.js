// ทะเบียนใบเสร็จของสมาชิก (ตาราง member_receipts) รวมไว้ที่เดียว เรียงตามเวลาที่สร้าง/อัปโหลด
//  • withdrawal: ใบเสร็จออนไลน์ของการเบิก ฐานข้อมูลออกให้เองตอนส่งมอบของ
//  • external:   รูปใบเสร็จของที่ซื้อจากข้างนอก อัปโหลดจากหน้าบันทึกประจำวัน
// บัญชีทดลอง: ใบเสร็จการเบิกสร้างจากข้อมูลเบิกจำลอง ส่วนรูปใบเสร็จเก็บในเครื่อง
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../supabase';
import { isRealAccountId } from './groupMemberService';
import { isStaff } from '../lib/roles';
import { isDemoSupplyUser, loadSupplyData } from './supplyWithdrawalService';

const DEMO_KEY = 'member_receipts_demo_v1';

export const RECEIPT_SECTION_LABEL = {
  input: 'ปุ๋ย/ปัจจัยที่ซื้อ',
  selfMade: 'วัตถุดิบน้ำหมัก/สารชีวภัณฑ์',
};

const isDemoReceipt = (actor, farmerId) => isDemoSupplyUser(actor) || !isRealAccountId(farmerId);
const uid = () => `rc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const readDemo = async () => {
  try {
    const list = JSON.parse((await AsyncStorage.getItem(DEMO_KEY)) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

const writeDemo = async (list) => {
  try {
    await AsyncStorage.setItem(DEMO_KEY, JSON.stringify(list));
  } catch {
    throw new Error('บันทึกรูปใบเสร็จไม่สำเร็จ รูปอาจใหญ่เกินไป');
  }
};

// ใบเสร็จออนไลน์จากรายการเบิกจำลอง (ทำแบบเดียวกับที่ฐานข้อมูลออกให้)
const demoWithdrawalReceipts = (withdrawals) => withdrawals
  .filter((w) => w.slip_no && w.handed_over_at && ['handed_over', 'completed', 'void'].includes(w.status))
  .map((w) => {
    const items = (w.items || [])
      .filter((i) => Number(i.handed_qty) > 0)
      .map((i) => ({
        name: i.item_name,
        qty: Number(i.handed_qty),
        unit: i.unit,
        unit_price: Number(i.unit_price) || 0,
        amount: Math.round(Number(i.handed_qty) * (Number(i.unit_price) || 0) * 100) / 100,
      }));
    return {
      id: `wd-${w.id}`,
      group_id: w.group_id,
      farmer_id: w.farmer_id,
      kind: 'withdrawal',
      withdrawal_id: w.id,
      receipt_no: w.slip_no,
      title: 'ใบเสร็จการเบิกจากวิสาหกิจ',
      items,
      amount: items.reduce((sum, i) => sum + i.amount, 0),
      approved_by_name: w.approved_by_name || null,
      handed_over_by_name: w.handed_over_by_name || null,
      handed_over_at: w.handed_over_at,
      received_at: w.received_at || null,
      closed_by_officer: Boolean(w.closed_by_officer),
      status: w.status === 'void' ? 'void' : 'active',
      void_reason: w.void_reason || null,
      voided_at: w.voided_at || null,
      created_at: w.handed_over_at,
    };
  });

// ใบเสร็จทั้งหมดของเกษตรกรคนหนึ่ง ใหม่สุดอยู่บน
export async function listReceipts({ actor, farmerId }) {
  if (!farmerId) return [];
  const isOfficer = isStaff(actor);
  let list;
  if (isDemoReceipt(actor, farmerId)) {
    let withdrawalReceipts = [];
    try {
      const data = await loadSupplyData({ user: actor, role: isOfficer ? 'committee' : 'farmer' });
      withdrawalReceipts = demoWithdrawalReceipts((data.withdrawals || []).filter((w) => w.farmer_id === farmerId));
    } catch {
      withdrawalReceipts = [];
    }
    const external = (await readDemo()).filter((r) => r.farmer_id === farmerId);
    list = [...withdrawalReceipts, ...external];
  } else {
    const { data, error } = await supabase
      .from('member_receipts')
      .select('*')
      .eq('farmer_id', farmerId)
      .order('created_at', { ascending: false });
    if (error) {
      if (/member_receipts/.test(error.message || '')) {
        throw new Error('ฐานข้อมูลยังไม่มีทะเบียนใบเสร็จ · ให้รันไฟล์ 20261226190000_member_receipts.sql ใน Supabase ก่อน');
      }
      throw new Error(error.message || 'โหลดใบเสร็จไม่สำเร็จ');
    }
    list = data || [];
  }
  return list
    .map((r) => ({ ...r, amount: r.amount === null || r.amount === undefined ? null : Number(r.amount) }))
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}

// อัปโหลดรูปใบเสร็จของที่ซื้อจากข้างนอก · คืนค่า id ของใบเสร็จในทะเบียน
export async function addExternalReceipt(actor, { farmerId, image, section = null, receiptNo = '', note = '' }) {
  if (!farmerId) throw new Error('ไม่พบเกษตรกรของบันทึกนี้');
  if (!image) throw new Error('กรุณาแนบรูปใบเสร็จ');
  if (isDemoReceipt(actor, farmerId)) {
    const list = await readDemo();
    const row = {
      id: uid(),
      group_id: 'pakmai',
      farmer_id: farmerId,
      kind: 'external',
      receipt_no: String(receiptNo || '').trim(),
      section,
      title: section === 'selfMade' ? 'ใบเสร็จวัตถุดิบน้ำหมัก/สารชีวภัณฑ์' : 'ใบเสร็จปุ๋ย/ปัจจัยที่ซื้อ',
      image_data: image,
      note: String(note || '').trim(),
      status: 'active',
      created_by: actor?.id || null,
      created_by_name: actor?.name || '',
      created_at: new Date().toISOString(),
    };
    await writeDemo([...list, row]);
    return row.id;
  }
  const { data, error } = await supabase.rpc('add_external_receipt', {
    p_farmer_id: farmerId,
    p_image: image,
    p_section: section,
    p_receipt_no: String(receiptNo || '').trim(),
    p_note: String(note || '').trim(),
  });
  if (error) {
    if (/add_external_receipt/.test(error.message || '')) {
      throw new Error('ฐานข้อมูลยังไม่มีทะเบียนใบเสร็จ · ให้รันไฟล์ 20261226190000_member_receipts.sql ใน Supabase ก่อน');
    }
    throw new Error(error.message || 'บันทึกรูปใบเสร็จไม่สำเร็จ');
  }
  return data;
}

// ยกเลิกรูปใบเสร็จที่แนบผิด (ไม่ลบ ยังเห็นอยู่ว่ายกเลิก)
export async function voidExternalReceipt(actor, { id, farmerId, reason = '' }) {
  if (!id) return;
  if (isDemoReceipt(actor, farmerId)) {
    const list = await readDemo();
    await writeDemo(list.map((r) => (r.id === id && r.status !== 'void'
      ? { ...r, status: 'void', void_reason: reason || 'ลบรูปออกจากบันทึก', voided_at: new Date().toISOString() }
      : r)));
    return;
  }
  const { error } = await supabase.rpc('void_external_receipt', { p_id: id, p_reason: reason || '' });
  if (error) throw new Error(error.message || 'ยกเลิกใบเสร็จไม่สำเร็จ');
}

// 🧪 เมนูทดสอบ (บัญชีทดลอง): ลบรูปใบเสร็จในเครื่องของเกษตรกรคนนี้
export async function clearDemoReceipts(farmerId) {
  const list = await readDemo();
  await writeDemo(list.filter((r) => r.farmer_id !== farmerId));
}
