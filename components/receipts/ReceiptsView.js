// รายการใบเสร็จทั้งหมดของเกษตรกร 1 คน (ใบเสร็จออนไลน์ของการเบิก + รูปใบเสร็จของที่ซื้อจากข้างนอก)
// ใช้ทั้งฝั่งเกษตรกร (ดูของตัวเอง) และฝั่งเจ้าหน้าที่ (ดูของสมาชิกที่เลือก)
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Modal, StyleSheet } from 'react-native';
import { ScrollView, View } from '../ui/Primitives';
import { TouchableOpacity } from '../ui/Touch';
import { RiceStage } from '../ui/FarmArt';
import { Text } from '../ui/Typography';
import { RECEIPT_SECTION_LABEL, listReceipts } from '../../services/receiptService';
import { fmtBaht, fmtQty } from '../../services/supplyWithdrawalService';
import { formatDateTime } from '../supply/SupplyParts';

const FILTERS = [
  { key: 'all', label: 'ทั้งหมด' },
  { key: 'withdrawal', label: 'เบิกจากวิสาหกิจ' },
  { key: 'external', label: 'ซื้อจากข้างนอก' },
];

const itemsSummary = (items = []) => {
  const names = items.map((i) => `${i.name} ${fmtQty(i.qty)} ${i.unit || ''}`.trim());
  return names.length > 2 ? `${names.slice(0, 2).join(' · ')} และอีก ${names.length - 2} รายการ` : names.join(' · ');
};

function VoidBadge({ row }) {
  if (row.status !== 'void') return null;
  return <Text style={st.voidBadge}>ยกเลิกแล้ว</Text>;
}

// ใบเสร็จออนไลน์ของการเบิก
function WithdrawalReceipt({ row, farmerName, groupName }) {
  return (
    <View style={st.doc}>
      {row.status === 'void' && <Text style={st.stamp}>ยกเลิก</Text>}
      <Text style={st.docGroup}>{groupName || 'กลุ่มวิสาหกิจชุมชน'}</Text>
      <Text style={st.docTitle}>ใบเสร็จการเบิกปัจจัยการผลิต</Text>
      <View style={st.docMeta}>
        <Text style={st.docLine}>เลขที่ <Text style={st.bold}>{row.receipt_no}</Text></Text>
        <Text style={st.docLine}>วันที่ส่งมอบ {formatDateTime(row.handed_over_at || row.created_at)}</Text>
        {!!farmerName && <Text style={st.docLine}>ผู้เบิก {farmerName}</Text>}
      </View>
      <View style={st.tHead}>
        <Text style={[st.tCell, { flex: 3 }]}>รายการ</Text>
        <Text style={[st.tCell, st.right, { flex: 2 }]}>จำนวน</Text>
        <Text style={[st.tCell, st.right, { flex: 2 }]}>เป็นเงิน</Text>
      </View>
      {(row.items || []).map((i, idx) => (
        <View key={`${i.name}-${idx}`} style={st.tRow}>
          <Text style={[st.tCell, { flex: 3 }]}>{i.name}</Text>
          <Text style={[st.tCell, st.right, { flex: 2 }]}>{fmtQty(i.qty)} {i.unit}</Text>
          <Text style={[st.tCell, st.right, { flex: 2 }]}>{fmtBaht(i.amount)}</Text>
        </View>
      ))}
      <View style={st.totalRow}>
        <Text style={st.totalLabel}>รวมทั้งสิ้น</Text>
        <Text style={st.totalValue}>{fmtBaht(row.amount || 0)}</Text>
      </View>
      <View style={st.signs}>
        <Text style={st.signLine}>อนุมัติโดย: {row.approved_by_name || '-'} (ยืนยันด้วยรหัสผ่าน)</Text>
        {!!row.handed_over_by_name && <Text style={st.signLine}>ส่งมอบโดย: {row.handed_over_by_name}</Text>}
        <Text style={st.signLine}>
          รับของ: {row.received_at
            ? `${row.closed_by_officer ? 'กรรมการปิดแทนเกษตรกร' : 'เกษตรกรยืนยันในแอป'} · ${formatDateTime(row.received_at)}`
            : 'รอเกษตรกรยืนยันรับของ'}
        </Text>
        {row.status === 'void' && (
          <Text style={[st.signLine, { color: '#b91c1c' }]}>ยกเลิกเมื่อ {formatDateTime(row.voided_at)} · {row.void_reason || '-'}</Text>
        )}
      </View>
      <Text style={st.docFoot}>ใบเสร็จนี้ระบบออกให้อัตโนมัติจากการเบิก แก้ไขไม่ได้</Text>
    </View>
  );
}

// รูปใบเสร็จของที่ซื้อจากข้างนอก
function ExternalReceipt({ row }) {
  return (
    <View style={st.doc}>
      {row.status === 'void' && <Text style={st.stamp}>ยกเลิก</Text>}
      <Text style={st.docTitle}>{row.title || 'ใบเสร็จของที่ซื้อจากข้างนอก'}</Text>
      <View style={st.docMeta}>
        {!!row.receipt_no && <Text style={st.docLine}>เลขที่ใบเสร็จ <Text style={st.bold}>{row.receipt_no}</Text></Text>}
        <Text style={st.docLine}>อัปโหลดเมื่อ {formatDateTime(row.created_at)}</Text>
        {!!row.section && <Text style={st.docLine}>หัวข้อ {RECEIPT_SECTION_LABEL[row.section] || row.section}</Text>}
        {!!row.note && <Text style={st.docLine}>หมายเหตุ {row.note}</Text>}
        {row.status === 'void' && (
          <Text style={[st.docLine, { color: '#b91c1c' }]}>ยกเลิกเมื่อ {formatDateTime(row.voided_at)} · {row.void_reason || '-'}</Text>
        )}
      </View>
      {!!row.image_data && <Image source={{ uri: row.image_data }} style={st.bigImg} resizeMode="contain" accessibilityLabel="รูปใบเสร็จ" />}
    </View>
  );
}

// includeWithdrawals = false: ซ่อนทุกอย่างที่เกี่ยวกับระบบเบิก (เกษตรกรที่ยังไม่เป็นสมาชิก)
export default function ReceiptsView({ actor, farmerId, farmerName = '', groupName = '', accent = '#1b5e20', soft = '#e8f5e9', includeWithdrawals = true }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [open, setOpen] = useState(null);

  useEffect(() => {
    let active = true;
    listReceipts({ actor, farmerId })
      .then((list) => { if (active) { setRows(includeWithdrawals ? list : list.filter((r) => r.kind !== 'withdrawal')); setError(''); } })
      .catch((e) => { if (active) setError(e?.message || 'โหลดใบเสร็จไม่สำเร็จ'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [actor, farmerId, includeWithdrawals]);

  const shown = filter === 'all' ? rows : rows.filter((r) => r.kind === filter);
  const count = (key) => (key === 'all' ? rows.length : rows.filter((r) => r.kind === key).length);

  return (
    <View style={{ flex: 1 }}>
      {includeWithdrawals && (
      <View style={st.filters}>
        {FILTERS.map((f) => (
          <TouchableOpacity
            key={f.key}
            style={[st.chip, filter === f.key && { backgroundColor: soft, borderColor: accent }]}
            onPress={() => setFilter(f.key)}
            accessibilityLabel={`ตัวกรอง ${f.label}`}
          >
            <Text style={[st.chipText, filter === f.key && { color: accent }]}>{f.label} ({count(f.key)})</Text>
          </TouchableOpacity>
        ))}
      </View>
      )}
      <Text style={st.hint}>เรียงจากล่าสุด · ใบเสร็จที่ยกเลิกยังเก็บไว้ให้ตรวจสอบย้อนหลัง</Text>

      {loading ? (
        <ActivityIndicator color={accent} style={{ marginTop: 30 }} />
      ) : error ? (
        <Text style={st.error}>{error}</Text>
      ) : shown.length === 0 ? (
        <View style={st.empty}>
          <RiceStage stage={2} size={96} faded />
          <Text style={st.emptyTitle}>ยังไม่มีใบเสร็จ</Text>
          <Text style={st.emptySub}>
            {includeWithdrawals
              ? 'ใบเสร็จการเบิกจะขึ้นเองเมื่อได้รับของ · รูปใบเสร็จที่ซื้อจากข้างนอกแนบได้ในหน้าบันทึกประจำวัน'
              : 'แนบรูปใบเสร็จของที่ซื้อจากข้างนอกได้ในหน้าบันทึกประจำวัน'}
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
          {shown.map((r) => (
            <TouchableOpacity
              key={r.id}
              style={[st.card, r.status === 'void' && st.cardVoid]}
              onPress={() => setOpen(r)}
              accessibilityLabel={`เปิดใบเสร็จ ${r.receipt_no || r.title}`}
            >
              {r.kind === 'external' && r.image_data ? (
                <Image source={{ uri: r.image_data }} style={st.thumb} />
              ) : (
                <View style={[st.icon, { backgroundColor: soft }]}><Text style={{ fontSize: 24 }}>🧾</Text></View>
              )}
              <View style={{ flex: 1 }}>
                <View style={st.cardTop}>
                  <Text style={[st.kind, { color: r.kind === 'withdrawal' ? accent : '#92400e' }]}>
                    {r.kind === 'withdrawal' ? 'ใบเสร็จออนไลน์ · เบิกจากวิสาหกิจ' : 'ซื้อจากข้างนอก'}
                  </Text>
                  <VoidBadge row={r} />
                </View>
                <Text style={st.cardTitle} numberOfLines={2}>
                  {r.kind === 'withdrawal' ? itemsSummary(r.items) : (RECEIPT_SECTION_LABEL[r.section] || r.title)}
                </Text>
                <Text style={st.cardSub}>
                  {[r.receipt_no, formatDateTime(r.created_at), r.kind === 'withdrawal' && r.amount !== null ? fmtBaht(r.amount) : '']
                    .filter(Boolean).join(' · ')}
                </Text>
              </View>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      <Modal visible={Boolean(open)} transparent animationType="fade" onRequestClose={() => setOpen(null)}>
        <View style={st.overlay}>
          <View style={st.sheet}>
            <ScrollView>
              {open?.kind === 'withdrawal'
                ? <WithdrawalReceipt row={open} farmerName={farmerName} groupName={groupName} />
                : open ? <ExternalReceipt row={open} /> : null}
            </ScrollView>
            <TouchableOpacity style={[st.closeBtn, { backgroundColor: accent }]} onPress={() => setOpen(null)} accessibilityLabel="ปิดใบเสร็จ">
              <Text style={st.closeText}>ปิด</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const st = StyleSheet.create({
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  chip: { borderWidth: 1.5, borderColor: '#d1d5db', borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14, backgroundColor: '#ffffff' },
  chipText: { fontWeight: '700', fontSize: 14, color: '#374151' },
  hint: { fontSize: 13, color: '#6b7280', marginBottom: 10 },
  error: { color: '#b91c1c', fontSize: 14, marginTop: 20, textAlign: 'center' },
  empty: { alignItems: 'center', paddingVertical: 36, paddingHorizontal: 20 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: '#1f2937', marginTop: 6 },
  emptySub: { fontSize: 13.5, color: '#6b7280', textAlign: 'center', marginTop: 4 },
  card: {
    flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: '#ffffff', borderRadius: 14,
    padding: 12, marginBottom: 10, borderWidth: 1, borderColor: '#e5e7eb',
  },
  cardVoid: { opacity: 0.6 },
  icon: { width: 56, height: 56, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  thumb: { width: 56, height: 56, borderRadius: 12, backgroundColor: '#f3f4f6' },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  kind: { fontSize: 12.5, fontWeight: '700' },
  voidBadge: { fontSize: 12, fontWeight: '700', color: '#b91c1c', backgroundColor: '#fee2e2', paddingHorizontal: 8, paddingVertical: 1, borderRadius: 999 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: '#111827', marginTop: 2 },
  cardSub: { fontSize: 13, color: '#6b7280', marginTop: 2 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 16 },
  sheet: { backgroundColor: '#ffffff', borderRadius: 18, padding: 16, maxWidth: 520, width: '100%', alignSelf: 'center', maxHeight: '92%' },
  doc: { position: 'relative', paddingBottom: 6 },
  stamp: {
    position: 'absolute', top: 40, right: 6, zIndex: 2, fontSize: 22, fontWeight: '800', color: '#dc2626',
    borderWidth: 3, borderColor: '#dc2626', paddingHorizontal: 10, borderRadius: 8, transform: [{ rotate: '-12deg' }], opacity: 0.85,
  },
  docGroup: { fontSize: 13, color: '#6b7280', textAlign: 'center' },
  docTitle: { fontSize: 18, fontWeight: '800', color: '#111827', textAlign: 'center', marginTop: 2 },
  docMeta: { marginTop: 10, marginBottom: 8, gap: 2 },
  docLine: { fontSize: 14, color: '#374151' },
  bold: { fontWeight: '800', color: '#111827' },
  tHead: { flexDirection: 'row', borderBottomWidth: 1.5, borderColor: '#111827', paddingVertical: 6 },
  tRow: { flexDirection: 'row', borderBottomWidth: 1, borderColor: '#e5e7eb', paddingVertical: 7 },
  tCell: { fontSize: 14, color: '#111827' },
  right: { textAlign: 'right' },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10 },
  totalLabel: { fontSize: 15, fontWeight: '800', color: '#111827' },
  totalValue: { fontSize: 17, fontWeight: '800', color: '#111827' },
  signs: { borderTopWidth: 1, borderColor: '#e5e7eb', paddingTop: 8, gap: 3 },
  signLine: { fontSize: 13.5, color: '#374151' },
  docFoot: { fontSize: 12.5, color: '#6b7280', marginTop: 10, textAlign: 'center' },
  bigImg: { width: '100%', height: 420, borderRadius: 10, backgroundColor: '#f3f4f6', marginTop: 6 },
  closeBtn: { marginTop: 12, borderRadius: 999, paddingVertical: 12, alignItems: 'center' },
  closeText: { color: '#ffffff', fontWeight: '800', fontSize: 15 },
});
