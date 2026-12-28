import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, FileSpreadsheet, FileText } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Category, FamilyProfile, Transaction } from '../types';
import {
  formatMonthLabelID,
  formatRupiah,
  getCurrentMonthKey,
  MONTHS_SHORT_ID,
  shiftMonthKey,
} from '../utils/format';

interface ReportsViewProps {
  yearTransactions: Transaction[];
  categories: Category[];
  profiles: FamilyProfile[];
  selectedYear: string;
  onChangeYear: (year: string) => void;
  onExportExcel: (txs: Transaction[], label: string, multiplier: number) => void;
  onExportPDF: (txs: Transaction[], label: string, multiplier: number) => void;
}

export function ReportsView({
  yearTransactions,
  categories,
  profiles,
  selectedYear,
  onChangeYear,
  onExportExcel,
  onExportPDF,
}: ReportsViewProps) {
  const [reportMode, setReportMode] = useState<'monthly' | 'yearly'>('monthly');
  const [selectedMonthKey, setSelectedMonthKey] = useState(getCurrentMonthKey());

  const handleShiftPeriod = (delta: number) => {
    if (reportMode === 'monthly') {
      const next = shiftMonthKey(selectedMonthKey, delta);
      setSelectedMonthKey(next);
      if (next.slice(0, 4) !== selectedYear) {
        onChangeYear(next.slice(0, 4));
      }
    } else {
      const nextYear = String(Number(selectedYear) + delta);
      onChangeYear(nextYear);
      setSelectedMonthKey(`${nextYear}-${selectedMonthKey.slice(5, 7)}`);
    }
  };

  const activeTransactions = useMemo(() => {
    return reportMode === 'monthly'
      ? yearTransactions.filter((t) => t.monthKey === selectedMonthKey)
      : yearTransactions;
  }, [yearTransactions, reportMode, selectedMonthKey]);

  const periodLabel = reportMode === 'monthly' ? formatMonthLabelID(selectedMonthKey) : `Tahun ${selectedYear}`;
  const multiplier = reportMode === 'monthly' ? 1 : 12;

  const kpi = useMemo(() => {
    const income = activeTransactions.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
    const expense = activeTransactions.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    const net = income - expense;
    const ratio = income > 0 ? Math.round((expense / income) * 100) : 0;
    return { income, expense, net, ratio };
  }, [activeTransactions]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { category: Category; spent: number; count: number }>();
    for (const c of categories) {
      map.set(c.id, { category: c, spent: 0, count: 0 });
    }
    for (const tx of activeTransactions) {
      const entry = map.get(tx.categoryId);
      if (entry) {
        entry.spent += tx.amount;
        entry.count += 1;
      }
    }
    return Array.from(map.values())
      .filter((e) => e.spent > 0 || (e.category.type === 'expense' && e.category.monthlyBudget > 0))
      .sort((a, b) => b.spent - a.spent);
  }, [categories, activeTransactions]);

  const expensePieData = useMemo(() => {
    return categoryBreakdown
      .filter((e) => e.category.type === 'expense' && e.spent > 0)
      .map((e) => ({
        name: e.category.name,
        value: e.spent,
        color: e.category.color,
      }));
  }, [categoryBreakdown]);

  const trendData = useMemo(() => {
    if (reportMode === 'yearly') {
      const buckets = MONTHS_SHORT_ID.map((name, i) => ({
        name,
        Pemasukan: 0,
        Pengeluaran: 0,
        Saldo: 0,
        _idx: i,
      }));
      for (const tx of yearTransactions) {
        const idx = Number(tx.monthKey.slice(5, 7)) - 1;
        if (idx >= 0 && idx < 12) {
          if (tx.type === 'income') buckets[idx].Pemasukan += tx.amount;
          else buckets[idx].Pengeluaran += tx.amount;
        }
      }
      let running = 0;
      buckets.forEach((b) => {
        running += b.Pemasukan - b.Pengeluaran;
        b.Saldo = running;
      });
      return buckets;
    }

    const [y, m] = selectedMonthKey.split('-').map(Number);
    const days = new Date(y, m, 0).getDate();
    const daily = Array.from({ length: days }, (_, i) => ({
      name: String(i + 1),
      Pengeluaran: 0,
      Pemasukan: 0,
    }));
    for (const tx of activeTransactions) {
      const dayIdx = Number(tx.date.slice(8, 10)) - 1;
      if (dayIdx >= 0 && dayIdx < days) {
        if (tx.type === 'expense') daily[dayIdx].Pengeluaran += tx.amount;
        else daily[dayIdx].Pemasukan += tx.amount;
      }
    }
    return daily;
  }, [reportMode, yearTransactions, activeTransactions, selectedMonthKey]);

  const memberCompareData = useMemo(() => {
    return profiles.map((p) => {
      const txs = activeTransactions.filter((t) => t.profileId === p.id);
      return {
        name: p.name,
        Pemasukan: txs.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0),
        Pengeluaran: txs.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0),
      };
    });
  }, [profiles, activeTransactions]);

  return (
    <div className="space-y-5">
      {/* Controls */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setReportMode('monthly')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                reportMode === 'monthly' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Bulanan
            </button>
            <button
              type="button"
              onClick={() => setReportMode('yearly')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                reportMode === 'yearly' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Tahunan
            </button>
          </div>

          <div className="flex items-center gap-1 border border-slate-200 rounded-xl px-1 h-10 bg-white">
            <button
              type="button"
              onClick={() => handleShiftPeriod(-1)}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100"
              aria-label="Periode sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 text-xs font-semibold text-slate-900 min-w-[104px] text-center whitespace-nowrap">
              {periodLabel}
            </span>
            <button
              type="button"
              onClick={() => handleShiftPeriod(1)}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100"
              aria-label="Periode berikutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onExportExcel(activeTransactions, periodLabel, multiplier)}
            className="flex-1 sm:flex-none h-10 px-3.5 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            <span>Ekspor Excel</span>
          </button>
          <button
            type="button"
            onClick={() => onExportPDF(activeTransactions, periodLabel, multiplier)}
            className="flex-1 sm:flex-none h-10 px-3.5 rounded-xl bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#115E59] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <FileText className="w-4 h-4" />
            <span>Ekspor PDF</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs text-slate-500">Total Pemasukan</p>
          <p className="text-lg sm:text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {formatRupiah(kpi.income)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs text-slate-500">Total Pengeluaran</p>
          <p className="text-lg sm:text-xl font-bold font-mono tabular-nums text-rose-700 mt-1">
            {formatRupiah(kpi.expense)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs text-slate-500">Selisih / Tabungan</p>
          <p className={`text-lg sm:text-xl font-bold font-mono tabular-nums mt-1 ${kpi.net >= 0 ? 'text-slate-900' : 'text-rose-700'}`}>
            {formatRupiah(kpi.net)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs text-slate-500">Rasio Pengeluaran</p>
          <p className="text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {kpi.income > 0 ? `${kpi.ratio}%` : '-'}
          </p>
        </div>
      </div>

      {/* Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-slate-900">
            {reportMode === 'yearly' ? 'Tren Pemasukan vs Pengeluaran Tahunan' : 'Tren Pengeluaran Harian'}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">{periodLabel}</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {reportMode === 'yearly' ? (
                <BarChart data={trendData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E8EE" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tickFormatter={(v: number) => (v === 0 ? '0' : `${Math.round(v / 1000)}k`)}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value) => formatRupiah(Number(value ?? 0))}
                    contentStyle={{ borderRadius: '12px', border: '1px solid #E2E8F0', fontSize: '12px' }}
                  />
                  <Bar dataKey="Pemasukan" fill="#0F766E" radius={[4, 4, 0, 0]} maxBarSize={18} />
                  <Bar dataKey="Pengeluaran" fill="#E11D48" radius={[4, 4, 0, 0]} maxBarSize={18} />
                </BarChart>
              ) : (
                <AreaChart data={trendData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="expenseGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#E11D48" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#E11D48" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E8EE" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} interval={2} />
                  <YAxis
                    tickFormatter={(v: number) => (v === 0 ? '0' : `${Math.round(v / 1000)}k`)}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    labelFormatter={(l) => `Tanggal ${l}`}
                    formatter={(value) => formatRupiah(Number(value ?? 0))}
                    contentStyle={{ borderRadius: '12px', border: '1px solid #E2E8F0', fontSize: '12px' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="Pengeluaran"
                    stroke="#E11D48"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#expenseGrad)"
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>

        {/* Category Donut */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 flex flex-col">
          <h3 className="text-sm font-semibold text-slate-900">Komposisi Pengeluaran</h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-2">{periodLabel}</p>
          {expensePieData.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-500 py-10">
              Belum ada pengeluaran pada periode ini.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3 items-center">
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={expensePieData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={52}
                      outerRadius={78}
                      paddingAngle={2}
                    >
                      {expensePieData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value) => formatRupiah(Number(value ?? 0))}
                      contentStyle={{ borderRadius: '12px', border: '1px solid #E2E8F0', fontSize: '12px' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                {expensePieData.map((item) => {
                  const pct = kpi.expense > 0 ? Math.round((item.value / kpi.expense) * 100) : 0;
                  return (
                    <div key={item.name} className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 text-slate-700 truncate">
                        <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: item.color }} />
                        <span className="truncate">{item.name}</span>
                      </span>
                      <span className="font-mono tabular-nums text-slate-600 shrink-0">{pct}%</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Member comparison + Category table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-slate-900">Perbandingan Anggota</h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">{periodLabel}</p>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={memberCompareData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E8EE" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#334155' }} axisLine={false} tickLine={false} />
                <YAxis
                  tickFormatter={(v: number) => (v === 0 ? '0' : `${Math.round(v / 1000)}k`)}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value) => formatRupiah(Number(value ?? 0))}
                  contentStyle={{ borderRadius: '12px', border: '1px solid #E2E8F0', fontSize: '12px' }}
                />
                <Bar dataKey="Pemasukan" fill="#0F766E" radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar dataKey="Pengeluaran" fill="#E11D48" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 overflow-x-auto">
          <h3 className="text-sm font-semibold text-slate-900">Rincian per Kategori</h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-3">Realisasi dibandingkan batas anggaran</p>
          <table className="w-full text-left border-collapse min-w-[420px]">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-medium text-slate-500">
                <th className="py-2 pr-3">Kategori</th>
                <th className="py-2 px-2">Jenis</th>
                <th className="py-2 px-2 text-right">Realisasi</th>
                <th className="py-2 px-2 text-right">Anggaran</th>
                <th className="py-2 pl-2 text-right">Sisa / Lebih</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {categoryBreakdown.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500">
                    Belum ada data pada periode ini.
                  </td>
                </tr>
              ) : (
                categoryBreakdown.map(({ category, spent, count }) => {
                  const budget = category.type === 'expense' ? category.monthlyBudget * multiplier : 0;
                  const variance = budget - spent;
                  return (
                    <tr key={category.id}>
                      <td className="py-2.5 pr-3">
                        <span className="font-semibold text-slate-900">{category.name}</span>
                        <span className="text-[11px] text-slate-400 ml-1.5">({count})</span>
                      </td>
                      <td className="py-2.5 px-2 text-slate-600">
                        {category.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}
                      </td>
                      <td className={`py-2.5 px-2 text-right font-mono tabular-nums font-medium ${category.type === 'income' ? 'text-emerald-700' : 'text-slate-900'}`}>
                        {formatRupiah(spent)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-500">
                        {budget > 0 ? formatRupiah(budget) : '-'}
                      </td>
                      <td
                        className={`py-2.5 pl-2 text-right font-mono tabular-nums font-medium ${
                          budget <= 0
                            ? 'text-slate-400'
                            : variance < 0
                              ? 'text-rose-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {budget > 0 ? formatRupiah(variance) : '-'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
