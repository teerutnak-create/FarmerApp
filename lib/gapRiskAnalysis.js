import { logInputs } from './logDetails';

// วิเคราะห์ความเสี่ยงในการไม่ผ่านมาตรฐาน GAP จากพฤติกรรมการบันทึกข้อมูลของเกษตรกร
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const parseTime = (log) => {
  const ts = Date.parse(log?.time || log?.recordedAt || '');
  return Number.isNaN(ts) ? null : ts;
};

const isDaily = (log) =>
  log?.category === 'ACTIVITY' ||
  log?.type === 'บันทึกกิจกรรมประจำวัน' ||
  log?.type === 'เจ้าหน้าที่ลงบันทึกแทน';

const isRiskLog = (log) =>
  log?.category === 'RISK' || log?.type === 'ความเสี่ยงและสิ่งแวดล้อม';

const isSensorLog = (log) =>
  log?.type === 'วัดความชื้น' ||
  (log?.category === 'SENSOR' && log?.moisture !== undefined) ||
  log?.moisture !== undefined;

const isPlotLog = (log) => log?.type === 'ข้อมูลแปลง';
const isYieldLog = (log) => log?.type === 'ผลผลิต' || log?.type === 'บันทึกผลผลิต';

export function analyzeGapRisk(logs = [], nowMs = Date.now()) {
  const safeLogs = Array.isArray(logs) ? logs : [];
  const dailyLogs = safeLogs.filter(isDaily);
  const riskLogs = safeLogs.filter(isRiskLog);
  const sensorLogs = safeLogs.filter(isSensorLog);
  const plotLogs = safeLogs.filter(isPlotLog);
  const yieldLogs = safeLogs.filter(isYieldLog);

  const issues = [];
  let score = 0;

  const addIssue = (item) => {
    score += item.points;
    issues.push(item);
  };

  // 1. ความถี่ในการบันทึกกิจกรรมประจำวัน
  if (dailyLogs.length === 0) {
    addIssue({
      key: 'no-daily',
      severity: 'high',
      points: 30,
      title: 'ยังไม่มีบันทึกกิจกรรมประจำวัน',
      reason: 'มาตรฐาน GAP ต้องมีบันทึกการดูแลแปลงอย่างต่อเนื่องเพื่อตรวจสอบย้อนกลับได้',
      fix: 'เริ่มบันทึกกิจกรรมประจำวันอย่างน้อยสัปดาห์ละ 1–2 ครั้ง เช่น การให้น้ำ ปุ๋ย การกำจัดวัชพืช',
    });
  } else {
    const latestTs = dailyLogs.reduce((max, l) => {
      const t = parseTime(l);
      return t && t > max ? t : max;
    }, 0);
    const daysSince = latestTs ? Math.floor((nowMs - latestTs) / MS_PER_DAY) : null;
    if (daysSince !== null && daysSince >= 14) {
      addIssue({
        key: 'stale-14',
        severity: 'high',
        points: 25,
        title: `ขาดการบันทึกมานาน ${daysSince} วัน`,
        reason: 'ช่วงข้อมูลขาดหายเกิน 14 วัน เสี่ยงถูกตั้งข้อสังเกตระหว่างตรวจประเมิน GAP/ICS',
        fix: 'เข้าไปบันทึกกิจกรรมล่าสุดและย้อนทบทวนงานที่ทำในแปลงช่วง 2 สัปดาห์ที่ผ่านมา',
      });
    } else if (daysSince !== null && daysSince >= 7) {
      addIssue({
        key: 'stale-7',
        severity: 'medium',
        points: 15,
        title: `ไม่ได้บันทึกกิจกรรมมาแล้ว ${daysSince} วัน`,
        reason: 'เริ่มมีช่วงว่างของบันทึกเกิน 7 วัน',
        fix: 'บันทึกกิจกรรมล่าสุดภายในวันนี้เพื่อให้ข้อมูลต่อเนื่องสม่ำเสมอ',
      });
    }
  }

  // 2. ความครบถ้วนของบันทึกกิจกรรมประจำวัน
  const incompleteDaily = dailyLogs.filter(
    (l) => !l.plot || !l.activity || (!l.water?.notDone && !l.water?.source)
  );
  if (incompleteDaily.length > 0) {
    addIssue({
      key: 'incomplete-daily',
      severity: 'medium',
      points: Math.min(20, 8 + incompleteDaily.length * 3),
      title: `มีบันทึกกิจกรรมไม่ครบ ${incompleteDaily.length} รายการ`,
      reason: 'บางรายการยังไม่ระบุแปลงนา กิจกรรมหลัก หรือแหล่งน้ำที่ใช้',
      fix: 'เปิดหน้า "ประวัติ" แล้วแก้ไขรายการที่ยังขาดแปลงนา กิจกรรม หรือการจัดการน้ำให้ครบ',
    });
  }

  // 3. ปัจจัยการผลิตขาดแหล่งที่มา / ใบเสร็จ
  const missingReceipt = dailyLogs.filter(
    (l) => logInputs(l).some((inp) => !inp.source || !(inp.receiptNo || inp.receiptPhotos?.length))
  );
  if (missingReceipt.length > 0) {
    addIssue({
      key: 'missing-receipt',
      severity: 'medium',
      points: 15,
      title: `บันทึกปัจจัยการผลิตขาดแหล่งที่มา/ใบเสร็จ ${missingReceipt.length} รายการ`,
      reason: 'GAP ต้องตรวจสอบย้อนกลับแหล่งซื้อปุ๋ย/เมล็ดพันธุ์และหลักฐานใบเสร็จได้',
      fix: 'ระบุชื่อร้าน/ผู้ขาย เลขที่ใบเสร็จ และแนบรูปใบเสร็จทุกครั้งที่ซื้อปัจจัยการผลิต',
    });
  }

  // 4. ความเสี่ยงและประวัติสารเคมี
  const activeChem = plotLogs.some((l) => String(l.chem || '').includes('ยังใช้อยู่'));
  if (activeChem) {
    addIssue({
      key: 'active-chem',
      severity: 'high',
      points: 25,
      title: 'พบข้อมูลแปลงที่ยังใช้สารเคมี',
      reason: 'การใช้สารเคมีไม่สอดคล้องกับแนวทางลด/งดสารเคมีและต้องมีระยะพักก่อนเก็บเกี่ยว',
      fix: 'หยุดใช้สารเคมีต้องห้าม ทำแนวกันชน และปรึกษาเจ้าหน้าที่ ICS เพื่อวางแผนปรับเปลี่ยนแปลง',
    });
  }

  const highRiskLogs = riskLogs.filter((l) => String(l.level || '').includes('สูง'));
  if (highRiskLogs.length > 0) {
    addIssue({
      key: 'high-risk-events',
      severity: 'high',
      points: 20,
      title: `มีการแจ้งความเสี่ยงระดับสูง ${highRiskLogs.length} ครั้ง`,
      reason: 'เหตุการณ์ความเสี่ยงสูงที่ยังไม่ได้จัดการอาจกระทบคุณภาพและความปลอดภัยของผลผลิต',
      fix: 'ตรวจสอบแนวทางจัดการในหน้าบันทึกความเสี่ยง ถ่ายหลักฐานการแก้ไข และแจ้งเจ้าหน้าที่ลงตรวจ',
    });
  }

  // 5. การวัดความชื้น ข้อมูลแปลง และผลผลิต (Traceability)
  if (sensorLogs.length === 0) {
    addIssue({
      key: 'no-moisture',
      severity: 'low',
      points: 10,
      title: 'ยังไม่มีข้อมูลการวัดความชื้น',
      reason: 'ขาดหลักฐานควบคุมความชื้นข้าวเปลือกก่อนเก็บเกี่ยว/เก็บรักษา',
      fix: 'บันทึกค่าความชื้นดินหรือความชื้นเมล็ดหลังตากข้าว (เป้าหมายไม่เกิน 15%)',
    });
  }
  if (plotLogs.length === 0) {
    addIssue({
      key: 'no-plot',
      severity: 'low',
      points: 10,
      title: 'ยังไม่มีบันทึกข้อมูลแปลงนา',
      reason: 'ไม่มีข้อมูลพื้นฐานของแปลง เช่น ขนาดพื้นที่ ชนิดดิน และประวัติสารเคมี',
      fix: 'เข้าไปกรอก "ข้อมูลแปลง" ให้ครบทั้งชื่อแปลง จำนวนไร่ ชนิดดิน และประวัติการใช้สารเคมี',
    });
  }
  if (yieldLogs.length === 0) {
    addIssue({
      key: 'no-yield',
      severity: 'low',
      points: 10,
      title: 'ยังไม่มีบันทึกผลผลิตและเลขล็อต',
      reason: 'ไม่สามารถออกเลขล็อตเพื่อการตรวจสอบย้อนกลับถึงแปลงได้',
      fix: 'เมื่อถึงรอบเก็บเกี่ยว ให้บันทึกผลผลิตและเลขล็อตในหน้า "บันทึกผลผลิต"',
    });
  }

  const finalScore = Math.min(100, score);
  const level = finalScore >= 60 ? 'high' : finalScore >= 30 ? 'medium' : 'low';
  const levelLabel = level === 'high' ? 'ความเสี่ยงสูง' : level === 'medium' ? 'ความเสี่ยงปานกลาง' : 'ความเสี่ยงต่ำ';

  return {
    score: finalScore,
    level,
    levelLabel,
    shouldAlert: level === 'high',
    summary: {
      totalLogs: safeLogs.length,
      dailyCount: dailyLogs.length,
      sensorCount: sensorLogs.length,
      plotCount: plotLogs.length,
      yieldCount: yieldLogs.length,
    },
    issues: issues.sort((a, b) => b.points - a.points),
  };
}
