import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  Briefcase,
  Calendar,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Filter,
  MapPin,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Users,
  XCircle,
} from 'lucide-react';
import { Link } from 'wouter';
import {
  fetchLabourTrainingReport,
  type LabourTrainingRecordItem,
  type LabourTrainingReportResponse,
} from '@/lib/labour-training-report';
import { downloadCsv, formatDate, indiaDateKey } from '@/lib/date-utils';

const inputClass =
  'w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15';

type SubReportTab = 'summary' | 'monthly' | 'pre-analysis' | 'areas' | 'records';

export function LabourTrainingReportModule() {
  const [data, setData] = useState<LabourTrainingReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [selectedRegister, setSelectedRegister] = useState<'all' | 'chowk-labour' | 'daily-attendance'>('all');
  const [selectedMonth, setSelectedMonth] = useState('all');
  const [selectedPerson, setSelectedPerson] = useState('all');
  const [selectedArea, setSelectedArea] = useState('all');
  const [selectedSupervisor, setSelectedSupervisor] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<SubReportTab>('summary');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchLabourTrainingReport({
        register: selectedRegister,
        month: selectedMonth,
        from: dateFrom || undefined,
        to: dateTo || undefined,
        person: selectedPerson,
        area: selectedArea,
        supervisor: selectedSupervisor,
        status: selectedStatus,
        search: searchQuery,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Chowk Labour & Training report');
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [
    selectedRegister,
    selectedMonth,
    selectedPerson,
    selectedArea,
    selectedSupervisor,
    selectedStatus,
    dateFrom,
    dateTo,
  ]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void loadData();
  };

  const handleResetFilters = () => {
    setSelectedRegister('all');
    setSelectedMonth('all');
    setSelectedPerson('all');
    setSelectedArea('all');
    setSelectedSupervisor('all');
    setSelectedStatus('all');
    setDateFrom('');
    setDateTo('');
    setSearchQuery('');
  };

  const applyDatePreset = (preset: 'today' | 'last7' | 'thisMonth' | 'lastMonth') => {
    const todayStr = indiaDateKey(new Date());
    const [y, m] = todayStr.split('-').map(Number);
    setSelectedMonth('all');
    if (preset === 'today') {
      setDateFrom(todayStr);
      setDateTo(todayStr);
    } else if (preset === 'last7') {
      const d = new Date(`${todayStr}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() - 6);
      setDateFrom(d.toISOString().slice(0, 10));
      setDateTo(todayStr);
    } else if (preset === 'thisMonth') {
      setDateFrom(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`);
      setDateTo(todayStr);
    } else {
      const prevMonthDate = new Date(Date.UTC(y, m - 2, 1));
      const py = prevMonthDate.getUTCFullYear();
      const pm = prevMonthDate.getUTCMonth() + 1;
      const lastDay = new Date(Date.UTC(py, pm, 0)).getUTCDate();
      setDateFrom(`${String(py).padStart(4, '0')}-${String(pm).padStart(2, '0')}-01`);
      setDateTo(`${String(py).padStart(4, '0')}-${String(pm).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`);
    }
  };

  const handleDrillDownPerson = (personName: string) => {
    setSelectedPerson(personName);
    setActiveTab('records');
  };

  const handleDrillDownMonth = (monthKey: string) => {
    setDateFrom('');
    setDateTo('');
    setSelectedMonth(monthKey);
    setActiveTab('summary');
  };

  // CSV Exports
  const exportPersonSummaryCsv = () => {
    if (!data?.personSummaries.length) return;
    const headers = [
      'Person Name',
      'Registers',
      'Working Area',
      'Supervisor',
      'Total Days Worked',
      'Full Days (1.0)',
      'Half Days (0.5)',
      'Short Shifts (<5h · 0 Days)',
      'Incomplete Entries',
      'Total Entries',
      'Total Time (Readable)',
      'Total Time (HH:mm)',
      'Total Overtime (SPL)',
      'Avg Time Per Shift',
      'Completion %',
      'Gate Passes',
      'First Date',
      'Last Date',
      'Active Months',
    ];
    const rows = data.personSummaries.map((p) => [
      p.name,
      p.registers.join(' & '),
      p.workLocation,
      p.supervisor,
      String(p.totalDays),
      String(p.fullDays),
      String(p.halfDays),
      String(p.shortDays),
      String(p.incompleteEntries),
      String(p.totalEntries),
      p.totalTimeFormatted,
      p.totalClockFormatted,
      p.totalOvertimeFormatted,
      p.avgTimeFormatted,
      `${p.completionRatePct}%`,
      String(p.gatePassCount),
      p.firstDate,
      p.lastDate,
      p.activeMonths.join('; '),
    ]);
    downloadCsv(`Labour_Training_Person_Work_Done_${indiaDateKey(new Date())}.csv`, [headers, ...rows]);
  };

  const exportMonthlyCsv = () => {
    if (!data?.monthlySummaries.length) return;
    const headers = [
      'Month',
      'Active Workers',
      'Total Entries',
      'Training Register Entries',
      'Chowk Labour Entries',
      'Total Days Worked',
      'Full Days (1.0)',
      'Half Days (0.5)',
      'Short Shifts (<5h)',
      'Incomplete Entries',
      'Total Work Time',
      'Total Overtime (SPL)',
    ];
    const rows = data.monthlySummaries.map((m) => [
      m.monthLabel,
      String(m.uniquePersons),
      String(m.totalRecords),
      String(m.trainingRecords),
      String(m.chowkRecords),
      String(m.totalDays),
      String(m.fullDaysCount),
      String(m.halfDaysCount),
      String(m.shortDaysCount),
      String(m.incompleteCount),
      m.totalTimeFormatted,
      m.totalOvertimeFormatted,
    ]);
    downloadCsv(`Labour_Training_Monthly_Summary_${indiaDateKey(new Date())}.csv`, [headers, ...rows]);
  };

  const exportRecordsCsv = (onlyAnomalies = false) => {
    const source = onlyAnomalies ? data?.preAnalysis.anomalyRecords : data?.records;
    if (!source?.length) return;
    const headers = [
      'Date',
      'Month',
      'Register',
      'Person Name',
      'Working Area',
      'Supervisor',
      'Shift',
      'Morning In',
      'Morning Out',
      'Evening In',
      'Evening Out',
      'Total Time',
      'Total Time (HH:mm)',
      'Total Days',
      'Overtime (SPL)',
      'Gate Pass',
      'Pre-Analysis Status',
      'Pre-Analysis Notes',
    ];
    const rows = source.map((r) => [
      r.date,
      r.monthLabel,
      r.registerLabel,
      r.name,
      r.workLocation,
      r.supervisor,
      r.shift,
      r.morningIn || '—',
      r.morningOut || '—',
      r.eveningIn || '—',
      r.eveningOut || '—',
      r.totalTimeFormatted,
      r.totalClockFormatted,
      String(r.totalDays),
      r.overtimeFormatted,
      r.hasGatePass,
      r.preAnalysisLabel,
      r.anomalyReasons.join('; '),
    ]);
    const prefix = onlyAnomalies ? 'Labour_Training_PreAnalysis_Anomalies' : 'Labour_Training_Daily_Records';
    downloadCsv(`${prefix}_${indiaDateKey(new Date())}.csv`, [headers, ...rows]);
  };

  const exportAreasCsv = () => {
    if (!data?.areaSummaries.length) return;
    const headers = [
      'Working Area',
      'Supervisor',
      'Workers Count',
      'Total Entries',
      'Total Days Worked',
      'Total Work Time',
      'Total Overtime (SPL)',
      'Incomplete Entries',
    ];
    const rows = data.areaSummaries.map((a) => [
      a.workLocation,
      a.supervisor,
      String(a.workerCount),
      String(a.totalEntries),
      String(a.totalDays),
      a.totalTimeFormatted,
      a.totalOvertimeFormatted,
      String(a.incompleteCount),
    ]);
    downloadCsv(`Labour_Training_Area_Supervisor_${indiaDateKey(new Date())}.csv`, [headers, ...rows]);
  };

  const getStatusBadge = (rec: LabourTrainingRecordItem) => {
    if (rec.preAnalysisStatus === 'full') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 size={12} /> 1.0 Day · Full
        </span>
      );
    }
    if (rec.preAnalysisStatus === 'half') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/15 px-2.5 py-0.5 text-xs font-bold text-blue-700 dark:text-blue-300">
          <Clock size={12} /> 0.5 Day · Half
        </span>
      );
    }
    if (rec.preAnalysisStatus === 'short') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:text-amber-300">
          <AlertTriangle size={12} /> 0 Days · Short (&lt;5h)
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2.5 py-0.5 text-xs font-bold text-red-700 dark:text-red-300">
        <ShieldAlert size={12} /> Incomplete Punch
      </span>
    );
  };

  const maxPersonDays = Math.max(1, ...(data?.personSummaries ?? []).map((p) => p.totalDays));

  return (
    <div className="space-y-6" data-testid="labour-training-report-module">
      {/* Header & Actions */}
      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-violet-600 dark:text-violet-400">
            <Briefcase size={15} /> Workforce &amp; Payroll Pre-Analysis
          </div>
          <h2 className="text-xl font-black tracking-tight text-foreground sm:text-2xl">
            Chowk Labour &amp; Training Register Work-Done Report
          </h2>
          <p className="text-sm text-muted-foreground">
            Date-wise, Month-wise &amp; Person-wise Total Days + Total Working Time, Supervisor/Area breakdown, and Pre-Analysis Audit.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={exportPersonSummaryCsv}
            disabled={!data?.personSummaries?.length}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-bold text-foreground shadow-sm hover:bg-muted disabled:opacity-50 transition"
            data-testid="button-export-labour-person-csv"
          >
            <Download size={14} /> Person Summary CSV
          </button>
          <button
            onClick={exportMonthlyCsv}
            disabled={!data?.monthlySummaries?.length}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-bold text-foreground shadow-sm hover:bg-muted disabled:opacity-50 transition"
          >
            <Download size={14} /> Monthly CSV
          </button>
          <button
            onClick={() => exportRecordsCsv(false)}
            disabled={!data?.records?.length}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-bold text-foreground shadow-sm hover:bg-muted disabled:opacity-50 transition"
          >
            <Download size={14} /> Daily Log CSV
          </button>
          <button
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50 transition"
            data-testid="button-refresh-labour-training"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {/* Register Scope Selector + Date / Month / Person / Area Filters */}
      <div className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground mr-1">Register Scope:</span>
            {([
              ['all', 'Combined (Chowk Labour + Training)'],
              ['chowk-labour', 'Chowk Labour Only'],
              ['daily-attendance', 'Training Register Only'],
            ] as const).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setSelectedRegister(val)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  selectedRegister === val
                    ? 'bg-violet-600 text-white shadow-sm dark:bg-violet-500'
                    : 'border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
                data-testid={`button-scope-${val}`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-muted-foreground mr-1">Quick Dates:</span>
            <button type="button" onClick={() => applyDatePreset('today')} className="rounded-md border border-border px-2.5 py-1 text-[11px] font-semibold hover:bg-muted">Today</button>
            <button type="button" onClick={() => applyDatePreset('last7')} className="rounded-md border border-border px-2.5 py-1 text-[11px] font-semibold hover:bg-muted">Last 7 Days</button>
            <button type="button" onClick={() => applyDatePreset('thisMonth')} className="rounded-md border border-border px-2.5 py-1 text-[11px] font-semibold hover:bg-muted">This Month</button>
            <button type="button" onClick={() => applyDatePreset('lastMonth')} className="rounded-md border border-border px-2.5 py-1 text-[11px] font-semibold hover:bg-muted">Last Month</button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          {/* Month filter */}
          <label className="space-y-1">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <CalendarDays size={13} /> Month
            </span>
            <select
              value={selectedMonth}
              onChange={(e) => {
                setSelectedMonth(e.target.value);
                if (e.target.value !== 'all') {
                  setDateFrom('');
                  setDateTo('');
                }
              }}
              className={inputClass}
              data-testid="select-labour-month"
            >
              <option value="all">All Months</option>
              {(data?.availableMonths ?? []).map((m) => (
                <option key={m.key} value={m.key}>{m.label}</option>
              ))}
            </select>
          </label>

          {/* From date */}
          <label className="space-y-1">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <Calendar size={13} /> From Date
            </span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                if (e.target.value) setSelectedMonth('all');
              }}
              className={inputClass}
              data-testid="input-labour-from"
            />
          </label>

          {/* To date */}
          <label className="space-y-1">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <Calendar size={13} /> To Date
            </span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                if (e.target.value) setSelectedMonth('all');
              }}
              className={inputClass}
              data-testid="input-labour-to"
            />
          </label>

          {/* Person dropdown */}
          <label className="space-y-1">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <Users size={13} /> Person
            </span>
            <select
              value={selectedPerson}
              onChange={(e) => setSelectedPerson(e.target.value)}
              className={inputClass}
              data-testid="select-labour-person"
            >
              <option value="all">All Workers</option>
              {(data?.availablePersons ?? []).map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </label>

          {/* Working Area dropdown */}
          <label className="space-y-1">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <MapPin size={13} /> Working Area
            </span>
            <select
              value={selectedArea}
              onChange={(e) => setSelectedArea(e.target.value)}
              className={inputClass}
            >
              <option value="all">All Areas</option>
              {(data?.availableAreas ?? []).map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </label>

          {/* Pre-Analysis Status filter */}
          <label className="space-y-1">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <Filter size={13} /> Pre-Analysis Filter
            </span>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className={inputClass}
            >
              <option value="all">All Records</option>
              <option value="full">Full Days (1.0 · 8h+)</option>
              <option value="half">Half Days (0.5 · 5h–8h)</option>
              <option value="short">Short Shifts (&lt;5h · 0 Days)</option>
              <option value="incomplete">Incomplete / Missing Punch</option>
              <option value="anomalies">All Pre-Analysis Flags</option>
            </select>
          </label>

          {/* Free-text search */}
          <form onSubmit={handleSearchSubmit} className="space-y-1">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <Search size={13} /> Search Name / Area / Supervisor
            </span>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search..."
                className={inputClass}
                data-testid="input-labour-search"
              />
              <button
                type="button"
                onClick={handleResetFilters}
                title="Reset all filters"
                className="rounded-lg border border-border px-2.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <XCircle size={15} />
              </button>
            </div>
          </form>
        </div>

        {(data?.availableSupervisors?.length ?? 0) > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <span className="font-semibold text-muted-foreground">Supervisor Filter:</span>
            <button
              type="button"
              onClick={() => setSelectedSupervisor('all')}
              className={`rounded-full px-2.5 py-0.5 font-semibold ${selectedSupervisor === 'all' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:text-foreground'}`}
            >
              All
            </button>
            {(data?.availableSupervisors ?? []).map((sup) => (
              <button
                key={sup}
                type="button"
                onClick={() => setSelectedSupervisor(sup)}
                className={`rounded-full px-2.5 py-0.5 font-semibold ${selectedSupervisor === sup ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:text-foreground'}`}
              >
                {sup}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm font-semibold text-destructive">
          {error}
        </div>
      )}

      {/* Overall KPI Summary Strip */}
      {data && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              <span>Total Days Work Done</span>
              <Award size={16} />
            </div>
            <div className="mt-2 text-2xl font-black text-foreground">{data.overall.totalDaysFormatted}</div>
            <div className="mt-1 text-xs text-muted-foreground">
              {data.overall.fullDaysCount} Full (1.0) · {data.overall.halfDaysCount} Half (0.5) · {data.overall.shortDaysCount} Short
            </div>
          </div>

          <div className="rounded-2xl border border-blue-500/25 bg-blue-500/5 p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300">
              <span>Total Working Time</span>
              <Clock size={16} />
            </div>
            <div className="mt-2 text-2xl font-black text-foreground">{data.overall.totalTimeFormatted}</div>
            <div className="mt-1 font-mono text-xs text-muted-foreground">
              Clock Sum: {data.overall.totalClockFormatted} hrs
            </div>
          </div>

          <div className="rounded-2xl border border-violet-500/25 bg-violet-500/5 p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-violet-700 dark:text-violet-300">
              <span>Total Workers &amp; Logs</span>
              <Users size={16} />
            </div>
            <div className="mt-2 text-2xl font-black text-foreground">{data.overall.uniquePersons} Workers</div>
            <div className="mt-1 text-xs text-muted-foreground">
              {data.overall.chowkEntries} Chowk · {data.overall.trainingEntries} Training ({data.overall.totalRecords} total)
            </div>
          </div>

          <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
              <span>Total Overtime (SPL)</span>
              <BarChart3 size={16} />
            </div>
            <div className="mt-2 text-2xl font-black text-foreground">{data.overall.totalOvertimeFormatted}</div>
            <div className="mt-1 text-xs text-muted-foreground">
              Gate Passes Used: {data.overall.gatePassCount}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('pre-analysis')}
            className={`rounded-2xl border p-4 text-left shadow-sm transition hover:-translate-y-0.5 ${
              data.preAnalysis.anomalyRecords.length > 0
                ? 'border-red-500/35 bg-red-500/5 hover:bg-red-500/10'
                : 'border-teal-500/25 bg-teal-500/5 hover:bg-teal-500/10'
            }`}
          >
            <div className={`flex items-center justify-between text-xs font-bold uppercase tracking-wider ${
              data.preAnalysis.anomalyRecords.length > 0 ? 'text-red-700 dark:text-red-300' : 'text-teal-700 dark:text-teal-300'
            }`}>
              <span>Pre-Analysis Health</span>
              <Sparkles size={16} />
            </div>
            <div className="mt-2 text-2xl font-black text-foreground">{data.overall.attendanceQualityPct}% Valid</div>
            <div className="mt-1 text-xs text-muted-foreground">
              {data.overall.incompleteCount} Incomplete · {data.preAnalysis.anomalyRecords.length} Flagged (Click)
            </div>
          </button>
        </div>
      )}

      {/* Sub-Tabs Navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-2">
        {([
          ['summary', 'Person-Wise Work Done', data?.personSummaries.length ?? 0],
          ['monthly', 'Monthly Breakdown', data?.monthlySummaries.length ?? 0],
          ['pre-analysis', 'Pre-Analysis & Audit', data?.preAnalysis.anomalyRecords.length ?? 0],
          ['areas', 'Area & Supervisor', data?.areaSummaries.length ?? 0],
          ['records', 'Daily Records Log', data?.records.length ?? 0],
        ] as const).map(([key, label, count]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition sm:text-sm ${
              activeTab === key
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground'
            }`}
            data-testid={`tab-labour-${key}`}
          >
            <span>{label}</span>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
              activeTab === key
                ? 'bg-white/20 text-white'
                : key === 'pre-analysis' && count > 0
                  ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                  : 'bg-muted text-foreground'
            }`}>
              {count}
            </span>
          </button>
        ))}
      </div>

      {/* Loading State */}
      {loading && (
        <div className="rounded-2xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
          Loading Chowk Labour &amp; Training Register analytics...
        </div>
      )}

      {/* TAB 1: Person-Wise Work Done Report */}
      {!loading && data && activeTab === 'summary' && (
        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
            <div>
              <h3 className="text-base font-bold text-foreground">
                Person-Wise Total Days &amp; Total Working Time Done
              </h3>
              <p className="text-xs text-muted-foreground">
                Rules: 8h+ = 1.0 Full Day · 5h–7h59m = 0.5 Half Day · &lt;5h = 0 Days (counts toward overtime SPL) · Incomplete = 0 Days
              </p>
            </div>
          </div>

          {data.personSummaries.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">No worker attendance records match the current filters.</div>
          ) : (
            <div className="max-h-[1000px] overflow-auto">
              <table className="w-full min-w-[1060px] text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-border bg-muted/95 font-mono text-[10px] uppercase tracking-wider text-muted-foreground backdrop-blur-sm">
                  <tr>
                    <th className="px-4 py-3">Person Name</th>
                    <th className="px-4 py-3">Register</th>
                    <th className="px-4 py-3">Area / Supervisor</th>
                    <th className="px-4 py-3">Total Days Done</th>
                    <th className="px-4 py-3">Day Split (1.0 / 0.5 / &lt;5h)</th>
                    <th className="px-4 py-3">Total Time Done</th>
                    <th className="px-4 py-3">Overtime (SPL)</th>
                    <th className="px-4 py-3">Avg / Shift</th>
                    <th className="px-4 py-3">Data Health</th>
                    <th className="px-4 py-3">Period</th>
                    <th className="px-4 py-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.personSummaries.map((p) => {
                    const pct = Math.min(100, Math.round((p.totalDays / maxPersonDays) * 100));
                    return (
                      <tr key={p.name} className="hover:bg-muted/30 transition">
                        <td className="px-4 py-3 font-bold text-foreground">{p.name}</td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {p.registers.map((reg) => (
                              <span
                                key={reg}
                                className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                  reg === 'Training Register'
                                    ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                                    : 'bg-teal-500/15 text-teal-700 dark:text-teal-300'
                                }`}
                              >
                                {reg === 'Training Register' ? 'Training' : 'Chowk'}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-foreground">{p.workLocation}</div>
                          <div className="text-[11px] text-muted-foreground">Sup: {p.supervisor}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-mono text-sm font-black text-emerald-700 dark:text-emerald-300">
                            {p.totalDaysFormatted}
                          </div>
                          <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono">
                          <span className="text-emerald-700 dark:text-emerald-300 font-bold">{p.fullDays}F</span>
                          {' / '}
                          <span className="text-blue-700 dark:text-blue-300 font-bold">{p.halfDays}H</span>
                          {p.shortDays > 0 && <span className="text-amber-600 font-bold"> / {p.shortDays}S</span>}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-mono text-sm font-bold text-primary">{p.totalTimeFormatted}</div>
                          <div className="font-mono text-[10px] text-muted-foreground">({p.totalClockFormatted} hrs)</div>
                        </td>
                        <td className="px-4 py-3 font-mono font-semibold text-amber-700 dark:text-amber-300">
                          {p.totalOvertimeFormatted}
                        </td>
                        <td className="px-4 py-3 font-mono text-muted-foreground">{p.avgTimeFormatted}</td>
                        <td className="px-4 py-3">
                          {p.incompleteEntries > 0 ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-bold text-red-700 dark:text-red-300">
                              {p.incompleteEntries} incomplete ({p.completionRatePct}%)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                              100% Clean ({p.totalEntries})
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-[11px] text-muted-foreground">
                          <div>{formatDate(p.firstDate)} → {formatDate(p.lastDate)}</div>
                          <div className="text-[10px]">{p.activeMonths.join(', ')}</div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleDrillDownPerson(p.name)}
                            className="rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary hover:bg-primary/20"
                          >
                            View Logs
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Monthly Breakdown */}
      {!loading && data && activeTab === 'monthly' && (
        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div className="border-b border-border px-5 py-4">
            <h3 className="text-base font-bold text-foreground">Month-Wise Chowk Labour &amp; Training Summary</h3>
            <p className="text-xs text-muted-foreground">Click any month row to filter Person-Wise &amp; Daily logs for that month.</p>
          </div>
          {data.monthlySummaries.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">No monthly records available.</div>
          ) : (
            <div className="max-h-[1000px] overflow-auto">
              <table className="w-full min-w-[920px] text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-border bg-muted/95 font-mono text-[10px] uppercase tracking-wider text-muted-foreground backdrop-blur-sm">
                  <tr>
                    <th className="px-4 py-3">Month</th>
                    <th className="px-4 py-3">Unique Workers</th>
                    <th className="px-4 py-3">Total Entries (Chowk / Training)</th>
                    <th className="px-4 py-3">Total Days Done</th>
                    <th className="px-4 py-3">Full / Half / Short</th>
                    <th className="px-4 py-3">Total Work Time</th>
                    <th className="px-4 py-3">Total Overtime</th>
                    <th className="px-4 py-3">Incomplete</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.monthlySummaries.map((m) => (
                    <tr key={m.monthKey} className="hover:bg-muted/30 transition">
                      <td className="px-4 py-3 text-sm font-black text-foreground">{m.monthLabel}</td>
                      <td className="px-4 py-3 font-bold">{m.uniquePersons}</td>
                      <td className="px-4 py-3">
                        <span className="font-bold">{m.totalRecords}</span>{' '}
                        <span className="text-muted-foreground">({m.chowkRecords} Chowk · {m.trainingRecords} Training)</span>
                      </td>
                      <td className="px-4 py-3 font-mono text-sm font-black text-emerald-700 dark:text-emerald-300">
                        {m.totalDaysFormatted}
                      </td>
                      <td className="px-4 py-3 font-mono">
                        {m.fullDaysCount} Full · {m.halfDaysCount} Half · {m.shortDaysCount} Short
                      </td>
                      <td className="px-4 py-3 font-mono text-sm font-bold text-primary">{m.totalTimeFormatted}</td>
                      <td className="px-4 py-3 font-mono font-semibold text-amber-700 dark:text-amber-300">{m.totalOvertimeFormatted}</td>
                      <td className="px-4 py-3">
                        {m.incompleteCount > 0 ? (
                          <span className="rounded-full bg-red-500/15 px-2 py-0.5 font-bold text-red-700 dark:text-red-300">{m.incompleteCount} pending</span>
                        ) : (
                          <span className="text-emerald-600 font-semibold">0</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDrillDownMonth(m.monthKey)}
                          className="rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary hover:bg-primary/20"
                        >
                          Open Month
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Pre-Analysis & Data Audit */}
      {!loading && data && activeTab === 'pre-analysis' && (
        <div className="space-y-6">
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Top Workers Leaderboard */}
            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                <Award size={16} /> Top Workers by Days &amp; Hours Worked
              </h3>
              <div className="mt-3 space-y-2">
                {data.preAnalysis.topWorkersByDays.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No records found.</p>
                ) : (
                  data.preAnalysis.topWorkersByDays.map((w, idx) => (
                    <div key={w.name} className="flex items-center justify-between rounded-xl border border-border bg-muted/20 px-3.5 py-2.5 text-xs">
                      <div>
                        <span className="mr-2 font-mono font-black text-primary">#{idx + 1}</span>
                        <span className="font-bold text-foreground">{w.name}</span>
                        <span className="ml-2 text-muted-foreground">({w.workLocation})</span>
                      </div>
                      <div className="text-right font-mono">
                        <span className="font-black text-emerald-700 dark:text-emerald-300">{w.totalDaysFormatted}</span>
                        <span className="ml-2 text-primary font-bold">· {w.totalTimeFormatted}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Overtime (SPL) Leaderboard */}
            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-amber-700 dark:text-amber-300">
                <Clock size={16} /> Highest Overtime (SPL) Pre-Analysis
              </h3>
              <div className="mt-3 space-y-2">
                {data.preAnalysis.topOvertimeWorkers.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No overtime recorded in this period.</p>
                ) : (
                  data.preAnalysis.topOvertimeWorkers.map((w, idx) => (
                    <div key={w.name} className="flex items-center justify-between rounded-xl border border-border bg-muted/20 px-3.5 py-2.5 text-xs">
                      <div>
                        <span className="mr-2 font-mono font-black text-amber-600">#{idx + 1}</span>
                        <span className="font-bold text-foreground">{w.name}</span>
                        <span className="ml-2 text-muted-foreground">({w.totalDaysFormatted})</span>
                      </div>
                      <div className="text-right font-mono font-black text-amber-700 dark:text-amber-300">
                        {w.totalOvertimeFormatted} OT
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Pre-Analysis Exceptions / Anomaly Audit Table */}
          <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
              <div>
                <h3 className="flex items-center gap-2 text-base font-bold text-foreground">
                  <ShieldAlert size={17} className="text-red-600" /> Pre-Analysis Exceptions &amp; Incomplete Punch Audit
                </h3>
                <p className="text-xs text-muted-foreground">
                  Flags missing punch-in/out entries, under-5h short shifts (0 day credit), 12h+ shifts, and incomplete gate passes before HR payroll closing.
                </p>
              </div>
              <button
                type="button"
                onClick={() => exportRecordsCsv(true)}
                disabled={!data.preAnalysis.anomalyRecords.length}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-bold hover:bg-muted disabled:opacity-50"
              >
                <Download size={13} /> Export Audit CSV
              </button>
            </div>

            {data.preAnalysis.anomalyRecords.length === 0 ? (
              <div className="p-8 text-center text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                All attendance records in this filter pass pre-analysis with zero missing punches or exceptions!
              </div>
            ) : (
              <div className="max-h-[1000px] overflow-auto">
                <table className="w-full min-w-[920px] text-left text-xs">
                  <thead className="sticky top-0 z-10 border-b border-border bg-muted/95 font-mono text-[10px] uppercase tracking-wider text-muted-foreground backdrop-blur-sm">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Register</th>
                      <th className="px-4 py-3">Person Name</th>
                      <th className="px-4 py-3">Punches (Morning / Evening)</th>
                      <th className="px-4 py-3">Calculated</th>
                      <th className="px-4 py-3">Pre-Analysis Reason</th>
                      <th className="px-4 py-3 text-right">Fix Record</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data.preAnalysis.anomalyRecords.map((rec) => (
                      <tr key={rec.id} className="bg-red-500/[0.03] hover:bg-red-500/[0.08] transition">
                        <td className="px-4 py-3 font-mono font-semibold">{formatDate(rec.date)}</td>
                        <td className="px-4 py-3 font-semibold">{rec.registerLabel}</td>
                        <td className="px-4 py-3 font-bold text-foreground">{rec.name}</td>
                        <td className="px-4 py-3 font-mono text-[11px]">
                          M: {rec.morningIn || '—'} → {rec.morningOut || '—'} | E: {rec.eveningIn || '—'} → {rec.eveningOut || '—'}
                        </td>
                        <td className="px-4 py-3 font-mono">
                          {rec.totalTimeFormatted} ({rec.totalDays}d)
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {rec.anomalyReasons.map((reason) => (
                              <span key={reason} className="rounded bg-red-500/15 px-2 py-0.5 text-[11px] font-bold text-red-700 dark:text-red-300">
                                {reason}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            href={`/registers/${rec.registerSlug}?edit=${encodeURIComponent(rec.id)}&from=${encodeURIComponent(rec.date)}&to=${encodeURIComponent(rec.date)}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary hover:bg-primary/20"
                          >
                            <Edit3 size={12} /> Edit
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Area & Supervisor Breakdown */}
      {!loading && data && activeTab === 'areas' && (
        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
            <div>
              <h3 className="text-base font-bold text-foreground">Working Area &amp; Supervisor Manpower Report</h3>
              <p className="text-xs text-muted-foreground">Manpower days, total working time, and overtime grouped by working area and supervisor.</p>
            </div>
            <button
              type="button"
              onClick={exportAreasCsv}
              disabled={!data.areaSummaries.length}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-bold hover:bg-muted disabled:opacity-50"
            >
              <Download size={13} /> Export Area CSV
            </button>
          </div>
          {data.areaSummaries.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">No area or supervisor records available.</div>
          ) : (
            <div className="max-h-[1000px] overflow-auto">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-border bg-muted/95 font-mono text-[10px] uppercase tracking-wider text-muted-foreground backdrop-blur-sm">
                  <tr>
                    <th className="px-4 py-3">Working Area</th>
                    <th className="px-4 py-3">Supervisor Name</th>
                    <th className="px-4 py-3">Workers Count</th>
                    <th className="px-4 py-3">Total Entries</th>
                    <th className="px-4 py-3">Total Days Worked</th>
                    <th className="px-4 py-3">Total Work Time</th>
                    <th className="px-4 py-3">Total Overtime</th>
                    <th className="px-4 py-3">Incomplete</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.areaSummaries.map((a) => (
                    <tr key={`${a.workLocation}-${a.supervisor}`} className="hover:bg-muted/30 transition">
                      <td className="px-4 py-3 font-bold text-foreground">{a.workLocation}</td>
                      <td className="px-4 py-3 font-semibold text-muted-foreground">{a.supervisor}</td>
                      <td className="px-4 py-3 font-bold">{a.workerCount}</td>
                      <td className="px-4 py-3">{a.totalEntries}</td>
                      <td className="px-4 py-3 font-mono text-sm font-black text-emerald-700 dark:text-emerald-300">{a.totalDaysFormatted}</td>
                      <td className="px-4 py-3 font-mono text-sm font-bold text-primary">{a.totalTimeFormatted}</td>
                      <td className="px-4 py-3 font-mono font-semibold text-amber-700 dark:text-amber-300">{a.totalOvertimeFormatted}</td>
                      <td className="px-4 py-3">
                        {a.incompleteCount > 0 ? (
                          <span className="rounded-full bg-red-500/15 px-2 py-0.5 font-bold text-red-700 dark:text-red-300">{a.incompleteCount}</span>
                        ) : (
                          <span className="text-emerald-600 font-semibold">0</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: Daily Records Log */}
      {!loading && data && activeTab === 'records' && (
        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div className="border-b border-border px-5 py-4">
            <h3 className="text-base font-bold text-foreground">Pre-Analyzed Daily Attendance Log (Newest First)</h3>
            <p className="text-xs text-muted-foreground">Every entry from Chowk Labour &amp; Training Register sorted descending by date.</p>
          </div>
          {data.records.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">No records match the selected filters.</div>
          ) : (
            <div className="max-h-[1000px] overflow-auto">
              <table className="w-full min-w-[1160px] text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-border bg-muted/95 font-mono text-[10px] uppercase tracking-wider text-muted-foreground backdrop-blur-sm">
                  <tr>
                    <th className="px-3 py-3">Date</th>
                    <th className="px-3 py-3">Register</th>
                    <th className="px-3 py-3">Person Name</th>
                    <th className="px-3 py-3">Area / Supervisor</th>
                    <th className="px-3 py-3">Shift</th>
                    <th className="px-3 py-3">Morning In / Out</th>
                    <th className="px-3 py-3">Evening In / Out</th>
                    <th className="px-3 py-3">Total Time</th>
                    <th className="px-3 py-3">Days</th>
                    <th className="px-3 py-3">Overtime</th>
                    <th className="px-3 py-3">Gate Pass</th>
                    <th className="px-3 py-3">Pre-Analysis</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.records.map((rec) => (
                    <tr key={rec.id} className={`hover:bg-muted/30 transition ${rec.preAnalysisStatus === 'incomplete' ? 'bg-red-500/[0.04]' : ''}`}>
                      <td className="px-3 py-3 font-mono font-semibold">{formatDate(rec.date)}</td>
                      <td className="px-3 py-3">
                        <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          rec.registerSlug === 'daily-attendance'
                            ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                            : 'bg-teal-500/15 text-teal-700 dark:text-teal-300'
                        }`}>
                          {rec.registerLabel}
                        </span>
                      </td>
                      <td className="px-3 py-3 font-bold text-foreground">{rec.name}</td>
                      <td className="px-3 py-3">
                        <div>{rec.workLocation}</div>
                        <div className="text-[10px] text-muted-foreground">{rec.supervisor}</div>
                      </td>
                      <td className="px-3 py-3">{rec.shift}</td>
                      <td className="px-3 py-3 font-mono">{rec.morningIn || '—'} – {rec.morningOut || '—'}</td>
                      <td className="px-3 py-3 font-mono">{rec.eveningIn || '—'} – {rec.eveningOut || '—'}</td>
                      <td className="px-3 py-3 font-mono font-bold text-primary">
                        {rec.totalTimeFormatted} <span className="text-[10px] font-normal text-muted-foreground">({rec.totalClockFormatted})</span>
                      </td>
                      <td className="px-3 py-3 font-mono font-black">{rec.totalDays}</td>
                      <td className="px-3 py-3 font-mono text-amber-700 dark:text-amber-300">{rec.overtimeFormatted}</td>
                      <td className="px-3 py-3">{rec.hasGatePass}</td>
                      <td className="px-3 py-3">{getStatusBadge(rec)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

