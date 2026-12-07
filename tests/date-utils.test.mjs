import test from 'node:test';
import assert from 'node:assert/strict';

// Helper functions mirroring date-utils logic
const normalizeDateParts = (value) => {
  if (!value) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(value);
    const get = (type) => Number(parts.find((p) => p.type === type)?.value);
    return { year: get('year'), month: get('month'), day: get('day') };
  }
  const text = String(value).trim();
  if (!text) return null;

  const iso = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) return { year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]) };

  const dmy4 = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmy4) return { year: Number(dmy4[3]), month: Number(dmy4[2]), day: Number(dmy4[1]) };

  const dmy2 = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2})$/);
  if (dmy2) {
    const rawYear = Number(dmy2[3]);
    const year = rawYear < 50 ? 2000 + rawYear : 1900 + rawYear;
    return { year, month: Number(dmy2[2]), day: Number(dmy2[1]) };
  }
  return null;
};

const formatDate = (value) => {
  if (!value) return '—';
  const parts = normalizeDateParts(value);
  if (!parts) return String(value).trim() || '—';
  const { year, month, day } = parts;
  return `${String(day).padStart(2, '0')}-${String(month).padStart(2, '0')}-${String(year).padStart(4, '0')}`;
};

const toInputDate = (value) => {
  if (!value) return '';
  const parts = normalizeDateParts(value);
  if (!parts) return typeof value === 'string' ? value.trim() : '';
  const { year, month, day } = parts;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

const timeToMinutes = (val) => {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return undefined;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) return undefined;
  return h * 60 + m;
};

const formatDuration = (minutes) => {
  if (!minutes || minutes <= 0) return '0m';
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours > 0 && mins > 0) return `${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h`;
  return `${mins}m`;
};

const overtimeMinutesFor = (minutes) => {
  return minutes < 300
    ? Math.max(minutes, 0)
    : minutes < 480
      ? minutes - 300
      : Math.max(minutes - 480, 0);
};

test('normalizeDateParts correctly parses ISO and DMY dates', () => {
  assert.deepStrictEqual(normalizeDateParts('2026-11-18'), { year: 2026, month: 11, day: 18 });
  assert.deepStrictEqual(normalizeDateParts('18-11-2026'), { year: 2026, month: 11, day: 18 });
  assert.deepStrictEqual(normalizeDateParts('18/11/2026'), { year: 2026, month: 11, day: 18 });
  assert.deepStrictEqual(normalizeDateParts('18/11/26'), { year: 2026, month: 11, day: 18 });
  assert.strictEqual(normalizeDateParts(''), null);
  assert.strictEqual(normalizeDateParts(null), null);
});

test('formatDate converts dates to DD-MM-YYYY format', () => {
  assert.strictEqual(formatDate('2026-11-18'), '18-11-2026');
  assert.strictEqual(formatDate('2026-05-02'), '02-05-2026');
  assert.strictEqual(formatDate(''), '—');
});

test('toInputDate converts dates to standard YYYY-MM-DD format for date inputs', () => {
  assert.strictEqual(toInputDate('18-11-2026'), '2026-11-18');
  assert.strictEqual(toInputDate('02/05/2026'), '2026-05-02');
  assert.strictEqual(toInputDate('2026-11-18'), '2026-11-18');
});

test('timeToMinutes converts HH:mm to minutes from midnight', () => {
  assert.strictEqual(timeToMinutes('00:00'), 0);
  assert.strictEqual(timeToMinutes('09:30'), 570);
  assert.strictEqual(timeToMinutes('18:45'), 1125);
  assert.strictEqual(timeToMinutes('invalid'), undefined);
  assert.strictEqual(timeToMinutes(null), undefined);
});

test('formatDuration formats minutes into human-readable duration strings', () => {
  assert.strictEqual(formatDuration(0), '0m');
  assert.strictEqual(formatDuration(45), '45m');
  assert.strictEqual(formatDuration(60), '1h');
  assert.strictEqual(formatDuration(150), '2h 30m');
  assert.strictEqual(formatDuration(-10), '0m');
});

test('overtimeMinutesFor computes overtime accurately against shift thresholds', () => {
  assert.strictEqual(overtimeMinutesFor(200), 200); // partial shift below 300
  assert.strictEqual(overtimeMinutesFor(300), 0);   // exactly 5 hours
  assert.strictEqual(overtimeMinutesFor(360), 60);  // 6 hours (1 hour above half-day)
  assert.strictEqual(overtimeMinutesFor(480), 0);   // exactly 8 hours standard shift
  assert.strictEqual(overtimeMinutesFor(540), 60);  // 9 hours (1 hour overtime)
});

test('timeToMinutes rejects malformed strings like "12:" or ":"', () => {
  assert.strictEqual(timeToMinutes(':'), undefined);
  assert.strictEqual(timeToMinutes('12:'), undefined);
  assert.strictEqual(timeToMinutes(':30'), undefined);
  assert.strictEqual(timeToMinutes('25:00'), undefined);
  assert.strictEqual(timeToMinutes(''), undefined);
});

test('Training register clears stale total_hours, total_days, and overtime when punch times are cleared', () => {
  const trainingDurationMinutes = (data) => {
    const morningIn = timeToMinutes(data.morning_in);
    const morningOut = timeToMinutes(data.morning_out);
    const eveningIn = timeToMinutes(data.evening_in);
    const eveningOut = timeToMinutes(data.evening_out);
    const difference = (from, to) => (to - from + 1440) % 1440;

    if (morningIn !== undefined && morningOut !== undefined && eveningIn !== undefined && eveningOut !== undefined) {
      return difference(morningIn, morningOut) + difference(eveningIn, eveningOut);
    }
    if (morningIn !== undefined && eveningOut !== undefined && morningOut === undefined && eveningIn === undefined) {
      return Math.max(difference(morningIn, eveningOut) - 60, 0);
    }
    if (eveningIn !== undefined && morningOut !== undefined && morningIn === undefined && eveningOut === undefined) {
      return Math.max(difference(eveningIn, morningOut) - 60, 0);
    }
    const durations = [
      morningIn !== undefined && morningOut !== undefined ? difference(morningIn, morningOut) : undefined,
      eveningIn !== undefined && eveningOut !== undefined ? difference(eveningIn, eveningOut) : undefined,
    ].filter((v) => v !== undefined);
    return durations.length ? durations.reduce((a, b) => a + b, 0) : undefined;
  };

  const applyTrainingDerivedValues = (input) => {
    const data = { ...input };
    const totalMinutes = trainingDurationMinutes(data);
    if (totalMinutes !== undefined) {
      data.total_hours = `${String(Math.floor(totalMinutes / 60)).padStart(2, '0')}:${String(totalMinutes % 60).padStart(2, '0')}`;
      data.total_days = totalMinutes < 300 ? '0' : totalMinutes < 480 ? '0.5' : '1';
      data.overtime = `${String(Math.floor(overtimeMinutesFor(totalMinutes) / 60)).padStart(2, '0')}:${String(overtimeMinutesFor(totalMinutes) % 60).padStart(2, '0')}`;
    } else {
      delete data.total_hours;
      delete data.total_days;
      delete data.overtime;
    }
    return data;
  };

  // Row with all punch times cleared must NOT keep stale 06:30 / 0.5 / 01:30
  const clearedRow = applyTrainingDerivedValues({
    date: '2026-12-03',
    labour_name: 'Ram Nath Giri',
    shift: 'Morning',
    morning_in: '',
    morning_out: '',
    evening_in: '',
    evening_out: '',
    total_hours: '06:30',
    total_days: '0.5',
    overtime: '01:30',
  });
  assert.strictEqual(clearedRow.total_hours, undefined);
  assert.strictEqual(clearedRow.total_days, undefined);
  assert.strictEqual(clearedRow.overtime, undefined);

  // Row with valid times calculates 06:30, 0.5 days, 01:30 overtime properly
  const validRow = applyTrainingDerivedValues({
    morning_in: '08:00',
    morning_out: '14:30',
  });
  assert.strictEqual(validRow.total_hours, '06:30');
  assert.strictEqual(validRow.total_days, '0.5');
  assert.strictEqual(validRow.overtime, '01:30');
});
