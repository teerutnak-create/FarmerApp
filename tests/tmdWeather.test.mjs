import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const source = await readFile(new URL('../lib/tmdWeather.js', import.meta.url), 'utf8');
const moduleUrl = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const { parseTmdForecast } = await import(moduleUrl);

test('TMD forecast parser selects the requested province, decodes Thai entities, and orders dates', () => {
  const xml = `
    <WeatherForecast7Days>
      <header><LastBuildDate>2026-12-09 16:00:00</LastBuildDate></header>
      <Provinces>
        <Province>
          <ProvinceNameThai>เชียงใหม่</ProvinceNameThai>
          <ProvinceNameEnglish>Chiang Mai</ProvinceNameEnglish>
          <SevenDaysForecast>
            <ForecastDate>10/12/2026</ForecastDate>
            <MaximumTemperature Unit="celsius">31.0</MaximumTemperature>
            <MinimumTemperature Unit="celsius">21.0</MinimumTemperature>
            <PercentRainCover Unit="%">30</PercentRainCover>
            <DescriptionThai>เมฆ</DescriptionThai>
          </SevenDaysForecast>
        </Province>
        <Province>
          <ProvinceNameThai>&#xE2A;&#xE38;&#xE23;&#xE34;&#xE19;&#xE17;&#xE23;&#xE4C;</ProvinceNameThai>
          <ProvinceNameEnglish>Surin</ProvinceNameEnglish>
          <SevenDaysForecast>
            <ForecastDate>11/12/2026</ForecastDate>
            <MaximumTemperature Unit="celsius">32.0</MaximumTemperature>
            <MinimumTemperature Unit="celsius">22.0</MinimumTemperature>
            <PercentRainCover Unit="%">60</PercentRainCover>
            <DescriptionThai>&#xE1D;&#xE19;</DescriptionThai>
            <ForecastDate>10/12/2026</ForecastDate>
            <MaximumTemperature Unit="celsius">31.0</MaximumTemperature>
            <MinimumTemperature Unit="celsius">21.0</MinimumTemperature>
            <PercentRainCover Unit="%">30</PercentRainCover>
            <DescriptionThai>เมฆ</DescriptionThai>
          </SevenDaysForecast>
        </Province>
      </Provinces>
    </WeatherForecast7Days>
  `;

  const forecast = parseTmdForecast(xml);
  assert.equal(forecast.provinceEnglish, 'Surin');
  assert.equal(forecast.province, 'สุรินทร์');
  assert.equal(forecast.updatedAt, '2026-12-09 16:00:00');
  assert.deepEqual(forecast.forecasts.map((item) => item.date), ['10/12/2026', '11/12/2026']);
  assert.equal(forecast.forecasts[1].summary, 'ฝน');
  assert.equal(forecast.forecasts[1].rainProbability, 60);
});

test('TMD forecast parser rejects a response without the requested province', () => {
  assert.throws(
    () => parseTmdForecast('<WeatherForecast7Days><Provinces /></WeatherForecast7Days>'),
    /does not contain province Surin/
  );
});
