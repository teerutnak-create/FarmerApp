const IMAGE_MODELS = [
  'gemini-3.1-flash-lite-image',
  'gemini-3.1-flash-image',
  'gemini-2.5-flash-image',
];

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', process.env.ALLOWED_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).send('Method not allowed');

  const API_KEY = process.env.GEMINI_API_KEY;
  if (!API_KEY) return res.status(500).send('ยังไม่ได้ตั้งค่า GEMINI_API_KEY บน Vercel');

  const prompt = String(req.body?.prompt || '').trim();
  if (!prompt) return res.status(400).send('กรุณาระบุรายละเอียดรูปที่ต้องการ');
  if (prompt.length > 2000) return res.status(400).send('รายละเอียดรูปยาวเกิน 2,000 ตัวอักษร');

  const controller = new AbortController();
  req.on?.('aborted', () => controller.abort());

  for (const model of IMAGE_MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    let response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': API_KEY,
        },
        body: JSON.stringify({
          contents: [{
            role: 'user',
            parts: [{ text: `สร้างรูปภาพตามคำอธิบายนี้ ไม่ต้องใส่ข้อความหรือโลโก้เกินจำเป็น: ${prompt}` }],
          }],
          generationConfig: {
            responseModalities: ['TEXT', 'IMAGE'],
            imageConfig: { aspectRatio: '1:1' },
          },
        }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(40000)]),
      });
    } catch (_error) {
      if (controller.signal.aborted) return res.status(499).end();
      continue;
    }

    if (response.status === 429) {
      return res.status(429).send('โควต้าการสร้างรูปเต็มหรืออาจต้องเริ่มมีค่าใช้จ่าย กรุณาหยุดใช้ฟังก์ชันสร้างรูปชั่วคราว');
    }
    if (response.status === 403) {
      return res.status(403).send('บัญชี Gemini ยังไม่อนุญาตการสร้างรูปหรือโควต้าไม่พร้อมใช้งาน');
    }
    if (!response.ok) {
      if ([400, 404].includes(response.status)) continue;
      const detail = await response.text();
      console.error(`Gemini image error (${model}): HTTP ${response.status} ${detail.slice(0, 300)}`);
      continue;
    }

    const data = await response.json();
    const imagePart = data.candidates?.[0]?.content?.parts?.find((part) =>
      part.inlineData?.data && /^image\//i.test(part.inlineData.mimeType || '')
    );
    if (!imagePart) continue;

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
      mimeType: imagePart.inlineData.mimeType,
      base64: imagePart.inlineData.data,
      model,
    });
  }

  return res.status(503).send('ระบบสร้างรูปยังไม่พร้อมใช้งานในขณะนี้');
}
