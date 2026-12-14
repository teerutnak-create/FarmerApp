import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const source = await readFile(new URL('../lib/readAloudText.js', import.meta.url), 'utf8');
const moduleUrl = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const { buildReadAloudText } = await import(moduleUrl);

test('read-aloud text includes a concise explanation after its heading', () => {
  assert.equal(
    buildReadAloudText('เลือกแปลงของคุณ:', 'เลือกแปลงที่ทำกิจกรรม เพื่อระบุว่าข้อมูลนี้เป็นของแปลงใด'),
    'เลือกแปลงของคุณ เลือกแปลงที่ทำกิจกรรม เพื่อระบุว่าข้อมูลนี้เป็นของแปลงใด'
  );
});

test('read-aloud text falls back to heading when no explanation is provided', () => {
  assert.equal(buildReadAloudText('บันทึกข้อมูลแปลงนา', ''), 'บันทึกข้อมูลแปลงนา');
});

test('read-aloud text trims values and avoids duplicate ending punctuation', () => {
  assert.equal(buildReadAloudText('หัวข้อ. ', ' คำอธิบายสั้นๆ '), 'หัวข้อ. คำอธิบายสั้นๆ');
});
