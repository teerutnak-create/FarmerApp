// ชิ้นส่วนที่ใช้ร่วมกันของระบบเบิกสินค้า: ป้ายสถานะ · การ์ดรายการ · สลิป · กล่องกรอกข้อความ
import React, { useState } from 'react';
import { Image, Modal, StyleSheet } from 'react-native';
import { ScrollView, View } from '../ui/Primitives';
import { TouchableOpacity } from '../ui/Touch';
import { Text, TextInput } from '../ui/Typography';
import { SUPPLY_STATUS, fmtBaht, fmtQty, isOverdue } from '../../services/supplyWithdrawalService';
import { RiceStage, WeaveBand } from '../ui/FarmArt';

export const formatDateTime = (iso) => {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('th-TH', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' });
};

export const formatDate = (iso) => {
  if (!iso) return '-';
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
};

// วันที่แบบ yyyy-mm-dd ตามเวลาเครื่อง (ไม่ใช้ toISOString เพราะจะเลื่อนวันตามเขตเวลา)
export const localDateKey = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const lineQty = (line, status) => {
  if (['handed_over', 'completed'].includes(status) && line.handed_qty !== null) return line.handed_qty;
  if (line.approved_qty !== null && line.approved_qty !== undefined) return line.approved_qty;
  return line.requested_qty;
};

export function StatusPill({ row }) {
  const meta = SUPPLY_STATUS[row.status] || SUPPLY_STATUS.completed;
  const overdue = isOverdue(row);
  return (
    <View style={sp.pillRow}>
      <Text style={[sp.pill, { color: meta.color, backgroundColor: meta.bg }]}>{meta.label}</Text>
      {overdue && <Text style={[sp.pill, { color: '#b91c1c', backgroundColor: '#fee2e2' }]}>⏰ เลยวันนัดรับเกิน 7 วัน</Text>}
      {row.closed_by_officer && <Text style={[sp.pill, { color: '#475569', backgroundColor: '#f1f5f9' }]}>ปิดโดยกรรมการ</Text>}
    </View>
  );
}

// การ์ดสรุปหนึ่งรายการ · children = ปุ่มเฉพาะหน้าจอ
export function WithdrawalCard({ row, farmerName, accent, onOpen, children }) {
  const lines = row.items || [];
  return (
    <View style={sp.card}>
      <TouchableOpacity onPress={onOpen} activeOpacity={0.85}>
        <View style={sp.rowBetween}>
          <Text style={[sp.code, { color: accent }]}>{row.slip_no || row.request_no || 'บันทึกแบบเดิม'}</Text>
          {row.total_amount !== null && row.total_amount !== undefined && (
            <Text style={sp.amount}>{fmtBaht(row.total_amount)}</Text>
          )}
        </View>
        {farmerName ? <Text style={sp.farmer}>คุณ{farmerName}</Text> : null}
        <StatusPill row={row} />
        {lines.length > 0 ? (
          lines.map((line) => (
            <Text key={line.id} style={sp.line}>
              • {line.item_name} {fmtQty(lineQty(line, row.status))} {line.unit}
            </Text>
          ))
        ) : (
          <Text style={sp.line}>{row.item_summary}</Text>
        )}
        <Text style={sp.meta}>
          {row.source === 'officer_walkin' ? 'เบิกหน้าวิสาหกิจ · ' : ''}
          {formatDateTime(row.requested_at || row.created_at)}
          {row.pickup_date ? ` · นัดรับ ${formatDate(row.pickup_date)}` : ''}
        </Text>
        {row.status === 'rejected' && row.rejected_reason ? <Text style={sp.reason}>เหตุผล: {row.rejected_reason}</Text> : null}
        {row.status === 'void' && row.void_reason ? <Text style={sp.reason}>เหตุผลที่ยกเลิก: {row.void_reason}</Text> : null}
        <Text style={[sp.openHint, { color: accent }]}>แตะเพื่อดูสลิป ›</Text>
      </TouchableOpacity>
      {children ? <View style={sp.actions}>{children}</View> : null}
    </View>
  );
}

export function ActionButton({ label, onPress, color = '#0369a1', outline = false, disabled = false }) {
  return (
    <TouchableOpacity
      style={[sp.actionBtn, outline ? { borderColor: color, borderWidth: 1.5, backgroundColor: '#ffffff' } : { backgroundColor: color }, disabled && { opacity: 0.5 }]}
      onPress={onPress}
      disabled={disabled}
    >
      <Text style={[sp.actionText, { color: outline ? color : '#ffffff' }]}>{label}</Text>
    </TouchableOpacity>
  );
}

// สลิปการเบิกที่แอปออกให้ (ใช้แทนใบเสร็จกระดาษสำหรับการเบิกจากวิสาหกิจ)
export function SlipModal({ row, farmerName, accent, onClose }) {
  if (!row) return null;
  const lines = row.items || [];
  const steps = [
    ['ส่งคำขอ', row.requested_at || row.created_at],
    ['อนุมัติโดย ' + (row.approved_by_name || '-'), row.approved_at],
    ['ส่งมอบของ', row.handed_over_at],
    [row.closed_by_officer ? 'ปิดงานโดยกรรมการ' : 'เกษตรกรยืนยันรับของ', row.received_at],
  ].filter(([, at]) => at);
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={sp.modalBg}>
        <View style={sp.slip}>
          <ScrollView contentContainerStyle={{ gap: 8 }} showsVerticalScrollIndicator={false}>
            <Text style={slipSt.org}>กลุ่มวิสาหกิจชุมชน ต.ผักไหม</Text>
            <Text style={sp.slipTitle}>สลิปการเบิกสินค้า</Text>
            <Text style={[slipSt.no, { color: accent }]}>{row.slip_no || row.request_no || 'บันทึกแบบเดิม'}</Text>
            {row.slip_no && row.request_no ? <Text style={slipSt.sub}>เลขคำขอ {row.request_no}</Text> : null}
            <StatusPill row={row} />
            <WeaveBand color={accent} />
            <Text style={slipSt.label}>ผู้เบิก</Text>
            <Text style={slipSt.value}>คุณ{farmerName || row.farmer_name || row.farmer_id}</Text>

            {lines.length > 0 ? (
              <View>
                {lines.map((line) => {
                  const qty = lineQty(line, row.status);
                  return (
                    <View key={line.id} style={[sp.rowBetween, slipSt.line]}>
                      <View style={{ flex: 1 }}>
                        <Text style={slipSt.value}>{line.item_name}</Text>
                        <Text style={slipSt.sub}>{fmtQty(qty)} {line.unit} × {fmtQty(line.unit_price)} บาท</Text>
                      </View>
                      <Text style={slipSt.value}>{fmtBaht((qty || 0) * (line.unit_price || 0))}</Text>
                    </View>
                  );
                })}
                {lines.some((l) => l.handed_qty !== null && l.approved_qty !== null && l.handed_qty < l.approved_qty) && (
                  <Text style={slipSt.sub}>* บางรายการให้ไม่ครบตามที่อนุมัติ ตัวเลขด้านบนคือจำนวนที่ได้รับจริง</Text>
                )}
              </View>
            ) : (
              <Text style={slipSt.value}>{row.item_summary}</Text>
            )}

            <View style={sp.rowBetween}>
              <Text style={slipSt.label}>ยอดรวม</Text>
              <Text style={slipSt.total}>{fmtBaht(row.total_amount)}</Text>
            </View>
            {['handed_over', 'completed'].includes(row.status) && Number(row.total_amount) > 0 && (
              <Text style={slipSt.sub}>ยอดนี้บันทึกเป็นยอดค้างเครดิต หักออกเมื่อแบ่งรายได้จากการขายผลผลิต</Text>
            )}
            {row.note ? <Text style={slipSt.sub}>หมายเหตุเกษตรกร: {row.note}</Text> : null}
            {row.officer_note ? <Text style={slipSt.sub}>หมายเหตุจากกรรมการ: {row.officer_note}</Text> : null}
            {row.pickup_date ? <Text style={slipSt.sub}>วันนัดรับ: {formatDate(row.pickup_date)}</Text> : null}

            <WeaveBand color={accent} />
            {steps.map(([label, at]) => (
              <View key={label} style={sp.rowBetween}>
                <Text style={slipSt.step}>✓ {label}</Text>
                <Text style={slipSt.sub}>{formatDateTime(at)}</Text>
              </View>
            ))}
            {row.status === 'rejected' && <Text style={sp.reason}>ไม่อนุมัติ: {row.rejected_reason}</Text>}
            {row.status === 'void' && <Text style={sp.reason}>ยกเลิกสลิป: {row.void_reason} ({formatDateTime(row.voided_at)})</Text>}

            {row.signed_paper_url ? (
              <>
                <Text style={slipSt.label}>รูปใบเซ็นรับ</Text>
                <Image source={{ uri: row.signed_paper_url }} style={sp.slipImg} resizeMode="contain" />
              </>
            ) : null}
            {row.receipt_photo_url ? (
              <>
                <Text style={slipSt.label}>รูปใบเสร็จ (บันทึกแบบเดิม)</Text>
                <Image source={{ uri: row.receipt_photo_url }} style={sp.slipImg} resizeMode="contain" />
              </>
            ) : null}
          </ScrollView>
          <TouchableOpacity style={[slipSt.close, { backgroundColor: accent }]} onPress={onClose} accessibilityRole="button">
            <Text style={slipSt.closeText}>ปิด</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const slipSt = StyleSheet.create({
  org: { fontSize: 15, color: '#475569', textAlign: 'center' },
  no: { fontSize: 28, lineHeight: 38, fontWeight: '700', textAlign: 'center' },
  sub: { fontSize: 15, lineHeight: 22, color: '#475569' },
  label: { fontSize: 15, fontWeight: '700', color: '#475569' },
  value: { fontSize: 17, lineHeight: 25, fontWeight: '700', color: '#0f172a' },
  total: { fontSize: 22, lineHeight: 31, fontWeight: '700', color: '#0f172a' },
  line: { paddingVertical: 8 },
  step: { fontSize: 15, lineHeight: 22, color: '#15803d', fontWeight: '600', flex: 1 },
  close: { minHeight: 56, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 18, fontWeight: '700', color: '#ffffff' },
});

// กล่องกรอกข้อความ (เหตุผล/จำนวน) ใช้แทน prompt ที่เว็บบางที่เปิดไม่ได้
export function PromptModal({ prompt, onClose }) {
  const [value, setValue] = useState(prompt?.initial || '');
  const [busy, setBusy] = useState(false);
  if (!prompt) return null;
  const submit = async () => {
    setBusy(true);
    try {
      const done = await prompt.onSubmit(value);
      if (done !== false) onClose();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={sp.modalBg}>
        <View style={sp.slip}>
          <Text style={sp.slipTitle}>{prompt.title}</Text>
          {prompt.message ? <Text style={sp.slipSub}>{prompt.message}</Text> : null}
          <TextInput
            style={sp.input}
            value={value}
            onChangeText={setValue}
            placeholder={prompt.placeholder || ''}
            keyboardType={prompt.numeric ? 'numeric' : 'default'}
            secureTextEntry={Boolean(prompt.secure)}
            autoFocus
          />
          <View style={sp.actions}>
            <ActionButton label="ยกเลิก" outline color="#64748b" onPress={onClose} />
            <ActionButton label={busy ? 'กำลังบันทึก...' : prompt.confirmLabel || 'ยืนยัน'} color={prompt.color || '#0369a1'} onPress={submit} disabled={busy} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function EmptyBox({ title, sub }) {
  return (
    <View style={[sp.card, { alignItems: 'center', paddingVertical: 26 }]}>
      <RiceStage stage={2} size={84} faded />
      <Text style={sp.emptyTitle}>{title}</Text>
      {sub ? <Text style={sp.emptySub}>{sub}</Text> : null}
    </View>
  );
}

// ช่องจำนวนแบบกด − / + หรือพิมพ์เอง
export function QtyStepper({ value, onChange, max, step = 1 }) {
  const n = Number(value) || 0;
  const set = (next) => {
    const clamped = Math.max(0, max !== undefined ? Math.min(max, next) : next);
    onChange(String(Math.round(clamped * 100) / 100));
  };
  return (
    <View style={sp.stepper}>
      <TouchableOpacity style={sp.stepBtn} onPress={() => set(n - step)}>
        <Text style={sp.stepBtnText}>−</Text>
      </TouchableOpacity>
      <TextInput
        style={sp.stepInput}
        value={value}
        onChangeText={(t) => onChange(t.replace(/[^0-9.]/g, ''))}
        keyboardType="numeric"
        placeholder="0"
      />
      <TouchableOpacity style={sp.stepBtn} onPress={() => set(n + step)}>
        <Text style={sp.stepBtnText}>＋</Text>
      </TouchableOpacity>
    </View>
  );
}

export const sp = StyleSheet.create({
  card: { backgroundColor: '#ffffff', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: '#e2e8f0', gap: 4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  code: { fontSize: 13.5, fontWeight: '800' },
  amount: { fontSize: 12.5, fontWeight: '700', color: '#0f172a' },
  farmer: { fontSize: 14, fontWeight: '700', color: '#0f172a', marginTop: 2 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 4 },
  pill: { fontSize: 11.5, fontWeight: '700', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  line: { fontSize: 13.5, color: '#1e293b' },
  meta: { fontSize: 11.5, color: '#64748b', marginTop: 4 },
  reason: { fontSize: 12.5, color: '#b91c1c', marginTop: 2 },
  openHint: { fontSize: 11.5, fontWeight: '700', marginTop: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8, justifyContent: 'flex-end' },
  actionBtn: { borderRadius: 999, paddingHorizontal: 18, paddingVertical: 9, alignItems: 'center', minHeight: 46, justifyContent: 'center' },
  actionText: { fontSize: 15, fontWeight: '700' },
  modalBg: { flex: 1, backgroundColor: 'rgba(15,23,42,0.7)', justifyContent: 'center', alignItems: 'center', padding: 16 },
  slip: { width: '100%', maxWidth: 440, maxHeight: '92%', backgroundColor: '#ffffff', borderRadius: 20, padding: 18, gap: 10 },
  slipOrg: { fontSize: 12, color: '#64748b', textAlign: 'center' },
  slipTitle: { fontSize: 17, fontWeight: '800', color: '#0f172a', textAlign: 'center' },
  slipNo: { fontSize: 20, fontWeight: '800', textAlign: 'center', letterSpacing: 0.5 },
  slipSub: { fontSize: 12, color: '#64748b' },
  slipLabel: { fontSize: 12, fontWeight: '700', color: '#475569' },
  slipValue: { fontSize: 14.5, fontWeight: '700', color: '#0f172a' },
  slipTotal: { fontSize: 17, fontWeight: '800', color: '#0f172a' },
  slipDivider: { borderTopWidth: 1, borderStyle: 'dashed', borderColor: '#cbd5e1', marginVertical: 4 },
  slipImg: { width: '100%', height: 220, borderRadius: 12, backgroundColor: '#f1f5f9' },
  table: { borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 12, overflow: 'hidden' },
  tr: { flexDirection: 'row', paddingHorizontal: 8, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  th: { backgroundColor: '#f8fafc' },
  td: { flex: 1, fontSize: 12, color: '#1e293b' },
  num: { textAlign: 'right' },
  stepLabel: { fontSize: 12.5, color: '#15803d', fontWeight: '600', flex: 1 },
  stepAt: { fontSize: 11.5, color: '#64748b' },
  input: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: '#0f172a', backgroundColor: '#f8fafc' },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: '#0f172a', marginTop: 6 },
  emptySub: { fontSize: 12.5, color: '#64748b', textAlign: 'center' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stepBtn: { width: 44, height: 44, borderRadius: 999, backgroundColor: '#f1f5f9', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#cbd5e1' },
  stepBtnText: { fontSize: 17, fontWeight: '800', color: '#1e293b' },
  stepInput: { width: 64, textAlign: 'center', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, paddingVertical: 7, fontSize: 16, color: '#0f172a', backgroundColor: '#ffffff' },
});
