// Calendar days as whole numbers (days since 1970-01-01), so that no
// time zone or daylight saving change can move a date by a day.

const DAY = 86400000;

export function toDay(iso) {
  const m = typeof iso === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m || +m[1] < 1000) return null;
  const day = Date.UTC(+m[1], m[2] - 1, +m[3]) / DAY;
  return toIso(day) === iso ? day : null; // rejects 2026-02-30
}

export function toIso(day) {
  return new Date(day * DAY).toISOString().slice(0, 10);
}

/** Today's date in a time zone, or on the device clock if none is given. */
export function today(timeZone, now = new Date()) {
  if (timeZone && isTimeZone(timeZone)) {
    const p = {};
    new Intl.DateTimeFormat('en-u-ca-gregory-nu-latn', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(now).forEach((x) => { p[x.type] = x.value; });
    return toDay(`${p.year}-${p.month}-${p.day}`);
  }
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY;
}

export function isTimeZone(timeZone) {
  try {
    new Intl.DateTimeFormat('en', { timeZone });
    return typeof timeZone === 'string' && timeZone !== '';
  } catch {
    return false;
  }
}

/** Adds calendar months. 31 January plus one month is the last day of February. */
export function addMonths(day, months) {
  const d = new Date(day * DAY);
  const total = d.getUTCFullYear() * 12 + d.getUTCMonth() + months;
  const y = Math.floor(total / 12);
  const m = total - y * 12;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return Date.UTC(y, m, Math.min(d.getUTCDate(), last)) / DAY;
}

export function add(day, n, unit) {
  if (unit === 'Days') return day + n;
  return addMonths(day, unit === 'Years' ? n * 12 : n);
}

/** The earliest day from which adding n units still reaches today. */
export function firstDayWithin(todayDay, n, unit) {
  let d = add(todayDay, -n, unit) - 4;
  while (add(d, n, unit) < todayDay) d++;
  return d;
}

export function formatDay(day, language) {
  try {
    return new Intl.DateTimeFormat(language, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(day * DAY));
  } catch {
    return toIso(day);
  }
}
