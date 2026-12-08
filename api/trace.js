// api/trace.js
const TESTER_10_DAYS_LOGS = [
  {
    date: '20 พ.ย. 2569',
    plot: 'แปลง A1 (ข้าวหอมมะลิ 105)',
    activity: 'ตรวจเช็กความชื้นก่อนเก็บเกี่ยว',
    activityNote: 'เมล็ดข้าวสุกเหลืองสม่ำเสมอเกิน 85% พร้อมเก็บเกี่ยวตามมาตรฐาน GAP',
    input: 'งดใช้ปุ๋ยและสารทุกชนิด (ระยะปลอดภัยก่อนเก็บเกี่ยว)',
    selfMade: 'ไม่ได้ทำ',
    water: 'ระบายน้ำออกจากแปลงแห้งสนิทแล้ว',
    worker: 'แรงงานในครัวเรือน (2 คน)',
    moisture: 14.5,
  },
  {
    date: '19 พ.ย. 2569',
    plot: 'แปลง A1 (ข้าวหอมมะลิ 105)',
    activity: 'ตรวจแปลงและสุ่มตรวจโรคพืชด้วย AI',
    activityNote: 'ไม่พบอาการโรคไหม้และโรคใบจุดสีน้ำตาล ต้นข้าวสมบูรณ์แข็งแรง',
    input: 'ไม่ได้ทำ',
    selfMade: 'ไม่ได้ทำ',
    water: 'แปลงแห้งพร้อมเกี่ยว',
    worker: 'แรงงานในครัวเรือน (1 คน)',
    moisture: 15.2,
  },
  {
    date: '18 พ.ย. 2569',
    plot: 'แปลง A1 (ข้าวหอมมะลิ 105)',
    activity: 'จัดเตรียมลานตากและกระสอบสะอาด',
    activityNote: 'ทำความสะอาดผ้าใบและภาชนะบรรจุตามข้อกำหนด GAP หมวดที่ 5',
    input: 'ไม่ได้ทำ',
    selfMade: 'ไม่ได้ทำ',
    water: 'ไม่ได้ทำ',
    worker: 'แรงงานในครัวเรือน (2 คน)',
    moisture: 16.0,
  },
  {
    date: '17 พ.ย. 2569',
    plot: 'แปลง A1 (ข้าวหอมมะลิ 105)',
    activity: 'ตรวจระดับน้ำและระบายน้ำออกจากแปลง',
    activityNote: 'เปิดคันนาระบายน้ำออกเพื่อให้พื้นดินแห้งก่อนนำรถเกี่ยวลง',
    input: 'ไม่ได้ทำ',
    selfMade: 'ไม่ได้ทำ',
    water: 'ระบายน้ำออกสู่คลองไส้ไก่',
    worker: 'แรงงานในครัวเรือน (1 คน)',
    moisture: 22.4,
  },
  {
    date: '16 พ.ย. 2569',
    plot: 'แปลง A1 (ข้าวหอมมะลิ 105)',
    activity: 'ถอนวัชพืชและข้าวปนรอบคันนา',
    activityNote: 'กำจัดหญ้าข้าวนกและตัดข้าวพันธุ์ปนเพื่อรักษาคุณภาพเมล็ดพันธุ์',
    input: 'ไม่ได้ทำ',
    selfMade: 'ไม่ได้ทำ',
    water: 'น้ำในแปลงระดับต่ำ (2 ซม.)',
    worker: 'แรงงานในครัวเรือน (3 คน)',
    moisture: 48.0,
  },
  {
    date: '15 พ.ย. 2569',
    plot: 'แปลง A1 (ข้าวหอมมะลิ 105)',
    activity: 'ฉีดพ่นน้ำหมักชีวภาพบำรุงรวง',
    activityNote: 'ฉีดพ่นช่วงเช้าตอนแดดอ่อน ช่วยให้เมล็ดเต่งและน้ำหนักดี',
    input: 'ไม่ได้ทำ',
    selfMade: 'น้ำหมักชีวภาพสูตรหน่อกล้วย + ฮอร์โมนไข่ (อัตรา 20 ซีซี/น้ำ 20 ลิตร)',
    water: 'น้ำจากสระน้ำในไร่นา',
    worker: 'แรงงานในครัวเรือน (1 คน)',
    moisture: 62.5,
  },
  {
    date: '14 พ.ย. 2569',
    plot: 'แปลง A1 (ข้าวหอมมะลิ 105)',
    activity: 'สำรวจแมลงศัตรูพืช (เพลี้ยกระโดดสีน้ำตาล)',
    activityNote: 'เดินสุ่มตรวจ 5 จุดทั่วแปลง พบแมลงศัตรูธรรมชาติ (แมงมุม) ไม่พบการระบาด',
    input: 'ไม่ได้ทำ',
    selfMade: 'ไม่ได้ทำ',
    water: 'น้ำขังระดับปกติ (5 ซม.)',
    worker: 'แรงงานในครัวเรือน (1 คน)',
    moisture: 65.0,
  },
  {
    date: '13 พ.ย. 2569',
    plot: 'แปลง A1 (ข้าวหอมมะลิ 105)',
    activity: 'ตรวจเช็กความสะอาดแหล่งน้ำและโรงเก็บ',
    activityNote: 'ตรวจสอบแหล่งน้ำชลประทาน ไม่มีคราบน้ำมันหรือสารปนเปื้อน',
    input: 'ไม่ได้ทำ',
    selfMade: 'ไม่ได้ทำ',
    water: 'คลองชลประทาน ต.ผักไหม',
    worker: 'แรงงานในครัวเรือน (1 คน)',
    moisture: 67.8,
  },
  {
    date: '12 พ.ย. 2569',
    plot: 'แปลง A1 (ข้าวหอมมะลิ 105)',
    activity: 'ใส่ปุ๋ยอินทรีย์เสริมระยะข้าวตั้งท้อง',
    activityNote: 'หว่านปุ๋ยอินทรีย์อัดเม็ดบางๆ บริเวณที่ต้นข้าวสีอ่อน',
    input: 'ปุ๋ยอินทรีย์อัดเม็ด (15 กก./ไร่)',
    selfMade: 'ไม่ได้ทำ',
    water: 'น้ำขังระดับปกติ (5 ซม.)',
    worker: 'แรงงานในครัวเรือน (2 คน)',
    moisture: 69.2,
  },
  {
    date: '11 พ.ย. 2569',
    plot: 'แปลง A1 (ข้าวหอมมะลิ 105)',
    activity: 'วัดความชื้นดินและบันทึกสภาพอากาศ',
    activityNote: 'อากาศแจ่มใส ลมพัดเบา ความชื้นดินเหมาะสมต่อการสร้างเมล็ด',
    input: 'ไม่ได้ทำ',
    selfMade: 'ไม่ได้ทำ',
    water: 'น้ำจากสระน้ำในไร่นา',
    worker: 'แรงงานในครัวเรือน (1 คน)',
    moisture: 70.1,
  },
];

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export default function handler(req, res) {
  const requestedMode = req.query?.mode || 'demo';
  if (requestedMode === 'cert') {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(410).send('ยังไม่มีการเชื่อมต่อระบบออกใบรับรองจริง ข้อมูล Trace ที่มีเป็นข้อมูลสาธิตเท่านั้น');
  }
  if (requestedMode !== 'demo' && requestedMode !== 'logs') {
    return res.status(404).send('ไม่พบข้อมูล Trace');
  }

  const safeLot = escapeHtml('DEMO-PKM-20261120-089-A1');
  const safeFarmer = escapeHtml('เกษตรกรตัวอย่าง');
  const safeFarmerId = escapeHtml('DEMO-FARMER-01');

  const logsBody = `
    <div class="demo-warning" role="note">
      ข้อมูลสาธิตเท่านั้น — ไม่ใช่บันทึกของเกษตรกรจริง และไม่ใช่ใบรับรอง GAP
    </div>
    <div class="logs-header">
      <div class="pill-badge">📅 ระบบตรวจสอบย้อนกลับ (Traceability) · สาธิต</div>
      <h1>ประวัติการบันทึกประจำวัน</h1>
      <p>เกษตรกร: <strong>คุณ${safeFarmer}</strong> (${safeFarmerId})</p>
      <p class="lot-line">Lot ID: ${safeLot} · บันทึกต่อเนื่อง ${TESTER_10_DAYS_LOGS.length} วัน</p>
    </div>

    <div class="toolbar">
      <span class="toolbar-hint">แตะที่วันที่เพื่อดูรายละเอียดกิจกรรม</span>
      <button type="button" class="toggle-all-btn" onclick="toggleAll()">กางทั้งหมด</button>
    </div>

    <div class="log-list">
      ${TESTER_10_DAYS_LOGS.map(
        (log, idx) => `
        <details class="log-item" ${idx === 0 ? 'open' : ''}>
          <summary class="log-summary">
            <div class="date-badge">
              <span class="day-num">วันที่ ${TESTER_10_DAYS_LOGS.length - idx}</span>
              <span class="date-text">${escapeHtml(log.date)}</span>
            </div>
            <div class="summary-main">
              <div class="act-title">${escapeHtml(log.activity)}</div>
              <div class="act-meta">${escapeHtml(log.plot)} · ความชื้น ${log.moisture}%</div>
            </div>
            <div class="chevron">▾</div>
          </summary>
          <div class="log-detail">
            <div class="row"><span>แปลงที่ทำ</span><strong>${escapeHtml(log.plot)}</strong></div>
            <div class="row"><span>รายละเอียด</span><strong>${escapeHtml(log.activityNote)}</strong></div>
            <div class="row"><span>ปุ๋ย/ปัจจัยที่ใช้</span><strong>${escapeHtml(log.input)}</strong></div>
            <div class="row"><span>น้ำหมักชีวภาพ</span><strong>${escapeHtml(log.selfMade)}</strong></div>
            <div class="row"><span>แหล่งน้ำ/การจัดการน้ำ</span><strong>${escapeHtml(log.water)}</strong></div>
            <div class="row"><span>แรงงาน</span><strong>${escapeHtml(log.worker)}</strong></div>
            <div class="row"><span>ค่าความชื้นที่วัดได้</span><strong class="green">${log.moisture}%</strong></div>
          </div>
        </details>
      `
      ).join('')}
    </div>

    <script>
      let allOpen = false;
      function toggleAll() {
        allOpen = !allOpen;
        document.querySelectorAll('details.log-item').forEach((el) => {
          el.open = allOpen;
        });
        document.querySelector('.toggle-all-btn').textContent = allOpen ? 'ย่อทั้งหมด' : 'กางทั้งหมด';
      }
    </script>
  `;

  const html = `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ข้อมูลสาธิต Trace - ${safeFarmer}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Prompt:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Prompt', -apple-system, BlinkMacSystemFont, sans-serif;
      background: #f4f9f5;
      color: #0f172a;
      padding: 16px 14px 40px;
      line-height: 1.55;
    }
    .container { max-width: 540px; margin: 0 auto; }
    .demo-warning {
      background: #fff7ed;
      border: 1px solid #fdba74;
      border-radius: 12px;
      color: #9a3412;
      font-size: 13px;
      font-weight: 600;
      margin-bottom: 12px;
      padding: 12px;
      text-align: center;
    }
    .green { color: #15803d !important; }
    .logs-header {
      background: linear-gradient(135deg, #15803d, #16a34a);
      color: #ffffff;
      border-radius: 22px;
      padding: 20px 18px;
      margin-bottom: 14px;
    }
    .pill-badge {
      display: inline-block;
      background: rgba(255,255,255,0.2);
      font-size: 11px; font-weight: 600;
      padding: 4px 12px; border-radius: 999px;
      margin-bottom: 8px;
    }
    .logs-header h1 { font-size: 20px; font-weight: 700; }
    .logs-header p { font-size: 13px; color: #dcfce7; margin-top: 4px; }
    .lot-line { font-size: 11.5px !important; opacity: 0.9; }
    .toolbar {
      display: flex; justify-content: space-between; align-items: center;
      margin-bottom: 10px; padding: 0 4px;
    }
    .toolbar-hint { font-size: 12px; color: #64748b; }
    .toggle-all-btn {
      background: #dcfce7; color: #15803d; border: none;
      font-family: inherit; font-size: 12px; font-weight: 600;
      padding: 6px 12px; border-radius: 999px; cursor: pointer;
    }
    .log-list { display: flex; flex-direction: column; gap: 10px; }
    .log-item {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      overflow: hidden;
      box-shadow: 0 3px 10px rgba(20, 83, 45, 0.04);
    }
    .log-summary {
      list-style: none;
      display: flex; align-items: center; gap: 12px;
      padding: 12px 14px;
      cursor: pointer;
    }
    .log-summary::-webkit-details-marker { display: none; }
    .date-badge {
      flex-shrink: 0;
      background: #f0fdf4;
      border: 1px solid #bbf7d0;
      border-radius: 12px;
      padding: 6px 8px;
      text-align: center;
      min-width: 82px;
    }
    .day-num { display: block; font-size: 10px; color: #16a34a; font-weight: 700; }
    .date-text { display: block; font-size: 11.5px; color: #14532d; font-weight: 600; }
    .summary-main { flex: 1; min-width: 0; }
    .act-title { font-size: 13.5px; font-weight: 600; color: #0f172a; }
    .act-meta { font-size: 11.5px; color: #64748b; margin-top: 2px; }
    .chevron { color: #16a34a; font-size: 16px; transition: transform 0.2s; }
    details[open] .chevron { transform: rotate(180deg); }
    .log-detail {
      border-top: 1px solid #f1f5f9;
      background: #fafffb;
      padding: 12px 14px;
      display: flex; flex-direction: column; gap: 8px;
    }
    .row {
      display: flex; justify-content: space-between; gap: 12px;
      font-size: 12.5px; border-bottom: 1px dashed #e2e8f0; padding-bottom: 6px;
    }
    .row:last-child { border-bottom: none; padding-bottom: 0; }
    .row span { color: #64748b; flex-shrink: 0; }
    .row strong { color: #1e293b; text-align: right; font-weight: 500; }
  </style>
</head>
<body>
  <div class="container">
    ${logsBody}
  </div>
</body>
</html>`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.status(200).send(html);
}