import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const indiaDateKey = (value = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value);
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
};

const recentDaysRange = (days = 15, referenceDate = new Date()) => {
  const to = indiaDateKey(referenceDate);
  const toUtc = new Date(`${to}T00:00:00Z`);
  const safeDays = Math.max(1, Math.floor(days));
  const from = new Date(toUtc.getTime() - (safeDays - 1) * 86_400_000).toISOString().slice(0, 10);
  return { from, to };
};

test('recentDaysRange(15) produces inclusive 15-day window across normal and month/year boundaries', () => {
  const dec19 = new Date('2026-12-19T06:00:00.000Z');
  assert.deepEqual(recentDaysRange(15, dec19), {
    from: '2026-12-05',
    to: '2026-12-19',
  });

  const jan05 = new Date('2026-01-05T06:00:00.000Z');
  assert.deepEqual(recentDaysRange(15, jan05), {
    from: '2025-12-22',
    to: '2026-01-05',
  });
});

test('Operational registers default to 15 days and push SQL date filtering to PostgreSQL', () => {
  const root = process.cwd();
  const registersCode = fs.readFileSync(
    path.join(root, 'artifacts', 'security-operations', 'src', 'pages', 'registers.tsx'),
    'utf8',
  );
  const operationsCode = fs.readFileSync(
    path.join(root, 'artifacts', 'api-server', 'src', 'routes', 'operations.ts'),
    'utf8',
  );

  // Keyed RegisterDetail so switching registers resets to default 15-day window
  assert.match(registersCode, /<RegisterDetail key=\{definition\.slug\} definition=\{definition\} \/>/);
  // Default 15-day range for non-master registers + explicit quick buttons
  assert.match(registersCode, /isMasterRegister \? \{ from: '', to: '' \} : recentDaysRange\(15\)/);
  assert.match(registersCode, /data-testid="button-last-15-days"/);
  assert.match(registersCode, /data-testid="button-all-dates"/);
  // Cross-checks capped to 30 days
  assert.match(registersCode, /recentDaysRange\(30\)\.from/);

  // Backend pushes recordDate >= fromDate and <= toDate~ to SQL
  assert.match(operationsCode, /gte\(registerRecordsTable\.recordDate,\s*fromDate\)/);
  assert.match(operationsCode, /lte\(registerRecordsTable\.recordDate,\s*`\$\{toDate\}~`\)/);
});

test('Pages and report tables wrap scrollable data inside ~1000px containers', () => {
  const root = process.cwd();
  const filesToCheck = [
    'artifacts/security-operations/src/pages/registers.tsx',
    'artifacts/security-operations/src/pages/hr-center.tsx',
    'artifacts/security-operations/src/pages/reports.tsx',
    'artifacts/security-operations/src/pages/driver-board.tsx',
    'artifacts/security-operations/src/pages/admin-users.tsx',
    'artifacts/security-operations/src/components/breakdown-report-view.tsx',
    'artifacts/security-operations/src/components/car-breakdown-report-module.tsx',
    'artifacts/security-operations/src/components/driver-comprehensive-report.tsx',
    'artifacts/security-operations/src/components/kothi-report-module.tsx',
    'artifacts/security-operations/src/components/labour-training-report-module.tsx',
    'artifacts/security-operations/src/components/solar-report-module.tsx',
    'artifacts/security-operations/src/components/vehicle-report-module.tsx',
  ];

  for (const rel of filesToCheck) {
    const code = fs.readFileSync(path.join(root, rel), 'utf8');
    assert.ok(
      code.includes('max-h-[1000px]'),
      `Expected ${rel} to constrain scrollable data container with max-h-[1000px]`,
    );
  }
});
