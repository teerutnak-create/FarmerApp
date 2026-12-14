// ต้นแบบ "เครือข่ายเกษตรกร": เก็บสถานะในเครื่องนี้เท่านั้น
// เมื่อย้ายไปใช้ Supabase ให้เปลี่ยนเฉพาะไฟล์นี้ หน้าจอเรียกฟังก์ชันเดิมได้
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_MEMBER_IDS, NETWORK_FARMERS, POOL_SEASON_YEAR } from '../data/farmerNetwork';

const STORAGE_KEY = 'plangjai_farmer_network_v1';

const initialState = () => ({ memberIds: [...DEFAULT_MEMBER_IDS], invites: [], sales: [] });

export const loadNetworkState = async () => {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (!raw) return initialState();
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed?.memberIds) || !Array.isArray(parsed?.invites)) return initialState();
    return { ...parsed, sales: Array.isArray(parsed.sales) ? parsed.sales : [] };
  } catch {
    return initialState();
  }
};

const save = async (state) => {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  return state;
};

export const resetNetworkState = () => save(initialState());

export const getFarmer = (id) => NETWORK_FARMERS.find((farmer) => farmer.id === id) || null;

export const summarizeFarmer = (farmer) => {
  const lots = farmer?.lots || [];
  const totalKg = lots.reduce((sum, lot) => sum + lot.kg, 0);
  const avgKgPerRai = lots.length
    ? Math.round(lots.reduce((sum, lot) => sum + lot.kgPerRai, 0) / lots.length)
    : 0;
  const avgMoisture = lots.length
    ? Math.round((lots.reduce((sum, lot) => sum + lot.moisture, 0) / lots.length) * 10) / 10
    : 0;
  return { lotCount: lots.length, totalKg, avgKgPerRai, avgMoisture };
};

export const summarizeGroup = (memberIds) => {
  const members = memberIds.map(getFarmer).filter(Boolean);
  return {
    memberCount: members.length,
    totalRai: members.reduce((sum, farmer) => sum + farmer.rai, 0),
    gapPassed: members.filter((farmer) => farmer.gap === 'passed').length,
    districtCount: new Set(members.map((farmer) => `${farmer.place?.district}|${farmer.place?.province}`)).size,
    provinceCount: new Set(members.map((farmer) => farmer.place?.province)).size,
  };
};

// น้ำหนักพืชชนิดหนึ่งในฤดูปีปัจจุบันของเกษตรกรหนึ่งคน
export const cropKgThisSeason = (farmer, crop) =>
  (farmer?.lots || [])
    .filter((lot) => lot.crop === crop && lot.season.endsWith(POOL_SEASON_YEAR))
    .reduce((sum, lot) => sum + lot.kg, 0);

// กองกลางของพืชหนึ่งชนิด: ใครส่งเข้ามากี่กิโล คิดเป็นกี่ % (แบ่งตามน้ำหนักล้วน ไม่แยกเกรด)
export const summarizePool = (memberIds, pool) => {
  const rows = memberIds
    .map(getFarmer)
    .filter(Boolean)
    .map((farmer) => ({ id: farmer.id, name: farmer.name, kg: cropKgThisSeason(farmer, pool.crop) }))
    .filter((row) => row.kg > 0)
    .sort((a, b) => b.kg - a.kg);
  const totalKg = rows.reduce((sum, row) => sum + row.kg, 0);
  return {
    totalKg,
    progressPct: Math.min(100, (totalKg / 1000 / pool.targetTons) * 100),
    rows: rows.map((row) => ({ ...row, share: totalKg ? row.kg / totalKg : 0 })),
  };
};

// แบ่งเงินตามสัดส่วนน้ำหนัก ปัดเป็นสตางค์ เศษที่เหลือจากการปัดให้คนที่ส่งมากที่สุด เพื่อให้ยอดรวมตรงพอดี
export const splitRevenue = (rows, totalBaht) => {
  const satang = Math.round(totalBaht * 100);
  const payouts = rows.map((row) => ({ ...row, baht: Math.floor(satang * row.share) / 100 }));
  const paid = payouts.reduce((sum, row) => sum + Math.round(row.baht * 100), 0);
  if (payouts.length) payouts[0].baht = (Math.round(payouts[0].baht * 100) + satang - paid) / 100;
  return payouts;
};

// บันทึกการขาย: เฉพาะเจ้าหน้าที่
export const recordSale = async (state, actor, sale) => {
  if (actor?.role !== 'officer') throw new Error('เฉพาะเจ้าหน้าที่เท่านั้นที่บันทึกราคาขายได้');
  const record = { id: `sale-${Date.now()}`, createdAt: new Date().toISOString(), recordedBy: actor.name || 'เจ้าหน้าที่', ...sale };
  try {
    return await save({ ...state, sales: [record, ...state.sales] });
  } catch {
    throw new Error('บันทึกไม่สำเร็จ รูปใบเสร็จอาจใหญ่เกินไป ลองถ่ายใหม่หรือเลือกรูปที่เล็กลง');
  }
};

export const deleteSale = (state, actor, saleId) => {
  if (actor?.role !== 'officer') return Promise.reject(new Error('เฉพาะเจ้าหน้าที่เท่านั้นที่ลบรายการขายได้'));
  return save({ ...state, sales: state.sales.filter((sale) => sale.id !== saleId) });
};

export const canInvite = (farmer) => farmer?.gap === 'passed';

export const sendInvite = async (state, sender, targetId) => {
  const target = getFarmer(targetId);
  if (!target) throw new Error('ไม่พบเกษตรกรรายนี้');
  if (!canInvite(target)) throw new Error('เชิญได้เฉพาะเกษตรกรที่ผ่านมาตรฐาน GAP');
  if (state.memberIds.includes(targetId)) throw new Error('เกษตรกรรายนี้อยู่ในกลุ่มแล้ว');
  if (state.invites.some((invite) => invite.toId === targetId && invite.status === 'pending')) {
    throw new Error('ส่งคำเชิญไปแล้ว กำลังรอตอบรับ');
  }
  const invite = {
    id: `inv-${Date.now()}`,
    toId: targetId,
    fromId: sender?.id || 'unknown',
    fromName: sender?.name || 'สมาชิก',
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  return save({ ...state, invites: [invite, ...state.invites] });
};

export const cancelInvite = (state, inviteId) =>
  save({ ...state, invites: state.invites.filter((invite) => invite.id !== inviteId) });

// ต้นแบบ: จำลองว่าอีกฝ่ายกดรับหรือปฏิเสธ (ของจริงอีกฝ่ายกดในแอปของเขาเอง)
export const simulateInviteResponse = (state, inviteId, accepted) => {
  const invite = state.invites.find((item) => item.id === inviteId);
  if (!invite || invite.status !== 'pending') return Promise.resolve(state);
  return save({
    ...state,
    memberIds: accepted && !state.memberIds.includes(invite.toId)
      ? [...state.memberIds, invite.toId]
      : state.memberIds,
    invites: state.invites.map((item) =>
      item.id === inviteId ? { ...item, status: accepted ? 'accepted' : 'declined' } : item
    ),
  });
};

// นำสมาชิกออกจากกลุ่มได้เฉพาะเจ้าหน้าที่
export const removeMember = async (state, actor, memberId) => {
  if (actor?.role !== 'officer') throw new Error('เฉพาะเจ้าหน้าที่เท่านั้นที่นำสมาชิกออกจากกลุ่มได้');
  return save({ ...state, memberIds: state.memberIds.filter((id) => id !== memberId) });
};
