import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Camera,
  ChevronRight,
  Download,
  FileText,
  Mic,
  Plus,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ACCOUNT_TYPE_LABELS, type Account, type Category, type FamilyProfile, type Transaction } from '../types';
import {
  formatCompactRupiah,
  formatDateID,
  formatMonthLabelID,
  formatRupiah,
  getCurrentMonthKey,
  MONTHS_SHORT_ID,
} from '../utils/format';
import { CategoryIcon } from './CategoryIcon';

interface DashboardViewProps {
  yearTransactions: Transaction[];
  allLoadedTransactions: Transaction[];
  categories: Category[];
  accounts: Account[];
  profiles: FamilyProfile[];
  selectedYear: string;
  onEditTransaction: (tx: Transaction) => void;
  onOpenNewTransaction: (mode: 'manual' | 'receipt' | 'voice') => void;
  onOpenImportStatement: () => void;
  onNavigateHistory: (profileFilter?: string, accountFilter?: string) => void;
  onNavigateSettings: (section?: 'categories' | 'accounts' | 'reminders' | 'family') => void;
  onExportExcel: () => void;
}

export function DashboardView({
  yearTransactions,
  allLoadedTransactions,
  categories,
  accounts,
  profiles,
  selectedYear,
  onEditTransaction,
  onOpenNewTransaction,
  onOpenImportStatement,
  onNavigateHistory,
  onNavigateSettings,
  onExportExcel,
}: DashboardViewProps) {
  const [chartMode, setChartMode] = useState<'monthly' | 'daily'>('monthly');
  const currentMonthKey = getCurrentMonthKey();

  const summary = useMemo(() => {
    const totalIncome = yearTransactions
      .filter((t) => t.type === 'income')
      .reduce((s, t) => s + t.amount, 0);
    const totalExpense = yearTransactions
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + t.amount, 0);

    const monthTxs = yearTransactions.filter((t) => t.monthKey === currentMonthKey);
    const monthIncome = monthTxs
      .filter((t) => t.type === 'income')
      .reduce((s, t) => s + t.amount, 0);
    const monthExpense = monthTxs
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + t.amount, 0);

    return {
      totalBalance: totalIncome - totalExpense,
      totalIncome,
      totalExpense,
      monthIncome,
      monthExpense,
    };
  }, [yearTransactions, currentMonthKey]);

  const memberStats = useMemo(() => {
    return profiles.map((profile) => {
      const txs = yearTransactions.filter((t) => t.profileId === profile.id);
      const income = txs.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
      const expense = txs.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
      return {
        profile,
        income,
        expense,
        net: income - expense,
        count: txs.length,
      };
    });
  }, [profiles, yearTransactions]);

  const accountStats = useMemo(() => {
    return accounts.map((acc) => {
      const txs = allLoadedTransactions.filter((t) => t.accountId === acc.id);
      const income = txs.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
      const expense = txs.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
      return {
        account: acc,
        income,
        expense,
        balance: acc.initialBalance + income - expense,
        count: txs.length,
      };
    });
  }, [accounts, allLoadedTransactions]);

  const monthlyChartData = useMemo(() => {
    const buckets = MONTHS_SHORT_ID.map((label, idx) => ({
      name: label,
      monthKey: `${selectedYear}-${String(idx + 1).padStart(2, '0')}`,
      Pemasukan: 0,
      Pengeluaran: 0,
    }));
    for (const tx of yearTransactions) {
      const monthIndex = Number(tx.monthKey.slice(5, 7)) - 1;
      if (monthIndex >= 0 && monthIndex < 12) {
        if (tx.type === 'income') buckets[monthIndex].Pemasukan += tx.amount;
        else buckets[monthIndex].Pengeluaran += tx.amount;
      }
    }
    return buckets;
  }, [yearTransactions, selectedYear]);

  const dailyChartData = useMemo(() => {
    const [y, m] = currentMonthKey.split('-').map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const buckets = Array.from({ length: daysInMonth }, (_, i) => ({
      name: String(i + 1),
      Pengeluaran: 0,
    }));
    for (const tx of yearTransactions) {
      if (tx.type === 'expense' && tx.monthKey === currentMonthKey) {
        const dayIdx = Number(tx.date.slice(8, 10)) - 1;
        if (dayIdx >= 0 && dayIdx < daysInMonth) {
          buckets[dayIdx].Pengeluaran += tx.amount;
        }
      }
    }
    return buckets;
  }, [yearTransactions, currentMonthKey]);

  const budgetProgress = useMemo(() => {
    const expenseCats = categories.filter((c) => c.type === 'expense' && c.monthlyBudget > 0);
    return expenseCats
      .map((cat) => {
        const spent = yearTransactions
          .filter((t) => t.type === 'expense' && t.categoryId === cat.id && t.monthKey === currentMonthKey)
          .reduce((s, t) => s + t.amount, 0);
        const pct = Math.round((spent / cat.monthlyBudget) * 100);
        return { category: cat, spent, pct };
      })
      .sort((a, b) => b.pct - a.pct)
      .slice(0, 5);
  }, [categories, yearTransactions, currentMonthKey]);

  const recentTransactions = useMemo(() => {
    return allLoadedTransactions.slice(0, 8);
  }, [allLoadedTransactions]);

  const catMap = useMemo(() => {
    const m = new Map<string, Category>();
    categories.forEach((c) => m.set(c.id, c));
    return m;
  }, [categories]);

  return (
    <div className="space-y-6">
      {/* Top Grid: Hero Balance + Quick Actions */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 bg-[#0F766E] text-white rounded-2xl p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-teal-100">
                  Saldo Bersih Keluarga · {selectedYear}
                </p>
                <h2 className="text-3xl sm:text-4xl font-bold font-mono tabular-nums tracking-tight mt-1.5">
                  {formatRupiah(summary.totalBalance)}
                </h2>
              </div>
              <button
                type="button"
                onClick={onExportExcel}
                className="min-h-[40px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Excel</span>
              </button>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-4 pt-4 border-t border-white/15">
              <div>
                <div className="flex items-center gap-1.5 text-teal-100 text-xs">
                  <ArrowDownLeft className="w-3.5 h-3.5" />
                  <span>Pemasukan ({formatMonthLabelID(currentMonthKey).split(' ')[0]})</span>
                </div>
                <p className="text-base sm:text-lg font-semibold font-mono tabular-nums mt-1">
                  {formatRupiah(summary.monthIncome)}
                </p>
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-teal-100 text-xs">
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  <span>Pengeluaran ({formatMonthLabelID(currentMonthKey).split(' ')[0]})</span>
                </div>
                <p className="text-base sm:text-lg font-semibold font-mono tabular-nums mt-1">
                  {formatRupiah(summary.monthExpense)}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => onOpenNewTransaction('manual')}
              className="h-11 rounded-xl bg-white text-[#0F766E] text-xs font-semibold hover:bg-teal-50 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Manual</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenNewTransaction('receipt')}
              className="h-11 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Camera className="w-4 h-4" />
              <span>Scan Struk</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenNewTransaction('voice')}
              className="h-11 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Mic className="w-4 h-4" />
              <span>Suara</span>
            </button>
            <button
              type="button"
              onClick={onOpenImportStatement}
              className="h-11 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <FileText className="w-4 h-4" />
              <span>e-Statement</span>
            </button>
          </div>
        </div>

        {/* Member Balances */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-semibold text-slate-900">Saldo per Anggota</h3>
            <span className="text-xs text-slate-500">Tahun {selectedYear}</span>
          </div>
          <div className="flex-1 divide-y divide-slate-100">
            {memberStats.map(({ profile, income, expense, net }) => (
              <button
                key={profile.id}
                type="button"
                onClick={() => onNavigateHistory(profile.id)}
                className="w-full py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 rounded-xl px-2 -mx-2 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-10 h-10 rounded-full text-white flex items-center justify-center shrink-0"
                    style={{ backgroundColor: profile.color }}
                  >
                    <CategoryIcon name={profile.avatarKey} className="w-4.5 h-4.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{profile.name}</p>
                    <p className="text-xs text-slate-500 font-mono tabular-nums truncate">
                      +{formatCompactRupiah(income)} · -{formatCompactRupiah(expense)}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p
                    className={`text-sm font-semibold font-mono tabular-nums ${
                      net >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {net >= 0 ? '' : '-'}
                    {formatRupiah(Math.abs(net))}
                  </p>
                  <p className="text-[11px] text-slate-400">Selisih</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Wallet / Account Balances */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Dompet &amp; Sumber Dana</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Cash, rekening bank, dan e-wallet (DANA, GoPay, ShopeePay, dll.)
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs font-semibold">
            <button
              type="button"
              onClick={onOpenImportStatement}
              className="text-[#0F766E] hover:underline whitespace-nowrap"
            >
              Import PDF
            </button>
            <span className="text-slate-200">|</span>
            <button
              type="button"
              onClick={() => onNavigateSettings('accounts')}
              className="text-[#0F766E] hover:underline whitespace-nowrap"
            >
              Kelola Dompet
            </button>
          </div>
        </div>

        {accountStats.length === 0 ? (
          <div className="py-5 text-center space-y-2">
            <p className="text-xs text-slate-600">
              Belum ada dompet yang diaktifkan untuk memisahkan Cash, Bank, dan E-Wallet.
            </p>
            <button
              type="button"
              onClick={() => onNavigateSettings('accounts')}
              className="h-9 px-3.5 rounded-xl bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#115E59]"
            >
              Aktifkan Dompet
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {accountStats.map(({ account, balance, income, expense }) => (
              <button
                key={account.id}
                type="button"
                onClick={() => onNavigateHistory(undefined, account.id)}
                className="p-3.5 rounded-xl border border-slate-200 hover:border-[#0F766E]/50 hover:bg-slate-50/70 transition-colors text-left flex flex-col justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className="w-8 h-8 rounded-full text-white flex items-center justify-center shrink-0"
                    style={{ backgroundColor: account.color }}
                  >
                    <CategoryIcon name={account.icon} className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">{account.name}</p>
                    <p className="text-[10px] text-slate-400 truncate">{ACCOUNT_TYPE_LABELS[account.type]}</p>
                  </div>
                </div>
                <div>
                  <p
                    className={`text-sm font-bold font-mono tabular-nums truncate ${
                      balance < 0 ? 'text-rose-700' : 'text-slate-900'
                    }`}
                  >
                    {balance < 0 ? '-' : ''}
                    {formatRupiah(Math.abs(balance))}
                  </p>
                  <p className="text-[10px] text-slate-400 font-mono tabular-nums truncate mt-0.5">
                    +{formatCompactRupiah(income)} · -{formatCompactRupiah(expense)}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Chart + Budget Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Grafik Keuangan</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {chartMode === 'monthly'
                  ? `Pemasukan dan pengeluaran bulanan ${selectedYear}`
                  : `Pengeluaran harian ${formatMonthLabelID(currentMonthKey)}`}
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setChartMode('monthly')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  chartMode === 'monthly'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Bulanan
              </button>
              <button
                type="button"
                onClick={() => setChartMode('daily')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  chartMode === 'daily'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Harian
              </button>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {chartMode === 'monthly' ? (
                <BarChart data={monthlyChartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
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
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="Pemasukan" fill="#0F766E" radius={[4, 4, 0, 0]} maxBarSize={20} />
                  <Bar dataKey="Pengeluaran" fill="#E11D48" radius={[4, 4, 0, 0]} maxBarSize={20} />
                </BarChart>
              ) : (
                <BarChart data={dailyChartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E8EE" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} interval={2} />
                  <YAxis
                    tickFormatter={(v: number) => (v === 0 ? '0' : `${Math.round(v / 1000)}k`)}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    labelFormatter={(label) => `Tanggal ${label}`}
                    formatter={(value) => formatRupiah(Number(value ?? 0))}
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="Pengeluaran" fill="#E11D48" radius={[4, 4, 0, 0]} maxBarSize={14} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>

        {/* Budget Progress */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Batas Anggaran Bulan Ini</h3>
              <p className="text-xs text-slate-500 mt-0.5">{formatMonthLabelID(currentMonthKey)}</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateSettings('categories')}
              className="text-xs font-medium text-[#0F766E] hover:underline whitespace-nowrap"
            >
              Atur Budget
            </button>
          </div>

          {budgetProgress.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-6">
              <p className="text-sm text-slate-600">Belum ada batas anggaran yang diatur.</p>
              <button
                type="button"
                onClick={() => onNavigateSettings('categories')}
                className="mt-3 text-xs font-semibold text-[#0F766E] hover:underline"
              >
                Atur batas anggaran kategori
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {budgetProgress.map(({ category, spent, pct }) => {
                const isOver = pct >= 100;
                const isWarn = pct >= 80 && pct < 100;
                const barColor = isOver ? '#BE123C' : isWarn ? '#B45309' : '#0F766E';
                const statusLabel = isOver ? 'Melewati batas' : isWarn ? 'Hampir penuh' : 'Aman';

                return (
                  <div key={category.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 truncate">{category.name}</span>
                      <span
                        className={`font-medium whitespace-nowrap ${
                          isOver ? 'text-rose-700' : isWarn ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {pct}% · {statusLabel}
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${Math.min(pct, 100)}%`, backgroundColor: barColor }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
                      <span>{formatRupiah(spent)}</span>
                      <span>Batas {formatRupiah(category.monthlyBudget)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Recent Transactions */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Transaksi Terbaru</h3>
            <p className="text-xs text-slate-500 mt-0.5">Catatan terakhir dari seluruh anggota keluarga</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateHistory()}
            className="min-h-[40px] px-2 text-xs font-semibold text-[#0F766E] hover:underline inline-flex items-center gap-0.5 whitespace-nowrap"
          >
            <span>Lihat semua</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {recentTransactions.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-medium text-slate-700">Belum ada transaksi tercatat</p>
            <p className="text-xs text-slate-500 mt-1">
              Ketuk tombol + Catat di bawah layar untuk mencatat transaksi pertama Anda hari ini.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentTransactions.map((tx) => {
              const cat = catMap.get(tx.categoryId);
              const isIncome = tx.type === 'income';
              return (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => onEditTransaction(tx)}
                  className="w-full min-h-[64px] py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 rounded-xl px-2 -mx-2 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-full text-white flex items-center justify-center shrink-0"
                      style={{ backgroundColor: cat?.color || (isIncome ? '#047857' : '#64748B') }}
                    >
                      <CategoryIcon name={cat?.icon || (isIncome ? 'wallet' : 'receipt')} className="w-4.5 h-4.5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {tx.merchant || tx.note || tx.categoryName}
                      </p>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {tx.categoryName}
                        {tx.accountName ? ` · ${tx.accountName}` : ''}
                        {' · '}
                        {tx.profileName} · {formatDateID(tx.date)}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`text-sm font-semibold font-mono tabular-nums ${
                        isIncome ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {isIncome ? '+' : '-'}
                      {formatRupiah(tx.amount)}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {tx.source === 'receipt'
                        ? 'Struk'
                        : tx.source === 'voice'
                          ? 'Suara'
                          : tx.source === 'statement'
                            ? 'e-Statement'
                            : 'Manual'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
