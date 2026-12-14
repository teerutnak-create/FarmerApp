const DAY_MS = 24 * 60 * 60 * 1000;

const makeValidDate = (year, month, day) => {
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
};

export const parseActivityLogDate = (log) => {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(log?.date || '').trim());
  if (match) {
    const day = Number(match[1]);
    const month = Number(match[2]);
    const enteredYear = Number(match[3]);
    const year = enteredYear >= 2400 ? enteredYear - 543 : enteredYear;
    const date = makeValidDate(year, month, day);
    if (date) return date;
  }

  const timestamp = Date.parse(log?.time || log?.timestamp || '');
  return Number.isFinite(timestamp) ? new Date(timestamp) : null;
};

const startOfLocalDay = (date) =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());

export const getLastActivityDate = (activityLogs) => {
  let latestActivityDate = null;
  for (const log of Array.isArray(activityLogs) ? activityLogs : []) {
    const date = parseActivityLogDate(log);
    if (date && (!latestActivityDate || date > latestActivityDate)) {
      latestActivityDate = date;
    }
  }
  return latestActivityDate;
};

export const getDaysSinceLastActivity = (activityLogs, now = new Date()) => {
  const latestActivityDate = getLastActivityDate(activityLogs);
  if (!latestActivityDate) return null;
  return Math.max(
    0,
    Math.floor((startOfLocalDay(now) - startOfLocalDay(latestActivityDate)) / DAY_MS)
  );
};

export const parseThaiDateInput = (value) => {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(value || '').trim());
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const enteredYear = Number(match[3]);
  const year = enteredYear >= 2400 ? enteredYear - 543 : enteredYear;
  if (!makeValidDate(year, month, day)) return null;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

export const formatIsoDateForThaiInput = (value) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!match || !makeValidDate(Number(match[1]), Number(match[2]), Number(match[3]))) return '';
  return `${match[3]}/${match[2]}/${Number(match[1]) + 543}`;
};

export const getDaysUntilFollowUp = (dueDate, now = new Date()) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dueDate || ''));
  if (!match) return null;
  const date = makeValidDate(Number(match[1]), Number(match[2]), Number(match[3]));
  if (!date) return null;
  return Math.floor((startOfLocalDay(date) - startOfLocalDay(now)) / DAY_MS);
};

export const wasFollowUpCheckedRecently = (resolvedAt, now = new Date(), days = 7) => {
  const timestamp = Date.parse(resolvedAt || '');
  if (!Number.isFinite(timestamp) || timestamp > now.getTime()) return false;
  return now.getTime() - timestamp < days * DAY_MS;
};
