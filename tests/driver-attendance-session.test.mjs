import test from 'node:test';
import assert from 'node:assert/strict';

const isBlankValue = (val) => val === undefined || val === null || String(val).trim() === '';

/**
 * Validation function mirroring the driver attendance active session logic
 * enforced in RecordDialog and backend POST / PATCH endpoints.
 */
const validateDriverAttendanceCreation = ({ driverName, existingRecords }) => {
  const cleanName = String(driverName ?? '').trim().toLowerCase();
  if (!cleanName) return { allowed: false, error: 'Driver name is required' };

  const activeRecord = existingRecords.find((rec) => {
    const recDriver = String(rec.data?.name ?? rec.data?.driver_name ?? '').trim().toLowerCase();
    return recDriver === cleanName && isBlankValue(rec.data?.out_time);
  });

  if (activeRecord) {
    const inDate = activeRecord.data?.date_of_in_time || activeRecord.data?.date || activeRecord.recordDate || 'previous shift';
    const inTime = activeRecord.data?.in_time ? ` at ${activeRecord.data.in_time}` : '';
    return {
      allowed: false,
      error: `Driver "${driverName}" already has an active attendance session without punch-out (punched in${inTime} on ${inDate}). They must punch out before a new attendance can be recorded.`,
      activeRecord,
    };
  }

  return { allowed: true };
};

const validateDriverAttendanceUpdate = ({ recordId, driverName, outTime, existingRecords, activeVehicleTrips }) => {
  const cleanName = String(driverName ?? '').trim().toLowerCase();
  const isOutTimeBlank = isBlankValue(outTime);

  // If keeping or updating an attendance with blank out-time, check for any OTHER active attendance
  if (cleanName && isOutTimeBlank) {
    const activeOther = existingRecords.find((rec) => {
      if (rec.id === recordId) return false;
      const recDriver = String(rec.data?.name ?? rec.data?.driver_name ?? '').trim().toLowerCase();
      return recDriver === cleanName && isBlankValue(rec.data?.out_time);
    });

    if (activeOther) {
      return {
        allowed: false,
        error: `Driver "${driverName}" already has another active attendance session without punch-out.`,
      };
    }
  }



  // If entering out_time, check if driver is currently outside on an incomplete outgoing vehicle trip
  if (cleanName && !isOutTimeBlank && activeVehicleTrips) {
    const blockingTrip = activeVehicleTrips.find((rec) => {
      const tripDriver = String(rec.data?.driver_name ?? rec.data?.driver ?? '').trim().toLowerCase();
      if (tripDriver !== cleanName) return false;
      const hasOutTime = !isBlankValue(rec.data?.out_time);
      const hasInTime = !isBlankValue(rec.data?.in_time);
      const hasFinal = !isBlankValue(rec.data?.final_reading);
      return hasOutTime && (!hasInTime || !hasFinal);
    });

    if (blockingTrip) {
      const carName = blockingTrip.data?.car_name || blockingTrip.data?.vehicle_name || 'vehicle';
      return {
        allowed: false,
        error: `Cannot enter out-time: Driver "${driverName}" is currently outside the company with ${carName}. The outgoing vehicle entry is not fully filled (In-Time and Final Reading missing). Please complete that entry first.`,
        incompleteRecordId: blockingTrip.id,
        renderUrl: `/registers/outgoing-vehicles?highlightRecord=${blockingTrip.id}`,
        rowColor: 'purple',
      };
    }
  }

  return { allowed: true };
};

test('Blocks new attendance on same date if driver has not punched out', () => {
  const existingRecords = [
    {
      id: 'att-1',
      recordDate: '2026-11-20',
      data: {
        name: 'Ramesh Kumar',
        date: '2026-11-20',
        in_time: '08:30',
        out_time: '',
      },
    },
  ];

  const result = validateDriverAttendanceCreation({
    driverName: 'Ramesh Kumar',
    existingRecords,
  });

  assert.equal(result.allowed, false);
  assert.match(result.error, /already has an active attendance session without punch-out/);
});

test('Blocks new attendance on different date (e.g. 20 Nov) if driver is still punched in from 18 Nov', () => {
  const existingRecords = [
    {
      id: 'att-1',
      recordDate: '2026-11-18',
      data: {
        name: 'Ramesh Kumar',
        date: '2026-11-18',
        in_time: '09:00',
        out_time: '',
      },
    },
  ];

  const result = validateDriverAttendanceCreation({
    driverName: 'Ramesh Kumar',
    existingRecords,
  });

  assert.equal(result.allowed, false);
  assert.match(result.error, /2026-11-18/);
  assert.match(result.error, /09:00/);
});

test('Allows new attendance once the driver has clocked out (out_time recorded)', () => {
  const existingRecords = [
    {
      id: 'att-1',
      recordDate: '2026-11-18',
      data: {
        name: 'Ramesh Kumar',
        date: '2026-11-18',
        in_time: '09:00',
        out_time: '18:00', // Clocked out
      },
    },
  ];

  const result = validateDriverAttendanceCreation({
    driverName: 'Ramesh Kumar',
    existingRecords,
  });

  assert.equal(result.allowed, true);
});

test('Allows attendance creation for a different driver when another driver is active', () => {
  const existingRecords = [
    {
      id: 'att-1',
      recordDate: '2026-11-20',
      data: {
        name: 'Ramesh Kumar',
        date: '2026-11-20',
        in_time: '08:30',
        out_time: '',
      },
    },
  ];

  const result = validateDriverAttendanceCreation({
    driverName: 'Suresh Singh',
    existingRecords,
  });

  assert.equal(result.allowed, true);
});

test('Allows editing an existing active attendance to record punch-out time', () => {
  const existingRecords = [
    {
      id: 'att-1',
      recordDate: '2026-11-18',
      data: {
        name: 'Ramesh Kumar',
        date: '2026-11-18',
        in_time: '09:00',
        out_time: '',
      },
    },
  ];

  // User edits att-1 to enter out_time
  const result = validateDriverAttendanceUpdate({
    recordId: 'att-1',
    driverName: 'Ramesh Kumar',
    outTime: '17:45',
    existingRecords,
  });

  assert.equal(result.allowed, true);
});

test('Blocks out-time in driver attendance if driver is currently outside on an incomplete outgoing vehicle trip', () => {
  const existingRecords = [
    {
      id: 'att-1',
      recordDate: '2026-11-25',
      data: {
        name: 'Mohan Sharma',
        date: '2026-11-25',
        in_time: '08:00',
        out_time: '',
      },
    },
  ];

  const activeVehicleTrips = [
    {
      id: 'trip-99',
      registerSlug: 'outgoing-vehicles',
      recordDate: '2026-11-25',
      data: {
        driver_name: 'Mohan Sharma',
        car_name: 'Innova DL-10-AB-1234',
        out_time: '10:30',
        in_time: '', // Trip return not entered yet!
        initial_reading: '45000',
        final_reading: '', // Trip return reading not entered!
      },
    },
  ];

  const result = validateDriverAttendanceUpdate({
    recordId: 'att-1',
    driverName: 'Mohan Sharma',
    outTime: '18:00',
    existingRecords,
    activeVehicleTrips,
  });

  assert.equal(result.allowed, false);
  assert.match(result.error, /currently outside the company with Innova DL-10-AB-1234/);
  assert.match(result.error, /outgoing vehicle entry is not fully filled/);
  assert.equal(result.incompleteRecordId, 'trip-99');
  assert.equal(result.renderUrl, '/registers/outgoing-vehicles?highlightRecord=trip-99');
  assert.equal(result.rowColor, 'purple');
});

test('Allows out-time once outgoing vehicle in_time and final_reading are completed', () => {
  const existingRecords = [
    {
      id: 'att-1',
      recordDate: '2026-11-25',
      data: {
        name: 'Mohan Sharma',
        date: '2026-11-25',
        in_time: '08:00',
        out_time: '',
      },
    },
  ];

  // Return has been fully entered now
  const activeVehicleTrips = [
    {
      id: 'trip-99',
      registerSlug: 'outgoing-vehicles',
      recordDate: '2026-11-25',
      data: {
        driver_name: 'Mohan Sharma',
        car_name: 'Innova DL-10-AB-1234',
        out_time: '10:30',
        in_time: '17:15', // In-time recorded!
        initial_reading: '45000',
        final_reading: '45120', // Final reading recorded!
      },
    },
  ];

  const result = validateDriverAttendanceUpdate({
    recordId: 'att-1',
    driverName: 'Mohan Sharma',
    outTime: '18:00',
    existingRecords,
    activeVehicleTrips,
  });

  assert.equal(result.allowed, true);
});

test('Backdated closed attendance rows created on a later date never poison dispatch for On-Duty drivers', () => {
  const toInputDate = (value) => {
    if (!value) return '';
    const text = String(value).trim();
    const iso = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (iso) return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
    const dmy4 = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
    if (dmy4) return `${dmy4[3]}-${dmy4[2].padStart(2, '0')}-${dmy4[1].padStart(2, '0')}`;
    return '';
  };

  // Mirrors registers.tsx canonical date indexing for driver-attendance
  const indexAttendanceByDate = (recs) => {
    const activeMap = {};
    const loggedOutMap = {};
    for (const rec of recs) {
      const data = rec.data ?? {};
      const driverName = String(data.name ?? data.driver_name ?? '').trim();
      if (!driverName) continue;
      const canonicalDate =
        toInputDate(data.date_of_in_time) ||
        toInputDate(data.date) ||
        toInputDate(rec.recordDate) ||
        toInputDate(rec.createdAt);
      if (!canonicalDate) continue;
      const outTime = String(data.out_time ?? '').trim();
      const isLoggedOut = Boolean(outTime && outTime !== '—');
      if (isLoggedOut) {
        loggedOutMap[canonicalDate] ??= [];
        loggedOutMap[canonicalDate].push({ driverName, outTime });
      } else {
        activeMap[canonicalDate] ??= [];
        if (!activeMap[canonicalDate].includes(driverName)) {
          activeMap[canonicalDate].push(driverName);
        }
      }
    }
    return { activeMap, loggedOutMap };
  };

  // Exact scenario from user screenshots:
  // On 30-11-2026: VICKY, RAJ KUMAR, JASPAL, RAJESH are all On Duty (no out_time).
  // Backdated records for 29-11-2026 and 28-11-2026 were entered on 30-11-2026 (createdAt = 2026-11-30).
  const driverAttendanceRecords = [
    { id: 'a1', createdAt: '2026-11-30T08:55:00Z', recordDate: '2026-11-30', data: { date: '2026-11-30', date_of_in_time: '2026-11-30', name: 'VICKY', in_time: '08:55', out_time: '' } },
    { id: 'a2', createdAt: '2026-11-30T08:00:00Z', recordDate: '2026-11-30', data: { date: '2026-11-30', date_of_in_time: '2026-11-30', name: 'RAJ KUMAR', in_time: '08:00', out_time: '' } },
    { id: 'a3', createdAt: '2026-11-30T08:00:00Z', recordDate: '2026-11-30', data: { date: '2026-11-30', date_of_in_time: '2026-11-30', name: 'JASPAL', in_time: '08:00', out_time: '' } },
    { id: 'a4', createdAt: '2026-11-30T06:15:00Z', recordDate: '2026-11-30', data: { date: '2026-11-30', date_of_in_time: '2026-11-30', name: 'RAJESH', in_time: '06:15', out_time: '' } },
    // Backdated 29-11-2026 & 28-11-2026 records created on 2026-11-30!
    { id: 'b1', createdAt: '2026-11-30T10:00:00Z', recordDate: '2026-11-30T10:00:00Z', data: { date: '2026-11-29', date_of_in_time: '2026-11-29', name: 'RAJESH', in_time: '09:00', out_time: '19:06' } },
    { id: 'b2', createdAt: '2026-11-30T10:01:00Z', recordDate: '2026-11-30T10:01:00Z', data: { date: '2026-11-29', date_of_in_time: '2026-11-29', name: 'SUNIL', in_time: '08:00', out_time: '06:10' } },
    { id: 'c1', createdAt: '2026-11-30T10:02:00Z', recordDate: '2026-11-30T10:02:00Z', data: { date: '2026-11-28', date_of_in_time: '2026-11-28', name: 'RAJ KUMAR', in_time: '10:30', out_time: '08:30' } },
    { id: 'c2', createdAt: '2026-11-30T10:03:00Z', recordDate: '2026-11-30T10:03:00Z', data: { date: '2026-11-28', date_of_in_time: '2026-11-28', name: 'VICKY', in_time: '10:00', out_time: '07:50' } },
    { id: 'c3', createdAt: '2026-11-30T10:04:00Z', recordDate: '2026-11-30T10:04:00Z', data: { date: '2026-11-28', date_of_in_time: '2026-11-28', name: 'JASPAL', in_time: '07:00', out_time: '03:35' } },
    // Cross-month symmetric date test (Jan 12 vs Dec 01)
    { id: 'd1', createdAt: '2026-01-12T18:00:00Z', recordDate: '2026-01-12', data: { date: '2026-01-12', date_of_in_time: '2026-01-12', name: 'RAJESH', in_time: '08:00', out_time: '18:00' } },
  ];

  const { activeMap, loggedOutMap } = indexAttendanceByDate(driverAttendanceRecords);

  // On 2026-11-30: all 4 On-Duty drivers are active and 0 drivers are logged out!
  assert.deepEqual(activeMap['2026-11-30'], ['VICKY', 'RAJ KUMAR', 'JASPAL', 'RAJESH']);
  assert.equal(loggedOutMap['2026-11-30'], undefined, 'Closed shifts from 28-11 and 29-11 must NEVER appear under 30-11');

  // On 2026-11-29: only RAJESH and SUNIL are logged out
  assert.equal(loggedOutMap['2026-11-29']?.length, 2);

  // Symmetric date 2026-01-12 must NEVER leak into 2026-12-01
  assert.equal(loggedOutMap['2026-12-01'], undefined, '12 Jan shift must never collide with 01 Dec');
});
