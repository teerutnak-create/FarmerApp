// รายงาน PDF ของเจ้าหน้าที่: สร้างเอกสาร A4 จากข้อมูลในแอป
// - เว็บ: เปิดหน้าต่างพิมพ์ของเบราว์เซอร์ (เลือก "บันทึกเป็น PDF" ได้)
// - มือถือ: สร้างไฟล์ PDF แล้วเปิดเมนูแชร์/บันทึกไฟล์
import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

const A4 = { width: 595, height: 842 };

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const toDate = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const formatDate = (value) => {
  const date = toDate(value);
  return date ? date.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' }) : '-';
};

const formatDateTime = (value) => {
  const date = toDate(value);
  return date
    ? date.toLocaleString('th-TH', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' })
    : '-';
};

const toMoisture = (log) => {
  const value = Number.parseFloat(log?.moisture);
  return Number.isFinite(value) ? value : null;
};

const describeLog = (log) =>
  log.activity || log.summary || log.type || '-';

const noteOf = (log) =>
  log.activityNote || log.input?.type || log.note || (log.summary && log.summary !== describeLog(log) ? log.summary : '') || '-';

// สรุปรายเกษตรกร: จำนวนบันทึก บันทึกล่าสุด ความชื้นล่าสุด และความครบถ้วน (มีทั้งกิจกรรมและค่าความชื้น)
const summarizeFarmers = (farmers, logs) =>
  farmers.map((farmer) => {
    const own = logs
      .filter((log) => log.farmerId === farmer.id)
      .sort((a, b) => (toDate(b.time)?.getTime() || 0) - (toDate(a.time)?.getTime() || 0));
    const latest = own[0];
    const hasActivity = own.some((log) => log.activity || log.type);
    const latestMoisture = own.map(toMoisture).find((value) => value !== null) ?? null;
    return {
      id: farmer.id,
      name: farmer.name || farmer.id,
      count: own.length,
      latest: latest ? formatDate(latest.time) : '-',
      moisture: latestMoisture,
      complete: hasActivity && latestMoisture !== null,
    };
  });

export const buildOfficerReportHtml = ({ officerName, groupName, farmers, logs, gapFor = () => null, afl = [], sales = [], now = new Date() }) => {
  const rows = summarizeFarmers(farmers, logs);
  const sortedLogs = [...logs].sort((a, b) => (toDate(b.time)?.getTime() || 0) - (toDate(a.time)?.getTime() || 0));
  const detailLogs = sortedLogs.slice(0, 25);
  const completeCount = rows.filter((row) => row.complete).length;
  const completePct = rows.length ? Math.round((completeCount / rows.length) * 100) : 0;
  const reportNo = `RPT-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
  const issued = now.toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' });
  const gapRows = farmers.map((farmer) => ({ farmer, gap: gapFor(farmer.id) })).filter((row) => row.gap);
  const gapPassedCount = gapRows.filter((row) => row.gap.passed === row.gap.total).length;

  return `<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(`รายงานสรุป ${reportNo}`)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link href="https://fonts.googleapis.com/css2?family=Anuphan:wght@400;600;700&display=swap" rel="stylesheet" />
<style>
  @page { size: A4; margin: 14mm 12mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Anuphan', Tahoma, sans-serif; color: #1e293b; font-size: 12px; line-height: 1.5; margin: 0; }
  .proto { background: #fff7ed; border: 1px solid #fdba74; color: #9a3412; border-radius: 8px; padding: 6px 10px; font-size: 11px; margin-bottom: 12px; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #1565c0; padding-bottom: 10px; }
  .brand { display: flex; gap: 10px; align-items: center; }
  .logo { width: 46px; height: 46px; border-radius: 12px; background: #1565c0; color: #fff; font-size: 24px; font-weight: 700; display: flex; align-items: center; justify-content: center; }
  .brand h1 { font-size: 18px; margin: 0; color: #0f172a; }
  .brand p { margin: 0; color: #475569; font-size: 12px; }
  .meta { text-align: right; font-size: 11px; color: #475569; }
  .meta strong { color: #0f172a; }
  .kpis { display: flex; gap: 8px; margin: 14px 0; }
  .kpi { flex: 1; border: 1px solid #dbeafa; background: #f0f7ff; border-radius: 10px; padding: 8px 10px; }
  .kpi .n { font-size: 20px; font-weight: 700; color: #1565c0; }
  .kpi .l { font-size: 11px; color: #475569; }
  h2 { font-size: 14px; color: #0f172a; margin: 16px 0 6px; padding-left: 8px; border-left: 4px solid #1565c0; }
  table { width: 100%; border-collapse: collapse; }
  th { background: #1565c0; color: #fff; font-weight: 600; font-size: 11px; padding: 6px; text-align: left; }
  td { border-bottom: 1px solid #e2e8f0; padding: 5px 6px; font-size: 11px; vertical-align: top; }
  tr:nth-child(even) td { background: #f8fafc; }
  tr { page-break-inside: avoid; }
  .ok { color: #15803d; font-weight: 700; }
  .warn { color: #b45309; font-weight: 700; }
  .num { text-align: right; white-space: nowrap; }
  .nw { white-space: nowrap; }
  .muted { color: #64748b; }
  .sign { display: flex; gap: 24px; margin-top: 28px; page-break-inside: avoid; }
  .sign div { flex: 1; text-align: center; font-size: 11px; color: #475569; }
  .sign .line { border-bottom: 1px dotted #64748b; height: 34px; margin-bottom: 4px; }
  .foot { margin-top: 18px; border-top: 1px solid #e2e8f0; padding-top: 6px; font-size: 10px; color: #64748b; display: flex; justify-content: space-between; }
</style>
</head>
<body>
  <div class="proto">เอกสารต้นแบบ (Mock-up) จากแอปแปลงใจ · ใช้ประกอบการตรวจภายในของกลุ่ม ไม่ใช่เอกสารราชการหรือใบรับรองจากหน่วยรับรอง</div>

  <div class="head">
    <div class="brand">
      <div class="logo">ป</div>
      <div>
        <h1>รายงานสรุปการบันทึกกิจกรรมและการตรวจแปลง</h1>
        <p>${escapeHtml(groupName)}</p>
      </div>
    </div>
    <div class="meta">
      เลขที่รายงาน <strong>${escapeHtml(reportNo)}</strong><br />
      วันที่ออกรายงาน <strong>${escapeHtml(issued)}</strong><br />
      ผู้จัดทำ <strong>${escapeHtml(officerName)}</strong>
    </div>
  </div>

  <div class="kpis">
    <div class="kpi"><div class="n">${rows.length}</div><div class="l">เกษตรกรในกลุ่ม</div></div>
    <div class="kpi"><div class="n">${logs.length}</div><div class="l">บันทึกกิจกรรมรวม</div></div>
    <div class="kpi"><div class="n">${completePct}%</div><div class="l">บันทึกครบถ้วน (${completeCount}/${rows.length} ราย)</div></div>
    <div class="kpi"><div class="n">${gapPassedCount}/${gapRows.length}</div><div class="l">ราย ผ่าน ICS ครบทุกข้อ</div></div>
  </div>

  <h2>1. สรุปรายเกษตรกร</h2>
  <table>
    <thead><tr><th>รหัส</th><th>ชื่อเกษตรกร</th><th class="num">จำนวนบันทึก</th><th>บันทึกล่าสุด</th><th class="num">ความชื้นล่าสุด</th><th>สถานะ</th></tr></thead>
    <tbody>
      ${rows.map((row) => `<tr>
        <td>${escapeHtml(row.id)}</td>
        <td>คุณ${escapeHtml(row.name)}</td>
        <td class="num">${row.count}</td>
        <td>${escapeHtml(row.latest)}</td>
        <td class="num">${row.moisture === null ? '-' : `${row.moisture}%`}</td>
        <td class="${row.complete ? 'ok' : 'warn'}">${row.complete ? '✓ ครบถ้วน' : '• ยังไม่ครบ'}</td>
      </tr>`).join('') || '<tr><td colspan="6">ยังไม่มีเกษตรกรในกลุ่ม</td></tr>'}
    </tbody>
  </table>

  <h2>2. รายการบันทึกกิจกรรมล่าสุด ${detailLogs.length < sortedLogs.length ? `(${detailLogs.length} จาก ${sortedLogs.length} รายการ)` : ''}</h2>
  <table>
    <thead><tr><th>วันที่/เวลา</th><th>เกษตรกร</th><th>แปลง</th><th>กิจกรรม</th><th>รายละเอียด/ปัจจัยที่ใช้</th><th class="num">ความชื้น</th></tr></thead>
    <tbody>
      ${detailLogs.map((log) => {
        const farmer = farmers.find((f) => f.id === log.farmerId);
        const moisture = toMoisture(log);
        return `<tr>
          <td class="nw">${escapeHtml(formatDateTime(log.time))}</td>
          <td class="nw">${escapeHtml(farmer ? `คุณ${farmer.name}` : log.farmerName || log.farmerId || '-')}</td>
          <td>${escapeHtml(log.plot || '-')}</td>
          <td>${escapeHtml(describeLog(log))}</td>
          <td>${escapeHtml(noteOf(log))}</td>
          <td class="num">${moisture === null ? '-' : `${moisture}%`}</td>
        </tr>`;
      }).join('') || '<tr><td colspan="6">ยังไม่มีบันทึกกิจกรรม</td></tr>'}
    </tbody>
  </table>

  <h2>3. ผลการตรวจภายใน (ICS) และสถานะสมาชิก · ข้อมูลเตรียมส่งหน่วยรับรอง (CB)</h2>
  <table>
    <thead><tr><th>รหัส</th><th>ชื่อเกษตรกร</th><th>วันที่ตรวจล่าสุด</th><th class="num">ผ่าน</th><th>ผลการตรวจ</th><th>สถานะ (AFL)</th></tr></thead>
    <tbody>
      ${gapRows.map(({ farmer, gap }) => {
        const tone = gap.passed === gap.total ? 'ok' : gap.passed === 0 ? 'muted' : 'warn';
        return `<tr>
          <td>${escapeHtml(farmer.id)}</td>
          <td class="nw">คุณ${escapeHtml(farmer.name || farmer.id)}</td>
          <td>${escapeHtml(gap.inspectedAt ? formatDate(gap.inspectedAt) : '-')}</td>
          <td class="num">${gap.passed}/${gap.total}</td>
          <td class="${tone}">${gap.passed === gap.total ? '✓ ' : ''}${escapeHtml(gap.label)}</td>
          <td>${escapeHtml(gap.conversion || '-')}</td>
        </tr>`;
      }).join('') || '<tr><td colspan="6">ยังไม่มีผลการตรวจ</td></tr>'}
    </tbody>
  </table>

  <h2>4. ตาราง AFL (Approved Farmer List) · สถานะโดยคณะกรรมการพิจารณาสถานะ</h2>
  <table>
    <thead><tr><th>รหัสสมาชิก</th><th>ชื่อ</th><th>หมู่บ้าน</th><th class="num">ไร่</th><th>พืช</th><th>เข้ากลุ่ม</th><th>ตรวจ ICS ล่าสุด</th><th>สถานะ</th></tr></thead>
    <tbody>
      ${afl.map((row) => `<tr>
          <td class="nw">${escapeHtml(row.memberCode)}</td>
          <td class="nw">${escapeHtml(row.name)}</td>
          <td>${escapeHtml(row.village || '-')}</td>
          <td class="num">${escapeHtml(row.rai)}</td>
          <td>${escapeHtml(row.crops)}</td>
          <td>${escapeHtml(row.joinedAt ? formatDate(row.joinedAt) : '-')}</td>
          <td>${escapeHtml(row.lastInspectedAt ? formatDate(row.lastInspectedAt) : '-')} · ${escapeHtml(row.icsResult)}</td>
          <td class="${row.status === 'O' ? 'ok' : 'warn'}">${escapeHtml(row.status || 'รอพิจารณา')}</td>
        </tr>`).join('') || '<tr><td colspan="8">ยังไม่มีสมาชิก</td></tr>'}
    </tbody>
  </table>
  <p class="muted">ขายเป็นผลผลิตอินทรีย์ได้เฉพาะสมาชิกสถานะ O ที่ CB อนุมัติแล้ว · ส่งพร้อมแผนการผลิต (OMP) และยอดซื้อขายให้ CB</p>

  <h2>5. สรุปยอดขายกองกลาง</h2>
  <table>
    <thead><tr><th>วันที่</th><th>กอง</th><th class="num">น้ำหนักขายจริง (กก.)</th><th class="num">ราคา/ตัน</th><th class="num">ยอดเงิน (บาท)</th><th class="num">ผู้ได้รับส่วนแบ่ง</th></tr></thead>
    <tbody>
      ${sales.map((sale) => `<tr>
          <td>${escapeHtml(sale.createdAt ? formatDate(sale.createdAt) : '-')}</td>
          <td>${escapeHtml(sale.crop || sale.poolKey)}</td>
          <td class="num">${Math.round(sale.soldKg ?? sale.totalKg ?? 0).toLocaleString('th-TH')}</td>
          <td class="num">${Number(sale.pricePerTon || 0).toLocaleString('th-TH')}</td>
          <td class="num">${Number(sale.totalBaht || 0).toLocaleString('th-TH', { maximumFractionDigits: 2 })}</td>
          <td class="num">${(sale.payouts || []).length} ราย</td>
        </tr>`).join('') || '<tr><td colspan="6">ยังไม่มีการบันทึกการขาย</td></tr>'}
    </tbody>
  </table>

  <div class="sign">
    <div><div class="line"></div>ผู้จัดทำรายงาน<br />(${escapeHtml(officerName)})<br />ผู้ตรวจภายในของกลุ่ม</div>
    <div><div class="line"></div>ผู้ตรวจสอบ<br />(........................................)<br />ประธานกลุ่มวิสาหกิจชุมชน</div>
  </div>

  <div class="foot">
    <span>สร้างโดยแอปแปลงใจ (PlangJai) · ${escapeHtml(reportNo)}</span>
    <span>ข้อมูล ณ ${escapeHtml(formatDateTime(now))}</span>
  </div>
</body>
</html>`;
};

// เว็บ: พิมพ์ผ่าน iframe ที่ซ่อนไว้ (ไม่โดนตัวบล็อกป๊อปอัป) รอฟอนต์โหลดก่อนพิมพ์
const printOnWeb = (html) =>
  new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
    document.body.appendChild(frame);
    const doc = frame.contentWindow?.document;
    if (!doc) {
      frame.remove();
      reject(new Error('เบราว์เซอร์ไม่รองรับการพิมพ์เอกสาร'));
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    const print = () => {
      frame.contentWindow.focus();
      frame.contentWindow.print();
      setTimeout(() => frame.remove(), 1000);
      resolve();
    };
    const fonts = frame.contentWindow.document.fonts;
    const timeout = new Promise((done) => setTimeout(done, 1500));
    Promise.race([fonts?.ready ?? Promise.resolve(), timeout]).then(() => setTimeout(print, 150));
  });

export const exportOfficerReport = async (data) => {
  const html = buildOfficerReportHtml(data);
  if (Platform.OS === 'web') {
    await printOnWeb(html);
    return { platform: 'web' };
  }
  const { uri } = await Print.printToFileAsync({ html, ...A4 });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'บันทึกหรือแชร์รายงาน PDF' });
  }
  return { platform: Platform.OS, uri };
};
