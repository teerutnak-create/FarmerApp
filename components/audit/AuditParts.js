// ส่วนประกอบของหน้าตรวจภายใน (ICS) ฝั่งเจ้าหน้าที่
// - EvidenceSlot: ช่องแนบรูปหลักฐาน (ใบเสร็จ ใบเบิก รูปแปลง) ใต้ข้อตรวจ
// - RiskAssessment: หมวด ค. ประเมินความเสี่ยงและสิ่งแวดล้อม
import { Image, StyleSheet } from 'react-native';
import { View } from '../ui/Primitives';
import { TouchableOpacity } from '../ui/Touch';
import { Text, TextInput } from '../ui/Typography';
import { RISK_ASSESSMENT, RISK_EVIDENCE, RISK_LEVEL_OPTIONS } from '../../data/icsRules';

const MAX_PHOTOS = 3;

export function EvidenceSlot({ spec, photos = [], missing = false, onAdd, onRemove, disabled = false }) {
  if (!spec) return null;
  return (
    <View style={[a.evidenceBox, missing && a.evidenceBoxMissing]}>
      <Text style={[a.evidenceLabel, missing && a.evidenceLabelMissing]}>
        📎 {spec.label}
        {spec.required ? ' · ต้องแนบ' : ' · ถ้ามี'}
      </Text>
      <View style={a.photoRow}>
        {photos.map((photo, index) => (
          <View key={`${photo.uri}-${index}`} style={a.thumbWrap}>
            <Image source={{ uri: photo.uri }} style={a.thumb} />
            <TouchableOpacity
              style={a.thumbRemove}
              onPress={() => onRemove?.(index)}
              accessibilityLabel="ลบรูปหลักฐาน"
            >
              <Text style={a.thumbRemoveText}>×</Text>
            </TouchableOpacity>
          </View>
        ))}
        {photos.length < MAX_PHOTOS && !disabled && (
          <TouchableOpacity style={a.addBtn} onPress={onAdd} accessibilityLabel={`แนบรูป ${spec.label}`}>
            <Text style={a.addBtnText}>＋ แนบรูป</Text>
          </TouchableOpacity>
        )}
      </View>
      {missing && <Text style={a.missingText}>ยังไม่ได้แนบหลักฐาน · ต้องแนบก่อนออกเลขล็อต</Text>}
    </View>
  );
}

// value: { [riskId]: { found: true|false, level, plan } } · ยังไม่มีคีย์ = ยังไม่ได้ประเมิน
export function RiskAssessment({ value = {}, onChange, evidenceFor, onAddPhoto, onRemovePhoto, farmerReports = [] }) {
  const set = (id, patch) => onChange?.(id, { ...(value[id] || {}), ...patch });
  return (
    <View>
      {farmerReports.length > 0 && (
        <View style={a.reportBox}>
          <Text style={a.reportTitle}>รายงานความเสี่ยงที่เกษตรกรเคยบันทึกไว้</Text>
          {farmerReports.slice(0, 3).map((log) => (
            <Text key={log.id} style={a.reportLine}>
              • {log.date || ''} {log.riskType || '-'} ({log.level || '-'}) · {log.plot || '-'}
            </Text>
          ))}
        </View>
      )}
      {RISK_ASSESSMENT.map((item) => {
        const entry = value[item.id];
        const photos = evidenceFor(`risk-${item.id}`);
        const needsPlan = entry?.found && entry.level !== 'สูง';
        return (
          <View key={item.id} style={a.riskRow}>
            <Text style={a.riskTitle}>{item.title}</Text>
            <View style={a.chipRow}>
              <TouchableOpacity
                style={[a.chip, entry?.found === false && a.chipOk]}
                onPress={() => set(item.id, { found: false })}
              >
                <Text style={[a.chipText, entry?.found === false && a.chipOkText]}>✓ ไม่พบ</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[a.chip, entry?.found && a.chipWarn]}
                onPress={() => set(item.id, { found: true, level: entry?.level || 'ต่ำ' })}
              >
                <Text style={[a.chipText, entry?.found && a.chipWarnText]}>⚠️ พบความเสี่ยง</Text>
              </TouchableOpacity>
              {!entry && <Text style={a.pendingText}>ยังไม่ประเมิน</Text>}
            </View>
            {entry?.found && (
              <View style={a.foundBox}>
                <Text style={a.smallLabel}>ระดับความเสี่ยง</Text>
                <View style={a.chipRow}>
                  {RISK_LEVEL_OPTIONS.map((level) => (
                    <TouchableOpacity
                      key={level}
                      style={[a.chip, entry.level === level && (level === 'สูง' ? a.chipDanger : a.chipWarn)]}
                      onPress={() => set(item.id, { level })}
                    >
                      <Text style={[a.chipText, entry.level === level && (level === 'สูง' ? a.chipDangerText : a.chipWarnText)]}>
                        {level}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                {entry.level === 'สูง' && (
                  <Text style={a.missingText}>ความเสี่ยงสูง · ออกเลขล็อตไม่ได้จนกว่าจะแก้ไขและลงตรวจซ้ำ</Text>
                )}
                <Text style={a.smallLabel}>แนวทางจัดการ / ป้องกัน</Text>
                <TextInput
                  style={a.input}
                  value={entry.plan || ''}
                  onChangeText={(text) => set(item.id, { plan: text })}
                  placeholder="เช่น ทำแนวกันชนเพิ่ม 2 เมตร ปลูกหญ้าแฝก"
                  placeholderTextColor="#94a3b8"
                  multiline
                />
                {needsPlan && !String(entry.plan || '').trim() && (
                  <Text style={a.missingText}>กรอกแนวทางจัดการก่อนออกเลขล็อต</Text>
                )}
                <EvidenceSlot
                  spec={RISK_EVIDENCE}
                  photos={photos}
                  missing={photos.length === 0}
                  onAdd={() => onAddPhoto?.(`risk-${item.id}`)}
                  onRemove={(index) => onRemovePhoto?.(`risk-${item.id}`, index)}
                />
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

// สรุปผลหมวด ค. สำหรับปุ่มออกเลขล็อต · คืนข้อความปัญหาแรกที่พบ หรือ '' ถ้าผ่าน
export const riskProblem = (value = {}, evidenceFor) => {
  const assessed = RISK_ASSESSMENT.filter((item) => value[item.id]).length;
  if (assessed < RISK_ASSESSMENT.length) {
    return `ประเมินความเสี่ยงแล้ว ${assessed}/${RISK_ASSESSMENT.length} ข้อ ต้องประเมินให้ครบก่อน`;
  }
  const high = RISK_ASSESSMENT.find((item) => value[item.id]?.found && value[item.id].level === 'สูง');
  if (high) return `พบความเสี่ยงสูง: ${high.title} · ต้องแก้ไขและลงตรวจซ้ำก่อน`;
  const noPlan = RISK_ASSESSMENT.find((item) => value[item.id]?.found && !String(value[item.id].plan || '').trim());
  if (noPlan) return `ยังไม่ได้กรอกแนวทางจัดการ: ${noPlan.title}`;
  const noPhoto = RISK_ASSESSMENT.find((item) => value[item.id]?.found && evidenceFor(`risk-${item.id}`).length === 0);
  if (noPhoto) return `ยังไม่ได้แนบรูปจุดที่พบความเสี่ยง: ${noPhoto.title}`;
  return '';
};

export const riskSummary = (value = {}) => {
  const assessed = RISK_ASSESSMENT.filter((item) => value[item.id]).length;
  const found = RISK_ASSESSMENT.filter((item) => value[item.id]?.found).length;
  return { assessed, found, total: RISK_ASSESSMENT.length };
};

const a = StyleSheet.create({
  evidenceBox: {
    marginTop: 8,
    padding: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#94a3b8',
    backgroundColor: '#ffffff',
  },
  evidenceBoxMissing: { borderColor: '#f97316', backgroundColor: '#fff7ed' },
  evidenceLabel: { fontSize: 11, color: '#334155', fontWeight: '700' },
  evidenceLabelMissing: { color: '#9a3412' },
  photoRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 6 },
  thumbWrap: { width: 64, height: 64 },
  thumb: { width: 64, height: 64, borderTopLeftRadius: 12, borderTopRightRadius: 12, borderBottomRightRadius: 12, borderBottomLeftRadius: 12, backgroundColor: '#e2e8f0' },
  thumbRemove: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#0f3147',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbRemoveText: { color: '#ffffff', fontSize: 14, fontWeight: '800', lineHeight: 16 },
  addBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#dbeff8',
  },
  addBtnText: { fontSize: 12, fontWeight: '800', color: '#0f3147' },
  missingText: { fontSize: 11, color: '#c2410c', marginTop: 4, fontWeight: '600' },
  reportBox: { backgroundColor: '#f1f5f9', borderRadius: 12, padding: 10, marginBottom: 8 },
  reportTitle: { fontSize: 11, fontWeight: '800', color: '#334155', marginBottom: 2 },
  reportLine: { fontSize: 11, color: '#475569', marginTop: 2 },
  riskRow: {
    backgroundColor: '#f8fafc',
    borderRadius: 16,
    padding: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  riskTitle: { fontSize: 12, color: '#1e293b', fontWeight: '600' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 6 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  chipText: { fontSize: 12, color: '#475569', fontWeight: '700' },
  chipOk: { backgroundColor: '#dcfce7', borderColor: '#16a34a' },
  chipOkText: { color: '#166534' },
  chipWarn: { backgroundColor: '#ffedd5', borderColor: '#f97316' },
  chipWarnText: { color: '#9a3412' },
  chipDanger: { backgroundColor: '#fee2e2', borderColor: '#dc2626' },
  chipDangerText: { color: '#991b1b' },
  pendingText: { fontSize: 11, color: '#94a3b8' },
  foundBox: { marginTop: 8 },
  smallLabel: { fontSize: 11, color: '#475569', fontWeight: '700', marginTop: 6 },
  input: {
    marginTop: 4,
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#ffffff',
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 12,
    color: '#1e293b',
  },
});
