// ฝั่งเจ้าหน้าที่: ตรวจ/อนุมัติคำขอ (ยืนยันด้วยรหัสผ่าน) · ส่งมอบ · เบิกหน้าวิสาหกิจ · คลัง · ยอดค้าง
import React, { useMemo, useState } from 'react';
import { Image, Modal, StyleSheet } from 'react-native';
import { ScrollView, Switch, View } from '../ui/Primitives';
import { TouchableOpacity } from '../ui/Touch';
import { Text, TextInput } from '../ui/Typography';
import { pickPhoto } from '../../lib/pickPhoto';
import { notify } from '../../utils/notify';
import { SUPPLY_CATEGORIES, creditBalances, fmtBaht, fmtQty } from '../../services/supplyWithdrawalService';
import { ActionButton, EmptyBox, QtyStepper, StatusPill, sp } from './SupplyParts';
import { CatalogPicker, CreditLedger, cartItems, fs } from './FarmerSupplyViews';

const toNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

function ModalShell({ title, sub, onClose, children, footer }) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={sp.modalBg}>
        <View style={sp.slip}>
          <Text style={sp.slipTitle}>{title}</Text>
          {sub ? <Text style={[sp.slipSub, { textAlign: 'center' }]}>{sub}</Text> : null}
          <ScrollView contentContainerStyle={{ gap: 10 }} showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
          {footer}
        </View>
      </View>
    </Modal>
  );
}

// ตรวจคำขอ: ปรับจำนวน/ราคา → กรอกรหัสผ่านบัญชีตัวเอง → อนุมัติ หรือ ไม่อนุมัติพร้อมเหตุผล
export function ReviewModal({ row, farmerName, catalog, accent, isDemo, isMember = true, onClose, onApprove, onReject }) {
  const [lines, setLines] = useState(() =>
    (row.items || []).map((l) => ({ id: l.id, qty: String(l.requested_qty), price: String(l.unit_price ?? 0) }))
  );
  const [note, setNote] = useState('');
  const [password, setPassword] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const total = lines.reduce((sum, l) => sum + toNum(l.qty) * toNum(l.price), 0);
  const setLine = (id, patch) => setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  const run = async (fn) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      title="ตรวจคำขอเบิก"
      sub={`${row.request_no || ''} · คุณ${farmerName}`}
      onClose={onClose}
      footer={
        rejecting ? (
          <View style={sp.actions}>
            <ActionButton label="กลับ" outline color="#64748b" onPress={() => setRejecting(false)} />
            <ActionButton
              label={busy ? 'กำลังบันทึก...' : 'ยืนยันไม่อนุมัติ'}
              color="#b91c1c"
              disabled={busy || !reason.trim()}
              onPress={() => run(() => onReject(reason))}
            />
          </View>
        ) : (
          <View style={sp.actions}>
            <ActionButton label="ปิด" outline color="#64748b" onPress={onClose} />
            <ActionButton label="ไม่อนุมัติ" outline color="#b91c1c" onPress={() => setRejecting(true)} />
            <ActionButton
              label={busy ? 'กำลังตรวจรหัส...' : 'อนุมัติ · ออกสลิป'}
              color={accent}
              disabled={busy || !password || !isMember}
              onPress={() =>
                run(() =>
                  onApprove({
                    password,
                    officerNote: note,
                    items: lines.map((l) => ({ item_id: l.id, approved_qty: toNum(l.qty), unit_price: toNum(l.price) })),
                  })
                )
              }
            />
          </View>
        )
      }
    >
      <StatusPill row={row} />
      {row.note ? <Text style={sp.slipSub}>หมายเหตุเกษตรกร: {row.note}</Text> : null}
      {rejecting ? (
        <>
          <Text style={fs.label}>เหตุผลที่ไม่อนุมัติ *</Text>
          <TextInput style={sp.input} value={reason} onChangeText={setReason} placeholder="เช่น ของหมด / ยังไม่ผ่านการเป็นสมาชิก" autoFocus />
          <Text style={fs.hint}>เกษตรกรจะเห็นเหตุผลนี้ และแก้แล้วส่งคำขอใหม่ได้</Text>
        </>
      ) : (
        <>
          {(row.items || []).map((item) => {
            const line = lines.find((l) => l.id === item.id) || { qty: '0', price: '0' };
            const cat = catalog.find((c) => c.id === item.catalog_id);
            const left = cat ? Math.max(0, cat.stock_qty - cat.reserved_qty) : 0;
            return (
              <View key={item.id} style={[sp.card, { gap: 6 }]}>
                <Text style={fs.itemName}>{item.item_name}</Text>
                <Text style={fs.itemSub}>
                  ขอ {fmtQty(item.requested_qty)} {item.unit} · ในคลังเหลือเบิกได้ {fmtQty(left)} {item.unit}
                </Text>
                {toNum(line.qty) > left && <Text style={sp.reason}>เกินจำนวนที่เหลือในคลัง</Text>}
                <View style={rv.editRow}>
                  <View style={{ gap: 4 }}>
                    <Text style={fs.itemSub}>จำนวนที่อนุมัติ</Text>
                    <QtyStepper value={line.qty} max={left} onChange={(v) => setLine(item.id, { qty: v })} />
                  </View>
                  <View style={{ gap: 4, flex: 1, minWidth: 110 }}>
                    <Text style={fs.itemSub}>ราคา/{item.unit} (บาท)</Text>
                    <TextInput
                      style={sp.input}
                      value={line.price}
                      keyboardType="numeric"
                      onChangeText={(t) => setLine(item.id, { price: t.replace(/[^0-9.]/g, '') })}
                    />
                  </View>
                </View>
              </View>
            );
          })}
          <View style={sp.rowBetween}>
            <Text style={fs.label}>ยอดรวม</Text>
            <Text style={sp.slipTotal}>{fmtBaht(total)}</Text>
          </View>
          <Text style={fs.label}>หมายเหตุเจ้าหน้าที่ (ถ้ามี)</Text>
          <TextInput style={sp.input} value={note} onChangeText={setNote} placeholder="เช่น ปุ๋ยเหลือน้อย ให้ 3 กระสอบก่อน" />
          <View style={rv.pwBox}>
            <Text style={fs.label}>🔒 ยืนยันตัวตนด้วยรหัสผ่านบัญชีของคุณ</Text>
            <TextInput
              style={sp.input}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder={isDemo ? 'บัญชีทดลอง: ใช้ PIN ที่ใช้ล็อกอิน' : 'รหัสผ่านที่ใช้ล็อกอิน'}
              autoComplete="current-password"
            />
            <Text style={fs.hint}>ระบบบันทึกชื่อและบัญชีของคุณเป็นผู้อนุมัติในสลิปนี้</Text>
          </View>
        </>
      )}
    </ModalShell>
  );
}

// ส่งมอบของ: แก้จำนวนที่ให้จริงได้ · ปิดงานแทนเกษตรกรที่ไม่มีมือถือ (แนบรูปใบเซ็นรับ)
export function HandOverModal({ row, farmerName, accent, onClose, onHandOver }) {
  const [lines, setLines] = useState(() => (row.items || []).map((l) => ({ id: l.id, qty: String(l.approved_qty ?? 0) })));
  const [closeForFarmer, setCloseForFarmer] = useState(false);
  const [paper, setPaper] = useState(null);
  const [busy, setBusy] = useState(false);
  const total = (row.items || []).reduce((sum, item) => {
    const line = lines.find((l) => l.id === item.id);
    return sum + toNum(line?.qty) * (item.unit_price || 0);
  }, 0);

  const pickPaper = async (camera) => {
    try {
      const picked = await pickPhoto({ camera });
      if (picked?.uri) setPaper(picked.uri);
    } catch (error) {
      notify('เปิดรูปไม่ได้', error?.message || 'กรุณาตรวจสอบสิทธิ์กล้องหรือคลังภาพ');
    }
  };

  const submit = async () => {
    setBusy(true);
    try {
      await onHandOver({
        items: lines.map((l) => ({ item_id: l.id, handed_qty: toNum(l.qty) })),
        closeForFarmer,
        signedPaperUrl: closeForFarmer ? paper : null,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      title="ส่งมอบของ"
      sub={`${row.slip_no} · คุณ${farmerName}`}
      onClose={onClose}
      footer={
        <View style={sp.actions}>
          <ActionButton label="ปิด" outline color="#64748b" onPress={onClose} />
          <ActionButton
            label={busy ? 'กำลังบันทึก...' : closeForFarmer ? 'ส่งมอบ + ปิดงานแทน' : 'ส่งมอบแล้ว'}
            color={accent}
            disabled={busy}
            onPress={submit}
          />
        </View>
      }
    >
      <Text style={fs.hint}>ตรวจเลขสลิปกับเกษตรกรก่อนมอบของ ถ้าให้ไม่ครบตามที่อนุมัติ แก้จำนวนที่ให้จริงได้</Text>
      {(row.items || []).map((item) => {
        const line = lines.find((l) => l.id === item.id) || { qty: '0' };
        return (
          <View key={item.id} style={[sp.card, rv.editRow, { alignItems: 'center' }]}>
            <View style={{ flex: 1, minWidth: 140 }}>
              <Text style={fs.itemName}>{item.item_name}</Text>
              <Text style={fs.itemSub}>อนุมัติ {fmtQty(item.approved_qty)} {item.unit}</Text>
            </View>
            <QtyStepper
              value={line.qty}
              max={item.approved_qty || 0}
              onChange={(v) => setLines((prev) => prev.map((l) => (l.id === item.id ? { ...l, qty: v } : l)))}
            />
          </View>
        );
      })}
      <View style={sp.rowBetween}>
        <Text style={fs.label}>ยอดที่จะบันทึกเป็นยอดค้าง</Text>
        <Text style={sp.slipTotal}>{fmtBaht(total)}</Text>
      </View>
      <View style={[sp.card, { gap: 8 }]}>
        <View style={sp.rowBetween}>
          <Text style={[fs.itemName, { flex: 1 }]}>เกษตรกรไม่มีมือถือ · ปิดงานแทน</Text>
          <Switch value={closeForFarmer} onValueChange={setCloseForFarmer} />
        </View>
        {closeForFarmer && (
          <>
            <Text style={fs.hint}>ให้เกษตรกรเซ็นรับบนกระดาษ แล้วถ่ายรูปแนบไว้เป็นหลักฐาน สลิปจะขึ้นว่า “ปิดโดยเจ้าหน้าที่”</Text>
            <View style={sp.actions}>
              <ActionButton label="📷 ถ่ายใบเซ็นรับ" outline color={accent} onPress={() => pickPaper(true)} />
              <ActionButton label="🖼️ เลือกรูป" outline color={accent} onPress={() => pickPaper(false)} />
            </View>
            {paper ? <Image source={{ uri: paper }} style={sp.slipImg} resizeMode="contain" /> : null}
          </>
        )}
      </View>
    </ModalShell>
  );
}

// เกษตรกรมาที่วิสาหกิจโดยไม่ได้ส่งคำขอ → เจ้าหน้าที่สร้างรายการให้ แล้วไปขั้นตรวจต่อ
export function WalkinModal({ farmers, catalog, accent, onClose, onCreate }) {
  const [query, setQuery] = useState('');
  const [farmer, setFarmer] = useState(null);
  const [cart, setCart] = useState({});
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const items = cartItems(cart);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...farmers].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'th'));
    return (q ? sorted.filter((f) => `${f.name || ''} ${f.login || ''} ${f.phone || ''}`.toLowerCase().includes(q)) : sorted).slice(0, 6);
  }, [farmers, query]);

  return (
    <ModalShell
      title="เบิกหน้าวิสาหกิจ"
      sub="สำหรับเกษตรกรที่มาโดยไม่ได้ส่งคำขอในแอป"
      onClose={onClose}
      footer={
        <View style={sp.actions}>
          <ActionButton label="ปิด" outline color="#64748b" onPress={onClose} />
          <ActionButton
            label={busy ? 'กำลังสร้าง...' : 'สร้างรายการ → ตรวจและอนุมัติ'}
            color={accent}
            disabled={busy || !farmer || items.length === 0}
            onPress={async () => {
              setBusy(true);
              try {
                await onCreate({ farmer, items, note });
              } finally {
                setBusy(false);
              }
            }}
          />
        </View>
      }
    >
      <Text style={fs.label}>เลือกเกษตรกร *</Text>
      {farmer ? (
        <View style={[sp.card, sp.rowBetween]}>
          <Text style={[fs.itemName, { color: accent, flex: 1 }]}>✓ คุณ{farmer.name}</Text>
          <TouchableOpacity onPress={() => setFarmer(null)}>
            <Text style={fs.chipText}>เปลี่ยน</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <TextInput style={sp.input} value={query} onChangeText={setQuery} placeholder="พิมพ์ชื่อหรือเบอร์โทร" />
          <View style={sp.card}>
            {matches.length === 0 ? (
              <Text style={fs.itemSub}>ไม่พบรายชื่อ</Text>
            ) : (
              matches.map((f) => (
                <TouchableOpacity key={f.id} style={rv.farmerOpt} onPress={() => setFarmer(f)}>
                  <Text style={fs.itemName}>คุณ{f.name}</Text>
                  <Text style={fs.itemSub}>{f.login || f.phone || ''}</Text>
                </TouchableOpacity>
              ))
            )}
          </View>
        </>
      )}
      <Text style={fs.label}>สินค้าที่เบิก *</Text>
      <CatalogPicker catalog={catalog.filter((c) => c.active !== false)} cart={cart} setCart={setCart} accent={accent} />
      <Text style={fs.label}>หมายเหตุ (ถ้ามี)</Text>
      <TextInput style={sp.input} value={note} onChangeText={setNote} />
    </ModalShell>
  );
}

// คลังวิสาหกิจ (เจ้าหน้าที่): ดูคงเหลือ/จอง · รับของเข้า · เพิ่มหรือแก้สินค้า
export function StockAdminView({ catalog, accent, onReceive, onEditItem }) {
  return (
    <View style={{ gap: 10 }}>
      <View style={sp.actions}>
        <ActionButton label="＋ เพิ่มสินค้าในคลัง" color={accent} onPress={() => onEditItem(null)} />
      </View>
      {catalog.length === 0 ? (
        <EmptyBox icon="📦" title="ยังไม่มีสินค้าในคลัง" />
      ) : (
        <>
          <CatalogPicker catalog={catalog} cart={{}} setCart={() => {}} accent={accent} showStockOnly />
          <View style={sp.card}>
            <Text style={fs.formTitle}>จัดการสินค้า</Text>
            {catalog.map((c) => (
              <View key={c.id} style={fs.itemRow}>
                <View style={{ flex: 1 }}>
                  <Text style={fs.itemName}>{c.name}</Text>
                  <Text style={fs.itemSub}>
                    คงเหลือ {fmtQty(c.stock_qty)} {c.unit}{c.reserved_qty > 0 ? ` (จองแล้ว ${fmtQty(c.reserved_qty)})` : ''}
                    {c.active === false ? ' · ปิดใช้งาน' : ''}
                  </Text>
                </View>
                <ActionButton label="รับเข้า" outline color={accent} onPress={() => onReceive(c)} />
                <ActionButton label="แก้" outline color="#64748b" onPress={() => onEditItem(c)} />
              </View>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

export function CatalogItemModal({ item, accent, onClose, onSave }) {
  const [name, setName] = useState(item?.name || '');
  const [category, setCategory] = useState(item?.category || 'ปุ๋ย');
  const [unit, setUnit] = useState(item?.unit || '');
  const [price, setPrice] = useState(item ? String(item.unit_price) : '');
  const [active, setActive] = useState(item ? item.active !== false : true);
  const [busy, setBusy] = useState(false);
  return (
    <ModalShell
      title={item ? 'แก้ไขสินค้า' : 'เพิ่มสินค้าในคลัง'}
      sub={item ? 'จำนวนคงเหลือแก้ด้วยปุ่ม "รับเข้า"' : 'เพิ่มแล้วกด "รับเข้า" เพื่อใส่จำนวนในคลัง'}
      onClose={onClose}
      footer={
        <View style={sp.actions}>
          <ActionButton label="ปิด" outline color="#64748b" onPress={onClose} />
          <ActionButton
            label={busy ? 'กำลังบันทึก...' : 'บันทึก'}
            color={accent}
            disabled={busy || !name.trim() || !unit.trim()}
            onPress={async () => {
              setBusy(true);
              try {
                await onSave({ id: item?.id || null, name, category, unit, unitPrice: price, active });
              } finally {
                setBusy(false);
              }
            }}
          />
        </View>
      }
    >
      <Text style={fs.label}>ชื่อสินค้า *</Text>
      <TextInput style={sp.input} value={name} onChangeText={setName} placeholder="เช่น ปุ๋ยอินทรีย์อัดเม็ด (50 กก.)" />
      <Text style={fs.label}>หมวด</Text>
      <View style={fs.chips}>
        {SUPPLY_CATEGORIES.map((c) => (
          <TouchableOpacity key={c} style={[fs.chip, category === c && { backgroundColor: accent, borderColor: accent }]} onPress={() => setCategory(c)}>
            <Text style={[fs.chipText, category === c && { color: '#ffffff' }]}>{c}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={rv.editRow}>
        <View style={{ flex: 1, minWidth: 110 }}>
          <Text style={fs.label}>หน่วย *</Text>
          <TextInput style={sp.input} value={unit} onChangeText={setUnit} placeholder="กระสอบ / กก. / ลิตร" />
        </View>
        <View style={{ flex: 1, minWidth: 110 }}>
          <Text style={fs.label}>ราคา/หน่วย (บาท)</Text>
          <TextInput style={sp.input} value={price} onChangeText={(t) => setPrice(t.replace(/[^0-9.]/g, ''))} keyboardType="numeric" />
        </View>
      </View>
      {item && (
        <View style={sp.rowBetween}>
          <Text style={fs.itemName}>เปิดให้เบิก</Text>
          <Switch value={active} onValueChange={setActive} />
        </View>
      )}
    </ModalShell>
  );
}

// ยอดค้างของสมาชิกทุกคน · แตะเพื่อดูรายการและบันทึกการเคลียร์ยอด
export function CreditAdminView({ ledger, farmerName, accent, onRecord }) {
  const [openId, setOpenId] = useState(null);
  const balances = creditBalances(ledger);
  const rows = [...balances.entries()].sort((a, b) => a[1] - b[1]);
  const totalOwed = rows.reduce((sum, [, b]) => sum + (b < 0 ? -b : 0), 0);
  if (rows.length === 0) return <EmptyBox icon="💳" title="ยังไม่มียอดค้าง" sub="ยอดค้างเกิดขึ้นเมื่อส่งมอบของตามสลิป" />;
  return (
    <View style={{ gap: 10 }}>
      <View style={[sp.card, { alignItems: 'center' }]}>
        <Text style={fs.label}>ยอดค้างรวมทั้งกลุ่ม</Text>
        <Text style={[fs.balance, { color: '#b91c1c' }]}>{fmtBaht(totalOwed)}</Text>
        <Text style={fs.hint}>เมื่อแบ่งรายได้จากการขายผลผลิตแล้ว กด “หักจากส่วนแบ่ง” ที่ชื่อสมาชิก</Text>
      </View>
      {rows.map(([farmerId, balance]) => (
        <View key={farmerId} style={sp.card}>
          <TouchableOpacity style={sp.rowBetween} onPress={() => setOpenId(openId === farmerId ? null : farmerId)}>
            <Text style={[fs.itemName, { flex: 1 }]}>คุณ{farmerName(farmerId)}</Text>
            <Text style={[fs.ledgerAmt, { color: balance < 0 ? '#b91c1c' : '#15803d' }]}>
              {balance < 0 ? `ค้าง ${fmtBaht(-balance)}` : balance > 0 ? `เครดิต ${fmtBaht(balance)}` : 'ไม่มียอดค้าง'}
            </Text>
          </TouchableOpacity>
          {openId === farmerId && (
            <View style={{ gap: 8, marginTop: 8 }}>
              <View style={sp.actions}>
                <ActionButton label="หักจากส่วนแบ่ง" color={accent} onPress={() => onRecord(farmerId, 'sale_deduction', balance)} />
                <ActionButton label="รับเงินสด" outline color={accent} onPress={() => onRecord(farmerId, 'cash_repayment', balance)} />
                <ActionButton label="ปรับยอด" outline color="#64748b" onPress={() => onRecord(farmerId, 'adjustment', balance)} />
              </View>
              <CreditLedger ledger={ledger.filter((l) => l.farmer_id === farmerId)} accent={accent} />
            </View>
          )}
        </View>
      ))}
    </View>
  );
}

// สมาชิกที่เบิกสินค้าได้: เพิ่มบัญชีที่เป็นสมาชิกอยู่แล้ว (ไม่ได้ผ่าน 5 ขั้นในแอป) หรือนำออก
export function MembersAdminView({ farmers, members, accent, isDemo, onAdd, onRemove }) {
  const [query, setQuery] = useState('');
  const byId = new Map(members.map((m) => [m.farmer_id, m]));
  const q = query.trim().toLowerCase();
  const list = [...farmers]
    .filter((f) => !q || `${f.name || ''} ${f.login || ''} ${f.phone || ''}`.toLowerCase().includes(q))
    .sort((a, b) => Number(byId.has(b.id)) - Number(byId.has(a.id)) || String(a.name || '').localeCompare(String(b.name || ''), 'th'));
  return (
    <View style={{ gap: 10 }}>
      <View style={sp.card}>
        <Text style={fs.formTitle}>สมาชิกวิสาหกิจ {members.length} คน</Text>
        <Text style={fs.hint}>
          เฉพาะสมาชิกเท่านั้นที่ขอเบิกสินค้าได้ · ผู้ที่ผ่านครบ 5 ขั้นในหน้าเครือข่ายจะถูกเพิ่มให้อัตโนมัติ
          {isDemo ? ' · บัญชีทดลอง: จัดการสมาชิกได้ที่หน้าเครือข่าย (ข้อมูลในเครื่อง)' : ''}
        </Text>
        <TextInput style={sp.input} value={query} onChangeText={setQuery} placeholder="ค้นหาชื่อหรือเบอร์โทร" />
      </View>
      {list.length === 0 ? (
        <EmptyBox icon="👥" title="ไม่พบรายชื่อเกษตรกร" />
      ) : (
        <View style={sp.card}>
          {list.map((f) => {
            const m = byId.get(f.id);
            return (
              <View key={f.id} style={fs.itemRow}>
                <View style={{ flex: 1 }}>
                  <Text style={fs.itemName}>คุณ{f.name}</Text>
                  <Text style={[fs.itemSub, m && { color: '#15803d', fontWeight: '700' }]}>
                    {m ? `✓ สมาชิก${m.member_code ? ` · รหัส ${m.member_code}` : ''}${m.status ? ` · สถานะ ${m.status}` : ''}` : 'ยังไม่เป็นสมาชิก · เบิกสินค้าไม่ได้'}
                  </Text>
                </View>
                {!isDemo && (m ? (
                  <ActionButton label="นำออก" outline color="#b91c1c" onPress={() => onRemove(f)} />
                ) : (
                  <ActionButton label="เพิ่มเป็นสมาชิก" outline color={accent} onPress={() => onAdd(f)} />
                ))}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const rv = StyleSheet.create({
  editRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' },
  pwBox: { backgroundColor: '#eff6ff', borderRadius: 14, padding: 12, gap: 6, borderWidth: 1, borderColor: '#bfdbfe' },
  farmerOpt: { paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
});
