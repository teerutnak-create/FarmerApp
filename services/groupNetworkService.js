// เครือข่ายกลุ่มของบัญชีจริงบน Supabase: รายชื่อสมาชิก คำขอเข้าร่วม ใบสมัคร 5 ขั้น และกองกลาง
// คืนข้อมูลรูปแบบเดียวกับข้อมูลในเครื่อง (farmerNetworkService) หน้าจอจึงใช้ชุดเดียวกันได้
// การเขียนทุกอย่างผ่านฟังก์ชันในฐานข้อมูล ซึ่งตรวจสิทธิ์และลำดับขั้นซ้ำเสมอ
import { createIsolatedAuthClient, supabase } from '../supabase';
import { randomPin } from './localAuthService';
import { createFarmerAccount, normalizeLoginIdentifier } from './authService';
import { isRealAccountId } from './groupMemberService';

export const NETWORK_SQL_FILE = '20261230160000_group_network.sql';
export const isRealUser = (user) => Boolean(user && !user.isDemo && !user.isLocal && isRealAccountId(user.id));

// ฐานข้อมูลยังไม่มีตาราง/ฟังก์ชันของระบบนี้ (ยังไม่ได้รันไฟล์ SQL)
const MISSING_CODES = ['PGRST202', 'PGRST205', '42P01', '42883'];
export const isMissingSchema = (error) => MISSING_CODES.includes(error?.code);

const fail = (error, fallback) => {
  const text = isMissingSchema(error)
    ? `ฐานข้อมูลยังไม่พร้อม · ให้รันไฟล์ ${NETWORK_SQL_FILE} ใน Supabase ก่อน`
    : /fetch|network/i.test(error?.message || '')
      ? 'เชื่อมต่ออินเทอร์เน็ตไม่ได้ ลองใหม่อีกครั้ง'
      : error?.message || fallback;
  const wrapped = new Error(text);
  wrapped.code = error?.code;
  throw wrapped;
};

const rpc = async (fn, args) => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) fail(error, 'บันทึกไม่สำเร็จ');
  return data;
};

const read = async (query, fallback) => {
  const { data, error } = await query;
  if (error) fail(error, fallback);
  return data || [];
};

// ---------- อ่าน ----------

const toFarmer = (row) => {
  const place = { subdistrict: row.subdistrict || '', district: row.district || '', province: row.province || '' };
  const area = [['ต.', place.subdistrict], ['อ.', place.district], ['จ.', place.province]]
    .filter(([, value]) => value).map(([prefix, value]) => prefix + value).join(' ');
  return {
    id: row.id,
    name: row.name || 'ไม่ระบุชื่อ',
    area: area || 'ยังไม่มีข้อมูลที่ตั้งแปลง',
    place,
    village: row.village || '',
    distanceKm: null,
    plots: null,
    crops: Array.isArray(row.crops) ? row.crops : [],
    rai: Number(row.rai) || 0,
    lots: (row.deliveries || []).map((item) => ({
      lot: item.id,
      crop: item.crop,
      season: `ปี ${item.season_year}`,
      kg: Number(item.kg) || 0,
      kgPerRai: null,
      moisture: item.moisture === null || item.moisture === undefined ? null : Number(item.moisture),
      deliveredAt: item.at,
    })),
  };
};

const toApplication = (row) => ({
  id: row.id,
  applicantId: row.applicant_id,
  memberCode: row.member_code,
  account: null,
  fromRequestId: row.join_request_id,
  applicant: { ...row.applicant, crops: row.applicant?.crops || [], docs: {} },
  warnings: row.warnings || [],
  filledBy: { id: row.filled_by, name: row.filled_by_name || 'เจ้าหน้าที่', role: 'officer' },
  createdAt: row.created_at,
  current: /^\d$/.test(row.current_step) ? Number(row.current_step) : row.current_step,
  steps: row.steps || {},
  rejectedAt: row.rejected_at,
  rejectedReason: row.rejected_reason,
  remote: true,
});

const toRequest = (row) => ({
  id: row.id,
  accountId: row.farmer_id,
  name: row.name,
  phone: row.phone,
  dob: row.dob,
  groupId: row.group_id,
  village: row.village,
  subdistrict: row.subdistrict,
  district: row.district,
  province: row.province,
  crops: row.crops || [],
  rai: row.rai,
  note: row.note,
  status: row.status,
  createdAt: row.created_at,
  decidedAt: row.decided_at,
  decidedBy: row.decided_by_name,
  reason: row.reason,
});

const toSale = (row, payouts) => ({
  id: row.id,
  createdAt: row.created_at,
  recordedBy: row.recorded_by_name,
  poolKey: row.pool_key,
  crop: row.crop,
  pricePerTon: Number(row.price_per_ton),
  totalKg: Number(row.total_kg),
  soldKg: Number(row.sold_kg),
  totalBaht: Number(row.total_baht),
  payouts: payouts
    .filter((item) => item.sale_id === row.id)
    .sort((a, b) => a.line_no - b.line_no)
    .map((item) => ({
      id: item.farmer_id || `line-${item.line_no}`,
      name: item.farmer_name,
      kg: Number(item.kg),
      share: Number(item.share),
      soldKg: Number(item.sold_kg),
      baht: Number(item.baht),
    })),
  remote: true,
});

const SALE_COLUMNS = 'id, pool_key, crop, price_per_ton, total_kg, sold_kg, total_baht, recorded_by_name, created_at'; // ไม่ดึงรูปใบเสร็จมาทุกครั้ง
// รายชื่อสิทธิ์ของแต่ละคนกรองที่ฐานข้อมูล: เกษตรกรได้เฉพาะคำขอ ใบสมัคร และยอดเงินของตัวเอง
export const loadGroupNetwork = async () => {
  const [members, requests, applications, sales, payouts] = await Promise.all([
    rpc('get_group_network', {}),
    read(supabase.from('group_join_requests').select('*').neq('status', 'cancelled').order('created_at', { ascending: false }), 'โหลดคำขอไม่สำเร็จ'),
    read(supabase.from('membership_applications').select('*').neq('current_step', 'cancelled').order('created_at', { ascending: false }), 'โหลดใบสมัครไม่สำเร็จ'),
    read(supabase.from('pool_sales').select(SALE_COLUMNS).is('deleted_at', null).order('created_at', { ascending: false }), 'โหลดการขายไม่สำเร็จ'),
    read(supabase.from('pool_sale_payouts').select('*'), 'โหลดส่วนแบ่งไม่สำเร็จ'),
  ]);
  const rows = Array.isArray(members) ? members : [];
  return {
    db: true,
    memberIds: rows.map((row) => row.id),
    customFarmers: rows.map(toFarmer),
    memberInfo: Object.fromEntries(rows.map((row) => [row.id, {
      memberCode: row.member_code || null,
      status: row.status || null,
      statusHistory: row.status_history || [],
      joinedAt: row.joined_at || null,
    }])),
    joinRequests: requests.map(toRequest),
    applications: applications.map(toApplication),
    sales: sales.map((row) => toSale(row, payouts)),
  };
};

export const loadSaleReceipt = async (saleId) => {
  const rows = await read(supabase.from('pool_sales').select('receipt_image').eq('id', saleId), 'โหลดใบเสร็จไม่สำเร็จ');
  return rows[0]?.receipt_image || null;
};

// คืน { idCard, land, ... } · ว่าง = ไม่มีรูป หรือบัญชีนี้ไม่มีสิทธิ์ดู
export const loadApplicationFiles = async (applicationId) => {
  const rows = await read(supabase.from('membership_files').select('file_key, image_data').eq('application_id', applicationId), 'โหลดรูปเอกสารไม่สำเร็จ');
  return Object.fromEntries(rows.map((row) => [row.file_key, row.image_data]));
};

// แจ้งเมื่อมีคำขอใหม่หรือใบสมัครเดินขั้น · คืนฟังก์ชันยกเลิก
let channelNo = 0;
export const subscribeGroupNetwork = (user, onChange) => {
  if (!isRealUser(user)) return () => {};
  const channel = supabase
    .channel(`network-${user.id}-${Date.now()}-${(channelNo += 1)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'group_join_requests' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'membership_applications' }, onChange)
    .subscribe();
  return () => { supabase.removeChannel(channel); };
};

// ---------- เขียน ----------

const photoData = (photo) => photo?.dataUrl || photo?.uri || null;

export const dbSendJoinRequest = ({ groupId, ...data }) => rpc('send_join_request', { p_group_id: groupId, p_data: data });
export const dbCancelJoinRequest = (id) => rpc('cancel_join_request', { p_id: id });
export const dbDeclineJoinRequest = (id, reason) => rpc('decline_join_request', { p_id: id, p_reason: reason || '' });
export const dbAdvance = (id, action, data = {}, photo = null) =>
  rpc('advance_membership_application', { p_id: id, p_action: action, p_data: data, p_photo: photoData(photo) });

const plainName = (name) => String(name || '').replace(/^(นางสาว|นาย|นาง|น\.ส\.)\s*/, '').replace(/\s+/g, '');

// หาบัญชีเดิมจากเบอร์โทร ถ้าไม่มีสร้างบัญชีให้พร้อมรหัสผ่านชั่วคราว
const accountForApplicant = async (applicant) => {
  if (!String(applicant.phone || '').trim()) throw new Error('กรุณากรอกเบอร์โทรของผู้สมัคร ใช้เป็นชื่อเข้าสู่ระบบ');
  const login = normalizeLoginIdentifier(applicant.phone);
  const found = await read(
    supabase.from('profiles').select('id, full_name').eq('role', 'farmer').eq('login_identifier', login),
    'ค้นหาบัญชีผู้สมัครไม่สำเร็จ'
  );
  if (found[0]) {
    if (plainName(found[0].full_name) !== plainName(applicant.name)) {
      throw new Error(`เบอร์ ${login} เป็นบัญชีของ "${found[0].full_name}" อยู่แล้ว · ตรวจสอบเบอร์โทร หรือแก้ชื่อผู้สมัครให้ตรงกับบัญชี`);
    }
    return { id: found[0].id, pin: null, login };
  }
  const pin = randomPin();
  const id = await createFarmerAccount(createIsolatedAuthClient(), { name: applicant.name, phone: login, dob: applicant.dob, password: pin });
  return { id, pin, login };
};

export const dbSubmitApplication = async ({ applicant, warnings, requestId = null }) => {
  const { docs = {}, ...details } = applicant;
  const files = Object.fromEntries(Object.entries(docs).map(([key, photo]) => [key, photoData(photo)]).filter(([, data]) => data));
  const account = requestId ? null : await accountForApplicant(applicant);
  try {
    const memberCode = await rpc('submit_membership_application', {
      p_applicant_id: account?.id || null,
      p_request_id: requestId,
      p_applicant: details,
      p_warnings: warnings,
      p_files: files,
    });
    return { memberCode, login: account?.login || null, phoneLogin: null, pin: account?.pin || null, ownAccount: !account?.pin };
  } catch (error) {
    if (!account?.pin) throw error;
    // บัญชีสร้างไปแล้ว ต้องบอกรหัสผ่านไว้ ไม่งั้นไม่มีใครรู้รหัสนี้อีก
    throw new Error(`${error.message}\n\nสร้างบัญชีให้ผู้สมัครแล้ว จดไว้ก่อน: เข้าสู่ระบบด้วยเบอร์ ${account.login} · รหัสผ่านชั่วคราว ${account.pin}\nกดบันทึกใบสมัครอีกครั้งได้เลย`);
  }
};

export const dbRecordDelivery = ({ farmerId, crop, seasonYear, kg, moisture = null }) =>
  rpc('record_pool_delivery', { p_farmer_id: farmerId, p_crop: crop, p_season_year: seasonYear, p_kg: kg, p_moisture: moisture });
export const dbVoidDelivery = (id) => rpc('void_pool_delivery', { p_id: id });

export const dbRecordSale = (sale, seasonYear) =>
  rpc('record_pool_sale', {
    p_pool_key: sale.poolKey,
    p_crop: sale.crop,
    p_season_year: seasonYear,
    p_price_per_ton: sale.pricePerTon,
    p_sold_kg: sale.soldKg,
    p_expected_kg: Math.round(sale.totalKg * 100) / 100,
    p_receipt: photoData(sale.receipt),
  });
export const dbDeleteSale = (id) => rpc('delete_pool_sale', { p_id: id });

// 🧪 เมนูทดสอบ "ออกจากกลุ่ม": ลบคำขอและใบสมัครของตัวเอง (ฐานข้อมูลที่ยังไม่มีระบบนี้ = ไม่มีอะไรให้ลบ)
export const dbResetMyApplications = async () => {
  const { error } = await supabase.rpc('reset_my_test_applications');
  if (error && !isMissingSchema(error)) fail(error, 'ล้างคำขอและใบสมัครไม่สำเร็จ');
};
