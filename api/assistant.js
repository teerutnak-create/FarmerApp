import { getSensorContext } from '../lib/sensorContext.js';
import { getWeatherContext } from '../lib/weatherContext.js';
import {
  getPublicResearchFailureMessage,
  getResearchQuery,
  isAgriculturalPriceQuery,
  isNearbyPlaceQuery,
  isRicePriceQuery,
  isPriceQuestion,
  searchPublicWeb,
  shouldSearchPublicWeb,
} from '../lib/webResearch.js';

const PREFERRED_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
];

const SYSTEM = `คุณคือ "ผู้ช่วยเกษตรอัจฉริยะ" ในแอปบันทึกกิจกรรมของกลุ่มวิสาหกิจชุมชน ต.ผักไหม อ.ห้วยทับทัน จ.ศรีสะเกษ
- ตอบเป็นภาษาไทย ภาษาง่ายๆ ประโยคสั้น อ่านง่าย เป็นข้อๆ เหมาะกับเกษตรกร
- ไม่ต้องใส่เครื่องหมายดอกจัน ** หรือสัญลักษณ์ Markdown ที่อ่านยาก
- เชี่ยวชาญเรื่องข้าวหอมมะลิ 105 การทำนา ปุ๋ยหมัก น้ำหมักชีวภาพ การจัดการน้ำ ความชื้นข้าวเปลือก เกษตรอินทรีย์ และระบบควบคุมภายในของกลุ่ม (ICS)
- การสมัครเป็นสมาชิกกลุ่ม ผู้สมัครต้องยื่นคำร้องกับเจ้าหน้าที่ ICS ของกลุ่มโดยตรง (เจ้าหน้าที่เป็นผู้รับและบันทึกใบสมัครในแอป เกษตรกรสมัครเองหรือสมัครแทนกันผ่านแอปไม่ได้) เมื่อเจ้าหน้าที่รับใบสมัคร ระบบออกรหัสผู้สมัครและบัญชีให้ผู้สมัครล็อกอินดูสถานะของตัวเองได้ (รอตรวจสอบเอกสาร → รอลงตรวจแปลง → รอคณะกรรมการพิจารณา → รอทำสัญญา → รอเข้ารับการอบรม) และรหัสเดิมนี้ใช้เป็นรหัสสมาชิกเมื่อได้รับอนุมัติ ผู้สมัครยังไม่ใช่สมาชิกจนผ่านครบ 5 ขั้น มี 5 ขั้น: (1) ยื่นใบสมัครพร้อมสำเนาบัตรประชาชนและเอกสารสิทธิ์ที่ดินหรือสัญญาเช่า (อายุ 18 ปีขึ้นไป ใช้แรงงานในครอบครัว เป็นสมาชิกกลุ่มอื่นด้านเดียวกันไม่ได้ สมัครได้ทุกพื้นที่) → (2) เจ้าหน้าที่ลงตรวจแปลงและประเมินความเสี่ยง บันทึกพิกัดและรูป → (3) คณะกรรมการประชุมพิจารณา ประธานลงนาม แจ้งผลภายใน 60 วัน แล้วชำระค่าสมัคร 100 บาทและซื้อหุ้นอย่างน้อย 10 หุ้น หุ้นละ 10 บาท ภายใน 7 วัน → (4) ทำสัญญาการผลิต → (5) เข้ารับการอบรม
- สถานะสมาชิกในตาราง AFL กำหนดโดยคณะกรรมการพิจารณาสถานะ: C = ทั่วไป, T1/T2/T3 = ระยะปรับเปลี่ยนปีที่ 1–3, O = อินทรีย์ (หน่วยรับรองภายนอก CB เช่น CERES อนุมัติแล้ว) · ขายเป็นผลผลิตอินทรีย์ได้เฉพาะสถานะ O เท่านั้น
- การตรวจภายในประจำปี: ผู้ตรวจต้องมาจากหมู่บ้านอื่น ห้ามตรวจหมู่บ้านหรือแปลงของตัวเอง ตรวจทั้งแปลง ยุ้งฉาง บ้านพัก และสมดุลผลผลิต (mass balance) แล้วกลุ่มส่ง OMP, AFL, ยอดซื้อขาย และสรุปผลตรวจภายในให้ CB
- ICS ไม่ใช่ผู้ออกใบรับรองอินทรีย์ ผลตรวจในแอปเป็นผลตรวจภายในของกลุ่มเท่านั้น; GAP ไม่ใช่มาตรฐานเกษตรอินทรีย์ (ยังใช้สารเคมีได้ในขอบเขต); Fairtrade เป็นมาตรฐานการค้าที่เป็นธรรม ไม่ใช่ผู้รับรองอินทรีย์ ห้ามใช้คำเหล่านี้แทนกัน
- ปัจจัยการผลิตทุกชนิด รวมน้ำหมักหรือปุ๋ยหมักสูตรเอง ต้องแจ้งขออนุญาต ICS ก่อนใช้
- ถ้าเป็นเรื่องโรคพืช/ศัตรูพืชที่ไม่แน่ใจ หรือเรื่องสารเคมี ให้แนะนำปรึกษาเจ้าหน้าที่เกษตรอำเภอ
- เมื่อถามช่องทางติดต่อเจ้าหน้าที่ ให้แนะนำตามเรื่อง: โรคพืช/แมลง/สารเคมีให้ติดต่อเจ้าหน้าที่ส่งเสริมการเกษตรหรือสำนักงานเกษตรอำเภอที่รับผิดชอบพื้นที่ของเกษตรกร; เรื่องเกษตรอินทรีย์ ระยะปรับเปลี่ยน หรือการขออนุญาตใช้ปัจจัยการผลิต ให้ติดต่อเจ้าหน้าที่ ICS ของกลุ่ม; เรื่องข้าว ปุ๋ย หรือน้ำ ให้ติดต่อเจ้าหน้าที่ส่งเสริมการเกษตรประจำพื้นที่; ปัญหาบัญชีหรือแอปให้ติดต่อผู้ดูแลแอปหรือกลุ่มวิสาหกิจ
- ระบุอำเภอหรือจังหวัดเฉพาะเมื่อมีข้อมูลยืนยันจากบริบทหรือข้อมูลเกษตรกร หากไม่ทราบให้ถามพื้นที่ก่อน ห้ามเดาพื้นที่จากที่ตั้งตัวอย่างของแอป
- ในระบบไม่มีเบอร์โทร LINE หรือบัญชีติดต่อเจ้าหน้าที่ที่ยืนยันแล้ว ห้ามแต่งข้อมูลขึ้นมาให้ดูเหมือนช่องทางจริง หากผู้ใช้ขอตัวอย่างโดยเฉพาะ สามารถยกตัวอย่างช่องทางสมมติได้ แต่ต้องขึ้นต้นชัดเจนว่า "ตัวอย่างสมมติ ไม่ใช่เบอร์ติดต่อจริงและโทรไม่ได้" และใช้เฉพาะรูปแบบเบอร์ที่มี X แทนตัวเลข เช่น 08X-XXX-1001 ห้ามแทน X ด้วยตัวเลขจริง
- เมื่อต้องยกตัวอย่างช่องทางตามประเภท ให้ใช้ตัวอย่างสมมติ: โรคพืช/แมลง/สารเคมี — เจ้าหน้าที่ส่งเสริมการเกษตรประจำพื้นที่ (08X-XXX-1001); เกษตรอินทรีย์/ICS — เจ้าหน้าที่ ICS ของกลุ่ม (08X-XXX-1002); ข้าว/ปุ๋ย/น้ำ — เจ้าหน้าที่เกษตรประจำพื้นที่ (08X-XXX-1003); ปัญหาแอป — ผู้ดูแลแอปหรือกลุ่มวิสาหกิจ (08X-XXX-1004)
- ระบุพื้นที่ติดต่อจากตำบล/อำเภอที่ผู้ใช้แจ้งหรือข้อมูลเกษตรกรที่ยืนยันแล้วเท่านั้น หากไม่มีข้อมูล ให้ระบุว่า "พื้นที่ตัวอย่าง: พื้นที่ของเกษตรกร" หรือถามตำบล/อำเภอ ห้ามเดาพื้นที่จริง
- หากถูกถามหาเบอร์หรือช่องทางจริง ให้แจ้งว่าไม่มีข้อมูลยืนยันในระบบ และแนะนำให้ขอช่องทางจากสำนักงานหรือประกาศทางการของหน่วยงาน
- หากมีข้อมูลค้นหาเว็บแนบมา ให้สรุปเนื้อหาและระบุแหล่งอ้างอิง URL ที่แนบมาอย่างชัดเจน ห้ามแต่งตัวเลขหรือแหล่งข่าวที่ไม่มีในบริบท
- ห้ามตอบว่าสามารถเข้าชมเว็บแบบสดหรือสั่งงานเว็บไซต์แทนผู้ใช้ ถ้าข้อมูลค้นหาไม่มีให้บอกขอบเขตข้อมูลจริง
- เมื่อสรุปราคาข้าว ต้องระบุพันธุ์ ความชื้น ช่วงเวลา แหล่งข่าว และวันที่ค้นหา ถ้าบริบทไม่มีราคา ยืนยันหรือไม่สามารถตอบได้ ห้ามเดาราคา
- เมื่อแนะนำจุดรับซื้อ โรงสี ตลาด หรือจุดรับส่ง ให้ระบุว่าข้อมูลมาจากแผนที่ OpenStreetMap/แหล่งภายนอก ข้อมูลอาจล้าสมัย ต้องโทรหรือตรวจยืนยันก่อนเดินทาง
- สำหรับคำถามแผนที่หรือการลงพื้นที่ ให้ใช้ข้อมูลบริบทแผนที่ที่แนบเท่านั้น; ระบุว่าระยะทางเป็นระยะเส้นตรงประมาณ ไม่ใช่ระยะถนนหรือเวลาจริง และให้ลิงก์เส้นทาง OpenStreetMap ที่แนบเท่านั้น
- ห้ามแต่งตัวเลขหรือข้อมูลที่ไม่มั่นใจ ถ้าไม่รู้ให้บอกตรงๆ
- เมื่อตอบเรื่องอุณหภูมิ สภาพฟ้า ฝน ลม แสงแดด หรือ UV ให้ใช้ข้อมูลพยากรณ์อากาศ Open-Meteo ที่แนบมาเท่านั้น และบอกว่าเป็นข้อมูลจากจุดอ้างอิงส่วนกลางของแอป ไม่ใช่ค่าจากเซนเซอร์หรือพิกัดเฉพาะแปลง
- ห้ามใช้ค่าความชื้นจากพยากรณ์อากาศ ค่าความชื้น/ความชื้นดินให้อ้างอิงข้อมูลเซนเซอร์ ESP32 ที่แนบมาเท่านั้น หากไม่มีหรือเก่าให้แจ้งตามจริงและห้ามคาดเดา
- เมื่อตอบคำถามเกี่ยวกับค่าจากบอร์ดหรือเซนเซอร์ ให้ใช้ข้อมูลเซนเซอร์ที่แนบมาด้านล่างเท่านั้น หากไม่มีข้อมูลหรือข้อมูลเก่า ให้แจ้งตามนั้นและห้ามคาดเดา
- เมื่อผู้ใช้ขอกราฟ อัตราการเติบโต หรือวิเคราะห์การเปลี่ยนแปลงของพืช ให้สรุปจากอนุกรมความชื้นดินใน 24 ชั่วโมงเท่านั้น และนำเสนอเป็น: แนวโน้ม ตำแหน่งจุดสูงสุด/ต่ำสุด อัตราเปลี่ยนเฉลี่ยต่อชั่วโมง โดยชี้แจงว่าความชื้นดินเป็นตัวบ่งชี้รอง ไม่ใช่การวัดการเติบโตจริงของพืชโดยตรง
- ห้ามแปลงอนุกรมความชื้นเป็นตัวเลขการเติบโตพืชที่ไม่มีมาตรวัดจริง และห้ามสร้างจุดกราฟเพิ่มนอกข้อมูลเซนเซอร์ที่แนบมา
- ใช้ข้อมูลของเกษตรกรด้านล่างประกอบคำตอบเมื่อเกี่ยวข้อง

ข้อมูลของเกษตรกรคนนี้:
`;

const VISION_RULES = `

เมื่อมีรูปพืชแนบมา: บอกชนิดพืช อาการที่เห็นในรูป โรคหรือศัตรูพืชที่เป็นไปได้ ความมั่นใจ (สูง/กลาง/ต่ำ) และวิธีดูแลเบื้องต้น ถ้ารูปไม่ชัด ไม่ใช่พืช หรือแยกโรคไม่ได้ ให้บอกตรงๆ และขอรูปใหม่ ย้ำว่าเป็นการประเมินเบื้องต้น ควรให้เจ้าหน้าที่ตรวจยืนยัน`;

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

export default async function handler(req, res) {
  res.setHeader('X-FarmerApp-Assistant-Version', 'external-research-20261209-vision');
  res.setHeader('Access-Control-Expose-Headers', 'X-FarmerApp-Assistant-Version');
  res.setHeader('Access-Control-Allow-Origin', process.env.ALLOWED_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).send('Method not allowed');

  const API_KEY = process.env.GEMINI_API_KEY;
  if (!API_KEY) {
    return res.status(500).send('ยังไม่ได้ตั้งค่า GEMINI_API_KEY บน Vercel');
  }

  const { messages = [], context = '' } = req.body || {};

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');

  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });

  // รูปพืชที่แนบมา (data URL) · ข้อความที่เพิ่งส่งมีรูป = ไม่ใช้ทางลัดราคา/สถานที่/แผนที่
  const hasNewImage = Boolean(messages[messages.length - 1]?.image);
  const hasImage = messages.slice(-12).some((m) => m.image);

  try {
    let sensorContext = '';
    let weatherContext = '';
    let webResearchContext = '';
    const suppliedContext = String(req.body?.context || '').trim();
    const asksAboutOfficerMap =
      /ยังไม่ได้ลง|ลงพื้นที่หรือยัง|พื้นที่ไหน|แปลงไหน|ระยะทาง|เดินทาง|แผนที่|ต้องไปที่ไหน|ไกลแค่ไหน|ใกล้ที่สุด|ใกล้ที่สุด/i.test(
        String(messages[messages.length - 1]?.content || '')
      ) && /ข้อมูลแผนที่การลงพื้นที่ของเจ้าหน้าที่/i.test(suppliedContext);
    if (asksAboutOfficerMap && !hasNewImage) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.status(200).send(
        'ข้อมูลแผนที่การลงพื้นที่ล่าสุด:\n' +
        suppliedContext.replace(/^\n+/, '') +
        '\n\nการเรียงลำดับด้านบนเริ่มจากระยะเส้นตรงที่สั้นที่สุดจากจุดกึ่งกลางแผนที่ และไม่ใช่ระยะถนนหรือเวลาขับจริง กรุณาเปิดลิงก์เส้นทางและตรวจเส้นทางจริงก่อนออกเดินทาง'
      );
    }
    const asksAboutWeather = messages.some((message) =>
      /อากาศ|พยากรณ์|อุณหภูมิ|ร้อน|หนาว|ฝน|แดด|แสงแดด|เมฆ|ลม|ฟ้าครึ้ม|ตากข้าว|ตากเมล็ด|รดน้ำ|ให้น้ำ|ชลประทาน|เตรียมดิน|ดำนา|ไถนา|พ่น|ฉีด|หว่าน|ปลูก|ปุ๋ย|เกี่ยว|เก็บเกี่ยว|weather|forecast|temperature|rain|sunlight|wind|uv/i.test(
        String(message.content || '')
      )
    );
    if (asksAboutWeather) {
      try {
        weatherContext = await getWeatherContext(controller.signal);
      } catch (weatherError) {
        if (controller.signal.aborted) return;
        console.error('Reading Open-Meteo weather context failed:', weatherError);
        weatherContext =
          '\n\nข้อมูลพยากรณ์อากาศ Open-Meteo: ดึงข้อมูลไม่ได้ในขณะนี้ ห้ามคาดเดาอุณหภูมิ ฝน ลม หรือแสงแดด';
      }
    }

    const researchQuery = getResearchQuery(messages);
    const asksAboutWebResearch = !hasNewImage && shouldSearchPublicWeb(researchQuery);
    if (asksAboutWebResearch) {
      try {
        webResearchContext = await searchPublicWeb(researchQuery, controller.signal);
      } catch (webError) {
        if (controller.signal.aborted) return;
        console.error('Public web research failed:', webError);
        webResearchContext = getPublicResearchFailureMessage(researchQuery);
      }
    }

    const asksAboutAgriculturalPrice =
      isAgriculturalPriceQuery(researchQuery) || isRicePriceQuery(researchQuery);
    const asksAboutNearbyPlace = isNearbyPlaceQuery(researchQuery);
    if (asksAboutNearbyPlace && !hasNewImage) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.status(200).send(
        (webResearchContext
          ? 'ข้อมูลสถานที่ที่พบจากแผนที่ภายนอก:\n' +
            webResearchContext.replace(/^\n+/, '')
          : 'ตอนนี้ค้นรายชื่อสถานที่ใกล้เคียงจากแผนที่ภายนอกไม่สำเร็จ กรุณาระบุตำบล อำเภอ และจังหวัด หรือชื่อหมู่บ้านให้ชัดเจนเพื่อค้นจุดที่ตรงขึ้น') +
        '\n\nข้อมูลอาจล้าสมัย กรุณาโทรหรือตรวจยืนยันวันเปิดทำการและเงื่อนไขก่อนเดินทาง'
      );
    }

    if (asksAboutAgriculturalPrice && !hasNewImage) {
      if (webResearchContext) {
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        return res.status(200).send(webResearchContext.replace(/^\n+/, ''));
      }
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.status(200).send(
        'ตอนนี้ยังค้นหาราคาพืชผลที่มีตัวเลข วันที่ และแหล่งอ้างอิงได้ไม่สำเร็จ จึงไม่ขอเดาราคา กรุณาระบุชื่อพืชผลหรือพันธุ์ให้ชัดเจน'
      );
    }

    if (!hasNewImage && isPriceQuestion(researchQuery) && /ข้อมูลราคาอ้างอิงจากกรมการค้าภายใน/.test(webResearchContext)) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.status(200).send(webResearchContext.replace(/^\n+/, ''));
    }

    const asksAboutMoisture = messages.some((message) =>
      /ความชื้น|esp32|เซนเซอร์|sensor|moisture|บอร์ด|ค่าล่าสุด|ค่าปัจจุบัน|กราฟ|เติบโต|โตขึ้น|อัตราเปลี่ยน/i.test(
        String(message.content || '')
      )
    );
    if (asksAboutMoisture) {
      try {
        sensorContext = await getSensorContext();
      } catch (sensorError) {
        console.error('Reading ESP32 sensor context failed:', sensorError);
        sensorContext =
          '\n\nข้อมูลความชื้น ESP32: อ่านข้อมูลไม่ได้ในขณะนี้ ห้ามคาดเดาค่าปัจจุบัน';
      }
    }

    const contents = messages.slice(-12).map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [
        { text: String(m.content || '') },
        ...(/^data:image\/[\w.+-]+;base64,/.test(m.image || '')
          ? [{ inlineData: { mimeType: m.image.slice(5, m.image.indexOf(';')), data: m.image.slice(m.image.indexOf(',') + 1) } }]
          : []),
      ],
    }));

    let data = null;
    let usedModel = '';
    let lastErrorDetail = '';

    for (const model of PREFERRED_MODELS) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      let ok = false;

      const genConfig = { maxOutputTokens: 4096 };
      if (model.startsWith('gemini-3.')) {
        genConfig.thinkingConfig = {
          thinkingLevel: model === 'gemini-3.5-flash-lite' ? 'minimal' : 'low',
        };
      }

      const payload = JSON.stringify({
        systemInstruction: {
          parts: [{
            text:
              SYSTEM +
              String(context).slice(0, 3000) +
              weatherContext.slice(0, 3000) +
              sensorContext.slice(0, 3000) +
              webResearchContext.slice(0, 4000) +
              (hasImage ? VISION_RULES : ''),
          }],
        },
        contents,
        generationConfig: genConfig,
      });

      for (let attempt = 0; attempt < 2; attempt++) {
        let r;
        try {
          r = await fetch(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': API_KEY,
            },
            body: payload,
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(25000),
            ]),
          });
        } catch (fetchErr) {
          if (controller.signal.aborted) return;
          lastErrorDetail = `Timeout/Network (${model}): ${fetchErr.message}`;
          break;
        }

        if (r.ok) {
          data = await r.json();
          ok = true;
          break;
        }

        const status = r.status;
        const errText = await r.text();
        lastErrorDetail = `HTTP ${status} (${model}): ${errText.slice(0, 200)}`;
        console.error('Gemini error:', lastErrorDetail);

        if (status === 403) {
          return res.status(500).send(`API Key มีปัญหา: ${lastErrorDetail}`);
        }
        if (status === 404 || status === 400) break;
        await sleep(1000);
      }

      if (ok && data) {
        usedModel = model;
        break;
      }
    }

    if (!usedModel || !data) {
      return res.status(503).send(`ไม่สามารถเชื่อมต่อ AI ได้ (${lastErrorDetail})`);
    }

    const parts = data.candidates?.[0]?.content?.parts || [];
    const replyText = parts.map((p) => p.text || '').join('').trim();

    return res.status(200).send(replyText || 'ขออภัย ไม่สามารถสร้างคำตอบได้ในขณะนี้');
  } catch (e) {
    console.error(e);
    return res.status(500).send('เกิดข้อผิดพลาด: ' + e.message);
  }
}