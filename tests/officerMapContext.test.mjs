import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const source = await readFile(new URL('../lib/officerMapContext.js', import.meta.url), 'utf8');
const moduleUrl = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const { buildOfficerMapContext } = await import(moduleUrl);

test('builds pending visit list sorted by approximate straight-line distance', () => {
  const context = buildOfficerMapContext({
    farmers: [
      { id: 'A', name: 'สมชาย' },
      { id: 'B', name: 'สมหญิง' },
      { id: 'C', name: 'สมหมาย' },
    ],
    locations: {
      A: { lat: 14.875, lng: 103.840 },
      B: { lat: 14.900, lng: 103.900 },
      C: { lat: 14.850, lng: 103.800 },
    },
    visits: { C: { visitedAt: '2026-12-09T10:00:00.000Z' } },
    mapCenter: { latitude: 14.8743, longitude: 103.8397 },
  });

  assert.match(context, /คุณสมชาย/);
  assert.match(context, /คุณสมหญิง/);
  assert.doesNotMatch(context, /คุณสมหมาย/);
  assert.ok(context.indexOf('คุณสมชาย') < context.indexOf('คุณสมหญิง'));
  assert.match(context, /ระยะทางเส้นตรงประมาณ/);
  assert.match(context, /openstreetmap\.org\/directions/);
  assert.match(context, /ไม่ใช่ระยะถนน\/เวลาขับจริง/);
});

test('reports farmers missing map coordinates without fabricating distance', () => {
  const context = buildOfficerMapContext({
    farmers: [{ id: 'X', name: 'ไม่มีพิกัด' }],
    locations: {},
    visits: {},
    mapCenter: { latitude: 14.8743, longitude: 103.8397 },
  });

  assert.match(context, /คุณไม่มีพิกัด/);
  assert.match(context, /ไม่มีพิกัดแปลงในแผนที่/);
  assert.doesNotMatch(context, /ระยะทางเส้นตรงประมาณ/);
});
