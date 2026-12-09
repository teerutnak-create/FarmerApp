import assert from 'node:assert/strict';
import { test } from 'node:test';
import handler from '../api/dashboard-data.js';

function createResponse() {
  return {
    headers: {},
    statusCode: 200,
    body: undefined,
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    end() {
      return this;
    },
  };
}

const getTodayInBangkok = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
};

test('dashboard API returns official price and Sisaket weather without upstream credentials', async () => {
  const previousFetch = globalThis.fetch;
  const currentDate = getTodayInBangkok();
  const thaiMonths = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const priceDate = `${Number(currentDate.day)} ${thaiMonths[Number(currentDate.month) - 1]} ${Number(currentDate.year) + 543}`;
  let postedForm = null;

  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(String(input));
    if (url.pathname === '/getdata.php') {
      return {
        ok: true,
        json: async () => [{ product_id: 'R11055', product_name: 'ข้าวเปลือกหอมมะลิ' }],
      };
    }
    if (url.pathname === '/main_price.php') {
      postedForm = new URLSearchParams(options.body);
      return {
        ok: true,
        text: async () => `<table><tr><td>${priceDate}</td><td>15,000 - 18,000</td><td>16,500.00</td></tr></table>`,
      };
    }
    if (url.hostname === 'data.tmd.go.th') {
      return {
        ok: true,
        text: async () => `
          <WeatherForecast7Days>
            <header><LastBuildDate>2026-12-09 23:41:39</LastBuildDate></header>
            <Province>
              <ProvinceNameThai>ศรีสะเกษ</ProvinceNameThai>
              <ProvinceNameEnglish>Sri Saked</ProvinceNameEnglish>
              <SevenDaysForecast>
                <ForecastDate>10/12/2026</ForecastDate>
                <MaximumTemperature>31</MaximumTemperature>
                <MinimumTemperature>22</MinimumTemperature>
                <PercentRainCover>20</PercentRainCover>
                <DescriptionThai>มีเมฆบางส่วน</DescriptionThai>
              </SevenDaysForecast>
            </Province>
          </WeatherForecast7Days>
        `,
      };
    }
    throw new Error(`Unexpected upstream URL: ${url}`);
  };

  try {
    const response = createResponse();
    await handler({ method: 'GET' }, response);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.priceStatus, 'live');
    assert.equal(response.body.prices[0].average, 16500);
    assert.equal(response.body.prices[0].unit, 'บาท/100 กก.');
    assert.equal(response.body.weatherStatus, 'live');
    assert.equal(response.body.weather.province, 'ศรีสะเกษ');
    assert.equal(postedForm.get('protype'), '2');
    assert.equal(postedForm.get('proname'), 'R11055');
    assert.doesNotMatch(JSON.stringify(response.body), /ukey|data\.tmd\.go\.th|pricelist\.dit\.go\.th/);
  } finally {
    globalThis.fetch = previousFetch;
  }
});
