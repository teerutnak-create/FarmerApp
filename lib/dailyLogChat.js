// ตัวคุมแชทบันทึกกิจกรรมประจำวัน (ไม่ผูกกับหน้าจอ ทดสอบแยกได้)
//   createDraft()          → ร่างบันทึกเปล่า
//   nextQuestion(draft)    → คำถามข้อถัดไป (null = ครบแล้ว)
//   answerQuestion(draft, q, value) → ร่างใหม่หลังตอบ
//   toLogData(draft)       → ข้อมูลบันทึกรูปแบบเดียวกับฟอร์ม (บันทึกด้วยฟังก์ชันเดิมได้เลย)
// หลักการ: ถามเป็นต้นไม้ ไล่ลงตามกิ่งของคำตอบจนสุดปลาย แล้วจบ (ไม่ต้องครบทุกหมวดของฟอร์ม)
//   ช่องที่ตอบไปแล้ว (รวมที่เติมให้จากประโยคเดียวกัน) จะไม่ถามซ้ำ
// ค่า null = ผู้ใช้กดข้าม/ไม่มี (ถือว่าตอบแล้ว) · undefined = ยังไม่ได้ถาม
import {
  ACTIVITY_OPTIONS, FERTILIZER_TYPES, GMO_OPTIONS, INPUT_SOURCES, INPUT_UNITS,
  PLANTING_METHODS, PLOT_OPTIONS, RICE_VARIETIES, SEED_TREATMENT_OPTIONS, SELF_MADE_FORMULAS,
  TILLAGE_METHODS, WATER_LEVELS, WATER_SOURCES, WEED_METHODS, WORKER_TYPES,
  ACTIVITY_SYNONYMS, FORMULA_SYNONYMS, INPUT_SYNONYMS, MACHINERY_SYNONYMS, PLANTING_SYNONYMS, RICE_SYNONYMS,
  SOURCE_SYNONYMS, TILLAGE_SYNONYMS, WATER_LEVEL_SYNONYMS, WATER_SYNONYMS, WEED_SYNONYMS, WORKER_SYNONYMS,
} from '../data/dailyLogQuestions';

const clone = (v) => JSON.parse(JSON.stringify(v));
const pad = (n) => String(n).padStart(2, '0');
export const formatThaiDate = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear() + 543}`;

// ctx.member = เป็นสมาชิกวิสาหกิจ (มีระบบเบิก) · ไม่ใช่สมาชิก จะไม่เห็นอะไรเกี่ยวกับการเบิกเลย
export const createDraft = (ctx = {}) => ({
  member: Boolean(ctx.member),
  date: undefined,
  plot: undefined,
  activityNames: undefined, // ['ปลูก', 'ใส่ปุ๋ย', 'ซ่อมคันนา']
  activities: [], // [{ name, method, variety, areaRai, note }]
  inputs: [], // [{ forActivity, type, amount, unit, areaRai, seedTreatment, gmoStatus, source, receiptNo, receiptPhotos, receiptIds, withdrawalReceipt, note }]
  moreInputs: {}, // { [จำนวนปุ๋ยตอนถาม]: true/false } ใส่ปุ๋ยอย่างอื่นอีกไหม
  selfMade: { used: undefined },
  water: { used: undefined },
  worker: {}, // { machinery, machineryBy (กิ่งที่ถามเครื่องจักร), type, cleanedBeforeUse }
  additionalActivity: undefined,
  photos: undefined,
  warnings: [],
});

// ---------- อ่าน/เขียนค่าตาม path ----------
const getAt = (obj, path) => path.reduce((o, k) => (o === undefined || o === null ? undefined : o[k]), obj);
const setAt = (obj, path, value) => {
  let o = obj;
  path.slice(0, -1).forEach((k) => {
    if (o[k] === undefined || o[k] === null) o[k] = {};
    o = o[k];
  });
  o[path[path.length - 1]] = value;
};

// ---------- รายการคำถามตามสถานะร่างปัจจุบัน ----------
// kind: choice (เลือก 1) | multi (เลือกหลายอย่าง) | number | text | photo | yesno | date
//       withdrawal (เลือกใบเสร็จการเบิกออนไลน์ ค่า = { id, receipt_no, title })
const q = (id, section, text, kind, path, extra = {}) => ({ id, section, text, kind, path, ...extra });

// ---------- ต้นไม้คำถาม ----------
// ราก: วันที่ → แปลง → "วันนี้ทำอะไรบ้าง" (เลือกได้หลายอย่าง)
// แต่ละคำตอบมีกิ่งของตัวเอง ถามไล่ลงไปจนสุดปลายกิ่ง แล้วจบ · หมวดที่ไม่อยู่ในกิ่งไหนเลย = ไม่ได้ทำ
//   เตรียมดิน   → วิธี → กี่ไร่ → เครื่องจักร → (ใช้เครื่อง) ของใคร → ล้างก่อนใช้ไหม
//   ปลูก        → วิธี → พันธุ์ → กี่ไร่ → เมล็ดกี่กิโล → คลุกยา → GMO → ซื้อ/เบิก → ใบเสร็จ
//                 (ดำ/หยอด) → ใช้รถดำนา/หยอดไหม → ของใคร → ล้างก่อนใช้ไหม
//   ใส่ปุ๋ย      → ปุ๋ยอะไร → เท่าไหร่ → กี่ไร่ → ซื้อ/เบิก → ใบเสร็จ → ใส่อย่างอื่นอีกไหม (วนกิ่งเดิม)
//   กำจัดวัชพืช → วิธี → (เครื่องตัดหญ้า) ของใคร → ล้างก่อนใช้ไหม
//   ให้น้ำ       → น้ำจากไหน → (บ่อ) ระดับน้ำในบ่อ
//   ใช้น้ำหมัก   → สูตร → สัดส่วน → วัตถุดิบซื้อ/เบิก → ใบเสร็จ → แจ้ง ICS
//   อื่นๆ        → เล่าสั้นๆ
export const SELF_MADE_ACTIVITY = 'ใช้น้ำหมัก/สารชีวภัณฑ์';
const ROOT_OPTIONS = [...ACTIVITY_OPTIONS, SELF_MADE_ACTIVITY];
const ROOT_SYNONYMS = { ...ACTIVITY_SYNONYMS, [SELF_MADE_ACTIVITY]: ['น้ำหมัก', 'ฉีดน้ำหมัก', 'ฮอร์โมน', 'ชีวภัณฑ์', 'สารชีวภาพ', 'ไตรโคเดอร์มา'] };
const OWNER_LABELS = { ทำเองในครัวเรือน: 'ของตัวเอง ทำเอง', จ้างแรงงาน: 'จ้างมาทำ', กลุ่มวานแรง: 'ยืมกลุ่ม / ลงแขก' };
const OWNER_SYNONYMS = { ...WORKER_SYNONYMS, ทำเองในครัวเรือน: [...(WORKER_SYNONYMS.ทำเองในครัวเรือน || []), 'ของตัวเอง', 'ของเรา', 'ตัวเอง'], จ้างแรงงาน: ['จ้าง', 'เช่า'], กลุ่มวานแรง: [...(WORKER_SYNONYMS.กลุ่มวานแรง || []), 'ยืม', 'กลุ่ม'] };

const WITHDRAW_SOURCE = 'กลุ่ม/สหกรณ์';
// สมาชิก: ซื้อ / เบิกจากกลุ่ม ขึ้นก่อน · ไม่ใช่สมาชิก: ไม่มีตัวเลือกเบิก
const sourceOptions = (draft) => (draft.member
  ? ['ซื้อ', WITHDRAW_SOURCE, ...INPUT_SOURCES.filter((o) => o !== 'ซื้อ' && o !== WITHDRAW_SOURCE)]
  : ['ซื้อ', ...INPUT_SOURCES.filter((o) => o !== 'ซื้อ' && o !== WITHDRAW_SOURCE)]);
export const sourceLabel = (value) => (value === WITHDRAW_SOURCE ? 'เบิกจากกลุ่ม' : value);

// กิ่งปัจจัย 1 รายการ (เมล็ดพันธุ์/ปุ๋ย)
const inputBranch = (draft, i) => {
  const list = [];
  const inp = draft.inputs[i];
  const p = ['inputs', i];
  const seed = inp.type === 'เมล็ดพันธุ์';
  const label = seed ? 'เมล็ดพันธุ์' : (inp.type || 'ปุ๋ย');
  if (!seed) {
    list.push(q(`in${i}.type`, 'ปุ๋ยและปัจจัย', 'ใส่ปุ๋ยอะไรครับ เช่น ปุ๋ยหมัก ปุ๋ยคอก ขี้วัว หรือแหนแดง', 'choice', [...p, 'type'], { options: FERTILIZER_TYPES, synonyms: INPUT_SYNONYMS, allowOther: true }));
  }
  list.push(q(`in${i}.amount`, 'ปุ๋ยและปัจจัย', seed ? 'ใช้เมล็ดพันธุ์กี่กิโลครับ เช่น 15 กิโล' : `ใส่${label}ไปเท่าไหร่ครับ เช่น 2 กระสอบ หรือ 50 กิโล`, 'number', [...p, 'amount'], {
    unitPath: [...p, 'unit'], units: seed ? ['กก.', 'ถัง'] : INPUT_UNITS, defaultUnit: seed ? 'กก.' : 'กระสอบ', skippable: true,
  }));
  if (!seed) {
    list.push(q(`in${i}.areaRai`, 'ปุ๋ยและปัจจัย', `ใส่${label}ไปกี่ไร่ครับ เช่น 2 ไร่ หรือทั้งแปลง`, 'number', [...p, 'areaRai'], { unit: 'ไร่', skippable: true }));
  } else {
    list.push(q(`in${i}.seedTreatment`, 'ปุ๋ยและปัจจัย', 'เมล็ดคลุกยาก่อนปลูกไหมครับ เช่น ไม่คลุก หรือคลุกยากันเชื้อรา', 'choice', [...p, 'seedTreatment'], { options: SEED_TREATMENT_OPTIONS }));
    list.push(q(`in${i}.gmoStatus`, 'ปุ๋ยและปัจจัย', 'เมล็ดพันธุ์เป็น GMO ไหมครับ ถ้าไม่แน่ใจตอบว่าไม่แน่ใจได้เลย', 'choice', [...p, 'gmoStatus'], { options: GMO_OPTIONS }));
  }
  list.push(q(`in${i}.source`, 'ปุ๋ยและปัจจัย',
    draft.member ? `${label}ซื้อมาหรือเบิกมาครับ เช่น ซื้อจากร้าน เบิกจากกลุ่ม หรือทำเอง` : `${label}ได้มาจากไหนครับ เช่น ซื้อจากร้าน หรือทำเอง`,
    'choice', [...p, 'source'], { options: sourceOptions(draft), synonyms: SOURCE_SYNONYMS, labels: { [WITHDRAW_SOURCE]: 'เบิกจากกลุ่ม' } }));
  if (inp.source === WITHDRAW_SOURCE && draft.member) {
    list.push(q(`in${i}.withdrawal`, 'ปุ๋ยและปัจจัย', `เลือกใบเบิก${label}ได้เลยครับ ระบบดึงใบเสร็จการเบิกมาให้`, 'withdrawal', [...p, 'withdrawalReceipt'], { section: 'input', skippable: true }));
  }
  if (inp.source === 'ซื้อ') {
    list.push(q(`in${i}.receipt`, 'ปุ๋ยและปัจจัย', 'มีใบเสร็จไหมครับ ถ้ามีถ่ายรูปเก็บไว้ได้เลย ไม่มีก็กดข้ามได้', 'photo', [...p, 'receiptPhotos'], { receipt: 'input', skippable: true }));
    list.push(q(`in${i}.receiptNo`, 'ปุ๋ยและปัจจัย', 'เลขที่ใบเสร็จเท่าไหร่ครับ เช่น INV-0012 ไม่มีกดข้ามได้', 'text', [...p, 'receiptNo'], { skippable: true }));
  }
  return list;
};

// ปลายกิ่งเครื่องจักร: ของใคร → ล้างก่อนใช้ไหม (ถามครั้งเดียว ที่กิ่งแรกที่ใช้เครื่อง)
const machineryLeaf = (draft) => {
  const machinery = draft.worker.machinery;
  if (!machinery || machinery === 'ไม่ใช้') return [];
  return [
    q('worker.owner', 'ผู้ปฏิบัติงานและเครื่องจักร', `${machinery}เป็นของตัวเอง หรือจ้างมาทำครับ`, 'choice', ['worker', 'type'], { options: WORKER_TYPES, labels: OWNER_LABELS, synonyms: OWNER_SYNONYMS }),
    q('worker.cleaned', 'ผู้ปฏิบัติงานและเครื่องจักร', `ล้าง${machinery}ก่อนเข้าแปลงไหมครับ เช่น ล้างดินและคราบปุ๋ยเคมีออก`, 'yesno', ['worker', 'cleanedBeforeUse'], { yes: 'ล้างแล้ว', no: 'ไม่ได้ล้าง' }),
  ];
};

const askMachinery = (draft, i, text, options) => {
  const by = draft.worker.machineryBy;
  if (by !== undefined && by !== i) return [];
  return [
    q(`act${i}.machinery`, 'ผู้ปฏิบัติงานและเครื่องจักร', text, 'choice', ['worker', 'machinery'], { options, synonyms: MACHINERY_SYNONYMS, allowOther: true, machineryBy: i }),
    ...machineryLeaf(draft),
  ];
};

const linkedInputs = (draft, name) => draft.inputs.map((inp, k) => (inp.forActivity === name ? k : -1)).filter((k) => k >= 0);

const activityBranch = (draft, i) => {
  const act = draft.activities[i];
  const p = ['activities', i];
  const list = [];
  switch (act.name) {
    case 'เตรียมดิน':
      list.push(q(`act${i}.method`, 'กิจกรรม', 'เตรียมดินแบบไหนครับ เช่น ไถดะ ไถแปร คราด หรือตีดิน', 'choice', [...p, 'method'], { options: TILLAGE_METHODS, synonyms: TILLAGE_SYNONYMS, allowOther: true }));
      list.push(q(`act${i}.areaRai`, 'กิจกรรม', 'ทำไปกี่ไร่ครับ เช่น 3 ไร่', 'number', [...p, 'areaRai'], { unit: 'ไร่', skippable: true }));
      list.push(...askMachinery(draft, i, 'ใช้เครื่องอะไรครับ เช่น รถไถ ไถเดินตาม หรือไม่ได้ใช้เครื่อง', ['รถไถ', 'ไม่ใช้']));
      break;
    case 'ปลูก':
      list.push(q(`act${i}.method`, 'กิจกรรม', 'ปลูกด้วยวิธีไหนครับ เช่น หว่าน ดำ หยอด หรือโยน', 'choice', [...p, 'method'], { options: PLANTING_METHODS, synonyms: PLANTING_SYNONYMS, allowOther: true }));
      list.push(q(`act${i}.variety`, 'กิจกรรม', 'ปลูกข้าวพันธุ์อะไรครับ เช่น หอมมะลิ กข6 กข15', 'choice', [...p, 'variety'], { options: RICE_VARIETIES, synonyms: RICE_SYNONYMS, allowOther: true }));
      list.push(q(`act${i}.areaRai`, 'กิจกรรม', 'ปลูกไปกี่ไร่ครับ เช่น 2 ไร่ หรือไร่ครึ่ง', 'number', [...p, 'areaRai'], { unit: 'ไร่', skippable: true }));
      linkedInputs(draft, 'ปลูก').forEach((k) => list.push(...inputBranch(draft, k)));
      if (act.method === 'ดำนา' || act.method === 'หยอด') {
        list.push(...askMachinery(draft, i, `ใช้รถ${act.method === 'ดำนา' ? 'ดำนา' : 'หยอด'}ไหมครับ หรือใช้แรงคน`, ['รถดำนา/หยอด', 'ไม่ใช้']));
      }
      break;
    case 'ใส่ปุ๋ย': {
      const ks = linkedInputs(draft, 'ใส่ปุ๋ย');
      ks.forEach((k) => list.push(...inputBranch(draft, k)));
      list.push(q(`fert.more${ks.length}`, 'ปุ๋ยและปัจจัย', 'ใส่ปุ๋ยหรือปัจจัยอย่างอื่นด้วยไหมครับ เช่น ปุ๋ยคอกอีกกระสอบ', 'yesno', ['moreInputs', String(ks.length)], { yes: 'ใส่อีก', no: 'ไม่มีแล้ว' }));
      break;
    }
    case 'กำจัดวัชพืช':
      list.push(q(`act${i}.method`, 'กิจกรรม', 'กำจัดวัชพืชด้วยวิธีไหนครับ เช่น ถอนมือ ใช้เครื่องตัดหญ้า หรือขังน้ำคุมหญ้า', 'choice', [...p, 'method'], { options: WEED_METHODS, synonyms: WEED_SYNONYMS, allowOther: true }));
      if (draft.worker.machineryBy === i) list.push(...machineryLeaf(draft));
      break;
    case 'ให้น้ำ':
      list.push(q('water.source', 'การจัดการน้ำ', 'ใช้น้ำจากไหนครับ เช่น บ่อในแปลง น้ำชลประทาน หรือสูบด้วยโซลาร์', 'choice', ['water', 'source'], { options: WATER_SOURCES, synonyms: WATER_SYNONYMS, allowOther: true }));
      if (draft.water.source === 'บ่อน้ำประจำแปลง') {
        list.push(q('water.level', 'การจัดการน้ำ', 'น้ำในบ่อตอนนี้เป็นยังไงครับ เช่น ปกติ ลดลง หรือแห้งขอด', 'choice', ['water', 'level'], { options: WATER_LEVELS, synonyms: WATER_LEVEL_SYNONYMS }));
      }
      break;
    case SELF_MADE_ACTIVITY:
      list.push(q('selfMade.formula', 'น้ำหมัก/สารทำเอง', 'ใช้สูตรอะไรครับ เช่น น้ำหมักชีวภาพ หรือน้ำหมักมูลหมู', 'choice', ['selfMade', 'formula'], { options: SELF_MADE_FORMULAS, synonyms: FORMULA_SYNONYMS, allowOther: true }));
      list.push(q('selfMade.ratio', 'น้ำหมัก/สารทำเอง', 'วัตถุดิบและสัดส่วนคร่าวๆ เช่น ปลา 3 : กากน้ำตาล 1', 'text', ['selfMade', 'ratio'], { skippable: true }));
      list.push(q('selfMade.rawSource', 'น้ำหมัก/สารทำเอง',
        draft.member ? 'วัตถุดิบซื้อมาหรือเบิกมาครับ เช่น ซื้อกากน้ำตาลจากร้าน เบิกจากกลุ่ม หรือมีอยู่แล้ว' : 'วัตถุดิบซื้อมาไหมครับ เช่น ซื้อกากน้ำตาลจากร้าน หรือมีอยู่แล้ว',
        'choice', ['selfMade', 'rawSource'], { options: draft.member ? ['ซื้อ', WITHDRAW_SOURCE, 'มีอยู่แล้ว'] : ['ซื้อ', 'มีอยู่แล้ว'], synonyms: { ...SOURCE_SYNONYMS, มีอยู่แล้ว: ['มีอยู่', 'ของเก่า', 'เหลือ'] }, labels: { [WITHDRAW_SOURCE]: 'เบิกจากกลุ่ม' } }));
      if (draft.selfMade.rawSource === 'ซื้อ') {
        list.push(q('selfMade.receipt', 'น้ำหมัก/สารทำเอง', 'มีใบเสร็จไหมครับ ถ้ามีถ่ายรูปเก็บไว้ได้เลย ไม่มีก็กดข้ามได้', 'photo', ['selfMade', 'receiptPhotos'], { receipt: 'selfMade', skippable: true }));
      }
      if (draft.selfMade.rawSource === WITHDRAW_SOURCE && draft.member) {
        list.push(q('selfMade.withdrawal', 'น้ำหมัก/สารทำเอง', 'เลือกใบเบิกวัตถุดิบได้เลยครับ ระบบดึงใบเสร็จการเบิกมาให้', 'withdrawal', ['selfMade', 'withdrawalReceipt'], { section: 'selfMade', skippable: true }));
      }
      list.push(q('selfMade.icsRequested', 'น้ำหมัก/สารทำเอง', 'สูตรนี้ต้องแจ้งขออนุญาต ICS ไหมครับ ถ้าเป็นสูตรใหม่ที่ไม่เคยใช้ควรแจ้งครับ', 'yesno', ['selfMade', 'icsRequested'], { yes: 'แจ้งขออนุญาต', no: 'ไม่ต้อง (เคยได้รับอนุญาตแล้ว)' }));
      break;
    default:
      list.push(q(`act${i}.note`, 'กิจกรรม', `เล่า "${act.name}" สั้นๆ หน่อยครับ เช่น ทำตรงไหน ทำไปเท่าไหร่`, 'text', [...p, 'note'], { skippable: true }));
  }
  return list;
};

export function buildQuestions(draft) {
  const list = [
    q('date', 'วันที่และแปลง', 'บันทึกของวันไหนครับ เช่น วันนี้ หรือเมื่อวาน', 'date', ['date']),
    q('plot', 'วันที่และแปลง', 'ทำที่แปลงไหนครับ เช่น แปลงหลัก หรือแปลงที่ 2', 'choice', ['plot'], { options: PLOT_OPTIONS, allowOther: true }),
    q('activities', 'กิจกรรม', 'วันนี้ทำอะไรในแปลงบ้างครับ เช่น หว่านข้าว ใส่ปุ๋ย ถอนหญ้า ฉีดน้ำหมัก (ตอบได้หลายอย่าง)', 'multi', ['activityNames'], { options: ROOT_OPTIONS, synonyms: ROOT_SYNONYMS, allowOther: true }),
  ];
  if (draft.activityNames === undefined) return list;
  draft.activities.forEach((act, i) => list.push(...activityBranch(draft, i).map((qq) => ({ ...qq, branch: i }))));
  return list;
}

const isAnswered = (draft, question) => getAt(draft, question.path) !== undefined;

export function nextQuestion(draft) {
  return buildQuestions(draft).find((question) => !isAnswered(draft, question)) || null;
}

// ความคืบหน้า (ข้อที่ตอบแล้ว / ข้อที่รู้ตอนนี้)
export function progress(draft) {
  const all = buildQuestions(draft);
  const done = all.filter((question) => isAnswered(draft, question)).length;
  return { done, total: all.length };
}

// ---------- ตอบคำถาม ----------
// value: ค่าที่เลือก / ตัวเลข / ข้อความ / รายการรูป · null = ข้าม
// คำถามจำนวน: value = { amount, unit }
export function answerQuestion(draft, question, value) {
  const next = clone(draft);
  if (question.kind === 'number' && question.unitPath) {
    setAt(next, question.path, value === null ? null : value?.amount ?? null);
    if (value?.unit || question.defaultUnit) setAt(next, question.unitPath, value?.unit || question.defaultUnit);
  } else {
    setAt(next, question.path, value);
  }

  if (question.id === 'activities') {
    const names = [...new Set((Array.isArray(value) ? value : [value]).filter(Boolean))];
    next.activityNames = names;
    next.activities = names.map((name) => ({ name }));
    // ปลูก → เมล็ดพันธุ์ 1 รายการ · ใส่ปุ๋ย → ปุ๋ย 1 รายการ
    next.inputs = [];
    if (names.includes('ปลูก')) next.inputs.push({ forActivity: 'ปลูก', type: 'เมล็ดพันธุ์' });
    if (names.includes('ใส่ปุ๋ย')) next.inputs.push({ forActivity: 'ใส่ปุ๋ย' });
    next.moreInputs = {};
    next.selfMade = { used: names.includes(SELF_MADE_ACTIVITY) };
    next.water = { used: names.includes('ให้น้ำ') };
    next.worker = {};
  }

  // ใช้เครื่องตัดหญ้า = ใช้เครื่องจักร → ถามต่อว่าของใคร / ล้างไหม
  const weed = /^act(\d+)\.method$/.exec(question.id);
  if (weed && next.activities[weed[1]]?.name === 'กำจัดวัชพืช' && value === 'เครื่องตัดหญ้า'
    && (next.worker.machinery === undefined || next.worker.machinery === 'ไม่ใช้')) {
    next.worker = { machinery: 'เครื่องตัดหญ้า', machineryBy: Number(weed[1]) };
  }
  if (question.machineryBy !== undefined) next.worker.machineryBy = question.machineryBy;

  const more = /^fert\.more(\d+)$/.exec(question.id);
  if (more && value === true) next.inputs.push({ forActivity: 'ใส่ปุ๋ย' });
  return next;
}

// เติมหลายช่องพร้อมกัน (ใช้กับคำตอบที่ AI แยกให้) · updates: { 'path.a.b': value }
export function applyUpdates(draft, updates) {
  const next = clone(draft);
  Object.entries(updates || {}).forEach(([key, value]) => {
    if (value === undefined) return;
    setAt(next, key.split('.').map((k) => (/^\d+$/.test(k) ? Number(k) : k)), value);
  });
  return next;
}

// ---------- แปลงเป็นข้อมูลบันทึก (รูปแบบเดียวกับฟอร์มเดิม + ช่องใหม่) ----------
const fmtNum = (n) => (n === null || n === undefined || n === '' ? '' : String(Number(n)));

const describeActivity = (act, inputs, selfMade = {}) => {
  const parts = [act.method, act.variety];
  if (act.name === SELF_MADE_ACTIVITY) parts.push(selfMade.formula);
  const seed = act.name === 'ปลูก' ? inputs.find((inp) => inp.forActivity === 'ปลูก') : null;
  if (seed?.amount) parts.push(`${fmtNum(seed.amount)} ${seed.unit || 'กก.'}`);
  if (act.areaRai) parts.push(`${fmtNum(act.areaRai)} ไร่`);
  if (act.name === 'ใส่ปุ๋ย') {
    inputs.filter((inp) => inp.forActivity === 'ใส่ปุ๋ย').forEach((inp) => {
      parts.push([inp.type, inp.amount ? `${fmtNum(inp.amount)} ${inp.unit || ''}`.trim() : '', inp.areaRai ? `${fmtNum(inp.areaRai)} ไร่` : '']
        .filter(Boolean).join(' '));
    });
  }
  if (act.note) parts.push(act.note);
  const detail = parts.filter(Boolean).join(' ');
  return detail ? `${act.name}: ${detail}` : act.name;
};

const toOldInput = (inp) => (inp ? {
  type: inp.type || '',
  source: inp.source || '',
  receiptNo: inp.receiptNo || inp.withdrawalReceipt?.receipt_no || '',
  withdrawalReceiptId: inp.withdrawalReceipt?.id || '',
  receiptPhotos: inp.receiptPhotos || [],
  receiptIds: inp.receiptIds || [],
  seedTreatment: inp.type === 'เมล็ดพันธุ์' ? inp.seedTreatment || '' : '',
  gmoStatus: inp.type === 'เมล็ดพันธุ์' ? inp.gmoStatus || '' : '',
  quantity: inp.amount ? `${fmtNum(inp.amount)} ${inp.unit || ''}`.trim() : '',
  note: inp.note || '',
} : null);

export function toLogData(draft, now = new Date()) {
  const inputs = (draft.inputs || []).filter((inp) => inp.type);
  const first = toOldInput(inputs[0]);
  const water = draft.water || {};
  const waterDone = Boolean(water.source);
  const selfMade = draft.selfMade || {};
  const selfMadeUsed = selfMade.used === true;
  const worker = draft.worker || {};
  const names = draft.activityNames || [];

  return {
    date: draft.date || formatThaiDate(now),
    plot: draft.plot || '',
    activity: names.join(', '),
    activityNote: (draft.activities || []).map((act) => describeActivity(act, inputs, draft.selfMade)).join(' · '),
    activities: (draft.activities || []).map((act) => ({
      name: act.name,
      method: act.method || '',
      variety: act.variety || '',
      areaRai: act.areaRai ?? null,
      note: act.note || '',
    })),
    input: first
      ? { ...first, notDone: false, photoUris: [] }
      : { type: '', source: '', receiptNo: '', quantity: '', note: '', notDone: true, photoUris: [], receiptPhotos: [], receiptIds: [] },
    inputs: inputs.map((inp) => ({
      ...toOldInput(inp),
      amount: inp.amount ?? null,
      unit: inp.unit || '',
      areaRai: inp.areaRai ?? null,
      forActivity: inp.forActivity || '',
    })),
    selfMade: {
      formula: selfMadeUsed ? selfMade.formula || '' : '',
      ratio: selfMadeUsed ? selfMade.ratio || '' : '',
      icsRequested: selfMadeUsed && selfMade.icsRequested === true,
      receiptPhotos: selfMadeUsed ? selfMade.receiptPhotos || [] : [],
      receiptIds: selfMadeUsed ? selfMade.receiptIds || [] : [],
      rawSource: selfMadeUsed ? selfMade.rawSource || '' : '',
      receiptNo: selfMadeUsed ? selfMade.withdrawalReceipt?.receipt_no || '' : '',
      withdrawalReceiptId: selfMadeUsed ? selfMade.withdrawalReceipt?.id || '' : '',
      note: '',
      notDone: !selfMadeUsed,
      photoUris: [],
    },
    water: {
      source: waterDone ? water.source || '' : '',
      level: waterDone ? water.level || '' : '',
      note: '',
      notDone: !waterDone,
      photoUris: [],
    },
    worker: worker.type || '',
    workerNote: '',
    workerNotDone: !worker.type,
    machinery: worker.machinery || '',
    cleanedBeforeUse: worker.cleanedBeforeUse === true,
    workerPhotoUris: [],
    additionalActivity: draft.additionalActivity || '',
    additionalActivityPhotoUris: draft.photos || [],
    warnings: draft.warnings || [],
    category: 'ACTIVITY',
    recordedVia: 'chat',
    timestamp: now.toISOString(),
  };
}
