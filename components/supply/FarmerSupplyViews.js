// ฝั่งเกษตรกร: คลังวิสาหกิจ + ตะกร้าขอเบิก · คำขอของฉัน · ยอดค้างเครดิต
import React from 'react';
import { StyleSheet } from 'react-native';
import { View } from '../ui/Primitives';
import { TouchableOpacity } from '../ui/Touch';
import { Text, TextInput } from '../ui/Typography';
import { CREDIT_KIND_LABEL, fmtBaht, fmtQty } from '../../services/supplyWithdrawalService';
import { ActionButton, EmptyBox, QtyStepper, WithdrawalCard, formatDateTime, localDateKey, sp } from './SupplyParts';

const available = (c) => Math.max(0, c.stock_qty - c.reserved_qty);

// รายการสินค้าในคลังพร้อมช่องจำนวน · cart = { [catalogId]: '2' }
export function CatalogPicker({ catalog, cart, setCart, accent, showStockOnly = false }) {
  const groups = catalog.reduce((acc, c) => {
    (acc[c.category] = acc[c.category] || []).push(c);
    return acc;
  }, {});
  const hasSample = catalog.some((c) => c.is_sample);
  return (
    <View style={{ gap: 10 }}>
      {hasSample && <Text style={fs.sampleNote}>ตัวเลขในคลังตอนนี้เป็นข้อมูลตัวอย่าง</Text>}
      {Object.entries(groups).map(([category, items]) => (
        <View key={category} style={sp.card}>
          <Text style={[fs.catTitle, { color: accent }]}>{category}</Text>
          {items.map((c) => {
            const left = available(c);
            const total = c.stock_qty || 1;
            const pct = Math.max(0, Math.min(100, (left / total) * 100));
            return (
              <View key={c.id} style={fs.itemRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={fs.itemName}>{c.name}{c.active === false ? ' (ปิดใช้งาน)' : ''}</Text>
                  <Text style={fs.itemSub}>
                    เหลือเบิกได้ {fmtQty(left)} {c.unit} · {fmtQty(c.unit_price)} บาท/{c.unit}
                    {c.reserved_qty > 0 ? ` · จองแล้ว ${fmtQty(c.reserved_qty)}` : ''}
                  </Text>
                  <View style={fs.barTrack}>
                    <View style={[fs.barFill, { width: `${pct}%`, backgroundColor: left === 0 ? '#ef4444' : accent }]} />
                  </View>
                </View>
                {!showStockOnly && (
                  left > 0 && c.active !== false ? (
                    <QtyStepper
                      value={cart[c.id] || ''}
                      max={left}
                      onChange={(v) => setCart((prev) => ({ ...prev, [c.id]: v }))}
                    />
                  ) : (
                    <Text style={fs.outText}>หมด</Text>
                  )
                )}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

export const cartItems = (cart) =>
  Object.entries(cart)
    .map(([catalog_id, qty]) => ({ catalog_id, qty: Number(qty) }))
    .filter((i) => Number.isFinite(i.qty) && i.qty > 0);

const PICKUP_OPTIONS = [
  { key: 'none', label: 'ไม่ระบุ', offset: null },
  { key: 'today', label: 'วันนี้', offset: 0 },
  { key: 'tomorrow', label: 'พรุ่งนี้', offset: 1 },
  { key: 'in3', label: 'อีก 3 วัน', offset: 3 },
  { key: 'in7', label: 'อีก 7 วัน', offset: 7 },
];

export function RequestView({ catalog, cart, setCart, pickup, setPickup, note, setNote, onSubmit, busy, accent }) {
  const items = cartItems(cart);
  const estimate = items.reduce((sum, i) => {
    const c = catalog.find((x) => x.id === i.catalog_id);
    return sum + (c ? c.unit_price * i.qty : 0);
  }, 0);
  if (catalog.length === 0) return <EmptyBox icon="📦" title="ยังไม่มีสินค้าในคลัง" sub="กรรมการวิสาหกิจยังไม่ได้เพิ่มสินค้าที่ให้เบิก" />;
  return (
    <View style={{ gap: 10 }}>
      <CatalogPicker catalog={catalog} cart={cart} setCart={setCart} accent={accent} />
      <View style={sp.card}>
        <Text style={fs.formTitle}>ทำเรื่องขอเบิก</Text>
        <Text style={fs.label}>จะมารับของวันไหน</Text>
        <View style={fs.chips}>
          {PICKUP_OPTIONS.map((o) => (
            <TouchableOpacity
              key={o.key}
              style={[fs.chip, pickup === o.key && { backgroundColor: accent, borderColor: accent }]}
              onPress={() => setPickup(o.key)}
            >
              <Text style={[fs.chipText, pickup === o.key && { color: '#ffffff' }]}>{o.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={fs.label}>หมายเหตุถึงกรรมการวิสาหกิจ (ถ้ามี)</Text>
        <TextInput style={sp.input} value={note} onChangeText={setNote} placeholder="เช่น ใช้กับแปลงที่ 2" />
        <View style={[sp.rowBetween, { marginTop: 8 }]}>
          <Text style={fs.itemSub}>{items.length} รายการ · ประมาณ {fmtBaht(estimate)}</Text>
        </View>
        <Text style={fs.hint}>ราคาจริงกรรมการวิสาหกิจยืนยันอีกครั้งตอนอนุมัติ ยอดจะบันทึกเป็นยอดค้าง หักเมื่อแบ่งรายได้จากการขายผลผลิต</Text>
        <ActionButton
          label={busy ? 'กำลังส่ง...' : `ส่งคำขอเบิก${items.length ? ` (${items.length})` : ''}`}
          color={accent}
          disabled={busy || items.length === 0}
          onPress={onSubmit}
        />
      </View>
    </View>
  );
}

export const pickupDateFor = (key) => {
  const opt = PICKUP_OPTIONS.find((o) => o.key === key);
  return opt && opt.offset !== null ? localDateKey(opt.offset) : null;
};

export function MyRequestsView({ rows, accent, onOpen, onCancel, onConfirm }) {
  if (rows.length === 0) return <EmptyBox title="ยังไม่มีคำขอเบิก" sub='ไปที่แท็บ "คลังวิสาหกิจ" เพื่อเลือกสินค้าแล้วส่งคำขอ' />;
  return (
    <View style={{ gap: 10 }}>
      {rows.map((row) => (
        <WithdrawalCard key={row.id} row={row} accent={accent} onOpen={() => onOpen(row)}>
          {row.status === 'requested' && <ActionButton label="ยกเลิกคำขอ" outline color="#b91c1c" onPress={() => onCancel(row)} />}
          {row.status === 'approved' && <Text style={fs.readyText}>✅ มารับของที่วิสาหกิจได้ · แสดงเลขสลิป {row.slip_no}</Text>}
          {row.status === 'handed_over' && <ActionButton label="✓ ยืนยันว่าได้รับของแล้ว" color={accent} onPress={() => onConfirm(row)} />}
        </WithdrawalCard>
      ))}
    </View>
  );
}

// ยอดค้างและประวัติ ใช้ทั้งฝั่งเกษตรกร (ของตัวเอง) และกรรมการวิสาหกิจ (รายคน)
export function CreditLedger({ ledger, accent }) {
  const balance = ledger.reduce((sum, l) => sum + Number(l.amount || 0), 0);
  const owed = balance < 0;
  return (
    <View style={{ gap: 10 }}>
      <View style={[sp.card, { alignItems: 'center', paddingVertical: 18 }]}>
        <Text style={fs.label}>{owed ? 'ยอดค้างกับวิสาหกิจ' : balance > 0 ? 'ยอดเครดิตคงเหลือ' : 'ไม่มียอดค้าง'}</Text>
        <Text style={[fs.balance, { color: owed ? '#b91c1c' : accent }]}>{fmtBaht(Math.abs(balance))}</Text>
        <Text style={fs.hint}>ยอดค้างหักออกเมื่อแบ่งรายได้จากการขายผลผลิตกองกลาง</Text>
      </View>
      {ledger.length === 0 ? (
        <EmptyBox icon="💳" title="ยังไม่มีรายการ" />
      ) : (
        <View style={sp.card}>
          {ledger.map((l) => (
            <View key={l.id} style={fs.ledgerRow}>
              <View style={{ flex: 1 }}>
                <Text style={fs.itemName}>{CREDIT_KIND_LABEL[l.kind] || l.kind}</Text>
                <Text style={fs.itemSub}>{formatDateTime(l.created_at)}{l.note ? ` · ${l.note}` : ''}</Text>
              </View>
              <Text style={[fs.ledgerAmt, { color: l.amount < 0 ? '#b91c1c' : '#15803d' }]}>
                {l.amount < 0 ? '−' : '+'}{fmtQty(Math.abs(l.amount))}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}


export const fs = StyleSheet.create({
  sampleNote: { fontSize: 12, color: '#92400e', backgroundColor: '#fef3c7', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, overflow: 'hidden' },
  catTitle: { fontSize: 13, fontWeight: '800', marginBottom: 4 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#f1f5f9' },
  itemName: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
  itemSub: { fontSize: 12, color: '#64748b' },
  barTrack: { height: 6, borderRadius: 999, backgroundColor: '#e2e8f0', overflow: 'hidden', marginTop: 3 },
  barFill: { height: 6, borderRadius: 999 },
  outText: { fontSize: 12.5, fontWeight: '700', color: '#b91c1c' },
  formTitle: { fontSize: 15, fontWeight: '800', color: '#0f172a' },
  label: { fontSize: 12.5, fontWeight: '700', color: '#475569', marginTop: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#ffffff' },
  chipText: { fontSize: 12.5, fontWeight: '700', color: '#334155' },
  hint: { fontSize: 11.5, color: '#64748b', marginVertical: 4 },
  readyText: { fontSize: 12.5, fontWeight: '700', color: '#1d4ed8', flex: 1 },
  balance: { fontSize: 28, fontWeight: '800', marginVertical: 4 },
  ledgerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  ledgerAmt: { fontSize: 14, fontWeight: '800' },
});
