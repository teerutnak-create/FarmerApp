import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const source = await readFile(new URL('../lib/dailyLogReminderLogic.js', import.meta.url), 'utf8');
const moduleUrl = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const {
  getUpcomingRiceReminderDates,
  hasDailyActivityLogForDate,
  hasRicePlanForMonth,
  shouldRemindForDate,
} = await import(moduleUrl);

const plan = {
  type: 'วางแผนการปลูกพืช',
  month: 'ธันวาคม',
  crop: 'ข้าวหอมมะลิ 105',
};

test('reminder requires a rice plan for the current month and a missing daily activity log', () => {
  const today = new Date(2026, 11, 9, 12);
  assert.equal(hasRicePlanForMonth([plan], today), true);
  assert.equal(shouldRemindForDate([plan], today), true);
  assert.equal(shouldRemindForDate([plan, {
    type: 'บันทึกกิจกรรมประจำวัน',
    date: '09/12/2569',
    time: '2026-12-09T08:00:00.000Z',
  }], today), false);
  assert.equal(shouldRemindForDate([{ ...plan, month: 'มกราคม' }], today), false);
});

test('moisture readings and planting-plan records do not satisfy the daily log reminder', () => {
  const today = new Date(2026, 11, 9, 12);
  assert.equal(hasDailyActivityLogForDate([
    { type: 'วัดความชื้น', date: '09/12/2569' },
    plan,
  ], today), false);
});

test('scheduled dates skip completed days and do not schedule past 17:00', () => {
  const logs = [
    plan,
    {
      type: 'บันทึกกิจกรรมประจำวัน',
      date: '09/12/2569',
      time: '2026-12-09T08:00:00.000Z',
    },
  ];

  assert.deepEqual(
    getUpcomingRiceReminderDates(logs, new Date(2026, 11, 9, 16, 0)),
    ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']
  );
  assert.deepEqual(
    getUpcomingRiceReminderDates([plan], new Date(2026, 11, 9, 17, 1)).slice(0, 1),
    ['2026-12-10']
  );
});
