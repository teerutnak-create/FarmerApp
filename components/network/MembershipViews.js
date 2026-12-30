// หน้าจอขั้นตอนรับสมาชิกใหม่ 5 ขั้น: ฟอร์มใบสมัคร + การ์ดติดตามใบสมัคร
// งานที่ทำในแอป: ยื่นใบสมัคร, ลงตรวจแปลง/ประเมินความเสี่ยง
// งานนอกแอป (ประชุม ลงนาม รับเงิน เซ็นสัญญา อบรม): มาติ๊กว่าทำแล้ว + วันที่ + รูปหลักฐาน
import { useEffect, useState } from 'react';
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
  resetApplicantPin,
  submitApplication,
} from '../../services/farmerNetworkService';
import { loadApplicationFiles } from '../../services/groupNetworkService';
import { currentGps, pickPhoto } from '../../lib/pickPhoto';
import { notify } from '../../utils/notify';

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

// สถานะของผู้สมัคร (ยังไม่ใช่สมาชิกจนผ่านขั้น 5) · short = ป้ายสั้น, text = คำอธิบาย
export const APPLICANT_STATUS = {
  1: { short: 'รอตรวจสอบเอกสาร', text: 'ทีมเอกสารกำลังตรวจความครบถ้วนของใบสมัครและเอกสารประกอบ' },
  2: { short: 'รอลงตรวจแปลง', text: 'ผู้จัดการ ICS จะลงพื้นที่ตรวจแปลงจริงและประเมินความเสี่ยงของแปลง' },
  3: { short: 'รอคณะกรรมการพิจารณา', text: `ที่ประชุมคณะกรรมการพิจารณาใบสมัคร · แจ้งผลภายใน ${RULES_NUMBERS.decisionDays} วันนับจากวันยื่น` },
  4: { short: 'ผ่านการพิจารณา · รอทำสัญญา', text: 'คณะกรรมการอนุมัติแล้ว รอนัดเซ็นสัญญาการผลิต' },
  5: { short: 'รอเข้ารับการอบรม', text: 'เซ็นสัญญาแล้ว รอเข้ารับการอบรมสมาชิกใหม่ก่อนเริ่มเป็นสมาชิก' },
  member: { short: 'อนุมัติเป็นสมาชิกแล้ว', text: 'เป็นสมาชิกแล้ว · รอคณะกรรมการพิจารณาสถานะการผลิต (C/T1/T2/T3/O)' },
  rejected: { short: 'ไม่ผ่านการพิจารณา', text: 'ใบสมัครไม่ผ่านการพิจารณา' },
};

const credentialText = (res) => res.ownAccount
  ? `รหัสผู้สมัคร: ${res.memberCode}\n\nผู้สมัครใช้บัญชีเดิมของตัวเองล็อกอินได้เลย และจะเห็นสถานะใบสมัครในแอป · รหัสนี้จะใช้เป็นรหัสสมาชิกเมื่อได้รับอนุมัติ`
  : `รหัสผู้สมัคร: ${res.memberCode || res.login}\n` +
  `เข้าสู่ระบบด้วย${res.memberCode && res.login !== res.memberCode ? `เบอร์ ${res.login}` : 'รหัสนี้'}${res.phoneLogin ? ` หรือเบอร์ ${res.phoneLogin}` : ''}\n` +
  `รหัสผ่านชั่วคราว: ${res.pin}\n\n` +
  'แจ้งให้ผู้สมัครทราบ · รหัสผ่านแสดงครั้งนี้ครั้งเดียว · รหัสผู้สมัครจะใช้เป็นรหัสสมาชิกเมื่อได้รับอนุมัติ';

// ---------- ฟอร์มใบสมัคร ----------
// fromRequest = คำขอเข้าร่วมกลุ่มที่ส่งมาจากบัญชีในแอป (ผูกใบสมัครกับบัญชีเดิม)
export function ApplicationForm({ state, user, prefill, fromRequest = null, onDone, onCancel, run }) {
  const [form, setForm] = useState(() => ({
    name: prefill?.name || '',
    phone: prefill?.phone || '',
    dob: prefill?.dob || '',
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

  const field = (key, label, props = {}) => (
    <View style={m.field}>
      <Text style={m.fieldLabel}>{label}</Text>
      <TextInput style={m.input} value={form[key]} onChangeText={(text) => set(key, text)} placeholderTextColor="#90a4ae" {...props} />
    </View>
  );

  return (
    <View style={m.card}>
      <Text style={m.title}>📝 รับใบสมัคร (ขั้นที่ 1)</Text>
      <Text style={m.note}>
        เจ้าหน้าที่ผู้รับใบสมัคร: {user?.name || '-'} · รับสมัครได้ทุกพื้นที่ ·{' '}
        {fromRequest
          ? 'รับเรื่องจากคำขอในแอป: ใบสมัครผูกกับบัญชีเดิมของผู้ขอ ผู้ขอเห็นสถานะได้ทันที'
          : 'เมื่อบันทึก ระบบออกรหัสผู้สมัครและสร้างบัญชีให้ผู้สมัครเข้ามาดูสถานะได้ทันที'}
        {' '}· ผู้สมัครยังไม่ใช่สมาชิกจนผ่านครบ 5 ขั้น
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
      <Text style={m.privacy}>🔒 รูปเอกสารเห็นได้เฉพาะเจ้าหน้าที่ที่รับใบสมัครนี้ และเจ้าหน้าที่ที่เป็นกรรมการของกลุ่ม · ไม่ถามข้อมูลสุขภาพ ศาสนา หรือข้อมูลส่วนตัวอื่นที่ไม่เกี่ยวกับการผลิต</Text>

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
            const res = await submitApplication(state, user, { applicantId: fromRequest ? null : prefill?.id || null, applicant: form, fromRequestId: fromRequest?.id || null });
            notify('รับใบสมัครแล้ว ✅', credentialText(res));
            onDone();
            return res.state;
          })}
        >
          <Text style={m.primaryText}>📨 บันทึกใบสมัคร + ออกรหัสผู้สมัคร</Text>
        </TouchableOpacity>
        <TouchableOpacity style={m.ghostBtn} onPress={onCancel}><Text style={m.ghostText}>ยกเลิก</Text></TouchableOpacity>
      </View>
    </View>
  );
}

// ---------- การ์ดใบสมัคร ----------

function DoneLine({ label, stamp }) {
  if (!stamp) return null;
  return <Text style={m.doneLine}>✓ {label} · {formatThaiDay(stamp.at)} · โดย {stamp.by}</Text>;
}

const FILE_LABELS = [
  ['idCard', 'บัตรประชาชน'], ['land', 'เอกสารที่ดิน'], ['signedForm', 'ใบสมัครลงชื่อ'], ['visit', 'ลงตรวจแปลง'],
  ['meeting', 'มติที่ประชุม'], ['chair', 'ประธานลงนาม'], ['fee', 'รับเงิน'], ['contract', 'สัญญา'],
];

// รูปเอกสารและหลักฐานจากฐานข้อมูล · โหลดเมื่อกดดูเท่านั้น (รูปใหญ่และเป็นข้อมูลส่วนตัว)
function RemoteFiles({ appId, currentStep, startOpen }) {
  const [open, setOpen] = useState(startOpen);
  const [files, setFiles] = useState(null);
  const [error, setError] = useState('');
  const [large, setLarge] = useState(null);
  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    loadApplicationFiles(appId)
      .then((loaded) => { if (active) { setFiles(loaded); setError(''); } })
      .catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [appId, currentStep, open]);
  const shown = FILE_LABELS.filter(([key]) => files?.[key]);
  return (
    <View style={m.panel}>
      <TouchableOpacity onPress={() => setOpen(!open)}>
        <Text style={m.panelTitle}>{open ? '▲ ซ่อนรูปเอกสารและหลักฐาน' : '📎 ดูรูปเอกสารและหลักฐาน'}</Text>
      </TouchableOpacity>
      {open && error ? <Text style={m.warnText}>{error}</Text> : null}
      {open && !error && !files ? <Text style={m.note}>กำลังโหลดรูป...</Text> : null}
      {open && files && !shown.length ? (
        <Text style={m.note}>ไม่มีรูปที่คุณเปิดดูได้ · รูปบัตรประชาชนและโฉนดเปิดได้เฉพาะเจ้าหน้าที่ที่รับใบสมัครนี้ และเจ้าหน้าที่ที่เป็นกรรมการ</Text>
      ) : null}
      {open && shown.length > 0 && (
        <View style={[m.docRow, { flexWrap: 'wrap' }]}>
          {shown.map(([key, label]) => (
            <TouchableOpacity key={key} style={m.docItem} onPress={() => setLarge(large === key ? null : key)} accessibilityLabel={`ขยายรูป${label}`}>
              <Image source={{ uri: files[key] }} style={m.docThumb} />
              <Text style={m.docLabel}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      {open && large && files?.[large] ? <Image source={{ uri: files[large] }} style={m.docLarge} resizeMode="contain" /> : null}
    </View>
  );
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
  // รูปที่แนบใช้กับขั้นนั้นขั้นเดียว ไม่ติดไปขั้นถัดไป
  const runWithProof = async (action) => { if (await run(action)) setProof(null); };
  const reject = () => run(() => rejectApplication(state, user, app.id, note || 'ที่ประชุมไม่อนุมัติ'));

  return (
    <View style={m.card}>
      <View style={m.headRow}>
        <Text style={m.name} numberOfLines={1}>{a.name}</Text>
        <Text style={m.days}>ยื่นมาแล้ว {timers.days} วัน</Text>
      </View>
      <Text style={m.sub}>📍 {a.village ? `${a.village} ` : ''}ต.{a.subdistrict} อ.{a.district || '-'} จ.{a.province}</Text>
      <Text style={m.sub}>🌾 {a.crops.join(' · ')} · {a.rai} ไร่ · อายุ {a.age} ปี · {a.labor === 'family' ? 'แรงงานครอบครัว' : 'จ้างแรงงาน'}</Text>
      {app.memberCode ? (
        <Text style={m.code}>
          🪪 {app.current === 'member' ? 'รหัสสมาชิก' : 'รหัสผู้สมัคร'} {app.memberCode}
          {app.current === 'member' ? '' : ' · ใช้เป็นรหัสสมาชิกเมื่อได้รับอนุมัติ'}
        </Text>
      ) : null}
      <Text style={m.sub}>รับใบสมัครโดย {app.filledBy.name} · {formatThaiDay(app.createdAt)}</Text>
      <StepTracker app={app} />
      <View style={[m.statusBox, app.current === 'rejected' && m.statusBoxRed, app.current === 'member' && m.statusBoxGreen]}>
        <Text style={[m.status, app.current === 'rejected' && { color: '#991b1b' }, app.current === 'member' && { color: '#166534' }]}>
          สถานะ: {APPLICANT_STATUS[app.current]?.short}
          {typeof app.current === 'number' ? ` (ขั้นที่ ${app.current}/5)` : ''}
        </Text>
        <Text style={m.statusText}>
          {APPLICANT_STATUS[app.current]?.text}
          {app.current === 'rejected' && app.rejectedReason ? ` · ${app.rejectedReason}` : ''}
        </Text>
      </View>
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
      <DoneLine label="เซ็นสัญญาการผลิต" stamp={s.contract} />
      <DoneLine label={`อบรมสมาชิกใหม่${s.training?.topic ? ` (${s.training.topic})` : ''}`} stamp={s.training} />

      {isOfficer && app.remote && <RemoteFiles appId={app.id} currentStep={JSON.stringify(s)} startOpen={app.current === 1} />}

      {isOfficer && app.current === 1 && (
        <View style={m.panel}>
          <Text style={m.panelTitle}>ขั้น 1 · ทีมเอกสารตรวจใบสมัคร</Text>
          {!app.remote && <View style={m.docRow}>
            {[['idCard', 'บัตรประชาชน'], ['land', a.landType === 'lease' ? 'สัญญาเช่า' : 'โฉนด'], ['signedForm', 'ใบสมัครลงชื่อ']].map(([key, label]) => (
              <View key={key} style={m.docItem}>
                {a.docs?.[key]?.uri ? <Image source={{ uri: a.docs[key].uri }} style={m.docThumb} /> : <View style={[m.docThumb, m.thumbEmpty]}><Text style={m.thumbIcon}>—</Text></View>}
                <Text style={m.docLabel}>{label}</Text>
              </View>
            ))}
          </View>}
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
              <TouchableOpacity style={m.primaryBtn} onPress={() => runWithProof(() => recordApprovalPart(state, user, app.id, 'meeting', { photo: proof }))}>
                <Text style={m.primaryText}>✓ ที่ประชุมมีมติอนุมัติ</Text>
              </TouchableOpacity>
              <TouchableOpacity style={m.ghostBtn} onPress={reject}><Text style={m.ghostText}>✗ ไม่อนุมัติ</Text></TouchableOpacity>
            </View>
          )}
          {s.approval?.meeting && !s.approval?.chair && (
            <TouchableOpacity style={m.primaryBtn} onPress={() => runWithProof(() => recordApprovalPart(state, user, app.id, 'chair', { photo: proof }))}>
              <Text style={m.primaryText}>✓ ประธานกรรมการลงนามรับเข้าแล้ว</Text>
            </TouchableOpacity>
          )}
          {s.approval?.meeting && !s.approval?.fee && (
            <TouchableOpacity style={[m.primaryBtn, { marginTop: 8 }]} onPress={() => runWithProof(() => recordApprovalPart(state, user, app.id, 'fee', { photo: proof }))}>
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
          <TouchableOpacity style={m.primaryBtn} onPress={() => runWithProof(() => recordContract(state, user, app.id, { photo: proof }))}>
            <Text style={m.primaryText}>✓ เซ็นสัญญาแล้ว</Text>
          </TouchableOpacity>
        </View>
      )}

      {isOfficer && app.current === 5 && (
        <View style={m.panel}>
          <Text style={m.panelTitle}>ขั้น 5 · อบรมสมาชิกใหม่</Text>
          <TextInput style={m.input} value={topic} onChangeText={setTopic} placeholder="หัวข้ออบรม (ว่างไว้ = ระบบ ICS · กฎอินทรีย์ · มาตรฐาน)" placeholderTextColor="#90a4ae" />
          <TouchableOpacity style={m.primaryBtn} onPress={() => run(() => recordTraining(state, user, app.id, { topic }))}>
            <Text style={m.primaryText}>✓ อบรมแล้ว อนุมัติเป็นสมาชิก ({app.memberCode || 'รหัสเดิม'})</Text>
          </TouchableOpacity>
        </View>
      )}

      {isOfficer && app.account && app.current !== 'rejected' && (
        <TouchableOpacity
          style={[m.ghostBtn, { marginTop: 8 }]}
          onPress={async () => {
            try {
              notify('ออกรหัสผ่านใหม่แล้ว 🔑', credentialText(await resetApplicantPin(state, user, app.id)));
            } catch (error) {
              run(() => Promise.reject(error));
            }
          }}
        >
          <Text style={m.ghostText}>🔑 ออกรหัสผ่านชั่วคราวใหม่ให้ผู้สมัคร</Text>
        </TouchableOpacity>
      )}

      {isOfficer && (app.current === 1 || app.current === 2) && (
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
  code: { fontSize: 14, fontWeight: '800', color: '#1f6f43', marginTop: 2 },
  statusBox: { backgroundColor: '#fff7ed', borderRadius: 12, padding: 10, marginTop: 8, borderWidth: 1, borderColor: '#fed7aa' },
  statusBoxRed: { backgroundColor: '#fef2f2', borderColor: '#fecaca' },
  statusBoxGreen: { backgroundColor: '#effaf2', borderColor: '#bfe6c9' },
  statusText: { fontSize: 13, color: '#475569', marginTop: 2, lineHeight: 19 },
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
  docLarge: { width: '100%', height: 320, borderRadius: 12, backgroundColor: '#eef3ef', marginTop: 8 },
  docThumb: { width: 70, height: 70, borderRadius: 10, backgroundColor: '#eef3ef' },
  docLabel: { fontSize: 11, color: '#5b6b61' },
});
