// ระบบเบิกสินค้าแบบไฮบริด: คำขอจากเกษตรกร → กรรมการวิสาหกิจตรวจ + ยืนยันด้วยรหัสผ่าน → สลิป → ส่งมอบ → ยืนยันรับ
// บัญชีจริง: เรียกฟังก์ชันในฐานข้อมูล (supabase/migrations/20261226130000_supply_withdrawal_workflow.sql)
// บัญชีทดลอง (ล็อกอินในเครื่อง): จำลองกติกาเดียวกันเก็บใน AsyncStorage
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../supabase';
import { USERS } from '../data/users';
import { loadNetworkState } from './farmerNetworkService';
import { listActiveMembers } from './groupMemberService';
import { isCommittee, isStaff } from '../lib/roles';

export const isDemoSupplyUser = (user) => !user?.id || Boolean(user.isDemo || user.isLocal);

export const SUPPLY_STATUS = {
  requested: { label: 'รอตรวจ', color: '#b45309', bg: '#fef3c7' },
  approved: { label: 'รอรับของ', color: '#1d4ed8', bg: '#dbeafe' },
  handed_over: { label: 'ส่งมอบแล้ว · รอยืนยัน', color: '#6d28d9', bg: '#ede9fe' },
  completed: { label: 'เสร็จสิ้น', color: '#15803d', bg: '#dcfce7' },
  rejected: { label: 'ไม่อนุมัติ', color: '#b91c1c', bg: '#fee2e2' },
  cancelled: { label: 'ยกเลิกโดยเกษตรกร', color: '#64748b', bg: '#f1f5f9' },
  void: { label: 'ยกเลิกสลิป', color: '#b91c1c', bg: '#fee2e2' },
};

export const SUPPLY_CATEGORIES = ['เมล็ดพันธุ์', 'ปุ๋ย', 'สารชีวภัณฑ์', 'อุปกรณ์', 'อื่นๆ'];

export const CREDIT_KIND_LABEL = {
  withdrawal: 'เบิกสินค้า',
  sale_deduction: 'หักจากส่วนแบ่งการขาย',
  cash_repayment: 'จ่ายเงินสด',
  void_reversal: 'ยกเลิกสลิป (คืนยอด)',
  adjustment: 'ปรับยอด',
};

const OVERDUE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
export const fmtQty = (v) => {
  const n = num(v);
  return n === null ? '-' : n.toLocaleString('th-TH', { maximumFractionDigits: 2 });
};
export const fmtBaht = (v) => `${(num(v) || 0).toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} บาท`;

// สลิปที่อนุมัติแล้วแต่ยังไม่มีคนมารับ เลยวันนัด (หรือวันอนุมัติ) มาเกิน 7 วัน
export const isOverdue = (row, nowMs = Date.now()) => {
  if (row?.status !== 'approved') return false;
  const base = Date.parse(row.pickup_date || row.approved_at || '');
  return Number.isFinite(base) && nowMs - base > OVERDUE_DAYS * DAY_MS;
};

const normalizeRow = (row) => ({
  ...row,
  total_amount: num(row.total_amount),
  status: row.status || 'completed',
  source: row.source || 'officer_direct',
  items: (row.items || [])
    .map((it) => ({
      ...it,
      requested_qty: num(it.requested_qty),
      approved_qty: num(it.approved_qty),
      handed_qty: num(it.handed_qty),
      unit_price: num(it.unit_price),
    }))
    .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || ''))),
});

const normalizeCatalog = (c) => ({
  ...c,
  unit_price: num(c.unit_price) || 0,
  stock_qty: num(c.stock_qty) || 0,
  reserved_qty: num(c.reserved_qty) || 0,
});

const throwIf = (error) => {
  if (error) throw new Error(error.message || 'ทำรายการไม่สำเร็จ');
};

// ───────────────────────── บัญชีทดลอง (จำลองในเครื่อง) ─────────────────────────
const DEMO_KEY = 'supply_workflow_demo_v2';
const LEGACY_DEMO_KEY = 'supply_withdrawals_demo_v1';
const uid = () => `demo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const nowIso = () => new Date().toISOString();

const DEMO_CATALOG = [
  ['เมล็ดพันธุ์ข้าวหอมมะลิ 105', 'เมล็ดพันธุ์', 'กก.', 28, 1500],
  ['เมล็ดพันธุ์ข้าว กข6', 'เมล็ดพันธุ์', 'กก.', 25, 800],
  // สารชีวภัณฑ์ 5 อย่างตามเอกสารของกรมวิชาการเกษตร (หน่วย ราคา และจำนวนเป็นตัวเลขตัวอย่าง)
  ['ปุ๋ยชีวภาพไรโซเบียม', 'สารชีวภัณฑ์', 'ถุง', 30, 100],
  ['เชื้อราไตรโคเดอร์ม่า', 'สารชีวภัณฑ์', 'กก.', 120, 30],
  ['เชื้อราบิวเวอเรีย (Beauveria bassiana)', 'สารชีวภัณฑ์', 'กก.', 120, 30],
  ['สารชีวินทรีย์บีที (Bt) กำจัดแมลงศัตรูพืช', 'สารชีวภัณฑ์', 'ขวด', 150, 40],
  ['หัวเชื้อจุลินทรีย์ทำปุ๋ยหมัก', 'สารชีวภัณฑ์', 'ซอง', 20, 200],
];
// ของตัวอย่างเดิมที่เลิกให้เบิก: ปิดใช้งาน ไม่ลบ เพราะสลิปเก่ายังอ้างถึง
const RETIRED_DEMO_ITEMS = ['ปุ๋ยอินทรีย์อัดเม็ด (50 กก.)', 'ปุ๋ยหมักชีวภาพ (25 กก.)', 'โดโลไมท์ปรับปรุงดิน (50 กก.)', 'น้ำหมักชีวภาพ', 'เชื้อไตรโคเดอร์มา'];
const CATALOG_VERSION = 2;

const demoItem = ([name, category, unit, unit_price, stock_qty]) => ({
  id: uid(), group_id: 'pakmai', name, category, unit, unit_price, stock_qty, reserved_qty: 0,
  is_sample: true, active: true, created_at: nowIso(),
});

// เครื่องที่เคยใช้บัญชีทดลองมาก่อน: ปรับรายการสินค้าให้ตรงชุดใหม่ครั้งเดียว
const upgradeDemoCatalog = (db) => {
  if (db.catalogVersion === CATALOG_VERSION) return;
  for (const c of db.catalog) if (RETIRED_DEMO_ITEMS.includes(c.name)) c.active = false;
  const have = new Set(db.catalog.map((c) => c.name));
  db.catalog.push(...DEMO_CATALOG.filter(([name, category]) => category === 'สารชีวภัณฑ์' && !have.has(name)).map(demoItem));
  db.catalogVersion = CATALOG_VERSION;
};

let demoQueue = Promise.resolve();
// ทำทีละคำสั่ง กันสองปุ่มกดพร้อมกันแล้วเขียนทับกัน · ถ้าเกิด error จะไม่บันทึกอะไรเลย
const withDemo = (fn) => {
  const run = demoQueue.then(async () => {
    const raw = await AsyncStorage.getItem(DEMO_KEY);
    let db = raw ? JSON.parse(raw) : null;
    if (!db) {
      const legacyRaw = await AsyncStorage.getItem(LEGACY_DEMO_KEY);
      const legacy = legacyRaw ? JSON.parse(legacyRaw) : [];
      db = {
        catalog: DEMO_CATALOG.map(demoItem),
        catalogVersion: CATALOG_VERSION,
        withdrawals: (Array.isArray(legacy) ? legacy : []).map((r) => ({ ...r, status: 'completed', source: 'officer_direct', items: [] })),
        ledger: [],
        moves: [],
        counters: {},
      };
    }
    const draft = JSON.parse(JSON.stringify(db));
    upgradeDemoCatalog(draft);
    const result = await fn(draft);
    await AsyncStorage.setItem(DEMO_KEY, JSON.stringify(draft));
    return result;
  });
  demoQueue = run.catch(() => {});
  return run;
};

const readDemo = () => withDemo((db) => db);

// 🧪 เมนูทดสอบ (บัญชีทดลอง): ลบคำขอ/สลิป/ยอดค้างของเกษตรกรคนนี้ และคืนของเข้าคลัง
export const resetDemoSupplyForFarmer = (farmerId) => withDemo((db) => {
  const mine = db.withdrawals.filter((w) => w.farmer_id === farmerId);
  const ids = new Set(mine.map((w) => w.id));
  for (const w of mine) {
    for (const line of w.items || []) {
      const cat = db.catalog.find((c) => c.id === line.catalog_id);
      if (!cat) continue;
      if (w.status === 'approved') cat.reserved_qty = Math.max(0, (cat.reserved_qty || 0) - (Number(line.approved_qty) || 0));
      else if (w.status === 'handed_over' || w.status === 'completed') cat.stock_qty += Number(line.handed_qty) || 0;
    }
  }
  db.moves = db.moves.filter((m) => !ids.has(m.withdrawal_id));
  db.ledger = db.ledger.filter((l) => l.farmer_id !== farmerId);
  db.withdrawals = db.withdrawals.filter((w) => w.farmer_id !== farmerId);
  return mine.length;
});

const demoNextNo = (db, prefix) => {
  const year = new Date().getFullYear() + 543;
  const key = `${prefix}-${year}`;
  db.counters[key] = (db.counters[key] || 0) + 1;
  return `${prefix}-${year}-${String(db.counters[key]).padStart(4, '0')}`;
};

const demoFind = (db, id) => {
  const row = db.withdrawals.find((w) => w.id === id);
  if (!row) throw new Error('ไม่พบรายการนี้');
  return row;
};

const NOT_MEMBER = 'เฉพาะสมาชิกวิสาหกิจเท่านั้นที่เบิกสินค้าได้';
const demoRequireMember = async (farmerId) => {
  const state = await loadNetworkState();
  if (!(state?.memberIds || []).includes(farmerId)) throw new Error(NOT_MEMBER);
};

const demoCreateRequest = (db, { farmerId, farmerName, createdBy, source, items, pickupDate, note }) => {
  if (!Array.isArray(items) || items.length === 0) throw new Error('กรุณาเลือกสินค้าอย่างน้อย 1 รายการ');
  if (new Set(items.map((i) => i.catalog_id)).size !== items.length) throw new Error('มีสินค้าซ้ำกันในคำขอ');
  const lines = items.map((i) => {
    const qty = Number(i.qty);
    if (!Number.isFinite(qty) || qty <= 0) throw new Error('จำนวนที่ขอเบิกต้องมากกว่า 0');
    const cat = db.catalog.find((c) => c.id === i.catalog_id && c.active);
    if (!cat) throw new Error('ไม่พบสินค้านี้ในคลังของกลุ่ม');
    if (qty > cat.stock_qty - cat.reserved_qty) {
      throw new Error(`${cat.name} เหลือให้เบิกได้ ${fmtQty(cat.stock_qty - cat.reserved_qty)} ${cat.unit}`);
    }
    return { id: uid(), catalog_id: cat.id, item_name: cat.name, unit: cat.unit, requested_qty: qty, approved_qty: null, handed_qty: null, unit_price: cat.unit_price, created_at: nowIso() };
  });
  const row = {
    id: uid(), farmer_id: farmerId, farmer_name: farmerName || '', group_id: 'pakmai',
    item_summary: lines.map((l) => `${l.item_name} ${fmtQty(l.requested_qty)} ${l.unit}`).join(', '),
    total_amount: null, note: String(note || '').trim(), receipt_photo_url: null,
    withdrawn_at: nowIso(), created_by: createdBy, created_at: nowIso(),
    status: 'requested', source, request_no: demoNextNo(db, 'REQ'), slip_no: null,
    pickup_date: pickupDate || null, requested_at: nowIso(), officer_note: '', items: lines,
  };
  db.withdrawals.unshift(row);
  return row.id;
};

const requireCommittee = (user) => {
  if (!isCommittee(user)) throw new Error('เฉพาะกรรมการวิสาหกิจเท่านั้น');
};

const demoActions = {
  submit: (user, { items, pickupDate, note }) =>
    withDemo(async (db) => {
      if (isStaff(user)) throw new Error('เฉพาะเกษตรกรที่ส่งคำขอเบิกได้');
      await demoRequireMember(user.id);
      return demoCreateRequest(db, { farmerId: user.id, farmerName: user.name, createdBy: user.id, source: 'farmer_request', items, pickupDate, note });
    }),
  walkin: (user, { farmerId, farmerName, items, note }) =>
    withDemo(async (db) => {
      requireCommittee(user);
      if (!farmerId) throw new Error('กรุณาเลือกเกษตรกร');
      await demoRequireMember(farmerId);
      return demoCreateRequest(db, { farmerId, farmerName, createdBy: user.id, source: 'officer_walkin', items, pickupDate: null, note });
    }),
  cancel: (user, id) =>
    withDemo((db) => {
      const row = demoFind(db, id);
      if (row.farmer_id !== user.id || row.status !== 'requested') throw new Error('ยกเลิกไม่ได้ คำขอนี้ถูกตรวจไปแล้วหรือไม่ใช่ของคุณ');
      Object.assign(row, { status: 'cancelled', updated_at: nowIso() });
    }),
  approve: (user, { id, password, items = [], officerNote = '' }) =>
    withDemo(async (db) => {
      requireCommittee(user);
      const demo = USERS.find((u) => u.id === user.id || (user.login && u.login === user.login));
      if (!demo || String(password || '') !== String(demo.pin)) throw new Error('รหัสผ่านไม่ถูกต้อง');
      const row = demoFind(db, id);
      if (row.status !== 'requested') throw new Error('คำขอนี้ไม่ได้อยู่ในสถานะรอตรวจ');
      await demoRequireMember(row.farmer_id);
      let total = 0;
      let any = false;
      const plan = row.items.map((line) => {
        const edit = items.find((e) => e.item_id === line.id) || {};
        const qty = edit.approved_qty ?? line.requested_qty;
        const price = edit.unit_price ?? line.unit_price ?? 0;
        if (qty < 0 || price < 0) throw new Error('จำนวนและราคาต้องไม่ติดลบ');
        const cat = db.catalog.find((c) => c.id === line.catalog_id);
        if (qty > 0 && qty > cat.stock_qty - cat.reserved_qty) {
          throw new Error(`${cat.name} เหลือให้เบิกได้ ${fmtQty(cat.stock_qty - cat.reserved_qty)} ${cat.unit}`);
        }
        if (qty > 0) any = true;
        total += qty * price;
        return { line, cat, qty, price };
      });
      if (!any) throw new Error('ต้องอนุมัติอย่างน้อย 1 รายการ ถ้าไม่ให้เบิกเลยให้กด "ไม่อนุมัติ"');
      plan.forEach(({ line, cat, qty, price }) => {
        cat.reserved_qty += qty;
        line.approved_qty = qty;
        line.unit_price = price;
      });
      const slip = demoNextNo(db, 'WD');
      Object.assign(row, {
        status: 'approved', slip_no: slip, total_amount: total, approved_by: user.id,
        approved_by_name: user.name, approved_at: nowIso(), officer_note: String(officerNote || '').trim(), updated_at: nowIso(),
      });
      return slip;
    }),
  reject: (user, { id, reason }) =>
    withDemo((db) => {
      requireCommittee(user);
      if (!String(reason || '').trim()) throw new Error('กรุณาใส่เหตุผลที่ไม่อนุมัติ');
      const row = demoFind(db, id);
      if (row.status !== 'requested') throw new Error('ไม่พบคำขอที่รอตรวจนี้');
      Object.assign(row, { status: 'rejected', rejected_reason: reason.trim(), rejected_by: user.id, rejected_at: nowIso(), updated_at: nowIso() });
    }),
  handOver: (user, { id, items = [], closeForFarmer = false, signedPaperUrl = null }) =>
    withDemo((db) => {
      requireCommittee(user);
      const row = demoFind(db, id);
      if (row.status !== 'approved') throw new Error('สลิปนี้ไม่ได้อยู่ในสถานะรอรับของ');
      let total = 0;
      const plan = row.items.map((line) => {
        const edit = items.find((e) => e.item_id === line.id) || {};
        const qty = edit.handed_qty ?? line.approved_qty ?? 0;
        if (qty < 0 || qty > (line.approved_qty || 0)) throw new Error(`จำนวนที่ส่งมอบของ ${line.item_name} ต้องไม่เกินจำนวนที่อนุมัติ`);
        return { line, qty };
      });
      plan.forEach(({ line, qty }) => {
        const cat = db.catalog.find((c) => c.id === line.catalog_id);
        cat.reserved_qty -= line.approved_qty || 0;
        cat.stock_qty -= qty;
        if (qty > 0) db.moves.unshift({ id: uid(), catalog_id: cat.id, change_qty: -qty, kind: 'withdraw', withdrawal_id: id, note: row.slip_no, created_at: nowIso() });
        line.handed_qty = qty;
        total += qty * (line.unit_price || 0);
      });
      Object.assign(row, {
        status: closeForFarmer ? 'completed' : 'handed_over', total_amount: total, handed_over_by: user.id,
        handed_over_at: nowIso(), withdrawn_at: nowIso(), closed_by_officer: Boolean(closeForFarmer),
        received_at: closeForFarmer ? nowIso() : null, signed_paper_url: signedPaperUrl || null, updated_at: nowIso(),
      });
      if (total > 0) {
        db.ledger.unshift({ id: uid(), group_id: 'pakmai', farmer_id: row.farmer_id, amount: -total, kind: 'withdrawal', withdrawal_id: id, note: row.slip_no, created_by: user.id, created_at: nowIso() });
      }
    }),
  confirm: (user, id) =>
    withDemo((db) => {
      const row = demoFind(db, id);
      if (row.farmer_id !== user.id || row.status !== 'handed_over') throw new Error('ยืนยันไม่ได้ สลิปนี้ยังไม่ได้ส่งมอบหรือไม่ใช่ของคุณ');
      Object.assign(row, { status: 'completed', received_at: nowIso(), updated_at: nowIso() });
    }),
  voidSlip: (user, { id, reason }) =>
    withDemo((db) => {
      requireCommittee(user);
      if (!String(reason || '').trim()) throw new Error('กรุณาใส่เหตุผลที่ยกเลิกสลิป');
      const row = demoFind(db, id);
      if (!['approved', 'handed_over', 'completed'].includes(row.status)) throw new Error('สลิปนี้ยกเลิกไม่ได้ในสถานะปัจจุบัน');
      row.items.forEach((line) => {
        const cat = db.catalog.find((c) => c.id === line.catalog_id);
        if (!cat) return;
        if (row.status === 'approved') cat.reserved_qty -= line.approved_qty || 0;
        else if (line.handed_qty > 0) {
          cat.stock_qty += line.handed_qty;
          db.moves.unshift({ id: uid(), catalog_id: cat.id, change_qty: line.handed_qty, kind: 'void_return', withdrawal_id: id, note: reason.trim(), created_at: nowIso() });
        }
      });
      const charged = db.ledger
        .filter((l) => l.withdrawal_id === id && ['withdrawal', 'void_reversal'].includes(l.kind))
        .reduce((sum, l) => sum + l.amount, 0);
      if (charged < 0) {
        db.ledger.unshift({ id: uid(), group_id: 'pakmai', farmer_id: row.farmer_id, amount: -charged, kind: 'void_reversal', withdrawal_id: id, note: reason.trim(), created_by: user.id, created_at: nowIso() });
      }
      Object.assign(row, { status: 'void', void_reason: reason.trim(), voided_by: user.id, voided_at: nowIso(), updated_at: nowIso() });
    }),
  upsertItem: (user, { id, name, category, unit, unitPrice, active = true }) =>
    withDemo((db) => {
      requireCommittee(user);
      if (!String(name || '').trim() || !String(unit || '').trim()) throw new Error('กรุณาใส่ชื่อสินค้าและหน่วย');
      if (id) {
        const cat = db.catalog.find((c) => c.id === id);
        if (!cat) throw new Error('ไม่พบสินค้านี้ในคลังของกลุ่ม');
        Object.assign(cat, { name: name.trim(), category, unit: unit.trim(), unit_price: Number(unitPrice) || 0, active });
        return id;
      }
      if (db.catalog.some((c) => c.name === name.trim())) throw new Error('มีสินค้าชื่อนี้ในคลังแล้ว');
      const item = { id: uid(), group_id: 'pakmai', name: name.trim(), category, unit: unit.trim(), unit_price: Number(unitPrice) || 0, stock_qty: 0, reserved_qty: 0, is_sample: false, active, created_at: nowIso() };
      db.catalog.push(item);
      return item.id;
    }),
  receive: (user, { catalogId, qty, note }) =>
    withDemo((db) => {
      requireCommittee(user);
      const n = Number(qty);
      if (!Number.isFinite(n) || n <= 0) throw new Error('จำนวนที่รับเข้าต้องมากกว่า 0');
      const cat = db.catalog.find((c) => c.id === catalogId);
      if (!cat) throw new Error('ไม่พบสินค้านี้ในคลังของกลุ่ม');
      cat.stock_qty += n;
      db.moves.unshift({ id: uid(), catalog_id: cat.id, change_qty: n, kind: 'receive', note: String(note || '').trim(), created_at: nowIso() });
    }),
  credit: (user, { farmerId, amount, kind, note }) =>
    withDemo((db) => {
      requireCommittee(user);
      const n = Number(amount);
      if (!['cash_repayment', 'sale_deduction', 'adjustment'].includes(kind)) throw new Error('ประเภทรายการไม่ถูกต้อง');
      if (!Number.isFinite(n) || n === 0 || (kind !== 'adjustment' && n < 0)) throw new Error('ยอดเงินไม่ถูกต้อง');
      db.ledger.unshift({ id: uid(), group_id: 'pakmai', farmer_id: farmerId, amount: n, kind, note: String(note || '').trim(), created_by: user.id, created_at: nowIso() });
    }),
  legacyDelete: (user, id) =>
    withDemo((db) => {
      requireCommittee(user);
      const row = demoFind(db, id);
      if (row.source !== 'officer_direct') throw new Error('รายการตามโฟลว์ใหม่ลบไม่ได้ ให้ใช้ "ยกเลิกสลิป" แทน');
      db.withdrawals = db.withdrawals.filter((w) => w.id !== id);
    }),
};

// ───────────────────────── API ที่หน้าจอเรียก ─────────────────────────
const rpc = async (fn, args) => {
  const { data, error } = await supabase.rpc(fn, args);
  throwIf(error);
  return data;
};

// โหลดทุกอย่างที่หน้าเบิกสินค้าต้องใช้ในครั้งเดียว · role 'committee' = ของทั้งกลุ่ม, 'farmer' = ของตัวเอง
export async function loadSupplyData({ user, role }) {
  const wholeGroup = role === 'committee';
  if (isDemoSupplyUser(user)) {
    const db = await readDemo();
    const withdrawals = db.withdrawals
      .filter((w) => wholeGroup || w.farmer_id === user?.id)
      .map(normalizeRow)
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    const ledger = db.ledger.filter((l) => wholeGroup || l.farmer_id === user?.id);
    const members = await listActiveMembers(user, await loadNetworkState());
    return {
      members,
      withdrawals,
      catalog: db.catalog.filter((c) => c.active || wholeGroup).map(normalizeCatalog),
      ledger: ledger.map((l) => ({ ...l, amount: Number(l.amount) })),
      isDemo: true,
    };
  }

  let wq = supabase
    .from('supply_withdrawals')
    .select('*, items:supply_withdrawal_items(*)')
    .order('created_at', { ascending: false });
  if (!wholeGroup) wq = wq.eq('farmer_id', user.id);
  let lq = supabase.from('member_credit_ledger').select('*').order('created_at', { ascending: false });
  if (!wholeGroup) lq = lq.eq('farmer_id', user.id);
  const cq = supabase.from('supply_catalog').select('*').order('category').order('name');

  const [w, c, l, members] = await Promise.all([wq, cq, lq, listActiveMembers(user)]);
  throwIf(w.error);
  throwIf(c.error);
  throwIf(l.error);
  return {
    members,
    withdrawals: (w.data || []).map(normalizeRow),
    catalog: (c.data || []).filter((x) => x.active || wholeGroup).map(normalizeCatalog),
    ledger: (l.data || []).map((x) => ({ ...x, amount: Number(x.amount) })),
    isDemo: false,
  };
}

// จำนวนคำขอที่รอตรวจ (ใช้ขึ้นตัวเลขบนหน้าหลักของคนที่เป็นกรรมการ)
export async function countPendingSupplyRequests(user) {
  if (isDemoSupplyUser(user)) {
    const db = await readDemo();
    return db.withdrawals.filter((w) => w.status === 'requested').length;
  }
  const { count, error } = await supabase
    .from('supply_withdrawals')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'requested');
  throwIf(error);
  return count || 0;
}

// แจ้งเมื่อคำขอหรือคลังเปลี่ยน (Realtime) · คืนฟังก์ชันยกเลิก
let channelNo = 0; // ชื่อช่องต้องไม่ซ้ำ เพราะหลายหน้าติดตามพร้อมกันได้
export function subscribeSupplyChanges(user, onChange) {
  if (isDemoSupplyUser(user)) return () => {};
  const channel = supabase
    .channel(`supply-${user.id}-${Date.now()}-${(channelNo += 1)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'supply_withdrawals' }, () => onChange())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'supply_catalog' }, () => onChange())
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
}

const toItemsJson = (items) => items.map((i) => ({ catalog_id: i.catalog_id, qty: Number(i.qty) }));

export const submitSupplyRequest = (user, { items, pickupDate, note }) =>
  isDemoSupplyUser(user)
    ? demoActions.submit(user, { items: toItemsJson(items), pickupDate, note })
    : rpc('submit_supply_request', { p_items: toItemsJson(items), p_pickup_date: pickupDate || null, p_note: note || '' });

export const createSupplyWalkin = (user, { farmerId, farmerName, items, note }) =>
  isDemoSupplyUser(user)
    ? demoActions.walkin(user, { farmerId, farmerName, items: toItemsJson(items), note })
    : rpc('create_supply_walkin', { p_farmer_id: farmerId, p_items: toItemsJson(items), p_note: note || '' });

export const cancelSupplyRequest = (user, id) =>
  isDemoSupplyUser(user) ? demoActions.cancel(user, id) : rpc('cancel_supply_request', { p_id: id });

// items = [{ item_id, approved_qty, unit_price }]
export const approveSupplyWithdrawal = (user, { id, password, items, officerNote }) =>
  isDemoSupplyUser(user)
    ? demoActions.approve(user, { id, password, items, officerNote })
    : rpc('approve_supply_withdrawal', { p_id: id, p_password: password, p_items: items || [], p_officer_note: officerNote || '' });

export const rejectSupplyRequest = (user, { id, reason }) =>
  isDemoSupplyUser(user) ? demoActions.reject(user, { id, reason }) : rpc('reject_supply_request', { p_id: id, p_reason: reason });

// items = [{ item_id, handed_qty }]
export const handOverSupplyWithdrawal = (user, { id, items, closeForFarmer, signedPaperUrl }) =>
  isDemoSupplyUser(user)
    ? demoActions.handOver(user, { id, items, closeForFarmer, signedPaperUrl })
    : rpc('hand_over_supply_withdrawal', {
        p_id: id,
        p_items: items || [],
        p_close_for_farmer: Boolean(closeForFarmer),
        p_signed_paper_url: signedPaperUrl || null,
      });

export const confirmSupplyReceipt = (user, id) =>
  isDemoSupplyUser(user) ? demoActions.confirm(user, id) : rpc('confirm_supply_receipt', { p_id: id });

export const voidSupplyWithdrawal = (user, { id, reason }) =>
  isDemoSupplyUser(user) ? demoActions.voidSlip(user, { id, reason }) : rpc('void_supply_withdrawal', { p_id: id, p_reason: reason });

export const upsertSupplyCatalogItem = (user, { id = null, name, category, unit, unitPrice, active = true }) =>
  isDemoSupplyUser(user)
    ? demoActions.upsertItem(user, { id, name, category, unit, unitPrice, active })
    : rpc('upsert_supply_catalog_item', {
        p_id: id,
        p_name: name,
        p_category: category,
        p_unit: unit,
        p_unit_price: Number(unitPrice) || 0,
        p_active: active,
      });

export const receiveSupplyStock = (user, { catalogId, qty, note }) =>
  isDemoSupplyUser(user)
    ? demoActions.receive(user, { catalogId, qty, note })
    : rpc('receive_supply_stock', { p_catalog_id: catalogId, p_qty: Number(qty), p_note: note || '' });

export const recordMemberCredit = (user, { farmerId, amount, kind, note }) =>
  isDemoSupplyUser(user)
    ? demoActions.credit(user, { farmerId, amount, kind, note })
    : rpc('record_member_credit', { p_farmer_id: farmerId, p_amount: Number(amount), p_kind: kind, p_note: note || '' });

// ลบได้เฉพาะรายการแบบเก่าที่บันทึกตรง (source = officer_direct)
export async function deleteLegacySupplyWithdrawal(user, id) {
  if (isDemoSupplyUser(user)) return demoActions.legacyDelete(user, id);
  const { data, error } = await supabase.from('supply_withdrawals').delete().eq('id', id).select('id');
  throwIf(error);
  if (!data?.length) throw new Error('รายการตามโฟลว์ใหม่ลบไม่ได้ ให้ใช้ "ยกเลิกสลิป" แทน');
}

// รวมยอดค้างของแต่ละคน (ติดลบ = ค้างวิสาหกิจ)
export const creditBalances = (ledger) => {
  const map = new Map();
  for (const l of ledger) map.set(l.farmer_id, (map.get(l.farmer_id) || 0) + Number(l.amount || 0));
  return map;
};
