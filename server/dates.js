export function todayIn(timeZone) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts();
  const get = type => parts.find(part => part.type === type).value;
  return [get('year'), get('month'), get('day')].join('-');
}

export function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '0001-02-01') {
    return false;
  }
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function reportRanges(date) {
  const first = date.slice(0, 7) + '-01';
  const previousEnd = new Date(new Date(first).getTime() - 86_400_000).toISOString().slice(0, 10);
  return {
    daily: [date, date],
    monthToDate: [first, date],
    monthly: [previousEnd.slice(0, 7) + '-01', previousEnd],
  };
}
