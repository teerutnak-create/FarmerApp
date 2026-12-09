import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const source = await readFile(new URL('../lib/ditPriceList.js', import.meta.url), 'utf8');
const moduleUrl = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const { fetchDitRicePrice, parseDitPricePage } = await import(moduleUrl);

test('DIT rice price parser chooses the latest real dated row and ignores summary rows', () => {
  const html = `
    <table>
      <tr><th>วันที่</th><th>ราคา ต่ำสุด - สูงสุด</th><th>ราคาเฉลี่ย</th></tr>
      <tr><td>08 ธ.ค. 2569</td><td>14,800 - 17,900</td><td>16,350.00</td></tr>
      <tr><td>09 ธ.ค. 2569</td><td>15,000 - 18,000</td><td>16,500.00</td></tr>
      <tr><td>ราคาเฉลี่ย</td><td>14,900 - 17,950</td><td>16,425.00</td></tr>
    </table>
  `;

  assert.deepEqual(parseDitPricePage(html), {
    date: '09 ธ.ค. 2569',
    dateISO: '2026-12-09',
    minimum: 15000,
    maximum: 18000,
    average: 16500,
  });
});

test('DIT rice price parser returns no value for pages without valid dated prices', () => {
  assert.equal(parseDitPricePage('<table><tr><td>ราคาเฉลี่ย</td><td>-</td><td>-</td></tr></table>'), null);
});

test('DIT rice price fetcher rejects values older than three days', async () => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname === '/getdata.php') {
      return {
        ok: true,
        json: async () => [{ product_id: 'R11055', product_name: 'ข้าวเปลือกหอมมะลิ' }],
      };
    }
    return {
      ok: true,
      text: async () => '<table><tr><td>05 ธ.ค. 2569</td><td>15,000 - 18,000</td><td>16,500.00</td></tr></table>',
    };
  };

  try {
    const price = await fetchDitRicePrice(undefined, new Date('2026-12-09T12:00:00+07:00'));
    assert.equal(price, null);
  } finally {
    globalThis.fetch = previousFetch;
  }
});
