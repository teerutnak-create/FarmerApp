// หน้าจอขั้นตอนรับสมาชิกใหม่ 5 ขั้น: ฟอร์มใบสมัคร + การ์ดติดตามใบสมัคร
// งานที่ทำในแอป: ยื่นใบสมัคร, ลงตรวจแปลง/ประเมินความเสี่ยง
// งานนอกแอป (ประชุม ลงนาม รับเงิน เซ็นสัญญา อบรม): มาติ๊กว่าทำแล้ว + วันที่ + รูปหลักฐาน
import { useState } from 'react';
import { Image, StyleSheet } from 'react-native';
import { View } from '../ui/Primitives';
import { TouchableOpacity } from '../ui/Touch';
import { Text, TextInput } from '../ui/Typography';
import { MEMBERSHIP_STEPS, RISK_CHECKS, RULES_NUMBERS } from '../../data/icsRules';
import {
  applicationTimers,
  cancelApplication,
  checkEligibility,
  confirmDocuments,
  recordApprovalPart,
  recordContract,
  recordFieldVisit,
  recordTraining,
  rejectApplication,
  submitApplication,
} from '../../services/farmerNetworkService';
import { currentGps, pickPhoto } from '../../lib/pickPhoto';

const CROP_OPTIONS = ['ข้าวหอมมะลิ 105', 'ถั่วเหลือง'];
const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
export const formatThaiDay = (iso) => {
  const [y, m, d] = String(iso || '').slice(0, 10).split('-').map(Number);
  return y && m && d ? `${d} ${TH_MONTHS[m - 1]} ${y + 543}` : '-';
};

function Chip({ label, active, onPress }) {
  return (
    <TouchableOpacity style={[m.chip, active && m.chipActive]} onPress={onPress}>
      <Text style={[m.chipText, active && m.chipTextActive]}>{active ? '✓ ' : ''}{label}</Text>
    </TouchableOpacity>
  );
}

function PhotoSlot({ label, photo, onPick, required }) {
  return (
    <View style={m.photoSlot}>
      {photo?.uri ? <Image source={{ uri: photo.uri }} style={m.thumb} /> : <View style={[m.thumb, m.thumbEmpty]}><Text style={m.thumbIcon}>📷</Text></View>}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={m.photoLabel}>{label}{required ? ' *' : ''}</Text>
        <TouchableOpacity style={m.smallBtn} onPress={onPick}>
          <Text style={m.smallBtnText}>{photo?.uri ? 'เปลี่ยนรูป' : 'แนบรูป'}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// แถบ 5 ขั้น แบบติดตามพัสดุ
export function StepTracker({ app }) {
  const current = app.current === 'member' ? 6 : app.current;
  return (
    <View style={m.tracker}>
      {MEMBERSHIP_STEPS.map((step) => {
        const done = typeof current === 'number' && step.step < current;
        const active = step.step === current;
        const rejected = app.current === 'rejected';
        return (
          <View key={step.key} style={m.trackItem}>
            <View style={[m.dot, done && m.dotDone, active && m.dotActive, rejected && m.dotRejected]}>
              <Text style={[m.dotText, (done || active) && m.dotTextOn]}>{done ? '✓' : step.step}</Text>
            </View>
            <Text style={[m.trackLabel, active && m.trackLabelActive]} numberOfLines={3}>{step.title}</Text>
          </View>
        );
      })}
    </View>
  );
}

// ---------- ฟอร์มใบสมัคร ----------
export function ApplicationForm({ state, user, prefill, onDone, onCancel, run }) {
  const [form, setForm] = useState(() => ({
    name: prefill?.name || '',
    phone: '',
    dob: '',
    village: prefill?.village || '',
    subdistrict: prefill?.place?.subdistrict || '',
    district: prefill?.place?.district || '',
    province: prefill?.place?.province || '',
    rai: prefill?.rai ? String(prefill.rai) : '',
    crops: prefill?.crops || [],
    labor: 'family',
    landType: 'deed',
    otherGroup: false,
    consent: false,
    docs: {},
  }));
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const toggleCrop = (crop) => set('crops', form.crops.includes(crop) ? form.crops.filter((c) => c !== crop) : [...form.crops, crop]);
  const attach = async (key) => {
    try {
      const photo = await pickPhoto();
      if (photo) set('docs', { ...form.docs, [key]: photo });
    } catch (error) {
      run(() => Promise.reject(error));
    }
  };
  const check = checkEligibility(form);
  const filledForOther = Boolean(prefill) || user?.role === 'officer';

  const field = (key, label, props = {}) => (
    <View style={m.field}>
      <Text style={m.fieldLabel}>{label}</Text>
      <TextInput style={m.input} value={form[key]} onChangeText={(text) => set(key, text)} placeholderTextColor="#90a4ae" {...props} />
    </View>
  );

  return (
    <View style={m.card}>
      <Text style={m.title}>📝 ใบสมัครเข้ากลุ่ม (ขั้นที่ 1)</Text>
      <Text style={m.note}>
        {filledForOther ? `กรอกแทนผู้สมัคร โดย ${user?.name || '-'} · ` : ''}รับสมัครได้ทุกพื้นที่ · หลังยื่น ทีมเอกสารจะตรวจเอกสาร แล้วผู้จัดการ ICS ลงตรวจแปลงก่อนเข้าที่ประชุมกรรมการ
      </Text>
      {field('name', 'ชื่อ-นามสกุลผู้สมัคร *', { placeholder: 'เช่น นางมาลี ศรีสุข' })}
      {field('phone', 'เบอร์โทรศัพท์', { placeholder: '08X-XXX-XXXX', keyboardType: 'phone-pad' })}
      {field('dob', `วันเกิด (พ.ศ.) * อายุ ${RULES_NUMBERS.minAge} ปีขึ้นไป`, { placeholder: 'วว/ดด/ปปปป เช่น 05/11/2501' })}
      {field('village', 'หมู่บ้าน', { placeholder: 'เช่น บ้านกำแพง' })}
      <View style={m.row3}>
        <View style={m.flex1}>{field('subdistrict', 'ตำบล *', { placeholder: 'ตำบล' })}</View>
        <View style={m.flex1}>{field('district', 'อำเภอ', { placeholder: 'อำเภอ' })}</View>
        <View style={m.flex1}>{field('province', 'จังหวัด *', { placeholder: 'จังหวัด' })}</View>
      </View>
      {field('rai', `พื้นที่ปลูกรวม (ไร่) * รายย่อยน้อยกว่า ${RULES_NUMBERS.smallholderMaxRai} ไร่`, { placeholder: 'เช่น 12', keyboardType: 'numeric' })}

      <Text style={m.fieldLabel}>พืชที่ปลูก *</Text>
      <View style={m.chipRow}>{CROP_OPTIONS.map((crop) => <Chip key={crop} label={crop} active={form.crops.includes(crop)} onPress={() => toggleCrop(crop)} />)}</View>
      <Text style={m.fieldLabel}>แรงงานหลัก</Text>
      <View style={m.chipRow}>
        <Chip label="แรงงานครอบครัว" active={form.labor === 'family'} onPress={() => set('labor', 'family')} />
        <Chip label="จ้างแรงงานเป็นหลัก" active={form.labor === 'hired'} onPress={() => set('labor', 'hired')} />
      </View>
      <Text style={m.fieldLabel}>เอกสารสิทธิ์ที่ดิน</Text>
      <View style={m.chipRow}>
        <Chip label="โฉนด / เอกสารสิทธิ์" active={form.landType === 'deed'} onPress={() => set('landType', 'deed')} />
        <Chip label="ที่ดินเช่า (สัญญาเช่า)" active={form.landType === 'lease'} onPress={() => set('landType', 'lease')} />
      </View>
      <Text style={m.fieldLabel}>เป็นสมาชิกกลุ่มเกษตรอินทรีย์อื่นอยู่หรือไม่</Text>
      <View style={m.chipRow}>
        <Chip label="ไม่ได้เป็น" active={!form.otherGroup} onPress={() => set('otherGroup', false)} />
        <Chip label="เป็นอยู่" active={form.otherGroup} onPress={() => set('otherGroup', true)} />
      </View>

      <Text style={m.fieldLabel}>เอกสารประกอบ (ถ่ายรูปแนบ)</Text>
      <PhotoSlot label="สำเนาบัตรประชาชน" required photo={form.docs.idCard} onPick={() => attach('idCard')} />
      <PhotoSlot label={form.landType === 'lease' ? 'สัญญาเช่าที่ดิน' : 'สำเนาโฉนดที่ดิน'} required photo={form.docs.land} onPick={() => attach('land')} />
      <PhotoSlot label="ใบสมัครกระดาษที่ลงลายมือชื่อแล้ว" photo={form.docs.signedForm} onPick={() => attach('signedForm')} />
      <Text style={m.privacy}>🔒 รูปเอกสารเห็นได้เฉพาะเจ้าหน้าที่ของกลุ่ม · ไม่ถามข้อมูลสุขภาพ ศาสนา หรือข้อมูลส่วนตัวอื่นที่ไม่เกี่ยวกับการผลิต</Text>

      <TouchableOpacity style={m.consent} onPress={() => set('consent', !form.consent)}>
        <Text style={m.consentText}>{form.consent ? '☑' : '☐'} ผู้สมัครเห็นชอบวัตถุประสงค์ของกลุ่ม และยินดีปฏิบัติตามระเบียบและกฎเกษตรอินทรีย์</Text>
      </TouchableOpacity>

      {check.errors.length > 0 && (
        <View style={m.errorBox}>{check.errors.map((e) => <Text key={e} style={m.errorText}>• {e}</Text>)}</View>
      )}
      {check.warnings.length > 0 && (
        <View style={m.warnBox}>{check.warnings.map((w) => <Text key={w} style={m.warnText}>⚠️ {w}</Text>)}</View>
      )}
      <View style={m.btnRow}>
        <TouchableOpacity
          style={[m.primaryBtn, !check.ok && m.btnDisabled]}
          disabled={!check.ok}
          onPress={() => run(async () => {
            const next = await submitApplication(state, user, { applicantId: prefill?.id || null, applicant: form });
            onDone();
            return next;
          })}
        >
          <Text style={m.primaryText}>📨 ยื่นใบสมัคร</Text>
        </TouchableOpacity>
        <TouchableOpacity style={m.ghostBtn} onPress={onCancel}><Text style={m.ghostText}>ยกเลิก</Text></TouchableOpacity>
      </View>
    </View>
  );
}

// ---------- การ์ดใบสมัคร ----------
const STEP_STATUS_TEXT = {
  1: 'รอทีมเอกสารตรวจความครบถ้วน',
  2: 'รอผู้จัดการ ICS ลงตรวจแปลงและประเมินความเสี่ยง',
  3: 'รอที่ประชุมคณะกรรมการพิจารณา',
  4: 'อนุมัติแล้ว · รอเซ็นสัญญาการผลิต',
  5: 'เซ็นสัญญาแล้ว · รออบรมสมาชิกใหม่',
  member: 'เป็นสมาชิกแล้ว · รอคณะกรรมการพิจารณาสถานะ (C/T1/T2/T3/O)',
  rejected: 'ไม่รับเข้ากลุ่ม',
};

function DoneLine({ label, stamp }) {
  if (!stamp) return null;
  return <Text style={m.doneLine}>✓ {label} · {formatThaiDay(stamp.at)} · โดย {stamp.by}</Text>;
}

export function ApplicationCard({ app, state, user, run }) {
  const isOfficer = user?.role === 'officer';
  const [risk, setRisk] = useState({});
  const [gps, setGps] = useState(null);
  const [visitPhoto, setVisitPhoto] = useState(null);
  const [note, setNote] = useState('');
  const [proof, setProof] = useState(null);
  const [topic, setTopic] = useState('');
  const a = app.applicant;
  const timers = applicationTimers(app);
  const s = app.steps || {};

  const grabPhoto = async (setter) => {
    try {
      const photo = await pickPhoto();
      if (photo) setter(photo);
    } catch (error) {
      run(() => Promise.reject(error));
    }
  };
  const grabGps = async () => {
    try {
      setGps(await currentGps());
    } catch (error) {
      run(() => Promise.reject(error));
    }
  };
  const reject = () => run(() => rejectApplication(state, user, app.id, note || 'ที่ประชุมไม่อนุมัติ'));

  return (
    <View style={m.card}>
      <View style={m.headRow}>
        <Text style={m.name} numberOfLines={1}>{a.name}</Text>
        <Text style={m.days}>ยื่นมาแล้ว {timers.days} วัน</Text>
      </View>
      <Text style={m.sub}>📍 {a.village ? `${a.village} ` : ''}ต.{a.subdistrict} อ.{a.district || '-'} จ.{a.province}</Text>
      <Text style={m.sub}>🌾 {a.crops.join(' · ')} · {a.rai} ไร่ · อายุ {a.age} ปี · {a.labor === 'family' ? 'แรงงานครอบครัว' : 'จ้างแรงงาน'}</Text>
      <Text style={m.sub}>กรอกโดย {app.filledBy.name}{app.filledBy.name !== a.name ? ' (กรอกแทน)' : ''} · {formatThaiDay(app.createdAt)}</Text>
      <StepTracker app={app} />
      <Text style={[m.status, app.current === 'rejected' && { color: '#991b1b' }, app.current === 'member' && { color: '#166534' }]}>
        {STEP_STATUS_TEXT[app.current]}
        {app.current === 'rejected' && app.rejectedReason ? ` · ${app.rejectedReason}` : ''}
      </Text>
      {timers.decisionLate && <Text style={m.alertRed}>⏰ เกิน {RULES_NUMBERS.decisionDays} วันแล้ว ยังไม่ได้แจ้งผลผู้สมัคร</Text>}
      {!timers.decisionLate && timers.decisionSoon && <Text style={m.alertOrange}>⏰ เหลือ {timers.daysLeft} วัน ต้องแจ้งผลภายใน {RULES_NUMBERS.decisionDays} วันนับจากวันยื่น</Text>}
      {timers.feeLate && <Text style={m.alertRed}>💰 มติอนุมัติมาแล้ว {timers.feeDays} วัน ยังไม่ได้รับค่าสมัคร/ค่าหุ้น (กำหนด {RULES_NUMBERS.feeDays} วัน)</Text>}
      {(app.warnings || []).map((w) => <Text key={w} style={m.warnText}>⚠️ {w}</Text>)}

      {/* หลักฐานที่ทำไปแล้ว */}
      <DoneLine label="เอกสารครบถ้วน" stamp={s.apply} />
      {s.visit && (
        <Text style={m.doneLine}>
          {s.visit.passed ? '✓' : '✗'} ลงตรวจแปลง · {formatThaiDay(s.visit.at)} · โดย {s.visit.by}
          {s.visit.gps ? ` · 📍 ${s.visit.gps.lat.toFixed(5)}, ${s.visit.gps.lng.toFixed(5)}` : ''}
          {s.visit.note ? ` · ${s.visit.note}` : ''}
        </Text>
      )}
      <DoneLine label="มติที่ประชุมกรรมการอนุมัติ" stamp={s.approval?.meeting} />
      <DoneLine label="ประธานลงนามรับเข้า" stamp={s.approval?.chair} />
      <DoneLine label={`รับค่าสมัคร ${RULES_NUMBERS.applicationFee} บาท + ค่าหุ้น ${RULES_NUMBERS.minShares} หุ้น (${RULES_NUMBERS.minShares * RULES_NUMBERS.sharePrice} บาท)`} stamp={s.approval?.fee} />
      {s.contract && <DoneLine label={`เซ็นสัญญาการผลิต · รหัสสมาชิก ${s.contract.memberCode}`} stamp={s.contract} />}
      <DoneLine label={`อบรมสมาชิกใหม่${s.training?.topic ? ` (${s.training.topic})` : ''}`} stamp={s.training} />

      {isOfficer && app.current === 1 && (
        <View style={m.panel}>
          <Text style={m.panelTitle}>ขั้น 1 · ทีมเอกสารตรวจใบสมัคร</Text>
          <View style={m.docRow}>
            {[['idCard', 'บัตรประชาชน'], ['land', a.landType === 'lease' ? 'สัญญาเช่า' : 'โฉนด'], ['signedForm', 'ใบสมัครลงชื่อ']].map(([key, label]) => (
              <View key={key} style={m.docItem}>
                {a.docs?.[key]?.uri ? <Image source={{ uri: a.docs[key].uri }} style={m.docThumb} /> : <View style={[m.docThumb, m.thumbEmpty]}><Text style={m.thumbIcon}>—</Text></View>}
                <Text style={m.docLabel}>{label}</Text>
              </View>
            ))}
          </View>
          <TouchableOpacity style={m.primaryBtn} onPress={() => run(() => confirmDocuments(state, user, app.id))}>
            <Text style={m.primaryText}>✓ เอกสารครบ ส่งต่อลงตรวจแปลง</Text>
          </TouchableOpacity>
        </View>
      )}

      {isOfficer && app.current === 2 && (
        <View style={m.panel}>
          <Text style={m.panelTitle}>ขั้น 2 · ลงตรวจแปลงจริงและประเมินความเสี่ยงแปลงใหม่</Text>
          {RISK_CHECKS.map((item) => (
            <TouchableOpacity key={item.id} style={m.checkRow} onPress={() => setRisk({ ...risk, [item.id]: !risk[item.id] })}>
              <Text style={[m.checkBox, risk[item.id] && m.checkBoxOn]}>{risk[item.id] ? '✓' : ''}</Text>
              <Text style={m.checkText}>{item.title}</Text>
            </TouchableOpacity>
          ))}
          <View style={m.btnRow}>
            <TouchableOpacity style={m.smallBtn} onPress={grabGps}>
              <Text style={m.smallBtnText}>{gps ? `📍 ${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)}` : '📍 บันทึกพิกัดแปลง (GPS)'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={m.smallBtn} onPress={() => grabPhoto(setVisitPhoto)}>
              <Text style={m.smallBtnText}>{visitPhoto ? '📷 แนบรูปแล้ว ✓' : '📷 รูปหลักฐานลงพื้นที่'}</Text>
            </TouchableOpacity>
          </View>
          <TextInput style={m.input} value={note} onChangeText={setNote} placeholder="บันทึกความเห็น เช่น แหล่งน้ำ สิ่งก่อสร้างในฟาร์ม แนวกันชน" placeholderTextColor="#90a4ae" />
          <View style={m.btnRow}>
            <TouchableOpacity style={m.primaryBtn} onPress={() => run(() => recordFieldVisit(state, user, app.id, { risk, gps, photo: visitPhoto, note, passed: true }))}>
              <Text style={m.primaryText}>✓ ผ่าน ส่งเข้าที่ประชุมกรรมการ</Text>
            </TouchableOpacity>
            <TouchableOpacity style={m.ghostBtn} onPress={() => run(() => recordFieldVisit(state, user, app.id, { risk, gps, photo: visitPhoto, note, passed: false }))}>
              <Text style={m.ghostText}>✗ ไม่ผ่าน</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {isOfficer && app.current === 3 && (
        <View style={m.panel}>
          <Text style={m.panelTitle}>ขั้น 3 · ทำนอกแอป แล้วมาติ๊กว่าเสร็จ</Text>
          <Text style={m.note}>ประชุมกรรมการ จัดทำบันทึกการประชุม ประธานลงนาม แล้วเหรัญญิกเก็บเงินภายใน {RULES_NUMBERS.feeDays} วัน</Text>
          <PhotoSlot label="รูปบันทึกการประชุม / หนังสือลงนาม (ถ้ามี)" photo={proof} onPick={() => grabPhoto(setProof)} />
          {!s.approval?.meeting && (
            <View style={m.btnRow}>
              <TouchableOpacity style={m.primaryBtn} onPress={() => run(() => recordApprovalPart(state, user, app.id, 'meeting', { photo: proof }))}>
                <Text style={m.primaryText}>✓ ที่ประชุมมีมติอนุมัติ</Text>
              </TouchableOpacity>
              <TouchableOpacity style={m.ghostBtn} onPress={reject}><Text style={m.ghostText}>✗ ไม่อนุมัติ</Text></TouchableOpacity>
            </View>
          )}
          {s.approval?.meeting && !s.approval?.chair && (
            <TouchableOpacity style={m.primaryBtn} onPress={() => run(() => recordApprovalPart(state, user, app.id, 'chair', { photo: proof }))}>
              <Text style={m.primaryText}>✓ ประธานกรรมการลงนามรับเข้าแล้ว</Text>
            </TouchableOpacity>
          )}
          {s.approval?.meeting && !s.approval?.fee && (
            <TouchableOpacity style={[m.primaryBtn, { marginTop: 8 }]} onPress={() => run(() => recordApprovalPart(state, user, app.id, 'fee', { photo: proof }))}>
              <Text style={m.primaryText}>✓ รับค่าสมัคร + ค่าหุ้นแล้ว ({RULES_NUMBERS.applicationFee + RULES_NUMBERS.minShares * RULES_NUMBERS.sharePrice} บาท)</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {isOfficer && app.current === 4 && (
        <View style={m.panel}>
          <Text style={m.panelTitle}>ขั้น 4 · เซ็นสัญญาการผลิต (ต้นฉบับ + สำเนา)</Text>
          <Text style={m.note}>สัญญาระบุ: กลุ่มเป็นผู้ยื่นรับรอง CERES · งดเคมี ไม่ปนผลผลิต · จดบันทึกและเก็บใบเสร็จ · ยินยอมให้ CERES เข้าตรวจ</Text>
          <PhotoSlot label="รูปสัญญาที่เซ็นแล้ว" photo={proof} onPick={() => grabPhoto(setProof)} />
          <TouchableOpacity style={m.primaryBtn} onPress={() => run(() => recordContract(state, user, app.id, { photo: proof }))}>
            <Text style={m.primaryText}>✓ เซ็นสัญญาแล้ว ออกรหัสสมาชิก</Text>
          </TouchableOpacity>
        </View>
      )}

      {isOfficer && app.current === 5 && (
        <View style={m.panel}>
          <Text style={m.panelTitle}>ขั้น 5 · อบรมสมาชิกใหม่</Text>
          <TextInput style={m.input} value={topic} onChangeText={setTopic} placeholder="หัวข้ออบรม (ว่างไว้ = ระบบ ICS · กฎอินทรีย์ · มาตรฐาน)" placeholderTextColor="#90a4ae" />
          <TouchableOpacity style={m.primaryBtn} onPress={() => run(() => recordTraining(state, user, app.id, { topic }))}>
            <Text style={m.primaryText}>✓ อบรมแล้ว รับเป็นสมาชิก</Text>
          </TouchableOpacity>
        </View>
      )}

      {!isOfficer && (app.current === 1 || app.current === 2) && app.filledBy.id === user?.id && (
        <TouchableOpacity style={[m.ghostBtn, { marginTop: 8 }]} onPress={() => run(() => cancelApplication(state, user, app.id))}>
          <Text style={m.ghostText}>ยกเลิกใบสมัคร</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const m = StyleSheet.create({
  card: { backgroundColor: '#ffffff', borderRadius: 20, padding: 14, borderWidth: 1.5, borderColor: '#e3ebe4', gap: 6 },
  title: { fontSize: 18, fontWeight: '800', color: '#1d2a22' },
  note: { fontSize: 13, color: '#5b6b61', lineHeight: 20 },
  field: { gap: 4, marginTop: 4 },
  fieldLabel: { fontSize: 14, fontWeight: '700', color: '#33443a', marginTop: 6 },
  input: { borderWidth: 1.5, borderColor: '#d6e2d9', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: '#1d2a22', backgroundColor: '#fbfdfb' },
  row3: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  flex1: { flexGrow: 1, flexBasis: 100 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1.5, borderColor: '#cfe0d3', backgroundColor: '#f6faf6' },
  chipActive: { backgroundColor: '#1f8a4c', borderColor: '#1f8a4c' },
  chipText: { fontSize: 14, color: '#33443a', fontWeight: '600' },
  chipTextActive: { color: '#ffffff' },
  photoSlot: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  thumb: { width: 56, height: 56, borderRadius: 12, backgroundColor: '#eef3ef' },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#c7d6cb' },
  thumbIcon: { fontSize: 20, color: '#90a4ae' },
  photoLabel: { fontSize: 14, color: '#33443a', fontWeight: '600' },
  privacy: { fontSize: 12, color: '#64748b', marginTop: 4 },
  consent: { marginTop: 8, padding: 10, borderRadius: 12, backgroundColor: '#f1f6f0' },
  consentText: { fontSize: 14, color: '#1d2a22', fontWeight: '600' },
  errorBox: { backgroundColor: '#fef2f2', borderRadius: 12, padding: 10, gap: 2 },
  errorText: { fontSize: 13, color: '#991b1b' },
  warnBox: { backgroundColor: '#fff7ed', borderRadius: 12, padding: 10, gap: 2 },
  warnText: { fontSize: 13, color: '#9a3412' },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  primaryBtn: { backgroundColor: '#1f8a4c', borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, alignItems: 'center', flexGrow: 1 },
  primaryText: { color: '#ffffff', fontWeight: '800', fontSize: 15, textAlign: 'center' },
  btnDisabled: { opacity: 0.45 },
  ghostBtn: { borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, alignItems: 'center', borderWidth: 1.5, borderColor: '#e2b4b4' },
  ghostText: { color: '#991b1b', fontWeight: '700', fontSize: 15 },
  smallBtn: { alignSelf: 'flex-start', borderRadius: 10, paddingVertical: 7, paddingHorizontal: 12, backgroundColor: '#eef6f0', borderWidth: 1, borderColor: '#cfe6d4', marginTop: 4 },
  smallBtnText: { color: '#166534', fontWeight: '700', fontSize: 13 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  name: { fontSize: 17, fontWeight: '800', color: '#1d2a22', flexShrink: 1 },
  days: { fontSize: 12, color: '#64748b', fontWeight: '600' },
  sub: { fontSize: 13, color: '#5b6b61' },
  tracker: { flexDirection: 'row', gap: 4, marginTop: 8 },
  trackItem: { flex: 1, alignItems: 'center', gap: 4 },
  dot: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#e9eef0', borderWidth: 2, borderColor: '#d5dde0' },
  dotDone: { backgroundColor: '#1f8a4c', borderColor: '#1f8a4c' },
  dotActive: { backgroundColor: '#f59e0b', borderColor: '#d97706' },
  dotRejected: { backgroundColor: '#fee2e2', borderColor: '#fca5a5' },
  dotText: { fontSize: 13, fontWeight: '800', color: '#64748b' },
  dotTextOn: { color: '#ffffff' },
  trackLabel: { fontSize: 10.5, color: '#64748b', textAlign: 'center', lineHeight: 14 },
  trackLabelActive: { color: '#92400e', fontWeight: '800' },
  status: { fontSize: 14, fontWeight: '800', color: '#92400e', marginTop: 4 },
  alertRed: { fontSize: 13, fontWeight: '700', color: '#b91c1c' },
  alertOrange: { fontSize: 13, fontWeight: '700', color: '#b45309' },
  doneLine: { fontSize: 12.5, color: '#2f5d3d' },
  panel: { marginTop: 8, padding: 12, borderRadius: 16, backgroundColor: '#f7faf7', borderWidth: 1, borderColor: '#dbe7dd', gap: 6 },
  panelTitle: { fontSize: 15, fontWeight: '800', color: '#14532d' },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 4 },
  checkBox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: '#9fb8a6', textAlign: 'center', fontWeight: '800', color: '#ffffff', lineHeight: 18 },
  checkBoxOn: { backgroundColor: '#1f8a4c', borderColor: '#1f8a4c' },
  checkText: { flex: 1, fontSize: 14, color: '#1d2a22' },
  docRow: { flexDirection: 'row', gap: 8 },
  docItem: { alignItems: 'center', gap: 2 },
  docThumb: { width: 70, height: 70, borderRadius: 10, backgroundColor: '#eef3ef' },
  docLabel: { fontSize: 11, color: '#5b6b61' },
});
