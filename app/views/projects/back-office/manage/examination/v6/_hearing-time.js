function formatHearingTime(time) {
  if (!time) return '';
  const twelveHourTime = /^(\d{1,2}):(\d{2})\s+(am|pm)$/i.exec(time);
  if (twelveHourTime && Number(twelveHourTime[1]) >= 1 && Number(twelveHourTime[1]) <= 12 && Number(twelveHourTime[2]) <= 59) {
    return `${twelveHourTime[1]}:${twelveHourTime[2]}${twelveHourTime[3].toLowerCase()}`;
  }
  const parts = /^(\d{1,2}):(\d{1,2})$/.exec(time);
  if (!parts) return time;
  const hour = Number(parts[1]);
  const minute = Number(parts[2]);
  if (hour > 23 || minute > 59) return time;
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')}${hour < 12 ? 'am' : 'pm'}`;
}

module.exports = { formatHearingTime };
