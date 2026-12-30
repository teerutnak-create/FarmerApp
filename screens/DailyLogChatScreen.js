// บันทึกกิจกรรมประจำวันแบบแชท: บอทถามทีละข้อ ตอบด้วยปุ่มหรือพิมพ์เอง (ใช้ได้แม้ไม่มีเน็ต)
// ได้ข้อมูลรูปแบบเดียวกับฟอร์ม → บันทึกผ่าน onSave เดิม
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, Image, Platform, StyleSheet } from 'react-native';
import { ScrollView, View, ActivityIndicator } from '../components/ui/Primitives';
import { TouchableOpacity } from '../components/ui/Touch';
import { Text, TextInput } from '../components/ui/Typography';
import { CHEMICAL_WORDS } from '../data/dailyLogQuestions';
import { answerQuestion, applyUpdates, createDraft, nextQuestion, progress, sourceLabel, toLogData } from '../lib/dailyLogChat';
import { extractExtras, parseAnswer, parseDate } from '../lib/dailyLogParse';
import { describeActivities, describeInput, logInputs } from '../lib/logDetails';
import { pickPhoto } from '../lib/pickPhoto';
import { playSpeech, stopSpeechPlayback } from '../lib/speechPlayback';
import { useVoiceInput } from '../lib/useVoiceInput';
import { addExternalReceipt, listReceipts } from '../services/receiptService';

const GREEN = '#1b5e20';
const GREEN_2 = '#16a34a';
const SOFT = '#e8f5e9';
const LINE = '#c8e6c9';

const showAlert = (title, message, callback) => {
  if (Platform.OS === 'web') {
    window.alert(`${title}\n${message}`);
    if (callback) callback();
  } else {
    Alert.alert(title, message, [{ text: 'ตกลง', onPress: callback }]);
  }
};

const AUTO_SPEAK_KEY = 'daily_log_chat_auto_speak_v1';
// ตัดอีโมจิออกก่อนอ่านออกเสียง
const forSpeech = (msg) => String(msg || '').replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').replace(/\s+/g, ' ').trim();

const AREA_PRESETS = ['1', '2', '3', '5', 'ไร่ครึ่ง'];
const AMOUNT_PRESETS = ['1', '2', '5', '10', '15', '25', '50'];

const labelOf = (question, value) => question?.labels?.[value] || sourceLabel(value);

// ข้อความฝั่งเกษตรกรที่แสดงในแชท
function displayAnswer(question, value) {
  if (value === null || value === undefined) return 'ข้าม';
  switch (question.kind) {
    case 'multi': return value.join(', ');
    case 'number': return question.unitPath ? `${value.amount} ${value.unit || ''}`.trim() : `${value} ${question.unit || ''}`.trim();
    case 'yesno': return value ? question.yes || 'ใช่' : question.no || 'ไม่';
    case 'photo': return value.length ? `📷 แนบรูป ${value.length} รูป` : 'ไม่มีรูป';
    case 'withdrawal': return `🧾 ${value.receipt_no || value.title}`;
    case 'choice': return labelOf(question, value);
    default: return String(value);
  }
}

// สรุปช่องที่เติมให้จากประโยคเดียวกัน
const EXTRA_NAMES = { variety: 'พันธุ์', areaRai: 'พื้นที่', amount: 'ปริมาณ', method: 'วิธี', type: 'ชนิด', source: 'แหล่งที่มา', level: 'ระดับน้ำ' };
function describeExtras(updates) {
  const parts = [];
  Object.entries(updates).forEach(([key, value]) => {
    const field = key.split('.').pop();
    if (field === 'unit') return;
    const unit = field === 'amount' ? updates[key.replace(/amount$/, 'unit')] || '' : field === 'areaRai' ? 'ไร่' : '';
    parts.push(`${EXTRA_NAMES[field] || field} ${value}${unit ? ` ${unit}` : ''}`);
  });
  return parts.length ? `จดไว้ให้แล้ว: ${parts.join(' · ')}` : '';
}

export default function DailyLogChatScreen({ user, supplyMember = false, onSave, onClose, onUseForm }) {
  const [baseDraft, setBaseDraft] = useState(() => createDraft({ member: supplyMember }));
  const [entries, setEntries] = useState([]); // [{ question, display, note, before }]
  const [text, setText] = useState('');
  const [hint, setHint] = useState('');
  const [picked, setPicked] = useState([]); // multi
  const [unit, setUnit] = useState('');
  const [photos, setPhotos] = useState([]);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [withdrawals, setWithdrawals] = useState(null);
  const [saving, setSaving] = useState(false);
  const scrollRef = useRef(null);

  // สถานะสมาชิกโหลดทีหลังได้ → ใช้ค่าล่าสุดเสมอ
  const draft = useMemo(() => ({ ...baseDraft, member: Boolean(supplyMember) }), [baseDraft, supplyMember]);
  const question = nextQuestion(draft);
  const step = progress(draft);

  // ---------- พูดอัตโนมัติ ----------
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(AUTO_SPEAK_KEY)
      .then((v) => { if (active && v === 'off') setAutoSpeak(false); })
      .catch(() => {});
    return () => { active = false; stopSpeechPlayback(); };
  }, []);

  const lastNote = entries.length ? entries[entries.length - 1].note : '';
  const speakText = forSpeech(
    hint || (question ? [lastNote, question.text].filter(Boolean).join(' ') : 'สรุปบันทึกวันนี้ครับ ตรวจดูแล้วกดบันทึกได้เลย')
  );
  useEffect(() => {
    if (!autoSpeak || !speakText) return;
    playSpeech(speakText, () => {}).catch((error) => {
      // เครื่องนี้ไม่มีเสียงไทย → ปิดเสียงอัตโนมัติ แล้วแจ้งครั้งเดียว
      setAutoSpeak(false);
      setHint(error?.message || 'อ่านออกเสียงไม่ได้');
    });
  }, [autoSpeak, speakText, entries.length]);

  const toggleAutoSpeak = () => {
    const next = !autoSpeak;
    setAutoSpeak(next);
    AsyncStorage.setItem(AUTO_SPEAK_KEY, next ? 'on' : 'off').catch(() => {});
    if (!next) stopSpeechPlayback();
  };

  // ใบเสร็จการเบิก (เฉพาะสมาชิก)
  useEffect(() => {
    if (!supplyMember || !user?.id) return undefined;
    let active = true;
    listReceipts({ actor: user, farmerId: user.id })
      .then((rows) => { if (active) setWithdrawals(rows.filter((r) => r.kind === 'withdrawal' && r.status !== 'void')); })
      .catch(() => { if (active) setWithdrawals([]); });
    return () => { active = false; };
  }, [supplyMember, user]);

  const resetInputs = () => {
    setText('');
    setHint('');
    setPicked([]);
    setUnit('');
    setPhotos([]);
  };

  const commit = (value, { typed = '', extras = {} } = {}) => {
    let next = answerQuestion(draft, question, value);
    if (Object.keys(extras).length) next = applyUpdates(next, extras);
    const notes = [describeExtras(extras)];
    if (typed && CHEMICAL_WORDS.some((w) => typed.includes(w))) {
      next.warnings = [...(next.warnings || []), typed];
      notes.push('⚠️ สารเคมีสังเคราะห์ใช้ไม่ได้ในแปลงอินทรีย์ครับ ถ้าใช้จริงควรแจ้งเจ้าหน้าที่ ICS');
    }
    setEntries((list) => [...list, { question, display: typed || displayAnswer(question, value), note: notes.filter(Boolean).join('\n'), before: baseDraft }]);
    setBaseDraft(next);
    resetInputs();
  };

  const submitText = (spoken) => {
    const raw = (typeof spoken === 'string' ? spoken : text).trim();
    if (!raw || !question) return;
    if (question.kind === 'multi' && picked.length) {
      commit([...picked, raw]);
      return;
    }
    // หน่วยที่กดเลือกไว้ ใช้เมื่อพิมพ์แต่ตัวเลข
    const result = parseAnswer(question.unitPath && unit ? { ...question, defaultUnit: unit } : question, raw);
    if (result.error) {
      setHint(result.error);
      return;
    }
    commit(result.value, { typed: raw, extras: extractExtras(draft, question, raw) });
  };

  // ---------- กดพูดเพื่อตอบ ----------
  const submitRef = useRef(submitText);
  useEffect(() => { submitRef.current = submitText; });
  const onPartial = useCallback((t) => { setHint(''); setText(t); }, []);
  const onFinal = useCallback((t) => submitRef.current(t), []);
  const onVoiceError = useCallback((m) => setHint(m), []);
  const voice = useVoiceInput({ onPartial, onFinal, onError: onVoiceError });
  const toggleMic = async () => {
    if (voice.listening) { voice.stop(); return; }
    await stopSpeechPlayback(); // ไม่ให้ไมค์ได้ยินเสียงบอทเอง
    setText('');
    voice.start();
  };

  const undo = () => {
    if (!entries.length) return;
    const last = entries[entries.length - 1];
    setBaseDraft(last.before);
    setEntries((list) => list.slice(0, -1));
    resetInputs();
  };

  const addPhoto = async (camera) => {
    try {
      const res = await pickPhoto({ camera });
      if (res?.uri) setPhotos((list) => [...list, res.uri]);
    } catch (error) {
      setHint(error?.message || 'เปิดรูปไม่ได้ กรุณาตรวจสอบสิทธิ์กล้องหรือคลังภาพ');
    }
  };

  // รูปแปลง: ไม่อยู่ในกิ่งคำถาม แนบเพิ่มได้ที่การ์ดสรุป
  const addFieldPhoto = async () => {
    try {
      const res = await pickPhoto({ camera: false });
      if (res?.uri) setBaseDraft((d) => ({ ...d, photos: [...(d.photos || []), res.uri] }));
    } catch (error) {
      setHint(error?.message || 'เปิดรูปไม่ได้ กรุณาตรวจสอบสิทธิ์กล้องหรือคลังภาพ');
    }
  };

  // ลงทะเบียนรูปใบเสร็จตอนกดบันทึก (ไม่ทิ้งใบเสร็จค้างถ้าออกกลางคัน)
  const registerReceipts = async (logData) => {
    const failed = [];
    const register = async (target, section) => {
      const ids = [];
      for (const image of target.receiptPhotos || []) {
        try {
          ids.push(await addExternalReceipt(user, { farmerId: user?.id, image, section, receiptNo: target.receiptNo || '' }));
        } catch (error) {
          failed.push(error?.message || 'บันทึกไม่สำเร็จ');
          ids.push(null);
        }
      }
      target.receiptIds = ids;
    };
    for (const inp of logData.inputs) await register(inp, 'input');
    if (logData.inputs[0]) logData.input.receiptIds = logData.inputs[0].receiptIds;
    if (!logData.selfMade.notDone) await register(logData.selfMade, 'selfMade');
    return failed;
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    const logData = toLogData(draft);
    const failed = await registerReceipts(logData);
    if (onSave) onSave('บันทึกกิจกรรมประจำวัน', logData);
    setSaving(false);
    const extra = failed.length ? `\nแต่ใบเสร็จบางใบยังไม่ได้ลงทะเบียน (${failed[0]}) รูปยังแนบอยู่ในบันทึกนี้` : '';
    showAlert('บันทึกสำเร็จ ✅', `บันทึกกิจกรรมวันที่ ${logData.date} เรียบร้อยแล้ว${extra}`, () => { if (onClose) onClose(); });
  };

  const speak = (msg) => {
    playSpeech(msg, () => {}).catch((error) => setHint(error?.message || 'อ่านออกเสียงไม่ได้'));
  };

  // ---------- ส่วนตอบของแต่ละข้อ ----------
  const Chip = ({ label, onPress, on = false, a11y }) => (
    <TouchableOpacity style={[st.chip, on && st.chipOn]} onPress={onPress} accessibilityLabel={a11y || `ตอบ ${label}`}>
      <Text style={[st.chipText, on && st.chipTextOn]}>{on ? `✓ ${label}` : label}</Text>
    </TouchableOpacity>
  );

  const skipChip = question?.skippable ? <Chip label="ข้าม" a11y="ข้ามข้อนี้" onPress={() => commit(null)} /> : null;

  const renderAnswerPanel = () => {
    if (!question) return null;
    switch (question.kind) {
      case 'date': {
        return (
          <View style={st.chips}>
            {['วันนี้', 'เมื่อวาน', 'เมื่อวานซืน'].map((w) => <Chip key={w} label={w} onPress={() => commit(parseDate(w))} />)}
          </View>
        );
      }
      case 'choice':
        return (
          <View style={st.chips}>
            {question.options.map((o) => <Chip key={o} label={labelOf(question, o)} onPress={() => commit(o)} />)}
            {skipChip}
          </View>
        );
      case 'multi':
        return (
          <View>
            <View style={st.chips}>
              {question.options.map((o) => (
                <Chip key={o} label={o} on={picked.includes(o)} a11y={`เลือก ${o}`}
                  onPress={() => setPicked((list) => (list.includes(o) ? list.filter((x) => x !== o) : [...list, o]))} />
              ))}
            </View>
            {picked.length ? (
              <TouchableOpacity style={st.primaryBtn} onPress={() => commit(picked)} accessibilityLabel="ตกลงกิจกรรม">
                <Text style={st.primaryBtnText}>ตกลง ({picked.length} อย่าง)</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        );
      case 'number':
        if (question.unitPath) {
          const current = unit || question.defaultUnit;
          return (
            <View>
              <View style={st.chips}>
                {(question.units || []).map((u) => <Chip key={u} label={u} on={current === u} a11y={`หน่วย ${u}`} onPress={() => setUnit(u)} />)}
              </View>
              <View style={st.chips}>
                {AMOUNT_PRESETS.map((n) => <Chip key={n} label={`${n} ${current}`} onPress={() => commit({ amount: Number(n), unit: current })} />)}
                {skipChip}
              </View>
            </View>
          );
        }
        return (
          <View style={st.chips}>
            {AREA_PRESETS.map((n) => <Chip key={n} label={n === 'ไร่ครึ่ง' ? n : `${n} ${question.unit || ''}`} onPress={() => commit(n === 'ไร่ครึ่ง' ? 1.5 : Number(n))} />)}
            {skipChip}
          </View>
        );
      case 'yesno':
        return (
          <View style={st.chips}>
            <Chip label={question.yes || 'ใช่'} onPress={() => commit(true)} />
            <Chip label={question.no || 'ไม่'} onPress={() => commit(false)} />
          </View>
        );
      case 'text':
        return skipChip ? <View style={st.chips}>{skipChip}</View> : null;
      case 'photo':
        return (
          <View>
            {photos.length ? (
              <View style={st.thumbs}>
                {photos.map((uri, i) => (
                  <TouchableOpacity key={uri.slice(-24) + i} onPress={() => setPhotos((list) => list.filter((_, k) => k !== i))} accessibilityLabel={`ลบรูป ${i + 1}`}>
                    <Image source={{ uri }} style={st.thumb} accessibilityLabel={`รูปที่แนบ ${i + 1}`} />
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}
            <View style={st.chips}>
              <Chip label="📷 ถ่ายรูป" a11y="ถ่ายรูป" onPress={() => addPhoto(true)} />
              <Chip label="🖼️ เลือกจากเครื่อง" a11y="เลือกรูปจากเครื่อง" onPress={() => addPhoto(false)} />
              {photos.length
                ? <Chip label={`ต่อไป (${photos.length} รูป)`} a11y="ยืนยันรูป" on onPress={() => commit(photos)} />
                : <Chip label="ไม่มี / ข้าม" a11y="ข้ามข้อนี้" onPress={() => commit(null)} />}
            </View>
          </View>
        );
      case 'withdrawal': {
        const usedIds = [...draft.inputs.map((i) => i.withdrawalReceipt?.id), draft.selfMade.withdrawalReceipt?.id].filter(Boolean);
        const list = (withdrawals || []).filter((r) => !usedIds.includes(r.id));
        return (
          <View>
            {withdrawals === null ? <ActivityIndicator color={GREEN} /> : null}
            {withdrawals !== null && !list.length ? <Text style={st.muted}>ยังไม่พบใบเสร็จการเบิกที่รับของแล้ว</Text> : null}
            {list.slice(0, 6).map((r) => (
              <TouchableOpacity key={r.id} style={st.wdCard} accessibilityLabel={`เลือกใบเบิก ${r.receipt_no || r.title}`}
                onPress={() => commit({ id: r.id, receipt_no: r.receipt_no || '', title: r.title || '' })}>
                <Text style={st.wdNo}>🧾 {r.receipt_no || 'ใบเบิก'}</Text>
                <Text style={st.wdLine} numberOfLines={2}>
                  {(Array.isArray(r.items) && r.items.length ? r.items.map((it) => `${it.name || it.item_name || ''} ${it.qty ?? ''} ${it.unit || ''}`.trim()).join(', ') : r.title) || ''}
                </Text>
                <Text style={st.muted}>{r.created_at ? new Date(r.created_at).toLocaleDateString('th-TH') : ''}</Text>
              </TouchableOpacity>
            ))}
            <View style={st.chips}>
              <Chip label="ไม่มีใบเบิก / ข้าม" a11y="ข้ามข้อนี้" onPress={() => commit(null)} />
            </View>
          </View>
        );
      }
      default:
        return null;
    }
  };

  const typingAllowed = question && !['photo', 'withdrawal'].includes(question.kind);

  // ---------- สรุปก่อนบันทึก ----------
  const renderSummary = () => {
    const log = toLogData(draft);
    const rows = [
      ['วันที่', log.date],
      ['แปลง', log.plot],
      ['กิจกรรม', describeActivities(log) || log.activity],
      ['ปุ๋ย/ปัจจัย', logInputs(log).length ? logInputs(log).map((inp) => `${describeInput(inp)}${inp.receiptNo ? ` · ใบเสร็จ ${inp.receiptNo}` : ''}${inp.receiptPhotos?.length ? ` · รูปใบเสร็จ ${inp.receiptPhotos.length}` : ''}`).join('\n') : ''],
      ['น้ำหมัก/สารทำเอง', log.selfMade.notDone ? '' : [log.selfMade.formula, log.selfMade.ratio, log.selfMade.icsRequested ? 'แจ้งขออนุญาต ICS' : '', log.selfMade.receiptNo ? `ใบเบิก ${log.selfMade.receiptNo}` : ''].filter(Boolean).join(' · ')],
      ['การจัดการน้ำ', log.water.notDone ? '' : [log.water.source, log.water.level].filter(Boolean).join(' · ')],
      ['ผู้ทำงาน', [log.worker, log.machinery && log.machinery !== 'ไม่ใช้' ? `${log.machinery}${log.cleanedBeforeUse ? ' (ล้างแล้ว)' : ''}` : ''].filter(Boolean).join(' · ')],
      ['บันทึกเพิ่มเติม', log.additionalActivity],
      ['รูปแปลง', log.additionalActivityPhotoUris.length ? `${log.additionalActivityPhotoUris.length} รูป` : ''],
    ].filter(([, v]) => v);
    return (
      <View style={st.summary}>
        <Text style={st.summaryTitle}>📋 สรุปบันทึกวันนี้</Text>
        {rows.map(([k, v]) => (
          <View key={k} style={st.summaryRow}>
            <Text style={st.summaryKey}>{k}</Text>
            <Text style={st.summaryVal}>{v}</Text>
          </View>
        ))}
        <TouchableOpacity style={st.ghostBtn} onPress={addFieldPhoto} accessibilityLabel="แนบรูปแปลง">
          <Text style={st.ghostBtnText}>📷 แนบรูปแปลง (ไม่บังคับ){log.additionalActivityPhotoUris.length ? ` · ${log.additionalActivityPhotoUris.length} รูป` : ''}</Text>
        </TouchableOpacity>
        {log.warnings.length ? <Text style={st.warn}>⚠️ มีการพูดถึงสารเคมี ถ้าใช้จริงควรแจ้งเจ้าหน้าที่ ICS</Text> : null}
        <TouchableOpacity style={[st.primaryBtn, saving && { opacity: 0.6 }]} onPress={save} disabled={saving} accessibilityLabel="บันทึกกิจกรรม">
          <Text style={st.primaryBtnText}>{saving ? 'กำลังบันทึก...' : '✅ บันทึก'}</Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <View style={st.wrap}>
      <View style={st.topBar}>
        <View style={st.progressTrack}>
          <View style={[st.progressFill, { width: `${Math.round((step.done / Math.max(step.total, 1)) * 100)}%` }]} />
        </View>
        <View style={st.topRow}>
          <TouchableOpacity onPress={undo} disabled={!entries.length} accessibilityLabel="ย้อนคำตอบ">
            <Text style={[st.link, !entries.length && { opacity: 0.4 }]}>↩ ย้อนแก้ข้อก่อน</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={toggleAutoSpeak} accessibilityLabel={autoSpeak ? 'ปิดเสียงอ่านอัตโนมัติ' : 'เปิดเสียงอ่านอัตโนมัติ'}>
            <Text style={st.link}>{autoSpeak ? '🔊 เสียงเปิด' : '🔇 เสียงปิด'}</Text>
          </TouchableOpacity>
          {onUseForm ? (
            <TouchableOpacity onPress={onUseForm} accessibilityLabel="กรอกแบบฟอร์มแทน">
              <Text style={st.link}>📝 กรอกแบบฟอร์มแทน</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      <ScrollView ref={scrollRef} style={st.flex} contentContainerStyle={st.thread}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd?.({ animated: true })}>
        {entries.map((e, i) => (
          <View key={`e${i}`}>
            <View style={st.botRow}><Text style={st.botText}>{e.question.text}</Text></View>
            <View style={st.meRow}><Text style={st.meText}>{e.display}</Text></View>
            {e.note ? <Text style={st.note}>{e.note}</Text> : null}
          </View>
        ))}
        {question ? (
          <View style={st.botRow}>
            <Text style={st.botText}>{question.text}</Text>
            <TouchableOpacity onPress={() => speak(question.text)} accessibilityLabel="อ่านคำถามออกเสียง" style={st.speakBtn}>
              <Text>🔊</Text>
            </TouchableOpacity>
          </View>
        ) : renderSummary()}
        {hint ? <View style={st.botRow}><Text style={[st.botText, { color: '#9a3412' }]}>{hint}</Text></View> : null}
      </ScrollView>

      {question ? (
        <View style={st.panel}>
          {renderAnswerPanel()}
          {typingAllowed ? (
            <View style={st.inputRow}>
              <TextInput
                style={st.input}
                value={text}
                onChangeText={setText}
                onSubmitEditing={() => submitText()}
                placeholder={voice.listening ? 'กำลังฟัง... พูดได้เลยครับ' : question.kind === 'date' ? 'หรือบอกวันที่ เช่น 20/12/2569' : 'พิมพ์หรือกดไมค์พูดตอบ'}
                accessibilityLabel="ช่องพิมพ์คำตอบ"
                returnKeyType="send"
              />
              {voice.supported ? (
                <TouchableOpacity style={[st.micBtn, voice.listening && st.micBtnOn]} onPress={toggleMic}
                  accessibilityLabel={voice.listening ? 'หยุดฟังเสียง' : 'กดพูดตอบ'}>
                  <Text style={st.micText}>{voice.listening ? '⏹' : '🎙️'}</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity style={st.sendBtn} onPress={() => submitText()} accessibilityLabel="ส่งคำตอบ">
                <Text style={st.sendText}>ส่ง</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#f5f8f4' },
  flex: { flex: 1 },
  topBar: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6, backgroundColor: '#f5f8f4' },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: LINE, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: GREEN_2 },
  topRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', marginTop: 8 },
  link: { color: GREEN, fontWeight: 'bold', fontSize: 14 },
  thread: { padding: 16, paddingBottom: 24 },
  botRow: { alignSelf: 'flex-start', maxWidth: '88%', backgroundColor: '#ffffff', borderRadius: 18, borderTopLeftRadius: 6, paddingVertical: 10, paddingHorizontal: 14, marginVertical: 4, borderWidth: 1, borderColor: LINE, flexDirection: 'row', alignItems: 'flex-start' },
  botText: { fontSize: 16, color: '#1d2a22', lineHeight: 24, flexShrink: 1 },
  speakBtn: { marginLeft: 8, paddingHorizontal: 4 },
  meRow: { alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: '#d2f3e2', borderRadius: 18, borderTopRightRadius: 6, paddingVertical: 10, paddingHorizontal: 14, marginVertical: 4 },
  meText: { fontSize: 16, color: '#0e3b2c', lineHeight: 24 },
  note: { fontSize: 13, color: '#9a5b00', marginLeft: 6, marginBottom: 4 },
  panel: { borderTopWidth: 1, borderTopColor: LINE, backgroundColor: '#ffffff', padding: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  chip: { borderWidth: 1.5, borderColor: LINE, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14, backgroundColor: '#ffffff' },
  chipOn: { borderColor: GREEN_2, backgroundColor: SOFT },
  chipText: { fontSize: 15, color: '#1d2a22' },
  chipTextOn: { color: GREEN, fontWeight: 'bold' },
  primaryBtn: { backgroundColor: GREEN_2, borderRadius: 999, paddingVertical: 12, alignItems: 'center', marginTop: 4, marginBottom: 8 },
  primaryBtnText: { color: '#ffffff', fontWeight: 'bold', fontSize: 16 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { flex: 1, minWidth: 0, borderWidth: 1.5, borderColor: LINE, borderRadius: 999, paddingVertical: 10, paddingHorizontal: 16, fontSize: 16, backgroundColor: '#ffffff' },
  micBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: SOFT, borderWidth: 1.5, borderColor: GREEN_2, alignItems: 'center', justifyContent: 'center' },
  micBtnOn: { backgroundColor: '#fee2e2', borderColor: '#dc2626' },
  micText: { fontSize: 22 },
  ghostBtn: { borderWidth: 1.5, borderColor: GREEN_2, borderRadius: 999, paddingVertical: 10, alignItems: 'center', marginTop: 10 },
  ghostBtnText: { color: GREEN, fontWeight: 'bold', fontSize: 15 },
  sendBtn: { backgroundColor: GREEN, borderRadius: 999, paddingVertical: 10, paddingHorizontal: 18 },
  sendText: { color: '#ffffff', fontWeight: 'bold', fontSize: 15 },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  thumb: { width: 64, height: 64, borderRadius: 10, backgroundColor: SOFT },
  wdCard: { borderWidth: 1.5, borderColor: LINE, borderRadius: 14, padding: 12, marginBottom: 8, backgroundColor: '#ffffff' },
  wdNo: { fontWeight: 'bold', color: GREEN, fontSize: 15 },
  wdLine: { fontSize: 14, color: '#1d2a22', marginTop: 2 },
  muted: { fontSize: 13, color: '#52645a', marginBottom: 6 },
  summary: { backgroundColor: '#ffffff', borderRadius: 18, borderWidth: 1, borderColor: LINE, padding: 16, marginTop: 8 },
  summaryTitle: { fontSize: 18, fontWeight: 'bold', color: GREEN, marginBottom: 8 },
  summaryRow: { flexDirection: 'row', paddingVertical: 6, borderTopWidth: 1, borderTopColor: '#eef5ef', gap: 10 },
  summaryKey: { width: 110, fontSize: 14, color: '#52645a' },
  summaryVal: { flex: 1, fontSize: 15, color: '#1d2a22' },
  warn: { fontSize: 14, color: '#9a3412', marginVertical: 8 },
});
