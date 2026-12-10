import { Router, type IRouter, type Request, type Response } from "express";
import { desc, inArray } from "drizzle-orm";
import { db, registerRecordsTable } from "@workspace/db";
import { requireAuth } from "../middlewares/authMiddleware";
import { parseTimeMinutes, formatDuration } from "../lib/time-utils";

const router: IRouter = Router();
router.use("/reports/labour-training", requireAuth);

const MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

const normalizeToIsoDate = (dateVal: unknown): string => {
  if (!dateVal) return "";
  const str = String(dateVal).trim();
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, "0")}-${isoMatch[3].padStart(2, "0")}`;
  }
  const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmyMatch) {
    return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, "0")}-${dmyMatch[1].padStart(2, "0")}`;
  }
  return str.slice(0, 10);
};

const getMonthInfo = (dateStr: string): { key: string; label: string } => {
  const iso = normalizeToIsoDate(dateStr);
  const match = iso.match(/^(\d{4})-(\d{2})/);
  if (!match) return { key: "Unknown", label: "Unknown" };
  const year = match[1];
  const monthIdx = parseInt(match[2], 10) - 1;
  const monthName = MONTH_NAMES[monthIdx] || match[2];
  return { key: `${year}-${match[2]}`, label: `${monthName} ${year}` };
};

const formatClock = (minutes: number): string => {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
};

const formatDays = (days: number): string =>
  Number.isInteger(days) ? `${days} Days` : `${days.toFixed(1)} Days`;

const computeTrainingMinutes = (data: Record<string, unknown>): number | undefined => {
  const morningIn = parseTimeMinutes(data.morning_in);
  const morningOut = parseTimeMinutes(data.morning_out);
  const eveningIn = parseTimeMinutes(data.evening_in);
  const eveningOut = parseTimeMinutes(data.evening_out);
  const diff = (from: number, to: number) => (to - from + 1440) % 1440;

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
  ].filter((v): v is number => v !== undefined);

  return durations.length ? durations.reduce((sum, d) => sum + d, 0) : undefined;
};

const computeOvertimeMinutes = (minutes: number): number => {
  const raw = minutes < 300
    ? Math.max(minutes, 0)
    : minutes < 480
      ? minutes - 300
      : Math.max(minutes - 480, 0);
  return Math.floor(Math.max(raw, 0) / 30) * 30;
};

const computeDayValue = (minutes: number | undefined): number => {
  if (minutes === undefined || minutes < 300) return 0;
  if (minutes < 480) return 0.5;
  return 1.0;
};

export type PreAnalysisStatus = "full" | "half" | "short" | "incomplete";

export type LabourTrainingRecordItem = {
  id: string;
  registerSlug: "daily-attendance" | "chowk-labour";
  registerLabel: "Training Register" | "Chowk Labour";
  date: string;
  monthKey: string;
  monthLabel: string;
  name: string;
  workLocation: string;
  supervisor: string;
  shift: string;
  morningIn: string;
  morningOut: string;
  eveningIn: string;
  eveningOut: string;
  totalMinutes: number;
  totalTimeFormatted: string;
  totalClockFormatted: string;
  totalDays: number;
  overtimeMinutes: number;
  overtimeFormatted: string;
  overtimeClockFormatted: string;
  hasGatePass: string;
  gatePassOutTime: string;
  gatePassInTime: string;
  preAnalysisStatus: PreAnalysisStatus;
  preAnalysisLabel: string;
  anomalyReasons: string[];
  hasAnomaly: boolean;
  createdAt: string;
};

export type LabourTrainingPersonSummary = {
  name: string;
  registers: Array<"Training Register" | "Chowk Labour">;
  workLocation: string;
  supervisor: string;
  totalDays: number;
  totalDaysFormatted: string;
  fullDays: number;
  halfDays: number;
  shortDays: number;
  incompleteEntries: number;
  totalEntries: number;
  totalMinutes: number;
  totalTimeFormatted: string;
  totalClockFormatted: string;
  totalOvertimeMinutes: number;
  totalOvertimeFormatted: string;
  avgMinutesPerValidShift: number;
  avgTimeFormatted: string;
  gatePassCount: number;
  firstDate: string;
  lastDate: string;
  activeMonths: string[];
  completionRatePct: number;
};

export type LabourTrainingMonthlySummary = {
  monthKey: string;
  monthLabel: string;
  uniquePersons: number;
  totalRecords: number;
  trainingRecords: number;
  chowkRecords: number;
  totalDays: number;
  totalDaysFormatted: string;
  fullDaysCount: number;
  halfDaysCount: number;
  shortDaysCount: number;
  incompleteCount: number;
  totalMinutes: number;
  totalTimeFormatted: string;
  totalOvertimeMinutes: number;
  totalOvertimeFormatted: string;
};

export type LabourTrainingAreaSummary = {
  workLocation: string;
  supervisor: string;
  workerCount: number;
  totalEntries: number;
  totalDays: number;
  totalDaysFormatted: string;
  totalMinutes: number;
  totalTimeFormatted: string;
  totalOvertimeMinutes: number;
  totalOvertimeFormatted: string;
  incompleteCount: number;
};

export type LabourTrainingReportFilters = {
  register?: string;
  month?: string;
  from?: string;
  to?: string;
  person?: string;
  area?: string;
  supervisor?: string;
  status?: string;
  search?: string;
};

export type LabourTrainingReportResponse = {
  overall: {
    totalRecords: number;
    uniquePersons: number;
    totalDays: number;
    totalDaysFormatted: string;
    fullDaysCount: number;
    halfDaysCount: number;
    shortDaysCount: number;
    incompleteCount: number;
    totalMinutes: number;
    totalTimeFormatted: string;
    totalClockFormatted: string;
    totalOvertimeMinutes: number;
    totalOvertimeFormatted: string;
    trainingEntries: number;
    chowkEntries: number;
    gatePassCount: number;
    attendanceQualityPct: number;
  };
  personSummaries: LabourTrainingPersonSummary[];
  monthlySummaries: LabourTrainingMonthlySummary[];
  areaSummaries: LabourTrainingAreaSummary[];
  preAnalysis: {
    anomalyRecords: LabourTrainingRecordItem[];
    topWorkersByDays: LabourTrainingPersonSummary[];
    topOvertimeWorkers: LabourTrainingPersonSummary[];
    workersWithIncomplete: LabourTrainingPersonSummary[];
  };
  records: LabourTrainingRecordItem[];
  availableMonths: Array<{ key: string; label: string }>;
  availablePersons: string[];
  availableAreas: string[];
  availableSupervisors: string[];
};

type RawRegisterRow = {
  id: string;
  registerSlug: string;
  recordDate: string | null;
  createdAt: Date | string;
  data: Record<string, unknown>;
};

/**
 * Computes the complete Chowk Labour & Training Register report with pre-analysis insights.
 * Shared helper for both the Express route and unit/integration tests.
 */
export const buildLabourTrainingReport = (
  rawRows: RawRegisterRow[],
  filters: LabourTrainingReportFilters = {},
): LabourTrainingReportResponse => {
  const labourMasterMap = new Map<string, { workLocation: string; supervisor: string }>();
  for (const row of rawRows) {
    if (row.registerSlug !== "labour-master") continue;
    const data = row.data ?? {};
    const name = String(data.name ?? "").trim().toLowerCase();
    if (!name || labourMasterMap.has(name)) continue;
    labourMasterMap.set(name, {
      workLocation: String(data.work_location ?? "").trim(),
      supervisor: String(data.supervisor ?? "").trim(),
    });
  }

  const allRecords: LabourTrainingRecordItem[] = [];
  const monthsMap = new Map<string, string>();
  const personsSet = new Set<string>();
  const areasSet = new Set<string>();
  const supervisorsSet = new Set<string>();

  for (const row of rawRows) {
    if (row.registerSlug !== "daily-attendance" && row.registerSlug !== "chowk-labour") continue;

    const data = row.data ?? {};
    const createdIso = row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt ?? "");
    const rawDate =
      (typeof data.date === "string" && data.date.trim() ? data.date : undefined) ??
      row.recordDate ??
      createdIso.slice(0, 10);
    const date = normalizeToIsoDate(rawDate);
    if (!date) continue;

    const { key: monthKey, label: monthLabel } = getMonthInfo(date);
    if (monthKey !== "Unknown") monthsMap.set(monthKey, monthLabel);

    const isTraining = row.registerSlug === "daily-attendance";
    const name = String(isTraining ? (data.labour_name ?? data.name ?? "") : (data.name ?? data.labour_name ?? "")).trim();
    if (!name) continue;
    personsSet.add(name);

    const masterMeta = labourMasterMap.get(name.toLowerCase());
    const workLocation = String(data.work_location ?? "").trim() || (isTraining ? masterMeta?.workLocation ?? "" : "") || "Unassigned";
    const supervisor = String(data.supervisor ?? "").trim() || (isTraining ? masterMeta?.supervisor ?? "" : "") || "Unassigned";
    if (workLocation !== "Unassigned") areasSet.add(workLocation);
    if (supervisor !== "Unassigned") supervisorsSet.add(supervisor);

    const shift = String(data.shift ?? "").trim() || "—";
    const morningIn = String(data.morning_in ?? "").trim();
    const morningOut = String(data.morning_out ?? "").trim();
    const eveningIn = String(data.evening_in ?? "").trim();
    const eveningOut = String(data.evening_out ?? "").trim();
    const hasGatePass = String(data.has_gate_pass ?? "No").trim() || "No";
    const gatePassOutTime = String(data.gate_pass_out_time ?? "").trim();
    const gatePassInTime = String(data.gate_pass_in_time ?? "").trim();

    const computedMinutes = computeTrainingMinutes(data);
    const totalMinutes = computedMinutes ?? 0;
    const totalDays = computeDayValue(computedMinutes);
    const overtimeMinutes = computedMinutes !== undefined ? computeOvertimeMinutes(computedMinutes) : 0;

    const anomalyReasons: string[] = [];
    let preAnalysisStatus: PreAnalysisStatus = "incomplete";
    let preAnalysisLabel = "Incomplete / Missing Punch";

    if (computedMinutes === undefined) {
      if (!morningIn && !morningOut && !eveningIn && !eveningOut) {
        anomalyReasons.push("No punch times entered");
      } else {
        if (morningIn && !morningOut && !eveningOut) anomalyReasons.push("Missing Morning Out time");
        if (eveningIn && !eveningOut && !morningOut) anomalyReasons.push("Missing Evening Out time");
        if ((morningOut || eveningOut) && !morningIn && !eveningIn) anomalyReasons.push("Missing Punch In time");
      }
      if (anomalyReasons.length === 0) anomalyReasons.push("Incomplete punch pair");
    } else if (computedMinutes < 300) {
      preAnalysisStatus = "short";
      preAnalysisLabel = "Short Shift (< 5h · 0 Days)";
      anomalyReasons.push(`Under 5h threshold (${formatDuration(computedMinutes)})`);
    } else if (computedMinutes < 480) {
      preAnalysisStatus = "half";
      preAnalysisLabel = "Half Day (0.5)";
    } else {
      preAnalysisStatus = "full";
      preAnalysisLabel = "Full Day (1.0)";
      if (computedMinutes >= 720) {
        anomalyReasons.push(`Extended shift 12h+ (${formatDuration(computedMinutes)})`);
      }
    }

    if (isTraining && hasGatePass.toLowerCase() === "yes" && (!gatePassOutTime || !gatePassInTime)) {
      anomalyReasons.push("Gate Pass selected without complete out/in times");
    }

    allRecords.push({
      id: row.id,
      registerSlug: row.registerSlug,
      registerLabel: isTraining ? "Training Register" : "Chowk Labour",
      date,
      monthKey,
      monthLabel,
      name,
      workLocation,
      supervisor,
      shift,
      morningIn,
      morningOut,
      eveningIn,
      eveningOut,
      totalMinutes,
      totalTimeFormatted: computedMinutes !== undefined ? formatDuration(totalMinutes) : "—",
      totalClockFormatted: computedMinutes !== undefined ? formatClock(totalMinutes) : "—",
      totalDays,
      overtimeMinutes,
      overtimeFormatted: computedMinutes !== undefined ? formatDuration(overtimeMinutes) : "—",
      overtimeClockFormatted: computedMinutes !== undefined ? formatClock(overtimeMinutes) : "—",
      hasGatePass,
      gatePassOutTime,
      gatePassInTime,
      preAnalysisStatus,
      preAnalysisLabel,
      anomalyReasons,
      hasAnomaly: anomalyReasons.length > 0,
      createdAt: createdIso,
    });
  }

  const filterRegister = filters.register?.trim();
  const filterMonth = filters.month?.trim();
  const filterFrom = normalizeToIsoDate(filters.from);
  const filterTo = normalizeToIsoDate(filters.to);
  const filterPerson = filters.person?.trim();
  const filterArea = filters.area?.trim();
  const filterSupervisor = filters.supervisor?.trim();
  const filterStatus = filters.status?.trim();
  const filterSearch = filters.search?.trim().toLowerCase();

  const records = allRecords
    .filter((rec) => {
      if (filterRegister && filterRegister !== "all" && rec.registerSlug !== filterRegister) return false;
      if (filterMonth && filterMonth !== "all" && rec.monthKey !== filterMonth) return false;
      if (filterFrom && rec.date < filterFrom) return false;
      if (filterTo && rec.date > filterTo) return false;
      if (filterPerson && filterPerson !== "all" && rec.name.toLowerCase() !== filterPerson.toLowerCase()) return false;
      if (filterArea && filterArea !== "all" && rec.workLocation.toLowerCase() !== filterArea.toLowerCase()) return false;
      if (filterSupervisor && filterSupervisor !== "all" && rec.supervisor.toLowerCase() !== filterSupervisor.toLowerCase()) return false;
      if (filterStatus && filterStatus !== "all") {
        if (filterStatus === "anomalies") {
          if (!rec.hasAnomaly) return false;
        } else if (rec.preAnalysisStatus !== filterStatus) {
          return false;
        }
      }
      if (filterSearch) {
        const hay = `${rec.name} ${rec.workLocation} ${rec.supervisor} ${rec.shift} ${rec.registerLabel} ${rec.preAnalysisLabel}`.toLowerCase();
        if (!hay.includes(filterSearch)) return false;
      }
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) || a.name.localeCompare(b.name));

  // Person-wise totals aggregation
  const personMap = new Map<string, {
    name: string;
    registers: Set<"Training Register" | "Chowk Labour">;
    workLocation: string;
    supervisor: string;
    totalDays: number;
    fullDays: number;
    halfDays: number;
    shortDays: number;
    incompleteEntries: number;
    totalEntries: number;
    validShifts: number;
    totalMinutes: number;
    totalOvertimeMinutes: number;
    gatePassCount: number;
    dates: string[];
    months: Set<string>;
  }>();

  // Month-wise aggregation
  const monthGroupMap = new Map<string, {
    monthKey: string;
    monthLabel: string;
    persons: Set<string>;
    totalRecords: number;
    trainingRecords: number;
    chowkRecords: number;
    totalDays: number;
    fullDaysCount: number;
    halfDaysCount: number;
    shortDaysCount: number;
    incompleteCount: number;
    totalMinutes: number;
    totalOvertimeMinutes: number;
  }>();

  // Area & Supervisor aggregation
  const areaGroupMap = new Map<string, {
    workLocation: string;
    supervisor: string;
    workers: Set<string>;
    totalEntries: number;
    totalDays: number;
    totalMinutes: number;
    totalOvertimeMinutes: number;
    incompleteCount: number;
  }>();

  let overallFull = 0;
  let overallHalf = 0;
  let overallShort = 0;
  let overallIncomplete = 0;
  let overallDays = 0;
  let overallMinutes = 0;
  let overallOvertime = 0;
  let overallTraining = 0;
  let overallChowk = 0;
  let overallGatePass = 0;

  for (const rec of records) {
    overallDays += rec.totalDays;
    overallMinutes += rec.totalMinutes;
    overallOvertime += rec.overtimeMinutes;
    if (rec.registerSlug === "daily-attendance") overallTraining += 1;
    else overallChowk += 1;
    if (rec.hasGatePass.toLowerCase() === "yes") overallGatePass += 1;

    if (rec.preAnalysisStatus === "full") overallFull += 1;
    else if (rec.preAnalysisStatus === "half") overallHalf += 1;
    else if (rec.preAnalysisStatus === "short") overallShort += 1;
    else overallIncomplete += 1;

    // Person map
    const pKey = rec.name.toLowerCase();
    let p = personMap.get(pKey);
    if (!p) {
      p = {
        name: rec.name,
        registers: new Set(),
        workLocation: rec.workLocation,
        supervisor: rec.supervisor,
        totalDays: 0,
        fullDays: 0,
        halfDays: 0,
        shortDays: 0,
        incompleteEntries: 0,
        totalEntries: 0,
        validShifts: 0,
        totalMinutes: 0,
        totalOvertimeMinutes: 0,
        gatePassCount: 0,
        dates: [],
        months: new Set(),
      };
      personMap.set(pKey, p);
    }
    p.registers.add(rec.registerLabel);
    if (p.workLocation === "Unassigned" && rec.workLocation !== "Unassigned") p.workLocation = rec.workLocation;
    if (p.supervisor === "Unassigned" && rec.supervisor !== "Unassigned") p.supervisor = rec.supervisor;
    p.totalEntries += 1;
    p.totalDays += rec.totalDays;
    p.totalMinutes += rec.totalMinutes;
    p.totalOvertimeMinutes += rec.overtimeMinutes;
    if (rec.hasGatePass.toLowerCase() === "yes") p.gatePassCount += 1;
    if (rec.preAnalysisStatus === "full") {
      p.fullDays += 1;
      p.validShifts += 1;
    } else if (rec.preAnalysisStatus === "half") {
      p.halfDays += 1;
      p.validShifts += 1;
    } else if (rec.preAnalysisStatus === "short") {
      p.shortDays += 1;
      p.validShifts += 1;
    } else {
      p.incompleteEntries += 1;
    }
    p.dates.push(rec.date);
    if (rec.monthLabel !== "Unknown") p.months.add(rec.monthLabel);

    // Month map
    let m = monthGroupMap.get(rec.monthKey);
    if (!m) {
      m = {
        monthKey: rec.monthKey,
        monthLabel: rec.monthLabel,
        persons: new Set(),
        totalRecords: 0,
        trainingRecords: 0,
        chowkRecords: 0,
        totalDays: 0,
        fullDaysCount: 0,
        halfDaysCount: 0,
        shortDaysCount: 0,
        incompleteCount: 0,
        totalMinutes: 0,
        totalOvertimeMinutes: 0,
      };
      monthGroupMap.set(rec.monthKey, m);
    }
    m.totalRecords += 1;
    if (rec.registerSlug === "daily-attendance") m.trainingRecords += 1;
    else m.chowkRecords += 1;
    m.persons.add(rec.name.toLowerCase());
    m.totalDays += rec.totalDays;
    m.totalMinutes += rec.totalMinutes;
    m.totalOvertimeMinutes += rec.overtimeMinutes;
    if (rec.preAnalysisStatus === "full") m.fullDaysCount += 1;
    else if (rec.preAnalysisStatus === "half") m.halfDaysCount += 1;
    else if (rec.preAnalysisStatus === "short") m.shortDaysCount += 1;
    else m.incompleteCount += 1;

    // Area & Supervisor map
    const aKey = `${rec.workLocation.toLowerCase()}|${rec.supervisor.toLowerCase()}`;
    let a = areaGroupMap.get(aKey);
    if (!a) {
      a = {
        workLocation: rec.workLocation,
        supervisor: rec.supervisor,
        workers: new Set(),
        totalEntries: 0,
        totalDays: 0,
        totalMinutes: 0,
        totalOvertimeMinutes: 0,
        incompleteCount: 0,
      };
      areaGroupMap.set(aKey, a);
    }
    a.workers.add(rec.name.toLowerCase());
    a.totalEntries += 1;
    a.totalDays += rec.totalDays;
    a.totalMinutes += rec.totalMinutes;
    a.totalOvertimeMinutes += rec.overtimeMinutes;
    if (rec.preAnalysisStatus === "incomplete") a.incompleteCount += 1;
  }

  const personSummaries: LabourTrainingPersonSummary[] = Array.from(personMap.values())
    .map((p) => {
      const sortedDates = [...p.dates].sort();
      const roundedDays = Math.round(p.totalDays * 10) / 10;
      const avgMinutes = p.validShifts > 0 ? Math.round(p.totalMinutes / p.validShifts) : 0;
      const completionRatePct = p.totalEntries > 0
        ? Math.round(((p.totalEntries - p.incompleteEntries) / p.totalEntries) * 100)
        : 100;
      return {
        name: p.name,
        registers: Array.from(p.registers).sort(),
        workLocation: p.workLocation,
        supervisor: p.supervisor,
        totalDays: roundedDays,
        totalDaysFormatted: formatDays(roundedDays),
        fullDays: p.fullDays,
        halfDays: p.halfDays,
        shortDays: p.shortDays,
        incompleteEntries: p.incompleteEntries,
        totalEntries: p.totalEntries,
        totalMinutes: p.totalMinutes,
        totalTimeFormatted: formatDuration(p.totalMinutes),
        totalClockFormatted: formatClock(p.totalMinutes),
        totalOvertimeMinutes: p.totalOvertimeMinutes,
        totalOvertimeFormatted: formatDuration(p.totalOvertimeMinutes),
        avgMinutesPerValidShift: avgMinutes,
        avgTimeFormatted: formatDuration(avgMinutes),
        gatePassCount: p.gatePassCount,
        firstDate: sortedDates[0] || "",
        lastDate: sortedDates[sortedDates.length - 1] || "",
        activeMonths: Array.from(p.months),
        completionRatePct,
      };
    })
    .sort((a, b) => b.totalDays - a.totalDays || b.totalMinutes - a.totalMinutes || a.name.localeCompare(b.name));

  const monthlySummaries: LabourTrainingMonthlySummary[] = Array.from(monthGroupMap.values())
    .sort((a, b) => b.monthKey.localeCompare(a.monthKey))
    .map((m) => {
      const roundedDays = Math.round(m.totalDays * 10) / 10;
      return {
        monthKey: m.monthKey,
        monthLabel: m.monthLabel,
        uniquePersons: m.persons.size,
        totalRecords: m.totalRecords,
        trainingRecords: m.trainingRecords,
        chowkRecords: m.chowkRecords,
        totalDays: roundedDays,
        totalDaysFormatted: formatDays(roundedDays),
        fullDaysCount: m.fullDaysCount,
        halfDaysCount: m.halfDaysCount,
        shortDaysCount: m.shortDaysCount,
        incompleteCount: m.incompleteCount,
        totalMinutes: m.totalMinutes,
        totalTimeFormatted: formatDuration(m.totalMinutes),
        totalOvertimeMinutes: m.totalOvertimeMinutes,
        totalOvertimeFormatted: formatDuration(m.totalOvertimeMinutes),
      };
    });

  const areaSummaries: LabourTrainingAreaSummary[] = Array.from(areaGroupMap.values())
    .map((a) => {
      const roundedDays = Math.round(a.totalDays * 10) / 10;
      return {
        workLocation: a.workLocation,
        supervisor: a.supervisor,
        workerCount: a.workers.size,
        totalEntries: a.totalEntries,
        totalDays: roundedDays,
        totalDaysFormatted: formatDays(roundedDays),
        totalMinutes: a.totalMinutes,
        totalTimeFormatted: formatDuration(a.totalMinutes),
        totalOvertimeMinutes: a.totalOvertimeMinutes,
        totalOvertimeFormatted: formatDuration(a.totalOvertimeMinutes),
        incompleteCount: a.incompleteCount,
      };
    })
    .sort((a, b) => b.totalDays - a.totalDays || b.totalMinutes - a.totalMinutes || a.workLocation.localeCompare(b.workLocation));

  const anomalyRecords = records.filter((rec) => rec.hasAnomaly);
  const topWorkersByDays = personSummaries.slice(0, 5);
  const topOvertimeWorkers = [...personSummaries]
    .filter((p) => p.totalOvertimeMinutes > 0)
    .sort((a, b) => b.totalOvertimeMinutes - a.totalOvertimeMinutes || b.totalDays - a.totalDays)
    .slice(0, 5);
  const workersWithIncomplete = personSummaries
    .filter((p) => p.incompleteEntries > 0 || p.shortDays > 0)
    .sort((a, b) => (b.incompleteEntries + b.shortDays) - (a.incompleteEntries + a.shortDays));

  const roundedOverallDays = Math.round(overallDays * 10) / 10;
  const attendanceQualityPct = records.length > 0
    ? Math.round(((records.length - overallIncomplete) / records.length) * 100)
    : 100;

  return {
    overall: {
      totalRecords: records.length,
      uniquePersons: personSummaries.length,
      totalDays: roundedOverallDays,
      totalDaysFormatted: formatDays(roundedOverallDays),
      fullDaysCount: overallFull,
      halfDaysCount: overallHalf,
      shortDaysCount: overallShort,
      incompleteCount: overallIncomplete,
      totalMinutes: overallMinutes,
      totalTimeFormatted: formatDuration(overallMinutes),
      totalClockFormatted: formatClock(overallMinutes),
      totalOvertimeMinutes: overallOvertime,
      totalOvertimeFormatted: formatDuration(overallOvertime),
      trainingEntries: overallTraining,
      chowkEntries: overallChowk,
      gatePassCount: overallGatePass,
      attendanceQualityPct,
    },
    personSummaries,
    monthlySummaries,
    areaSummaries,
    preAnalysis: {
      anomalyRecords,
      topWorkersByDays,
      topOvertimeWorkers,
      workersWithIncomplete,
    },
    records,
    availableMonths: Array.from(monthsMap.entries())
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => b.key.localeCompare(a.key)),
    availablePersons: Array.from(personsSet).sort((a, b) => a.localeCompare(b)),
    availableAreas: Array.from(areasSet).sort((a, b) => a.localeCompare(b)),
    availableSupervisors: Array.from(supervisorsSet).sort((a, b) => a.localeCompare(b)),
  };
};

router.get("/reports/labour-training", async (req: Request, res: Response) => {
  if (!["super_admin", "admin", "manager", "hr", "security"].includes(req.user?.role ?? "")) {
    return res.status(403).json({ error: "Only HR, managers, admins, and security can view Chowk Labour & Training reports" });
  }

  const rows = await db
    .select()
    .from(registerRecordsTable)
    .where(inArray(registerRecordsTable.registerSlug, ["daily-attendance", "chowk-labour", "labour-master"]))
    .orderBy(desc(registerRecordsTable.recordDate), desc(registerRecordsTable.createdAt));

  const filters: LabourTrainingReportFilters = {
    register: typeof req.query.register === "string" ? req.query.register : undefined,
    month: typeof req.query.month === "string" ? req.query.month : undefined,
    from: typeof req.query.from === "string" ? req.query.from : undefined,
    to: typeof req.query.to === "string" ? req.query.to : undefined,
    person: typeof req.query.person === "string" ? req.query.person : undefined,
    area: typeof req.query.area === "string" ? req.query.area : undefined,
    supervisor: typeof req.query.supervisor === "string" ? req.query.supervisor : undefined,
    status: typeof req.query.status === "string" ? req.query.status : undefined,
    search: typeof req.query.search === "string" ? req.query.search : undefined,
  };

  return res.json(
    buildLabourTrainingReport(
      rows.map((r) => ({
        id: r.id,
        registerSlug: r.registerSlug,
        recordDate: r.recordDate,
        createdAt: r.createdAt,
        data: (r.data ?? {}) as Record<string, unknown>,
      })),
      filters,
    ),
  );
});

export default router;

