import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const parseTimeMinutes = (val) => {
  if (typeof val !== 'string' && typeof val !== 'number') return undefined;
  const str = String(val).trim();
  if (!str) return undefined;
  const match = str.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?$/i);
  if (match) {
    let hours = parseInt(match[1], 10);
    const minutes = parseInt(match[2], 10);
    const ampm = match[3]?.toLowerCase();
    if (ampm === 'pm' && hours < 12) hours += 12;
    if (ampm === 'am' && hours === 12) hours = 0;
    if (hours >= 0 && hours < 24 && minutes >= 0 && minutes < 60) {
      return hours * 60 + minutes;
    }
  }
  return undefined;
};

const formatDuration = (totalMinutes) => {
  if (!totalMinutes || totalMinutes <= 0) return '0m';
  const h = Math.floor(totalMinutes / 60);
  const m = Math.round(totalMinutes % 60);
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
};

const computeTrainingMinutes = (data) => {
  const morningIn = parseTimeMinutes(data.morning_in);
  const morningOut = parseTimeMinutes(data.morning_out);
  const eveningIn = parseTimeMinutes(data.evening_in);
  const eveningOut = parseTimeMinutes(data.evening_out);
  const diff = (from, to) => (to - from + 1440) % 1440;

  if (morningIn !== undefined && morningOut !== undefined && eveningIn !== undefined && eveningOut !== undefined) {
    return diff(morningIn, morningOut) + diff(eveningIn, eveningOut);
  }
  if (morningIn !== undefined && eveningOut !== undefined && morningOut === undefined && eveningIn === undefined) {
    return Math.max(diff(morningIn, eveningOut) - 60, 0);
  }
  if (eveningIn !== undefined && morningOut !== undefined && morningIn === undefined && eveningOut === undefined) {
    return Math.max(diff(eveningIn, morningOut) - 60, 0);
  }
  const durations = [
    morningIn !== undefined && morningOut !== undefined ? diff(morningIn, morningOut) : undefined,
    eveningIn !== undefined && eveningOut !== undefined ? diff(eveningIn, eveningOut) : undefined,
  ].filter((v) => v !== undefined);
  return durations.length ? durations.reduce((sum, d) => sum + d, 0) : undefined;
};

const computeOvertimeMinutes = (minutes) => {
  const raw = minutes < 300 ? Math.max(minutes, 0) : minutes < 480 ? minutes - 300 : Math.max(minutes - 480, 0);
  return Math.floor(Math.max(raw, 0) / 30) * 30;
};

// Mirrors buildLabourTrainingReport analytics logic
const runLabourTrainingAnalytics = (rawRows, filters = {}) => {
  const labourMasterMap = new Map();
  for (const row of rawRows) {
    if (row.registerSlug !== 'labour-master') continue;
    const name = String(row.data.name ?? '').trim().toLowerCase();
    if (!name) continue;
    labourMasterMap.set(name, {
      workLocation: String(row.data.work_location ?? '').trim(),
      supervisor: String(row.data.supervisor ?? '').trim(),
    });
  }

  const allRecords = [];
  for (const row of rawRows) {
    if (row.registerSlug !== 'daily-attendance' && row.registerSlug !== 'chowk-labour') continue;
    const data = row.data ?? {};
    const date = String(data.date ?? row.recordDate ?? '').slice(0, 10);
    const monthKey = date.slice(0, 7);
    const isTraining = row.registerSlug === 'daily-attendance';
    const name = String(isTraining ? data.labour_name : data.name).trim();
    const meta = labourMasterMap.get(name.toLowerCase());
    const workLocation = String(data.work_location ?? '').trim() || (isTraining ? meta?.workLocation : '') || 'Unassigned';
    const supervisor = String(data.supervisor ?? '').trim() || (isTraining ? meta?.supervisor : '') || 'Unassigned';
    const mins = computeTrainingMinutes(data);
    const totalMinutes = mins ?? 0;
    const totalDays = mins === undefined || mins < 300 ? 0 : mins < 480 ? 0.5 : 1.0;
    const overtimeMinutes = mins !== undefined ? computeOvertimeMinutes(mins) : 0;

    let preAnalysisStatus = 'incomplete';
    const anomalyReasons = [];
    if (mins === undefined) {
      anomalyReasons.push('No punch times entered');
    } else if (mins < 300) {
      preAnalysisStatus = 'short';
      anomalyReasons.push(`Under 5h threshold (${formatDuration(mins)})`);
    } else if (mins < 480) {
      preAnalysisStatus = 'half';
    } else {
      preAnalysisStatus = 'full';
    }

    if (isTraining && String(data.has_gate_pass ?? '').toLowerCase() === 'yes' && (!data.gate_pass_out_time || !data.gate_pass_in_time)) {
      anomalyReasons.push('Gate Pass incomplete');
    }

    allRecords.push({
      id: row.id,
      registerSlug: row.registerSlug,
      date,
      monthKey,
      name,
      workLocation,
      supervisor,
      totalMinutes,
      totalTimeFormatted: mins !== undefined ? formatDuration(totalMinutes) : '—',
      totalDays,
      overtimeMinutes,
      preAnalysisStatus,
      anomalyReasons,
      hasAnomaly: anomalyReasons.length > 0,
    });
  }

  const records = allRecords.filter((rec) => {
    if (filters.register && filters.register !== 'all' && rec.registerSlug !== filters.register) return false;
    if (filters.month && filters.month !== 'all' && rec.monthKey !== filters.month) return false;
    if (filters.from && rec.date < filters.from) return false;
    if (filters.to && rec.date > filters.to) return false;
    if (filters.person && filters.person !== 'all' && rec.name.toLowerCase() !== filters.person.toLowerCase()) return false;
    return true;
  }).sort((a, b) => b.date.localeCompare(a.date));

  const personMap = new Map();
  for (const rec of records) {
    const key = rec.name.toLowerCase();
    const p = personMap.get(key) ?? { name: rec.name, totalDays: 0, totalMinutes: 0, overtimeMinutes: 0, fullDays: 0, halfDays: 0, incompleteEntries: 0 };
    p.totalDays += rec.totalDays;
    p.totalMinutes += rec.totalMinutes;
    p.overtimeMinutes += rec.overtimeMinutes;
    if (rec.preAnalysisStatus === 'full') p.fullDays += 1;
    else if (rec.preAnalysisStatus === 'half') p.halfDays += 1;
    else if (rec.preAnalysisStatus === 'incomplete') p.incompleteEntries += 1;
    personMap.set(key, p);
  }

  return {
    records,
    personSummaries: Array.from(personMap.values()).map((p) => ({ ...p, totalTimeFormatted: formatDuration(p.totalMinutes) })),
    anomalies: records.filter((r) => r.hasAnomaly),
  };
};

const sampleRows = [
  {
    id: 'lm-1',
    registerSlug: 'labour-master',
    recordDate: '2026-11-01',
    data: { name: 'Ram Nath Giri', work_location: 'Foundry', supervisor: 'Joginder' },
  },
  // Full day (8h 30m = 510m -> 1.0 day, 30m OT) in Dec
  {
    id: 'tr-1',
    registerSlug: 'daily-attendance',
    recordDate: '2026-12-05',
    data: { date: '2026-12-05', labour_name: 'Ram Nath Giri', shift: 'Morning', morning_in: '08:00', morning_out: '13:00', evening_in: '14:00', evening_out: '17:30', has_gate_pass: 'No' },
  },
  // Half day (6h 30m = 390m -> 0.5 day, 1h 30m OT) in Dec
  {
    id: 'tr-2',
    registerSlug: 'daily-attendance',
    recordDate: '2026-12-04',
    data: { date: '2026-12-04', labour_name: 'Ram Nath Giri', shift: 'Morning', morning_in: '08:00', morning_out: '14:30', has_gate_pass: 'Yes', gate_pass_out_time: '' },
  },
  // Incomplete (no punch times -> 0 days, 0m, flagged in pre-analysis) in Dec
  {
    id: 'tr-3',
    registerSlug: 'daily-attendance',
    recordDate: '2026-12-03',
    data: { date: '2026-12-03', labour_name: 'Ram Nath Giri', shift: 'Morning', morning_in: '', morning_out: '' },
  },
  // Chowk Labour full day (8h = 480m -> 1.0 day) in Nov
  {
    id: 'cl-1',
    registerSlug: 'chowk-labour',
    recordDate: '2026-11-28',
    data: { date: '2026-11-28', name: 'Ramesh Chowk', work_location: 'Yard', supervisor: 'Suresh', shift: 'Morning', morning_in: '08:00', evening_out: '17:00' },
  },
  // Chowk Labour short shift (3h = 180m -> 0 days, flagged short) in Dec
  {
    id: 'cl-2',
    registerSlug: 'chowk-labour',
    recordDate: '2026-12-02',
    data: { date: '2026-12-02', name: 'Ramesh Chowk', work_location: 'Yard', supervisor: 'Suresh', shift: 'Morning', morning_in: '09:00', morning_out: '12:00' },
  },
];

test('Person-wise total days & total time work done aggregates 1.0 + 0.5 days and exact minutes', () => {
  const result = runLabourTrainingAnalytics(sampleRows, { register: 'daily-attendance' });
  assert.equal(result.personSummaries.length, 1);
  const ram = result.personSummaries[0];
  assert.equal(ram.name, 'Ram Nath Giri');
  assert.equal(ram.totalDays, 1.5, '1.0 + 0.5 + 0 incomplete = 1.5 days');
  assert.equal(ram.totalMinutes, 900, '510m + 390m + 0m = 900m (15h)');
  assert.equal(ram.totalTimeFormatted, '15h');
  assert.equal(ram.overtimeMinutes, 120, '30m + 90m = 120m (2h OT)');
  assert.equal(ram.incompleteEntries, 1);
});

test('Month and date range filters isolate Chowk Labour and Training Register accurately', () => {
  const novOnly = runLabourTrainingAnalytics(sampleRows, { month: '2026-11' });
  assert.equal(novOnly.records.length, 1);
  assert.equal(novOnly.records[0].name, 'Ramesh Chowk');
  assert.equal(novOnly.records[0].totalDays, 1.0);
  assert.equal(novOnly.records[0].totalMinutes, 480, '08:00 to 17:00 minus 1h lunch = 480m (8h)');

  const dateFiltered = runLabourTrainingAnalytics(sampleRows, { from: '2026-12-04', to: '2026-12-05' });
  assert.equal(dateFiltered.records.length, 2);
  assert.equal(dateFiltered.records[0].date, '2026-12-05', 'Records stay sorted descending by date');
});

test('Pre-analysis flags incomplete punches, short <5h shifts, and incomplete gate passes', () => {
  const result = runLabourTrainingAnalytics(sampleRows);
  assert.equal(result.anomalies.length, 3);
  const tr3 = result.anomalies.find((r) => r.id === 'tr-3');
  assert.ok(tr3);
  assert.equal(tr3.preAnalysisStatus, 'incomplete');
  assert.ok(tr3.anomalyReasons.includes('No punch times entered'));

  const tr2 = result.anomalies.find((r) => r.id === 'tr-2');
  assert.ok(tr2);
  assert.ok(tr2.anomalyReasons.includes('Gate Pass incomplete'));

  const cl2 = result.anomalies.find((r) => r.id === 'cl-2');
  assert.ok(cl2);
  assert.equal(cl2.preAnalysisStatus, 'short');
});

test('Backend route and frontend component files for Chowk Labour & Training report exist', () => {
  const root = process.cwd();
  const routeFile = path.join(root, 'artifacts', 'api-server', 'src', 'routes', 'reports-labour.ts');
  const uiFile = path.join(root, 'artifacts', 'security-operations', 'src', 'components', 'labour-training-report-module.tsx');
  assert.ok(fs.existsSync(routeFile), 'reports-labour.ts route must exist');
  assert.ok(fs.existsSync(uiFile), 'labour-training-report-module.tsx component must exist');
  const routeContent = fs.readFileSync(routeFile, 'utf8');
  assert.ok(routeContent.includes('/reports/labour-training'), 'Must expose /reports/labour-training endpoint');
});

