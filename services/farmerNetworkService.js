// เครือข่ายเกษตรกร + รับสมาชิกใหม่ + กองกลาง
// บัญชีจริง: อ่าน/เขียนที่ Supabase ผ่าน groupNetworkService · บัญชีทดลอง: เก็บในเครื่องนี้เท่านั้น
// ทั้งสองแบบใช้ state รูปแบบเดียวกัน หน้าจอเรียกฟังก์ชันชุดเดิม
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_MEMBER_IDS, NETWORK_FARMERS, POOL_SEASON_YEAR } from '../data/farmerNetwork';
import { MAX_YIELD_KG_PER_RAI, RISK_CHECKS, RULES_NUMBERS, STATUS_ORDER } from '../data/icsRules';
import { createApplicantAccount, removeApplicantAccount, resetApplicantAccountPin } from './localAuthService';
import { getMyMembership, syncMemberRemove, syncMemberStatus } from './groupMemberService';
import {
  dbAdvance,
  dbCancelJoinRequest,
  dbDeclineJoinRequest,
  dbDeleteSale,
  dbRecordDelivery,
  dbRecordSale,
  dbSendJoinRequest,
  dbSubmitApplication,
  dbVoidDelivery,
  isMissingSchema,
  isRealUser,
  loadGroupNetwork,
} from './groupNetworkService';

const STORAGE_KEY = 'plangjai_farmer_network_v2';

// applications = ใบสมัคร (ผู้สมัครยังไม่ใช่สมาชิกจนผ่านขั้น 5) | customFarmers = ผู้สมัครที่ไม่มีในรายชื่อเดิม
// memberInfo = ข้อมูลสมาชิกที่เพิ่ม/แก้ในเครื่อง (รหัสสมาชิก วันเซ็นสัญญา สถานะ AFL)
const initialState = () => ({
  memberIds: [...DEFAULT_MEMBER_IDS],
  applications: [],
  customFarmers: [],
  memberInfo: {},
  sales: [],
  joinRequests: [],
});

export const loadNetworkState = async () => {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (!raw) return initialState();
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed?.memberIds)) return initialState();
    const base = initialState();
    return {
      ...base,
      ...parsed,
      applications: Array.isArray(parsed.applications) ? parsed.applications : [],
      customFarmers: Array.isArray(parsed.customFarmers) ? parsed.customFarmers : [],
      memberInfo: parsed.memberInfo && typeof parsed.memberInfo === 'object' ? parsed.memberInfo : {},
      sales: Array.isArray(parsed.sales) ? parsed.sales : [],
      joinRequests: Array.isArray(parsed.joinRequests) ? parsed.joinRequests : [],
    };
  } catch {
    return initialState();
  }
};

// ข้อมูลเครือข่ายของผู้ใช้คนนี้ · บัญชีจริงยึดฐานข้อมูลทั้งหมด ไม่ปนกับข้อมูลตัวอย่างในเครื่อง
// โหลดไม่ได้ = โยน error ให้หน้าจอคงค่าเดิม ไม่เดาจากข้อมูลในเครื่อง
export const loadNetworkStateFor = async (user) => {
  if (isRealUser(user)) {
    try {
      return await loadGroupNetwork();
    } catch (error) {
      if (!isMissingSchema(error)) throw error;
    }
    // ยังไม่ได้รันไฟล์ SQL ของระบบนี้: ดูได้แบบเดิมไปก่อน (needsSql ให้หน้าจอแจ้ง)
    return { ...(await loadLegacyState(user)), needsSql: true };
  }
  return loadNetworkState();
};

// ทำรายการของบัญชีจริงที่ฐานข้อมูล แล้วโหลดข้อมูลล่าสุดกลับมาแสดง
const viaDb = async (actor, action) => {
  await action();
  return loadNetworkStateFor(actor);
};

const loadLegacyState = async (user) => {
  const state = await loadNetworkState();
  if (user?.role !== 'farmer') return state;
  const mine = await getMyMembership(user);
  if (mine === undefined) return state;
  const others = state.memberIds.filter((id) => id !== user.id);
  if (!mine) return { ...state, memberIds: others };
  const info = state.memberInfo[user.id] || {};
  return {
    ...state,
    memberIds: [...others, user.id],
    memberInfo: {
      ...state.memberInfo,
      [user.id]: { ...info, memberCode: mine.member_code || info.memberCode || null, status: mine.status || info.status || null },
    },
  };
};

const save = async (state) => {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    throw new Error('บันทึกไม่สำเร็จ รูปที่แนบอาจใหญ่เกินไป ลองถ่ายใหม่หรือเลือกรูปที่เล็กลง');
  }
  return state;
};

export const resetNetworkState = () => save(initialState());

// 🧪 เมนูทดสอบ: ลบเกษตรกรคนนี้ออกจากข้อมูลเครือข่ายในเครื่อง (สมาชิก ใบสมัคร คำขอเข้าร่วม) เหมือนเพิ่งสมัคร
export const forgetFarmerLocally = async (farmerId) => {
  const state = await loadNetworkState();
  const memberInfo = { ...state.memberInfo };
  delete memberInfo[farmerId];
  return save({
    ...state,
    memberIds: state.memberIds.filter((id) => id !== farmerId),
    applications: state.applications.filter((app) => app.applicantId !== farmerId),
    joinRequests: state.joinRequests.filter((req) => req.accountId !== farmerId),
    customFarmers: state.customFarmers.filter((farmer) => farmer.id !== farmerId),
    memberInfo,
  });
};

const todayIso = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
const daysBetween = (fromIso, now = new Date()) =>
  Math.floor((now.getTime() - new Date(`${String(fromIso).slice(0, 10)}T00:00:00`).getTime()) / 86400000);
const isOfficer = (actor) => actor?.role === 'officer';
const requireOfficer = (actor, what) => {
  if (!isOfficer(actor)) throw new Error(`เฉพาะเจ้าหน้าที่ของกลุ่มเท่านั้นที่${what}ได้`);
};
const stamp = (actor, extra = {}) => ({ done: true, at: todayIso(), by: actor?.name || 'เจ้าหน้าที่', ...extra });

// ---------- เกษตรกรและสมาชิก ----------

// ค้นจากรายชื่อเดิม (ไม่รวมผู้สมัครใหม่) ใช้ในหน้าที่ไม่ได้โหลดสถานะเครือข่าย
export const getFarmer = (id) => NETWORK_FARMERS.find((farmer) => farmer.id === id) || null;

// รวมข้อมูลสมาชิกที่เพิ่ม/แก้ในเครื่องเข้ากับข้อมูลเดิม
export const findFarmer = (state, id) => {
  const base = getFarmer(id) || (state?.customFarmers || []).find((farmer) => farmer.id === id) || null;
  if (!base) return null;
  const info = state?.memberInfo?.[id];
  return info ? { ...base, ...info } : base;
};

export const listMembers = (state) => (state?.memberIds || []).map((id) => findFarmer(state, id)).filter(Boolean);

export const summarizeFarmer = (farmer) => {
  const lots = farmer?.lots || [];
  const totalKg = lots.reduce((sum, lot) => sum + lot.kg, 0);
  const average = (values, digits) => {
    const known = values.filter((value) => value !== null && value !== undefined);
    if (!known.length) return 0;
    const scale = 10 ** digits;
    return Math.round((known.reduce((sum, value) => sum + value, 0) / known.length) * scale) / scale;
  };
  const avgKgPerRai = average(lots.map((lot) => lot.kgPerRai), 0);
  const avgMoisture = average(lots.map((lot) => lot.moisture), 1);
  return { lotCount: lots.length, totalKg, avgKgPerRai, avgMoisture };
};

export const summarizeGroup = (state) => {
  const members = listMembers(state);
  return {
    memberCount: members.length,
    totalRai: members.reduce((sum, farmer) => sum + (farmer.rai || 0), 0),
    organicCount: members.filter((farmer) => farmer.status === 'O').length,
    conversionCount: members.filter((farmer) => ['T1', 'T2', 'T3'].includes(farmer.status)).length,
    awaitingStatus: members.filter((farmer) => !farmer.status).length,
    districtCount: new Set(members.filter((farmer) => farmer.place?.province).map((farmer) => `${farmer.place.district}|${farmer.place.province}`)).size,
    provinceCount: new Set(members.map((farmer) => farmer.place?.province).filter(Boolean)).size,
  };
};

// ตาราง AFL (Approved Farmer List) สำหรับส่ง CB
export const buildAfl = (state) =>
  listMembers(state).map((farmer) => ({
    memberCode: farmer.memberCode || '-',
    name: farmer.name,
    village: farmer.village || '-',
    area: farmer.area || '-',
    rai: farmer.rai || 0,
    crops: (farmer.crops || []).join(', '),
    joinedAt: farmer.joinedAt || '-',
    status: farmer.status || null,
    lastInspectedAt: farmer.ics?.lastInspectedAt || null,
    icsResult: farmer.ics ? `${farmer.ics.passed}/${farmer.ics.total}` : '-',
  }));

// คณะกรรมการพิจารณาสถานะกำหนด C / T1 / T2 / T3 / O
export const setMemberStatus = async (state, actor, memberId, status, { noConflict, cbApproved, note } = {}) => {
  requireOfficer(actor, 'บันทึกสถานะสมาชิก');
  if (!STATUS_ORDER.includes(status)) throw new Error('สถานะไม่ถูกต้อง');
  if (!state.memberIds.includes(memberId)) throw new Error('ไม่พบสมาชิกรายนี้ในกลุ่ม');
  if (!noConflict) throw new Error('ผู้ทบทวนต้องยืนยันว่าไม่มีผลประโยชน์ทับซ้อนก่อนบันทึกสถานะ');
  if (status === 'O' && !cbApproved) throw new Error('สถานะ O ใช้ได้เมื่อหน่วยรับรอง (CB) อนุมัติแล้วเท่านั้น');
  if (isRealUser(actor)) return viaDb(actor, () => syncMemberStatus(actor, memberId, status));
  const farmer = findFarmer(state, memberId);
  const entry = { status, at: todayIso(), by: actor.name || 'คณะกรรมการพิจารณาสถานะ', note: note || (status === 'O' ? 'CB อนุมัติแล้ว' : '') };
  return save({
    ...state,
    memberInfo: {
      ...state.memberInfo,
      [memberId]: {
        ...(state.memberInfo[memberId] || {}),
        status,
        statusHistory: [entry, ...(farmer?.statusHistory || [])],
      },
    },
  });
};

// นำสมาชิกออกจากกลุ่มได้เฉพาะเจ้าหน้าที่
export const removeMember = async (state, actor, memberId) => {
  requireOfficer(actor, 'นำสมาชิกออกจากกลุ่ม');
  if (isRealUser(actor)) return viaDb(actor, () => syncMemberRemove(actor, memberId, 'นำออกจากหน้าเครือข่าย'));
  return save({ ...state, memberIds: state.memberIds.filter((id) => id !== memberId) });
};

// ---------- กองกลาง ----------

// น้ำหนักพืชชนิดหนึ่งในฤดูปีปัจจุบันของเกษตรกรหนึ่งคน
export const cropKgThisSeason = (farmer, crop) =>
  (farmer?.lots || [])
    .filter((lot) => lot.crop === crop && lot.season.endsWith(POOL_SEASON_YEAR))
    .reduce((sum, lot) => sum + lot.kg, 0);

// กองกลางของพืชหนึ่งชนิด: ใครส่งเข้ามากี่กิโล คิดเป็นกี่ % (แบ่งตามน้ำหนักล้วน ไม่แยกเกรด)
// แยกยอดอินทรีย์ (สถานะ O) ออกจากระยะปรับเปลี่ยน/ทั่วไป เพราะขายเป็นอินทรีย์ได้เฉพาะสถานะ O
export const summarizePool = (state, pool) => {
  const rows = listMembers(state)
    .map((farmer) => ({ id: farmer.id, name: farmer.name, status: farmer.status || null, kg: cropKgThisSeason(farmer, pool.crop) }))
    .filter((row) => row.kg > 0)
    .sort((a, b) => b.kg - a.kg);
  const totalKg = rows.reduce((sum, row) => sum + row.kg, 0);
  const organicKg = rows.filter((row) => row.status === 'O').reduce((sum, row) => sum + row.kg, 0);
  return {
    totalKg,
    organicKg,
    otherKg: totalKg - organicKg,
    progressPct: Math.min(100, (totalKg / 1000 / pool.targetTons) * 100),
    rows: rows.map((row) => ({ ...row, share: totalKg ? row.kg / totalKg : 0 })),
  };
};

// สมดุลผลผลิต (Mass Balance) แบบหยาบ: ผลผลิตที่ส่งในฤดูนี้ ไม่ควรเกินกว่าที่แปลงผลิตได้
export const massBalance = (farmer) => {
  if (!farmer) return null;
  return (farmer.crops || []).map((crop) => {
    const soldKg = cropKgThisSeason(farmer, crop);
    const maxKg = Math.round((farmer.rai || 0) * (MAX_YIELD_KG_PER_RAI[crop] || 500));
    return { crop, soldKg, maxKg, ok: soldKg <= maxKg };
  });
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
  requireOfficer(actor, 'บันทึกราคาขาย');
  if (isRealUser(actor)) return viaDb(actor, () => dbRecordSale(sale, POOL_SEASON_YEAR));
  const record = { id: `sale-${Date.now()}`, createdAt: new Date().toISOString(), recordedBy: actor.name || 'เจ้าหน้าที่', ...sale, receipt: { uri: sale.receipt?.uri, name: sale.receipt?.name } };
  return save({ ...state, sales: [record, ...state.sales] });
};

// บันทึกน้ำหนักที่สมาชิกส่งเข้ากองกลาง (บัญชีจริงเท่านั้น บัญชีทดลองใช้ผลผลิตตัวอย่าง)
export const recordDelivery = async (state, actor, { farmerId, crop, kg, moisture = null }) => {
  requireOfficer(actor, 'บันทึกน้ำหนักเข้ากอง');
  return viaDb(actor, () => dbRecordDelivery({ farmerId, crop, kg, moisture, seasonYear: POOL_SEASON_YEAR }));
};

export const voidDelivery = async (state, actor, deliveryId) => {
  requireOfficer(actor, 'ลบน้ำหนักที่บันทึก');
  return viaDb(actor, () => dbVoidDelivery(deliveryId));
};

export const deleteSale = async (state, actor, saleId) => {
  requireOfficer(actor, 'ลบรายการขาย');
  if (isRealUser(actor)) return viaDb(actor, () => dbDeleteSale(saleId));
  return save({ ...state, sales: state.sales.filter((sale) => sale.id !== saleId) });
};

// ---------- ใบสมัครเข้ากลุ่ม 5 ขั้น ----------

// '25/08/2505' (พ.ศ.) -> อายุเป็นปี
export const ageFromThaiDob = (dob, now = new Date()) => {
  const match = String(dob || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return null;
  const [, d, m, y] = match.map(Number);
  const year = y > 2400 ? y - 543 : y;
  const birth = new Date(year, m - 1, d);
  if (Number.isNaN(birth.getTime()) || birth.getMonth() !== m - 1) return null;
  let age = now.getFullYear() - birth.getFullYear();
  if (now.getMonth() < birth.getMonth() || (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate())) age -= 1;
  return age;
};

// ตรวจคุณสมบัติตามระเบียบ: errors = ยื่นไม่ได้, warnings = ยื่นได้แต่ให้เจ้าหน้าที่พิจารณา
export const checkEligibility = (applicant) => {
  const errors = [];
  const warnings = [];
  if (!applicant?.name?.trim()) errors.push('กรอกชื่อ-นามสกุลผู้สมัคร');
  const age = ageFromThaiDob(applicant?.dob);
  if (age === null) errors.push('กรอกวันเกิดเป็น วว/ดด/ปปปป (พ.ศ.)');
  else if (age < RULES_NUMBERS.minAge) errors.push(`ผู้สมัครต้องอายุ ${RULES_NUMBERS.minAge} ปีขึ้นไป`);
  if (!applicant?.province?.trim() || !applicant?.subdistrict?.trim()) errors.push('กรอกที่ตั้งแปลง (ตำบล อำเภอ จังหวัด)');
  if (!(Number(applicant?.rai) > 0)) errors.push('กรอกพื้นที่ปลูก (ไร่)');
  else if (Number(applicant.rai) >= RULES_NUMBERS.smallholderMaxRai) {
    warnings.push(`พื้นที่ ${applicant.rai} ไร่ เกินเกณฑ์รายย่อย (น้อยกว่า ${RULES_NUMBERS.smallholderMaxRai} ไร่) ต้องแสดงว่ารายได้จากการผลิตไม่เกิน 25,000 EUR`);
  }
  if (!applicant?.crops?.length) errors.push('เลือกพืชที่ปลูก');
  if (applicant?.labor !== 'family') warnings.push('ไม่ได้ใช้แรงงานครอบครัวเป็นหลัก ให้เจ้าหน้าที่พิจารณาตามเกณฑ์รายย่อย');
  if (applicant?.otherGroup) errors.push('เป็นสมาชิกได้เพียงกลุ่มเดียว ต้องลาออกจากกลุ่มเดิมก่อน');
  if (!applicant?.consent) errors.push('ผู้สมัครต้องยอมรับวัตถุประสงค์และระเบียบของกลุ่ม');
  return { ok: errors.length === 0, errors, warnings, age };
};

export const OPEN_STEPS = [1, 2, 3, 4, 5];

// รับใบสมัครได้เฉพาะเจ้าหน้าที่ (ผู้สมัครยื่นคำร้องกับเจ้าหน้าที่ ไม่ได้สมัครผ่านเว็บเอง)
// ตอนรับใบสมัคร ระบบออกรหัสผู้สมัครและสร้างบัญชีให้ทันที รหัสนี้ใช้เป็นรหัสสมาชิกเมื่อได้รับอนุมัติ (ไม่ออกรหัสใหม่)
// คืนค่า { state, memberCode, login, phoneLogin, pin } · pin แสดงให้เจ้าหน้าที่ครั้งเดียว ไม่เก็บไว้
export const submitApplication = async (state, actor, { applicantId = null, applicant, fromRequestId = null }) => {
  requireOfficer(actor, 'รับใบสมัคร');
  // รับเรื่องจากคำขอในแอป: ผูกใบสมัครกับบัญชีเดิมของผู้ขอ ไม่สร้างบัญชีใหม่
  const request = fromRequestId ? (state.joinRequests || []).find((item) => item.id === fromRequestId) : null;
  if (fromRequestId && (!request || request.status !== 'pending')) throw new Error('คำขอนี้ถูกดำเนินการไปแล้ว');
  if (request) applicantId = request.accountId;
  const check = checkEligibility(applicant);
  if (!check.ok) throw new Error(check.errors.join('\n'));
  if (applicantId && state.memberIds.includes(applicantId)) throw new Error('เกษตรกรรายนี้เป็นสมาชิกอยู่แล้ว');
  const duplicate = state.applications.find((app) =>
    OPEN_STEPS.includes(app.current) &&
    ((applicantId && app.applicantId === applicantId) || (applicant.phone && app.applicant.phone === applicant.phone))
  );
  if (duplicate) throw new Error('มีใบสมัครของผู้สมัครรายนี้ที่ยังดำเนินการอยู่แล้ว');
  if (isRealUser(actor)) {
    // แนบเพิ่มภายหลังไม่ได้ ถ้าปล่อยผ่านจะติดอยู่ที่ขั้นตรวจเอกสาร
    if (!applicant.docs?.idCard || !applicant.docs?.land) throw new Error('กรุณาแนบรูปสำเนาบัตรประชาชน และสำเนาโฉนดหรือสัญญาเช่าที่ดิน');
    const result = await dbSubmitApplication({
      applicant: { ...applicant, rai: Number(applicant.rai), age: check.age },
      warnings: check.warnings,
      requestId: request?.id || null,
    });
    // ใบสมัครบันทึกแล้ว ถ้าโหลดใหม่ไม่สำเร็จต้องไม่ทำให้รหัสผ่านที่ออกหายไป
    const next = await loadNetworkStateFor(actor).catch(() => state);
    return { state: next, ...result };
  }
  const stampNow = Date.now();
  const personId = applicantId || `cand-${stampNow}`;
  const memberCode = nextMemberCode(state);
  const account = request
    ? { login: null, phoneLogin: request.phone, pin: null }
    : await createApplicantAccount({ id: personId, name: applicant.name, phone: applicant.phone, dob: applicant.dob, memberCode });
  const application = {
    id: `app-${stampNow}`,
    applicantId: personId,
    memberCode,
    account: request ? null : { login: memberCode, phoneLogin: account.phoneLogin },
    fromRequestId: request?.id || null,
    applicant: { ...applicant, rai: Number(applicant.rai), age: check.age },
    warnings: check.warnings,
    filledBy: { id: actor?.id || 'unknown', name: actor?.name || 'ผู้สมัคร', role: actor?.role || 'farmer' },
    createdAt: new Date().toISOString(),
    current: 1,
    steps: {},
  };
  const joinRequests = request
    ? state.joinRequests.map((item) => (item.id === request.id
      ? { ...item, status: 'accepted', decidedAt: application.createdAt, decidedBy: actor.name, applicationId: application.id }
      : item))
    : state.joinRequests || [];
  const next = await save({ ...state, joinRequests, applications: [application, ...state.applications] });
  return { state: next, memberCode, login: account.login, phoneLogin: account.phoneLogin, pin: account.pin, ownAccount: Boolean(request) };
};

// ออกรหัสผ่านชั่วคราวใหม่ให้ผู้สมัคร (กรณีลืม) · คืนค่า { login, phoneLogin, pin }
export const resetApplicantPin = async (state, actor, appId) => {
  requireOfficer(actor, 'ออกรหัสผ่านใหม่ให้ผู้สมัคร');
  const app = state.applications.find((item) => item.id === appId);
  if (!app?.account) throw new Error('ใบสมัครนี้ไม่มีบัญชีผู้สมัคร');
  return resetApplicantAccountPin(app.applicantId);
};

// ---------- คำขอเข้าร่วมกลุ่ม (บัญชีใหม่ที่ยังไม่มีกลุ่ม กดส่งเองได้) ----------
// คำขอไม่ใช่ใบสมัคร: แค่แจ้งความประสงค์ เจ้าหน้าที่ติดต่อกลับแล้ว "รับเรื่อง" เปิดใบสมัคร 5 ขั้นให้ (ผูกกับบัญชีเดิม)
export const isGroupMember = (state, userId) => Boolean(userId && (state?.memberIds || []).includes(userId));

export const findMyJoinRequest = (state, userId) =>
  (state?.joinRequests || []).find((req) => req.accountId === userId) || null;

export const sendJoinRequest = async (state, actor, { groupId, village = '', subdistrict = '', district = '', province = '', crops = [], rai = '', phone = '', note = '' }) => {
  if (!actor?.id) throw new Error('กรุณาเข้าสู่ระบบก่อนส่งคำขอ');
  if (isOfficer(actor)) throw new Error('บัญชีเจ้าหน้าที่ส่งคำขอเข้าร่วมกลุ่มไม่ได้');
  if (isGroupMember(state, actor.id)) throw new Error('คุณเป็นสมาชิกกลุ่มอยู่แล้ว');
  if (findMyApplication(state, actor.id)?.current && OPEN_STEPS.includes(findMyApplication(state, actor.id).current)) {
    throw new Error('คุณมีใบสมัครที่กำลังดำเนินการอยู่แล้ว');
  }
  if ((state.joinRequests || []).some((req) => req.accountId === actor.id && req.status === 'pending')) {
    throw new Error('คุณส่งคำขอไว้แล้ว รอเจ้าหน้าที่ติดต่อกลับ');
  }
  if (!groupId) throw new Error('กรุณาเลือกกลุ่มที่ต้องการเข้าร่วม');
  if (!String(subdistrict).trim() || !String(province).trim()) throw new Error('กรุณากรอกตำบลและจังหวัดของแปลง');
  const contact = String(phone || actor.phone || '').trim();
  if (!contact) throw new Error('กรุณากรอกเบอร์โทรให้เจ้าหน้าที่ติดต่อกลับ');
  if (isRealUser(actor)) {
    return viaDb(actor, () => dbSendJoinRequest({ groupId, village, subdistrict, district, province, crops, rai, phone: contact, note }));
  }
  const request = {
    id: `req-${Date.now()}`,
    accountId: actor.id,
    name: actor.name || '-',
    phone: contact,
    dob: actor.dob || '',
    groupId,
    village, subdistrict, district, province,
    crops, rai,
    note: String(note || '').trim(),
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  return save({ ...state, joinRequests: [request, ...(state.joinRequests || [])] });
};

export const cancelJoinRequest = async (state, actor, requestId) => {
  const req = (state.joinRequests || []).find((item) => item.id === requestId);
  if (!req) return state;
  if (req.accountId !== actor?.id) throw new Error('ยกเลิกได้เฉพาะคำขอของตัวเอง');
  if (req.status !== 'pending') throw new Error('เจ้าหน้าที่ดำเนินการกับคำขอนี้แล้ว');
  if (isRealUser(actor)) return viaDb(actor, () => dbCancelJoinRequest(requestId));
  return save({ ...state, joinRequests: state.joinRequests.filter((item) => item.id !== requestId) });
};

export const declineJoinRequest = async (state, actor, requestId, reason) => {
  requireOfficer(actor, 'ตอบคำขอเข้าร่วมกลุ่ม');
  if (isRealUser(actor)) return viaDb(actor, () => dbDeclineJoinRequest(requestId, reason));
  return save({
    ...state,
    joinRequests: state.joinRequests.map((item) => (item.id === requestId && item.status === 'pending'
      ? { ...item, status: 'declined', decidedAt: new Date().toISOString(), decidedBy: actor.name, reason: reason || 'ยังไม่รับคำขอในตอนนี้' }
      : item)),
  });
};

// ใบสมัครล่าสุดของผู้ใช้คนนี้ (ให้ผู้สมัครดูความคืบหน้าของตัวเอง)
export const findMyApplication = (state, userId) =>
  (state?.applications || []).find((app) => app.applicantId === userId
    // เคยรับเป็นสมาชิกแล้วแต่ถูกนำออก: ใบเก่าไม่นับ ให้ส่งคำขอใหม่ได้
    && !(app.current === 'member' && !isGroupMember(state, userId))) || null;

const updateApplication = (state, appId, change) => {
  const app = state.applications.find((item) => item.id === appId);
  if (!app) throw new Error('ไม่พบใบสมัคร');
  if (!OPEN_STEPS.includes(app.current)) throw new Error('ใบสมัครนี้ปิดแล้ว');
  const next = change(app);
  return { ...state, applications: state.applications.map((item) => (item.id === appId ? next : item)) };
};

const nextMemberCode = (state) => {
  const yearBe = new Date().getFullYear() + 543;
  const existing = [
    ...NETWORK_FARMERS.map((farmer) => farmer.memberCode),
    ...Object.values(state.memberInfo || {}).map((info) => info.memberCode),
    ...(state.applications || []).map((app) => app.memberCode),
  ].filter(Boolean);
  const maxSeq = existing.reduce((max, code) => Math.max(max, Number(String(code).split('-').pop()) || 0), 0);
  return `PKM-${yearBe}-${String(maxSeq + 1).padStart(4, '0')}`;
};

// ขั้น 1: ทีมเอกสารตรวจความครบถ้วนของใบสมัครและเอกสาร
export const confirmDocuments = async (state, actor, appId) => {
  requireOfficer(actor, 'ตรวจเอกสารใบสมัคร');
  if (isRealUser(actor)) return viaDb(actor, () => dbAdvance(appId, 'docs'));
  return save(updateApplication(state, appId, (app) => {
    if (app.current !== 1) return app;
    const docs = app.applicant.docs || {};
    if (!docs.idCard || !docs.land) throw new Error('ยังขาดรูปสำเนาบัตรประชาชน หรือสำเนาโฉนด/สัญญาเช่าที่ดิน');
    return { ...app, current: 2, steps: { ...app.steps, apply: stamp(actor) } };
  }));
};

// ขั้น 2: ลงพื้นที่ตรวจแปลงจริงและประเมินความเสี่ยง (ต้องมีพิกัดหรือรูปหลักฐานการลงพื้นที่)
export const recordFieldVisit = async (state, actor, appId, { risk = {}, gps = null, photo = null, note = '', passed }) => {
  requireOfficer(actor, 'บันทึกผลการลงตรวจแปลง');
  if (!gps && !photo) throw new Error('ต้องบันทึกพิกัด GPS หรือแนบรูปหลักฐานการลงพื้นที่อย่างน้อย 1 อย่าง');
  const allPassed = RISK_CHECKS.every((item) => risk[item.id]);
  if (passed && !allPassed) throw new Error('ยังมีข้อประเมินความเสี่ยงที่ไม่ผ่าน บันทึกเป็น "ผ่าน" ไม่ได้');
  if (isRealUser(actor)) return viaDb(actor, () => dbAdvance(appId, passed ? 'visit' : 'visit_fail', { risk, gps, note }, photo));
  return save(updateApplication(state, appId, (app) => {
    if (app.current !== 2) return app;
    const visit = stamp(actor, { risk, gps, photo, note, passed: Boolean(passed) });
    return passed
      ? { ...app, current: 3, steps: { ...app.steps, visit } }
      : { ...app, current: 'rejected', rejectedAt: visit.at, rejectedReason: note || 'ผลประเมินความเสี่ยงแปลงไม่ผ่าน', steps: { ...app.steps, visit } };
  }));
};

// ขั้น 3: งานนอกแอป มาติ๊กว่าทำแล้ว part = meeting | chair | fee
export const recordApprovalPart = async (state, actor, appId, part, { photo = null } = {}) => {
  requireOfficer(actor, 'บันทึกผลการอนุมัติ');
  if (!['meeting', 'chair', 'fee'].includes(part)) throw new Error('ขั้นตอนไม่ถูกต้อง');
  if (isRealUser(actor)) return viaDb(actor, () => dbAdvance(appId, part, {}, photo));
  return save(updateApplication(state, appId, (app) => {
    if (app.current !== 3) return app;
    const approval = { ...(app.steps.approval || {}) };
    if (part !== 'meeting' && !approval.meeting) throw new Error('ต้องบันทึกมติที่ประชุมกรรมการก่อน');
    approval[part] = stamp(actor, photo ? { photo } : {});
    const complete = approval.meeting && approval.chair && approval.fee;
    return { ...app, current: complete ? 4 : 3, steps: { ...app.steps, approval } };
  }));
};

// ขั้น 4: เซ็นสัญญาการผลิตแล้ว (ใช้รหัสเดิมที่ออกตอนรับใบสมัคร)
export const recordContract = async (state, actor, appId, { photo = null } = {}) => {
  requireOfficer(actor, 'บันทึกการเซ็นสัญญา');
  if (isRealUser(actor)) return viaDb(actor, () => dbAdvance(appId, 'contract', {}, photo));
  return save(updateApplication(state, appId, (app) => {
    if (app.current !== 4) return app;
    return { ...app, current: 5, steps: { ...app.steps, contract: stamp(actor, { photo }) } };
  }));
};

// ขั้น 5: อบรมแล้ว → เป็นสมาชิก รอคณะกรรมการพิจารณาสถานะ (C/T1/T2/T3/O)
export const recordTraining = async (state, actor, appId, { topic = '' } = {}) => {
  requireOfficer(actor, 'บันทึกการอบรม');
  if (isRealUser(actor)) return viaDb(actor, () => dbAdvance(appId, 'training', { topic }));
  const app = state.applications.find((item) => item.id === appId);
  if (!app || app.current !== 5) return state;
  const training = stamp(actor, { topic: topic || 'ระบบ ICS · กฎการทำอินทรีย์ · มาตรฐานที่ขอรับรอง' });
  const contract = app.steps.contract;
  const memberId = app.applicantId || `new-${app.id.slice(4)}`;
  let customFarmers = state.customFarmers;
  if (!getFarmer(memberId) && !customFarmers.some((farmer) => farmer.id === memberId)) {
    const a = app.applicant;
    customFarmers = [...customFarmers, {
      id: memberId,
      name: a.name,
      area: `ต.${a.subdistrict} อ.${a.district} จ.${a.province}`,
      place: { subdistrict: a.subdistrict, district: a.district, province: a.province },
      village: a.village || '-',
      distanceKm: null,
      plots: 1,
      crops: a.crops,
      rai: a.rai,
      lots: [],
    }];
  }
  return save({
    ...state,
    customFarmers,
    memberIds: state.memberIds.includes(memberId) ? state.memberIds : [...state.memberIds, memberId],
    memberInfo: {
      ...state.memberInfo,
      [memberId]: { memberCode: app.memberCode || contract.memberCode, joinedAt: contract.at, status: null, statusHistory: [] },
    },
    applications: state.applications.map((item) =>
      item.id === appId ? { ...item, current: 'member', memberId, steps: { ...item.steps, training } } : item
    ),
  });
};

export const rejectApplication = async (state, actor, appId, reason) => {
  requireOfficer(actor, 'แจ้งผลไม่ผ่านการพิจารณา');
  if (isRealUser(actor)) return viaDb(actor, () => dbAdvance(appId, 'reject', { reason }));
  return save(updateApplication(state, appId, (app) => ({
    ...app, current: 'rejected', rejectedAt: todayIso(), rejectedReason: reason || 'ไม่ผ่านการพิจารณา',
  })));
};

// เจ้าหน้าที่ยกเลิกใบสมัครได้ก่อนกรรมการพิจารณา (ลบบัญชีผู้สมัครด้วย)
export const cancelApplication = async (state, actor, appId) => {
  const app = state.applications.find((item) => item.id === appId);
  if (!app) return state;
  requireOfficer(actor, 'ยกเลิกใบสมัคร');
  if (!(app.current === 1 || app.current === 2)) throw new Error('ใบสมัครเข้าสู่การพิจารณาของกรรมการแล้ว ยกเลิกไม่ได้ ให้บันทึกเป็นไม่ผ่านการพิจารณาแทน');
  if (isRealUser(actor)) return viaDb(actor, () => dbAdvance(appId, 'cancel'));
  if (app.account) await removeApplicantAccount(app.applicantId);
  return save({ ...state, applications: state.applications.filter((item) => item.id !== appId) });
};

// กำหนดเวลาตามระเบียบ: แจ้งผลภายใน 60 วัน / ชำระเงินภายใน 7 วันหลังมติอนุมัติ
export const applicationTimers = (app, now = new Date()) => {
  const days = daysBetween(app.createdAt, now);
  const open = OPEN_STEPS.includes(app.current) && app.current <= 3;
  const meetingAt = app.steps?.approval?.meeting?.at;
  const feeDays = meetingAt && !app.steps?.approval?.fee ? daysBetween(meetingAt, now) : null;
  return {
    days,
    daysLeft: RULES_NUMBERS.decisionDays - days,
    decisionLate: open && !meetingAt && days > RULES_NUMBERS.decisionDays,
    decisionSoon: open && !meetingAt && days >= RULES_NUMBERS.decisionDays - 10,
    feeDays,
    feeLate: feeDays !== null && feeDays > RULES_NUMBERS.feeDays,
  };
};
