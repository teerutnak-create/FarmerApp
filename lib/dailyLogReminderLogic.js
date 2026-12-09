const THAI_MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];

const pad = (value) => String(value).padStart(2, '0');

export const getLocalDateKey = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const getLogDateKey = (log) => {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(log.date || '').trim());
  if (match) {
    const day = Number(match[1]);
    const month = Number(match[2]);
    let year = Number(match[3]);
    if (year >= 2400) year -= 543;
    const date = new Date(year, month - 1, day);
    if (
      date.getFullYear() === year &&
      date.getMonth() === month - 1 &&
      date.getDate() === day
    ) {
      return getLocalDateKey(date);
    }
  }

  const timestamp = Date.parse(log.time || '');
  return Number.isFinite(timestamp) ? getLocalDateKey(new Date(timestamp)) : null;
};

export const hasRicePlanForMonth = (logs, date = new Date()) => {
  const monthName = THAI_MONTHS[date.getMonth()];
  return (Array.isArray(logs) ? logs : []).some((log) =>
    log.type === 'วางแผนการปลูกพืช' &&
    String(log.month || '').trim() === monthName &&
    /ข้าว/.test(String(log.crop || ''))
  );
};

export const hasDailyActivityLogForDate = (logs, date = new Date()) => {
  const dateKey = getLocalDateKey(date);
  return (Array.isArray(logs) ? logs : []).some((log) =>
    log.type === 'บันทึกกิจกรรมประจำวัน' && getLogDateKey(log) === dateKey
  );
};

export const shouldRemindForDate = (logs, date = new Date()) =>
  hasRicePlanForMonth(logs, date) && !hasDailyActivityLogForDate(logs, date);

export const getUpcomingRiceReminderDates = (logs, now = new Date()) => {
  if (!hasRicePlanForMonth(logs, now)) return [];

  const firstDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayAtFive = new Date(
    firstDay.getFullYear(),
    firstDay.getMonth(),
    firstDay.getDate(),
    17,
    0,
    0,
    0
  );
  if (now.getTime() >= todayAtFive.getTime()) {
    firstDay.setDate(firstDay.getDate() + 1);
  }

  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const dates = [];
  for (let day = firstDay.getDate(); day <= lastDay; day += 1) {
    const date = new Date(now.getFullYear(), now.getMonth(), day);
    if (!hasDailyActivityLogForDate(logs, date)) dates.push(getLocalDateKey(date));
  }
  return dates;
};
