export type PreAnalysisStatus = 'full' | 'half' | 'short' | 'incomplete';

export type LabourTrainingRecordItem = {
  id: string;
  registerSlug: 'daily-attendance' | 'chowk-labour';
  registerLabel: 'Training Register' | 'Chowk Labour';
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
  registers: Array<'Training Register' | 'Chowk Labour'>;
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

export async function fetchLabourTrainingReport(params: {
  register?: string;
  month?: string;
  from?: string;
  to?: string;
  person?: string;
  area?: string;
  supervisor?: string;
  status?: string;
  search?: string;
} = {}): Promise<LabourTrainingReportResponse> {
  const searchParams = new URLSearchParams();
  if (params.register && params.register !== 'all') searchParams.set('register', params.register);
  if (params.month && params.month !== 'all') searchParams.set('month', params.month);
  if (params.from) searchParams.set('from', params.from);
  if (params.to) searchParams.set('to', params.to);
  if (params.person && params.person !== 'all') searchParams.set('person', params.person);
  if (params.area && params.area !== 'all') searchParams.set('area', params.area);
  if (params.supervisor && params.supervisor !== 'all') searchParams.set('supervisor', params.supervisor);
  if (params.status && params.status !== 'all') searchParams.set('status', params.status);
  if (params.search) searchParams.set('search', params.search);

  const res = await fetch(`/api/reports/labour-training?${searchParams.toString()}`, {
    credentials: 'include',
  });
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || `Failed to fetch Chowk Labour & Training report: ${res.statusText}`);
  }
  return res.json();
}

