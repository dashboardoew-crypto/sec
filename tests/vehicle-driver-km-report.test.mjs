import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const classifyTripStationType = (rawStationChoice, registerSlug) => {
  const rawChoice = String(rawStationChoice ?? '').trim().toLowerCase();
  if (rawChoice === 'unit 2' || rawChoice === 'unit-2' || rawChoice === 'unit2') {
    return { type: 'unit-2', typeLabel: 'Unit 2' };
  }
  if (
    rawChoice === 'out of station' ||
    rawChoice === 'out-station' ||
    rawChoice === 'outstation' ||
    (!rawChoice && registerSlug === 'outgoing-vehicles')
  ) {
    return { type: 'out-station', typeLabel: 'Out of Station' };
  }
  return { type: 'local', typeLabel: 'Local' };
};

const aggregateDriverKm = (trips) => {
  const map = new Map();
  for (const t of trips) {
    const existing = map.get(t.driverName) || {
      driverName: t.driverName,
      totalKm: 0,
      unit2Km: 0,
      localKm: 0,
      outStationKm: 0,
      totalTrips: 0,
      unit2Trips: 0,
      localTrips: 0,
      outStationTrips: 0,
    };
    existing.totalTrips += 1;
    existing.totalKm += t.kmRun;
    if (t.type === 'unit-2') {
      existing.unit2Km += t.kmRun;
      existing.unit2Trips += 1;
    } else if (t.type === 'local') {
      existing.localKm += t.kmRun;
      existing.localTrips += 1;
    } else {
      existing.outStationKm += t.kmRun;
      existing.outStationTrips += 1;
    }
    map.set(t.driverName, existing);
  }
  return Array.from(map.values()).map((s) => ({
    ...s,
    totalKm: Math.round(s.totalKm * 10) / 10,
    unit2Km: Math.round(s.unit2Km * 10) / 10,
    localKm: Math.round(s.localKm * 10) / 10,
    outStationKm: Math.round(s.outStationKm * 10) / 10,
  }));
};

test('Trip station classification handles Unit 2, Local, and Out of Station distinctly', () => {
  assert.deepEqual(classifyTripStationType('Unit 2', 'outgoing-vehicles'), {
    type: 'unit-2',
    typeLabel: 'Unit 2',
  });
  assert.deepEqual(classifyTripStationType('unit-2', 'outgoing-vehicles'), {
    type: 'unit-2',
    typeLabel: 'Unit 2',
  });
  assert.deepEqual(classifyTripStationType('Local', 'outgoing-vehicles'), {
    type: 'local',
    typeLabel: 'Local',
  });
  assert.deepEqual(classifyTripStationType('Out of Station', 'outgoing-vehicles'), {
    type: 'out-station',
    typeLabel: 'Out of Station',
  });
  assert.deepEqual(classifyTripStationType('outstation', 'outgoing-vehicles'), {
    type: 'out-station',
    typeLabel: 'Out of Station',
  });
  assert.deepEqual(classifyTripStationType('', 'outgoing-vehicles'), {
    type: 'out-station',
    typeLabel: 'Out of Station',
  });
  assert.deepEqual(classifyTripStationType('', 'outgoing-vehicle-log'), {
    type: 'local',
    typeLabel: 'Local',
  });
});

test('2.a Driver KM reconciles Unit 2 + Local + Out-Station === Total KM without dropping Unit 2', () => {
  const sampleTrips = [
    { driverName: 'RAJESH', ...classifyTripStationType('Unit 2', 'outgoing-vehicles'), kmRun: 24 },
    { driverName: 'RAJESH', ...classifyTripStationType('Local', 'outgoing-vehicles'), kmRun: 35 },
    { driverName: 'RAJESH', ...classifyTripStationType('Out of Station', 'outgoing-vehicles'), kmRun: 120 },
    { driverName: 'SUNIL', ...classifyTripStationType('Unit 2', 'outgoing-vehicles'), kmRun: 18.5 },
    { driverName: 'SUNIL', ...classifyTripStationType('Local', 'outgoing-vehicles'), kmRun: 11.5 },
  ];

  const rows = aggregateDriverKm(sampleTrips);
  const rajesh = rows.find((r) => r.driverName === 'RAJESH');
  assert.ok(rajesh);
  assert.equal(rajesh.totalKm, 179);
  assert.equal(rajesh.unit2Km, 24);
  assert.equal(rajesh.localKm, 35);
  assert.equal(rajesh.outStationKm, 120);
  assert.equal(rajesh.unit2Km + rajesh.localKm + rajesh.outStationKm, rajesh.totalKm);
  assert.equal(rajesh.unit2Trips + rajesh.localTrips + rajesh.outStationTrips, rajesh.totalTrips);

  const sunil = rows.find((r) => r.driverName === 'SUNIL');
  assert.ok(sunil);
  assert.equal(sunil.totalKm, 30);
  assert.equal(sunil.unit2Km, 18.5);
  assert.equal(sunil.localKm, 11.5);
  assert.equal(sunil.outStationKm, 0);
  assert.equal(sunil.unit2Km + sunil.localKm + sunil.outStationKm, sunil.totalKm);
});

test('2.a Driver KM UI & backend include Unit 2 KM and do not dump Unit 2 into Out-Station', () => {
  const root = process.cwd();
  const uiPath = path.join(root, 'artifacts', 'security-operations', 'src', 'components', 'vehicle-report-module.tsx');
  const routePath = path.join(root, 'artifacts', 'api-server', 'src', 'routes', 'reports-vehicle.ts');

  const uiCode = fs.readFileSync(uiPath, 'utf8');
  const routeCode = fs.readFileSync(routePath, 'utf8');

  // UI renders & exports unit2Km / unit2Trips in 2.a and KPI cards
  assert.match(uiCode, /Unit 2 KM/);
  assert.match(uiCode, /item\.unit2Km/);
  assert.match(uiCode, /Unit 2 KM Run/);
  assert.match(uiCode, /report\?\.totals\.unit2Km/);
  assert.match(uiCode, /report\?\.totals\.unit2Trips/);

  // Backend uses classifyTripStationType and tracks unit2Trips properly in 2.c & monthly summaries
  assert.match(routeCode, /const classifyTripStationType =/);
  assert.match(routeCode, /item\.type === "unit-2"\s*\?\s*"Unit 2"/);
  assert.doesNotMatch(routeCode, /typeLabel:\s*item\.type === "local" \? "Local" : "Out of Station"/);
});
