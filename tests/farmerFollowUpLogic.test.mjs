import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatIsoDateForThaiInput,
  getDaysSinceLastActivity,
  getDaysUntilFollowUp,
  getLastActivityDate,
  parseThaiDateInput,
  parseActivityLogDate,
  wasFollowUpCheckedRecently,
} from '../lib/farmerFollowUpLogic.js';

test('parses Buddhist Era activity dates and falls back to the recorded timestamp', () => {
  assert.equal(
    parseActivityLogDate({ date: '07/12/2569' }).getTime(),
    new Date(2026, 11, 7).getTime()
  );
  assert.equal(
    parseActivityLogDate({ date: 'invalid', time: '2026-12-08T04:00:00.000Z' }).getTime(),
    new Date('2026-12-08T04:00:00.000Z').getTime()
  );
});

test('calculates whole local days since the most recent activity', () => {
  const now = new Date(2026, 11, 15, 12);
  assert.equal(
    getDaysSinceLastActivity(
      [{ date: '07/12/2569' }, { date: '09/12/2569' }],
      now
    ),
    6
  );
  assert.equal(getDaysSinceLastActivity([], now), null);
});

test('classifies follow-up dates as upcoming, due today, or overdue', () => {
  const now = new Date(2026, 11, 15, 12);
  assert.equal(getDaysUntilFollowUp('2026-12-22', now), 7);
  assert.equal(getDaysUntilFollowUp('2026-12-15', now), 0);
  assert.equal(getDaysUntilFollowUp('2026-12-14', now), -1);
  assert.equal(getDaysUntilFollowUp('2026-02-30', now), null);
});

test('validates and formats Thai Buddhist Era follow-up dates', () => {
  assert.equal(parseThaiDateInput('22/12/2569'), '2026-12-22');
  assert.equal(parseThaiDateInput('31/02/2569'), null);
  assert.equal(formatIsoDateForThaiInput('2026-12-22'), '22/12/2569');
  assert.equal(formatIsoDateForThaiInput('2026-02-30'), '');
  assert.equal(getLastActivityDate([{ date: 'invalid' }]), null);
});

test('suppresses repeat inactivity follow-ups for seven days after officer review', () => {
  const now = new Date('2026-12-15T12:00:00.000Z');
  assert.equal(wasFollowUpCheckedRecently('2026-12-09T12:00:00.000Z', now), true);
  assert.equal(wasFollowUpCheckedRecently('2026-12-08T12:00:00.000Z', now), false);
  assert.equal(wasFollowUpCheckedRecently(null, now), false);
});
