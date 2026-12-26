// อ่านรายละเอียดบันทึกกิจกรรม ทั้งแบบฟอร์มเดิม (input เดียว) และแบบแชท (หลายกิจกรรม/หลายปัจจัย)

const num = (n) => (n === null || n === undefined || n === '' ? '' : String(Number(n)));

// ปัจจัยทั้งหมดของบันทึก · แชท = inputs[] · ฟอร์มเดิม = input เดียว
export function logInputs(log) {
  if (Array.isArray(log?.inputs) && log.inputs.length) return log.inputs;
  const inp = log?.input;
  if (inp && !inp.notDone && inp.type) return [inp];
  return [];
}

export const inputSourceLabel = (source) => (source === 'กลุ่ม/สหกรณ์' ? 'เบิกจากกลุ่ม' : source || '');

export function inputQuantity(inp) {
  if (inp?.amount !== undefined && inp?.amount !== null && inp?.amount !== '') return `${num(inp.amount)} ${inp.unit || ''}`.trim();
  return inp?.quantity || '';
}

// "ปุ๋ยหมัก 2 กระสอบ · 2 ไร่ · ซื้อ"
export function describeInput(inp) {
  return [
    [inp?.type, inputQuantity(inp)].filter(Boolean).join(' '),
    inp?.areaRai ? `${num(inp.areaRai)} ไร่` : '',
    inputSourceLabel(inp?.source),
  ].filter(Boolean).join(' · ');
}

// รายละเอียดกิจกรรมทีละบรรทัด · ไม่มี activities[] ใช้ activityNote เดิม
export function describeActivities(log) {
  if (!Array.isArray(log?.activities) || !log.activities.length) return log?.activityNote || '';
  return log.activities.map((act) => {
    const detail = [act.method, act.variety, act.areaRai ? `${num(act.areaRai)} ไร่` : '', act.note].filter(Boolean).join(' ');
    return detail ? `${act.name}: ${detail}` : act.name;
  }).join('\n');
}

export function logReceiptNos(log) {
  return logInputs(log).map((inp) => inp.receiptNo).filter(Boolean);
}

export function logReceiptPhotoCount(log) {
  return logInputs(log).reduce((sum, inp) => sum + (inp.receiptPhotos?.length || 0), 0);
}
