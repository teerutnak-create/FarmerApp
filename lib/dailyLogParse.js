// อ่านคำตอบที่พิมพ์/พูดมาในแชท แบบไม่ต้องใช้เน็ต (เทียบคำ + แปลงตัวเลข)
//   parseAnswer(question, text) → { value } | { error }
//   extractExtras(draft, question, text) → { 'path.a.b': value } สำหรับข้อถัดไปที่ตอบมาในประโยคเดียวกัน
import { UNIT_SYNONYMS } from '../data/dailyLogQuestions';
import { buildQuestions } from './dailyLogChat';

const THAI_DIGITS = '๐๑๒๓๔๕๖๗๘๙';
const squash = (t) => String(t || '')
  .replace(/[๐-๙]/g, (d) => String(THAI_DIGITS.indexOf(d)))
  .toLowerCase()
  .replace(/\s+/g, '');

// หาคำที่ตรง โดยให้คำยาวชนะก่อน และคำที่ใช้แล้วไม่นับซ้ำ (เช่น "หว่านปุ๋ย" ไม่นับเป็น "หว่าน")
function findMatches(text, options, synonyms = {}) {
  const t = squash(text);
  const words = [];
  options.forEach((opt) => {
    [opt, ...(synonyms[opt] || [])].forEach((w) => {
      const sw = squash(w);
      if (sw) words.push({ opt, sw });
    });
  });
  words.sort((a, b) => b.sw.length - a.sw.length);
  const used = new Array(t.length).fill(false);
  const found = [];
  words.forEach(({ opt, sw }) => {
    let from = 0;
    for (;;) {
      const at = t.indexOf(sw, from);
      if (at < 0) break;
      const free = !used.slice(at, at + sw.length).some(Boolean);
      if (free) {
        for (let k = at; k < at + sw.length; k++) used[k] = true;
        found.push({ opt, at });
      }
      from = at + 1;
    }
  });
  found.sort((a, b) => a.at - b.at);
  return [...new Set(found.map((f) => f.opt))];
}

export const matchOne = (text, options, synonyms) => findMatches(text, options, synonyms)[0] || null;
export const matchAll = (text, options, synonyms) => findMatches(text, options, synonyms);

// ---------- ตัวเลข ----------
const UNITS_TH = { หนึ่ง: 1, เอ็ด: 1, สอง: 2, สาม: 3, สี่: 4, ห้า: 5, หก: 6, เจ็ด: 7, แปด: 8, เก้า: 9 };
const WORD_NUM = /((?:หนึ่ง|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า)?ร้อย)?((?:ยี่|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า)?สิบ)?(หนึ่ง|เอ็ด|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า)?/;

function wordToNumber(w) {
  const m = WORD_NUM.exec(w);
  if (!m || !m[0]) return null;
  let n = 0;
  if (m[1]) n += (UNITS_TH[m[1].replace('ร้อย', '')] || 1) * 100;
  if (m[2]) { const head = m[2].replace('สิบ', ''); n += (head === 'ยี่' ? 2 : UNITS_TH[head] || 1) * 10; }
  if (m[3]) n += UNITS_TH[m[3]];
  return n;
}

// ตัวเลขตัวแรกในข้อความ · รองรับ 1.5, ๑๕, สิบห้า, ไร่ครึ่ง, ครึ่งไร่
export function parseNumber(text, unitWord = '') {
  const t = squash(text);
  const u = squash(unitWord);
  if (u && t.includes(`ครึ่ง${u}`) && !new RegExp(`\\d${u}`).test(t)) return 0.5;
  let base = null;
  const digit = /(\d+(?:[.,]\d+)?)/.exec(t);
  if (digit) base = Number(digit[1].replace(',', '.'));
  else {
    const word = t.match(/(?:(?:หนึ่ง|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า)?ร้อย)?(?:(?:ยี่|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า)?สิบ)?(?:หนึ่ง|เอ็ด|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า)?/g)?.find(Boolean);
    if (word) base = wordToNumber(word);
  }
  const half = u ? t.includes(`${u}ครึ่ง`) : t.includes('ครึ่ง');
  if (base === null) return half && u && t.includes(u) ? 1.5 : (t.includes('ครึ่ง') ? 0.5 : null);
  return half ? base + 0.5 : base;
}

// ตัวเลขที่อยู่หน้าคำหน่วย เช่น "15 โล" ใน "หว่านมะลิ ไร่ครึ่ง 15 โล"
export function numberBeforeUnit(text, unitWords) {
  const t = squash(text);
  const num = '(\\d+(?:[.,]\\d+)?|(?:(?:หนึ่ง|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า)?ร้อย)?(?:(?:ยี่|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า)?สิบ)?(?:หนึ่ง|เอ็ด|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า)?)';
  const sorted = [...unitWords].map(squash).filter(Boolean).sort((a, b) => b.length - a.length);
  for (const w of sorted) {
    const esc = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = new RegExp(`${num}${esc}(ครึ่ง)?`).exec(t);
    if (m && (m[1] || m[2])) {
      const base = m[1] ? (/\d/.test(m[1]) ? Number(m[1].replace(',', '.')) : wordToNumber(m[1])) : 1;
      if (base === null) continue;
      return m[2] ? base + 0.5 : base;
    }
    if (w === 'ไร่' && t.includes('ครึ่งไร่')) return 0.5;
  }
  return null;
}

const SKIP_RE = /^(ข้าม|ไม่มี|ไม่รู้|ไม่ทราบ|ไม่ได้ใช้|ไม่ใช้|ไม่ได้ทำ|ไม่ได้|ไม่|-|ผ่าน)$/;
export const isSkip = (text) => SKIP_RE.test(squash(text));

export function parseYesNo(text) {
  const t = squash(text);
  if (/ไม่|ยัง|เปล่า|no/.test(t)) return false;
  if (/ใช่|ใช้|มี|ทำ|ล้าง|แจ้ง|โอเค|ok|ได้|เอา|yes|จัดการ|สูบ/.test(t)) return true;
  return null;
}

const pad = (n) => String(n).padStart(2, '0');
const thaiDate = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear() + 543}`;

export function parseDate(text, now = new Date()) {
  const t = squash(text);
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (/เมื่อวานซืน/.test(t)) { day.setDate(day.getDate() - 2); return thaiDate(day); }
  if (/เมื่อวาน/.test(t)) { day.setDate(day.getDate() - 1); return thaiDate(day); }
  if (/วันนี้/.test(t)) return thaiDate(day);
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(t);
  if (m) {
    let y = Number(m[3]);
    if (y < 100) y += 2500;
    const ce = y >= 2400 ? y - 543 : y;
    const d = new Date(ce, Number(m[2]) - 1, Number(m[1]));
    if (d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[1]) && d <= now) return thaiDate(d);
  }
  return null;
}

const NOT_UNDERSTOOD = 'ยังไม่เข้าใจครับ ลองกดปุ่มด้านล่าง หรือพิมพ์ใหม่อีกที';

export function parseAnswer(question, text, now = new Date()) {
  const raw = String(text || '').trim();
  if (!raw) return { error: NOT_UNDERSTOOD };
  if (question.skippable && isSkip(raw)) return { value: null };
  switch (question.kind) {
    case 'date': {
      const d = parseDate(raw, now);
      return d ? { value: d } : { error: 'ระบุวันแบบ วันนี้ เมื่อวาน หรือ 25/12/2569 ได้เลยครับ' };
    }
    case 'choice': {
      const hit = matchOne(raw, question.options || [], question.synonyms);
      if (hit) return { value: hit };
      return question.allowOther ? { value: raw } : { error: NOT_UNDERSTOOD };
    }
    case 'multi': {
      const hits = matchAll(raw, question.options || [], question.synonyms);
      if (hits.length) return { value: hits };
      return question.allowOther ? { value: [raw] } : { error: NOT_UNDERSTOOD };
    }
    case 'number': {
      if (question.unitPath) {
        const unit = matchOne(raw, question.units || [], UNIT_SYNONYMS);
        const amount = parseNumber(raw);
        if (amount === null) return { error: 'บอกเป็นตัวเลขได้เลยครับ เช่น 2 กระสอบ' };
        return { value: { amount, unit: unit || question.defaultUnit } };
      }
      const n = parseNumber(raw, question.unit || '');
      return n === null ? { error: `บอกเป็นตัวเลขได้เลยครับ เช่น 2 ${question.unit || ''}`.trim() } : { value: n };
    }
    case 'yesno': {
      const yn = parseYesNo(raw);
      return yn === null ? { error: NOT_UNDERSTOOD } : { value: yn };
    }
    case 'text':
      return { value: raw };
    default:
      return { error: 'ข้อนี้กดปุ่มด้านล่างได้เลยครับ' };
  }
}

// ข้อถัดไปที่ตอบมาในประโยคเดียวกัน (ดูเฉพาะข้อในกลุ่มเดียวกัน ไม่ข้ามไปหมวดอื่น)
const STOP_AT = /^(moreInputs|selfMade\.used|water\.used|worker\.|additional|photos)/;
const UNIT_WORDS = (units) => units.flatMap((u) => [u, ...(UNIT_SYNONYMS[u] || [])]);

export function extractExtras(draft, question, text) {
  const list = buildQuestions(draft);
  const start = list.findIndex((qq) => qq.id === question.id);
  if (start < 0) return {};
  const updates = {};
  for (const qq of list.slice(start + 1, start + 8)) {
    if (STOP_AT.test(qq.id)) break;
    const key = qq.path.join('.');
    const current = qq.path.reduce((o, k) => (o == null ? undefined : o[k]), draft);
    if (current !== undefined) continue;
    if (qq.kind === 'choice') {
      const hit = matchOne(text, qq.options || [], qq.synonyms);
      if (hit && hit !== matchOne(text, question.options || [], question.synonyms)) updates[key] = hit;
    } else if (qq.kind === 'number' && qq.unitPath) {
      const units = qq.units || [];
      for (const u of units) {
        const n = numberBeforeUnit(text, [u, ...(UNIT_SYNONYMS[u] || [])]);
        if (n !== null) { updates[key] = n; updates[qq.unitPath.join('.')] = u; break; }
      }
    } else if (qq.kind === 'number' && qq.unit) {
      const n = numberBeforeUnit(text, [qq.unit]);
      if (n !== null) updates[key] = n;
    }
  }
  return updates;
}

export const _test = { squash, wordToNumber, UNIT_WORDS };
