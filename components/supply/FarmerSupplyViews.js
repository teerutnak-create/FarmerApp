// ส่วนกลางของการเลือกสินค้าและยอดค้าง (หน้าจอเกษตรกรอยู่ใน FarmerSupplyScreenParts.js)
import React from 'react';
import { StyleSheet } from 'react-native';
import { View } from '../ui/Primitives';
import { Text } from '../ui/Typography';
import { CREDIT_KIND_LABEL, fmtBaht, fmtQty } from '../../services/supplyWithdrawalService';
import { EmptyBox, QtyStepper, formatDateTime, localDateKey, sp } from './SupplyParts';

export const available = (c) => Math.max(0, c.stock_qty - c.reserved_qty);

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

export const PICKUP_OPTIONS = [
  { key: 'none', label: 'ไม่ระบุ', offset: null },
  { key: 'today', label: 'วันนี้', offset: 0 },
  { key: 'tomorrow', label: 'พรุ่งนี้', offset: 1 },
  { key: 'in3', label: 'อีก 3 วัน', offset: 3 },
  { key: 'in7', label: 'อีก 7 วัน', offset: 7 },
];

export const pickupDateFor = (key) => {
  const opt = PICKUP_OPTIONS.find((o) => o.key === key);
  return opt && opt.offset !== null ? localDateKey(opt.offset) : null;
};

// ยอดค้างและประวัติรายคน (หน้ากรรมการวิสาหกิจ)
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
  balance: { fontSize: 28, fontWeight: '800', marginVertical: 4 },
  ledgerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  ledgerAmt: { fontSize: 14, fontWeight: '800' },
});
