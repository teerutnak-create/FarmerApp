import React, { useMemo, useState } from 'react';
import { Alert, Image, Modal, Platform, StyleSheet } from 'react-native';
import { ScrollView, View } from '../components/ui/Primitives';
import { TouchableOpacity } from '../components/ui/Touch';
import { RiceStage } from '../components/ui/FarmArt';
import { Text, TextInput } from '../components/ui/Typography';
import { notify } from '../utils/notify';
import { describeActivities, describeInput, inputSourceLabel, logInputs, logReceiptNos } from '../lib/logDetails';

const FILTERS = [
  { key: 'all', label: 'ทั้งหมด' },
  { key: 'daily', label: 'กิจกรรม' },
  { key: 'risk', label: 'ความเสี่ยง' },
  { key: 'sensor', label: 'ความชื้น' },
  { key: 'photo', label: 'รูปแปลง' },
  { key: 'plot', label: 'ข้อมูลแปลง' },
  { key: 'yield', label: 'ผลผลิต' },
  { key: 'annual', label: 'แผนปลูก' },
];

const MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];

const META = {
  daily: { icon: '📝', label: 'กิจกรรมประจำวัน' },
  risk: { icon: '⚠️', label: 'ความเสี่ยงและสิ่งแวดล้อม' },
  sensor: { icon: '💧', label: 'วัดความชื้น' },
  photo: { icon: '📷', label: 'ถ่ายรูปแปลง' },
  plot: { icon: '🗺️', label: 'ข้อมูลแปลง' },
  yield: { icon: '📦', label: 'ผลผลิต' },
  annual: { icon: '🗓️', label: 'แผนการปลูกพืช' },
  other: { icon: '📄', label: 'รายการบันทึก' },
};

export function getLogKind(log) {
  if (!log) return 'other';
  if (log.type === 'ความเสี่ยงและสิ่งแวดล้อม' || log.category === 'RISK') return 'risk';
  if (log.type === 'วัดความชื้น' || (log.category === 'SENSOR' && log.moisture !== undefined)) return 'sensor';
  if (log.type === 'ถ่ายรูปแปลง') return 'photo';
  if (log.type === 'ข้อมูลแปลง') return 'plot';
  if (log.type === 'ผลผลิต' || log.type === 'บันทึกผลผลิต') return 'yield';
  if (log.type === 'วางแผนการปลูกพืช') return 'annual';
  if (log.type === 'บันทึกกิจกรรมประจำวัน' || log.type === 'เจ้าหน้าที่ลงบันทึกแทน' || log.category === 'ACTIVITY') return 'daily';
  return 'other';
}

const formatDateTime = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString('th-TH', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' });
};

const getSummary = (log, kind) => {
  if (log.summary) return log.summary;
  if (kind === 'risk') return `ความเสี่ยง (${log.level || '-'}): ${log.riskType || '-'} · ${log.plot || '-'}`;
  if (kind === 'sensor') return `ความชื้นดิน ${log.moisture ?? '-'}%`;
  if (kind === 'annual') return `${log.month || '-'} · ${log.crop || '-'}`;
  if (kind === 'daily') return [log.plot, log.activity, log.date].filter(Boolean).join(' · ') || 'บันทึกกิจกรรมประจำวัน';
  return log.type || 'รายการบันทึก';
};

const confirmDelete = (title, message, onConfirm) => {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'ยกเลิก', style: 'cancel' },
    { text: 'ลบรายการ', style: 'destructive', onPress: onConfirm },
  ]);
};

// รูปแนบทุกหมวดของบันทึกประจำวัน · ข้อมูลเก่าเก็บใน log.photos
const dailyPhotos = (log) => {
  const list = [log.input?.photoUris, log.selfMade?.photoUris, log.water?.photoUris, log.workerPhotoUris, log.additionalActivityPhotoUris, log.moisturePhotoUris].flatMap((uris) => uris || []);
  return list.length ? list : (log.photos || []).map((photo) => photo.uri);
};

const DetailRow = ({ label, value }) => {
  if (value === undefined || value === null || value === '') return null;
  return (
    <View style={s.detailRow}>
      <Text style={s.detailLabel}>{label}</Text>
      <Text style={s.detailValue}>{String(value)}</Text>
    </View>
  );
};

const PhotoRow = ({ label, uris, onOpen }) => {
  const list = uris.filter(Boolean);
  if (!list.length) return null;
  return (
    <View>
      <DetailRow label={label} value={`${list.length} รูป (แตะเพื่อขยาย)`} />
      <View style={s.thumbs}>
        {list.map((uri, i) => (
          <TouchableOpacity key={i} onPress={() => onOpen(uri)} accessibilityLabel={`ขยาย${label} ${i + 1}`}>
            <Image source={{ uri }} style={s.thumb} />
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

export default function FarmerHistoryScreen({ logs = [], onEdit, onUpdate, onDelete }) {
  const [filter, setFilter] = useState('all');
  const [expandedId, setExpandedId] = useState(null);
  const [editingMoistureLog, setEditingMoistureLog] = useState(null);
  const [moistureDraft, setMoistureDraft] = useState('');
  const [editingPlanLog, setEditingPlanLog] = useState(null);
  const [planMonth, setPlanMonth] = useState(MONTHS[0]);
  const [planCrop, setPlanCrop] = useState('');

  const items = useMemo(() => {
    const sorted = [...logs].sort((a, b) => (Date.parse(b.time || 0) || 0) - (Date.parse(a.time || 0) || 0));
    if (filter === 'all') return sorted;
    return sorted.filter((log) => getLogKind(log) === filter);
  }, [logs, filter]);

  const handlePressEdit = (log, kind) => {
    if (kind === 'sensor') {
      setMoistureDraft(log.moisture !== undefined ? String(log.moisture) : '');
      setEditingMoistureLog(log);
      return;
    }
    if (kind === 'annual') {
      setPlanMonth(MONTHS.includes(log.month) ? log.month : MONTHS[0]);
      setPlanCrop(log.crop || '');
      setEditingPlanLog(log);
      return;
    }
    if (onEdit) onEdit(log, kind);
  };

  const handleSaveMoisture = () => {
    const value = parseFloat(moistureDraft);
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      notify('ค่าความชื้นไม่ถูกต้อง', 'กรุณากรอกตัวเลขระหว่าง 0 ถึง 100');
      return;
    }
    if (onUpdate && editingMoistureLog) onUpdate(editingMoistureLog.id, { moisture: value, category: 'SENSOR' });
    setEditingMoistureLog(null);
    notify('แก้ไขสำเร็จ! ✅', `อัปเดตความชื้นเป็น ${value}% เรียบร้อยแล้ว`);
  };

  const handleSavePlan = () => {
    const trimmed = planCrop.trim();
    if (!trimmed) {
      notify('ข้อมูลไม่ครบถ้วน', 'กรุณาระบุชื่อพืชที่จะปลูก');
      return;
    }
    if (onUpdate && editingPlanLog) onUpdate(editingPlanLog.id, { month: planMonth, crop: trimmed });
    setEditingPlanLog(null);
    notify('แก้ไขสำเร็จ! ✅', `อัปเดตแผนปลูกเป็น "${trimmed}" เดือน ${planMonth} แล้ว`);
  };

  const [zoomUri, setZoomUri] = useState(null);

  const renderDetails = (log, kind) => {
    if (kind === 'daily') {
      return (
        <>
          <DetailRow label="วันที่ทำกิจกรรม" value={log.date} />
          <DetailRow label="แปลงนา" value={log.plot} />
          <DetailRow label="กิจกรรมหลัก" value={log.activity} />
          <DetailRow label="รายละเอียด" value={describeActivities(log)} />
          <DetailRow label="ปุ๋ย/ปัจจัยที่ใช้" value={logInputs(log).length ? logInputs(log).map(describeInput).join('\n') : (log.input?.notDone ? 'ไม่ได้ทำ' : '')} />
          <DetailRow label="แหล่งที่มา/ผู้ขาย" value={!Array.isArray(log.inputs) && !log.input?.notDone ? inputSourceLabel(log.input?.source) : ''} />
          <DetailRow label="เลขที่ใบเสร็จ" value={logReceiptNos(log).join(', ')} />
          <PhotoRow label="รูปใบเสร็จ" onOpen={setZoomUri} uris={(log.inputs?.length ? log.inputs : [log.input]).flatMap((inp) => (inp?.notDone ? [] : inp?.receiptPhotos || []))} />
          <DetailRow label="การคลุกยาเมล็ดพันธุ์" value={log.input?.seedTreatment} />
          <DetailRow label="สถานะ GMO" value={log.input?.gmoStatus} />
          <DetailRow label="น้ำหมัก/สารทำเอง" value={log.selfMade?.notDone ? 'ไม่ได้ทำ' : log.selfMade?.formula} />
          <DetailRow label="วัตถุดิบ/สัดส่วน" value={!log.selfMade?.notDone ? log.selfMade?.ratio : ''} />
          <DetailRow label="ใบเบิกวัตถุดิบ" value={!log.selfMade?.notDone ? log.selfMade?.receiptNo : ''} />
          <PhotoRow label="ใบเสร็จวัตถุดิบ" onOpen={setZoomUri} uris={log.selfMade?.notDone ? [] : log.selfMade?.receiptPhotos || []} />
          <DetailRow label="การจัดการน้ำ" value={log.water?.notDone ? 'ไม่ได้ทำ' : [log.water?.source, log.water?.level].filter(Boolean).join(' · ')} />
          <DetailRow label="ผู้ปฏิบัติงาน" value={log.workerNotDone ? 'ไม่ได้ทำ' : log.worker} />
          <DetailRow label="เครื่องจักร" value={!log.workerNotDone ? log.machinery : ''} />
          <DetailRow label="ล้างก่อนใช้" value={!log.workerNotDone && log.cleanedBeforeUse ? 'ใช่' : ''} />
          <PhotoRow label="รูปแนบประจำวัน" onOpen={setZoomUri} uris={dailyPhotos(log)} />
          <DetailRow label="กิจกรรมเพิ่มเติม" value={log.additionalActivity} />
          <DetailRow label="ความชื้นที่ระบุ" value={log.moisture !== undefined ? `${log.moisture}%` : ''} />
        </>
      );
    }
    if (kind === 'risk') {
      return (
        <>
          <DetailRow label="แปลงนา" value={log.plot} />
          <DetailRow label="ประเภทความเสี่ยง" value={log.riskType} />
          <DetailRow label="ระดับความเสี่ยง" value={log.level} />
          <DetailRow label="แนวทางจัดการ" value={log.actionPlan} />
          {log.photoUri ? <TouchableOpacity onPress={() => setZoomUri(log.photoUri)} accessibilityLabel="ขยายรูป"><Image source={{ uri: log.photoUri }} style={s.preview} /></TouchableOpacity> : null}
        </>
      );
    }
    if (kind === 'sensor') return <DetailRow label="ค่าความชื้นที่วัดได้" value={log.moisture !== undefined ? `${log.moisture}%` : '-'} />;
    if (kind === 'photo') {
      return (
        <>
          <DetailRow label="แปลงนา" value={log.plot} />
          <DetailRow label="ข้อความเสียง/เพิ่มเติม" value={log.voiceText} />
          <DetailRow label="พิกัด GPS" value={Number.isFinite(log.lat) && Number.isFinite(log.lng) ? `${log.lat.toFixed(5)}, ${log.lng.toFixed(5)}` : 'ไม่มีพิกัด'} />
          {log.photoUri ? <TouchableOpacity onPress={() => setZoomUri(log.photoUri)} accessibilityLabel="ขยายรูป"><Image source={{ uri: log.photoUri }} style={s.preview} /></TouchableOpacity> : null}
        </>
      );
    }
    if (kind === 'plot') {
      return (
        <>
          <DetailRow label="แปลงนา" value={log.plot} />
          <DetailRow label="ขนาดพื้นที่" value={log.rai !== undefined ? `${log.rai} ไร่` : ''} />
          <DetailRow label="ชนิดดิน" value={log.soil} />
          <DetailRow label="ประวัติสารเคมี" value={log.chem} />
        </>
      );
    }
    if (kind === 'yield') {
      return (
        <>
          <DetailRow label="เลขล็อต" value={log.lot} />
          <DetailRow label="แปลงนา" value={log.plot} />
          <DetailRow label="ชนิดพืช" value={log.crop} />
          <DetailRow label="แหล่งเมล็ดพันธุ์" value={log.seedSource} />
          <DetailRow label="ผลผลิตต่อไร่" value={log.kgPerRai !== undefined ? `${log.kgPerRai} กก./ไร่` : ''} />
          <DetailRow label="น้ำหนักที่ขาย" value={log.sale?.soldKg ? `${log.sale.soldKg} กก.` : ''} />
          <DetailRow label="ราคาที่ขาย" value={log.sale?.price ? `${log.sale.price} บาท` : ''} />
          <DetailRow label="ผู้รับซื้อ" value={log.sale?.buyer} />
          <DetailRow label="เลขใบเสร็จขาย" value={log.sale?.receiptNo} />
        </>
      );
    }
    if (kind === 'annual') {
      return (
        <>
          <DetailRow label="เดือนที่จะปลูก" value={log.month} />
          <DetailRow label="พืชที่วางแผน" value={log.crop} />
        </>
      );
    }
    return <DetailRow label="รายละเอียด" value={log.summary || log.type} />;
  };

  return (
    <View style={s.container}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.filterBar} contentContainerStyle={s.filterContent}>
        {FILTERS.map((item) => {
          const active = filter === item.key;
          return (
            <TouchableOpacity key={item.key} style={[s.chip, active && s.chipActive]} onPress={() => setFilter(item.key)}>
              <Text style={[s.chipText, active && s.chipTextActive]}>{item.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <ScrollView contentContainerStyle={s.list} showsVerticalScrollIndicator={false}>
        {items.length === 0 ? (
          <View style={s.emptyCard}>
            <RiceStage stage={2} size={96} faded />
            <Text style={s.emptyTitle}>ยังไม่มีรายการบันทึกในหมวดนี้</Text>
            <Text style={s.emptySub}>เมื่อบันทึกข้อมูลจากหน้าหลัก รายการจะแสดงที่นี่</Text>
          </View>
        ) : (
          items.map((log) => {
            const kind = getLogKind(log);
            const meta = META[kind] || META.other;
            const expanded = expandedId === log.id;
            const canEdit = kind !== 'other' && Boolean(onEdit || onUpdate);

            return (
              <View key={log.id} style={s.card}>
                <TouchableOpacity style={s.cardHead} onPress={() => setExpandedId(expanded ? null : log.id)} activeOpacity={0.75}>
                  <View style={s.iconBox}><Text style={s.icon}>{meta.icon}</Text></View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={s.titleRow}>
                      <Text style={s.typeText} numberOfLines={1}>{meta.label}</Text>
                      {log.updatedAt ? <Text style={s.editedBadge}>แก้ไขแล้ว</Text> : null}
                      {log.syncStatus === 'pending' ? <Text style={s.pendingBadge}>รอซิงก์</Text> : null}
                    </View>
                    <Text style={s.summaryText} numberOfLines={expanded ? 4 : 1}>{getSummary(log, kind)}</Text>
                    <Text style={s.timeText}>{formatDateTime(log.time)}</Text>
                  </View>
                  <Text style={s.chevron}>{expanded ? '▲' : '▼'}</Text>
                </TouchableOpacity>

                {expanded && (
                  <View style={s.detailBox}>
                    {renderDetails(log, kind)}
                    {log.updatedAt ? <DetailRow label="แก้ไขล่าสุด" value={formatDateTime(log.updatedAt)} /> : null}
                    <View style={s.actions}>
                      {canEdit && (
                        <TouchableOpacity style={s.editBtn} onPress={() => handlePressEdit(log, kind)}>
                          <Text style={s.editBtnText}>✏️ แก้ไข</Text>
                        </TouchableOpacity>
                      )}
                      {onDelete && (
                        <TouchableOpacity
                          style={s.deleteBtn}
                          onPress={() => confirmDelete('ยืนยันลบรายการ', `ต้องการลบ "${meta.label}" (${formatDateTime(log.time)}) ใช่หรือไม่?`, () => { setExpandedId(null); onDelete(log.id); })}
                        >
                          <Text style={s.deleteBtnText}>🗑️ ลบ</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                )}
              </View>
            );
          })
        )}
      </ScrollView>

      <Modal visible={Boolean(zoomUri)} animationType="fade" transparent onRequestClose={() => setZoomUri(null)}>
        <TouchableOpacity style={s.zoomOverlay} onPress={() => setZoomUri(null)} activeOpacity={1} accessibilityLabel="ปิดรูป">
          {zoomUri ? <Image source={{ uri: zoomUri }} style={s.zoomImg} resizeMode="contain" /> : null}
          <Text style={s.zoomClose}>✕ แตะเพื่อปิด</Text>
        </TouchableOpacity>
      </Modal>

      <Modal visible={Boolean(editingMoistureLog)} animationType="fade" transparent onRequestClose={() => setEditingMoistureLog(null)}>
        <View style={s.modalOverlay}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>💧 แก้ไขค่าความชื้น (%)</Text>
            <TextInput style={s.input} value={moistureDraft} onChangeText={setMoistureDraft} keyboardType="numeric" placeholder="0 - 100" />
            <View style={s.modalActions}>
              <TouchableOpacity style={s.cancelBtn} onPress={() => setEditingMoistureLog(null)}><Text style={s.cancelBtnText}>ยกเลิก</Text></TouchableOpacity>
              <TouchableOpacity style={s.saveBtn} onPress={handleSaveMoisture}><Text style={s.saveBtnText}>บันทึกการแก้ไข</Text></TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={Boolean(editingPlanLog)} animationType="fade" transparent onRequestClose={() => setEditingPlanLog(null)}>
        <View style={s.modalOverlay}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>🗓️ แก้ไขแผนการปลูกพืช</Text>
            <TextInput style={s.input} value={planCrop} onChangeText={setPlanCrop} placeholder="เช่น ข้าวหอมมะลิ 105" />
            <View style={s.modalActions}>
              <TouchableOpacity style={s.cancelBtn} onPress={() => setEditingPlanLog(null)}><Text style={s.cancelBtnText}>ยกเลิก</Text></TouchableOpacity>
              <TouchableOpacity style={s.saveBtn} onPress={handleSavePlan}><Text style={s.saveBtnText}>บันทึกการแก้ไข</Text></TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  thumb: { width: 72, height: 72, borderRadius: 10, backgroundColor: '#f3f4f6' },
  zoomOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  zoomImg: { width: '100%', height: '85%' },
  zoomClose: { color: '#ffffff', fontSize: 16, marginTop: 12 },
  container: { flex: 1, backgroundColor: '#f5f8f4' },
  filterBar: { flexGrow: 0, backgroundColor: '#f5f8f4' },
  filterContent: { paddingHorizontal: 16, paddingVertical: 10, gap: 8 },
  chip: { paddingVertical: 7, paddingHorizontal: 14, borderRadius: 999, backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#cfe6d4' },
  chipActive: { backgroundColor: '#1f8a4c', borderColor: '#1f8a4c' },
  chipText: { fontSize: 13, fontWeight: '600', color: '#15693a' },
  chipTextActive: { color: '#ffffff', fontWeight: '700' },
  list: { paddingHorizontal: 16, paddingBottom: 32, gap: 10 },
  emptyCard: { backgroundColor: '#ffffff', borderRadius: 20, padding: 28, alignItems: 'center', borderWidth: 1, borderColor: '#dcebdf', marginTop: 12 },
  emptyIcon: { fontSize: 34, marginBottom: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: '#1d2a22' },
  emptySub: { fontSize: 13, color: '#5f6f66', marginTop: 4, textAlign: 'center' },
  card: { backgroundColor: '#ffffff', borderRadius: 18, borderWidth: 1, borderColor: '#dcebdf', overflow: 'hidden' },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 },
  iconBox: { width: 42, height: 42, borderRadius: 14, backgroundColor: '#e8f5e9', alignItems: 'center', justifyContent: 'center' },
  icon: { fontSize: 20 },
  titleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  typeText: { fontSize: 15, fontWeight: '700', color: '#1d2a22' },
  editedBadge: { fontSize: 10.5, fontWeight: '700', color: '#15693a', backgroundColor: '#dcfce7', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999 },
  pendingBadge: { fontSize: 10.5, fontWeight: '700', color: '#92400e', backgroundColor: '#fef3c7', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999 },
  summaryText: { fontSize: 13, color: '#475569', marginTop: 2 },
  timeText: { fontSize: 11.5, color: '#6b7280', marginTop: 2 },
  chevron: { fontSize: 12, color: '#6b7280' },
  detailBox: { borderTopWidth: 1, borderTopColor: '#e5efe7', backgroundColor: '#f9fcf9', padding: 14, gap: 6 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 3, borderBottomWidth: 1, borderBottomColor: '#edf3ee' },
  detailLabel: { fontSize: 12.5, color: '#5f6f66', flexShrink: 0 },
  detailValue: { fontSize: 12.5, color: '#1d2a22', fontWeight: '600', textAlign: 'right', flexShrink: 1 },
  preview: { width: '100%', height: 180, borderRadius: 12, marginTop: 6, resizeMode: 'cover' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 10 },
  editBtn: { flex: 1, backgroundColor: '#1f8a4c', borderRadius: 999, paddingVertical: 10, alignItems: 'center' },
  editBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 13.5 },
  deleteBtn: { flex: 1, backgroundColor: '#fee2e2', borderRadius: 999, paddingVertical: 10, alignItems: 'center' },
  deleteBtnText: { color: '#b91c1c', fontWeight: '700', fontSize: 13.5 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 400, backgroundColor: '#ffffff', borderRadius: 24, padding: 20 },
  modalTitle: { fontSize: 17, fontWeight: '700', color: '#1d2a22', marginBottom: 12 },
  input: { borderWidth: 1, borderColor: '#cfe6d4', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, fontSize: 15, color: '#1d2a22', backgroundColor: '#f5f8f4', marginBottom: 14 },
  modalActions: { flexDirection: 'row', gap: 10 },
  cancelBtn: { flex: 1, backgroundColor: '#e5e7eb', borderRadius: 999, paddingVertical: 11, alignItems: 'center' },
  cancelBtnText: { color: '#374151', fontWeight: '700', fontSize: 14 },
  saveBtn: { flex: 1, backgroundColor: '#1f8a4c', borderRadius: 999, paddingVertical: 11, alignItems: 'center' },
  saveBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
});