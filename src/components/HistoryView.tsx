import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileText, Loader2, Search, SlidersHorizontal, X } from 'lucide-react';
import { ACCOUNT_TYPE_LABELS, type Account, type Category, type FamilyProfile, type Transaction } from '../types';
import { formatDateLongID, formatMonthLabelID, formatRupiah } from '../utils/format';
import { CategoryIcon } from './CategoryIcon';

interface HistoryViewProps {
  transactions: Transaction[];
  categories: Category[];
  accounts: Account[];
  profiles: FamilyProfile[];
  initialProfileFilter?: string;
  initialAccountFilter?: string;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onExportExcel: (filtered: Transaction[], label: string) => void;
  onOpenImportStatement?: () => void;
}

export function HistoryView({
  transactions,
  categories,
  accounts,
  profiles,
  initialProfileFilter = 'all',
  initialAccountFilter = 'all',
  hasMore,
  loadingMore,
  onLoadMore,
  onEditTransaction,
  onExportExcel,
  onOpenImportStatement,
}: HistoryViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [profileFilter, setProfileFilter] = useState(initialProfileFilter);
  const [accountFilter, setAccountFilter] = useState(initialAccountFilter);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [monthFilter, setMonthFilter] = useState('all');
  const [showFilters, setShowFilters] = useState(false);

  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setProfileFilter(initialProfileFilter);
  }, [initialProfileFilter]);

  useEffect(() => {
    setAccountFilter(initialAccountFilter);
    if (initialAccountFilter !== 'all') setShowFilters(true);
  }, [initialAccountFilter]);

  useEffect(() => {
    if (!hasMore || loadingMore) return;
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          onLoadMore();
        }
      },
      { rootMargin: '160px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loadingMore, onLoadMore]);

  const monthOptions = useMemo(() => {
    const set = new Set<string>();
    transactions.forEach((t) => set.add(t.monthKey));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [transactions]);

  const catMap = useMemo(() => {
    const m = new Map<string, Category>();
    categories.forEach((c) => m.set(c.id, c));
    return m;
  }, [categories]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (profileFilter !== 'all' && tx.profileId !== profileFilter) return false;
      if (accountFilter !== 'all' && tx.accountId !== accountFilter) return false;
      if (categoryFilter !== 'all' && tx.categoryId !== categoryFilter) return false;
      if (monthFilter !== 'all' && tx.monthKey !== monthFilter) return false;
      if (q) {
        const hay = `${tx.note} ${tx.merchant} ${tx.categoryName} ${tx.profileName} ${tx.accountName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, search, typeFilter, profileFilter, accountFilter, categoryFilter, monthFilter]);

  const groupedByDate = useMemo(() => {
    const groups = new Map<string, Transaction[]>();
    for (const tx of filtered) {
      const list = groups.get(tx.date) || [];
      list.push(tx);
      groups.set(tx.date, list);
    }
    return Array.from(groups.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [filtered]);

  const totals = useMemo(() => {
    const income = filtered.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
    const expense = filtered.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    return { income, expense };
  }, [filtered]);

  const hasActiveFilter =
    typeFilter !== 'all' ||
    profileFilter !== 'all' ||
    accountFilter !== 'all' ||
    categoryFilter !== 'all' ||
    monthFilter !== 'all' ||
    search.trim() !== '';

  const resetFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setProfileFilter('all');
    setAccountFilter('all');
    setCategoryFilter('all');
    setMonthFilter('all');
  };

  return (
    <div className="space-y-4">
      {/* Search & Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari catatan, toko, kategori, atau anggota..."
              className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm text-slate-900 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              showFilters || hasActiveFilter
                ? 'border-[#0F766E] bg-[#0F766E]/10 text-[#0F766E]'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Filter</span>
          </button>
          {onOpenImportStatement && (
            <button
              type="button"
              onClick={onOpenImportStatement}
              className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              title="Import e-Statement PDF"
            >
              <FileText className="w-4 h-4 text-[#0F766E]" />
              <span className="hidden sm:inline">Import PDF</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onExportExcel(filtered, monthFilter === 'all' ? 'Semua Periode' : formatMonthLabelID(monthFilter))}
            className="min-h-[44px] px-3.5 rounded-xl bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#115E59] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">Excel</span>
          </button>
        </div>

        {/* Quick type segmented filter */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {([
              { id: 'all', label: 'Semua' },
              { id: 'expense', label: 'Pengeluaran' },
              { id: 'income', label: 'Pemasukan' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTypeFilter(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  typeFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 inline-flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              Reset filter
            </button>
          )}
        </div>

        {/* Expanded Filters */}
        {showFilters && (
          <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Dompet / Sumber Dana</label>
              <select
                value={accountFilter}
                onChange={(e) => setAccountFilter(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-900"
              >
                <option value="all">Semua dompet</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({ACCOUNT_TYPE_LABELS[a.type]})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Anggota Keluarga</label>
              <select
                value={profileFilter}
                onChange={(e) => setProfileFilter(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-900"
              >
                <option value="all">Semua anggota</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Kategori</label>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-900"
              >
                <option value="all">Semua kategori</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.type === 'income' ? 'Pemasukan' : 'Pengeluaran'})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Bulan</label>
              <select
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-900"
              >
                <option value="all">Semua bulan termuat</option>
                {monthOptions.map((mk) => (
                  <option key={mk} value={mk}>
                    {formatMonthLabelID(mk)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Filtered summary line */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-500">
            Menampilkan <strong className="text-slate-800">{filtered.length}</strong> transaksi
          </span>
          <div className="flex items-center gap-3 font-mono tabular-nums">
            <span className="text-emerald-700">+{formatRupiah(totals.income)}</span>
            <span className="text-rose-700">-{formatRupiah(totals.expense)}</span>
          </div>
        </div>
      </div>

      {/* Grouped List */}
      {groupedByDate.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
          <p className="text-sm font-semibold text-slate-800">Tidak ada transaksi ditemukan</p>
          <p className="text-xs text-slate-500 mt-1">
            Ubah kata kunci atau filter pencarian Anda, atau tambahkan transaksi baru.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByDate.map(([dateStr, items]) => {
            const dayNet = items.reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0);
            return (
              <div key={dateStr} className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">{formatDateLongID(dateStr)}</span>
                  <span className={`font-mono tabular-nums font-medium ${dayNet >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {dayNet >= 0 ? '+' : '-'}
                    {formatRupiah(Math.abs(dayNet))}
                  </span>
                </div>
                <div className="divide-y divide-slate-100 px-3">
                  {items.map((tx) => {
                    const cat = catMap.get(tx.categoryId);
                    const isIncome = tx.type === 'income';
                    return (
                      <button
                        key={tx.id}
                        type="button"
                        onClick={() => onEditTransaction(tx)}
                        className="w-full min-h-[64px] py-3 px-2 flex items-center justify-between gap-3 text-left hover:bg-slate-50 rounded-xl transition-colors"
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
                              {tx.profileName}
                              {tx.source !== 'manual'
                                ? ` · ${
                                    tx.source === 'receipt'
                                      ? 'Struk'
                                      : tx.source === 'voice'
                                        ? 'Suara'
                                        : 'e-Statement'
                                  }`
                                : ''}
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
                          {tx.merchant && tx.note && (
                            <p className="text-[11px] text-slate-400 max-w-[120px] truncate">{tx.note}</p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Lazy loading sentinel */}
      <div ref={sentinelRef} className="py-4 text-center">
        {loadingMore ? (
          <div className="inline-flex items-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-[#0F766E]" />
            <span>Memuat transaksi berikutnya...</span>
          </div>
        ) : hasMore ? (
          <button
            type="button"
            onClick={onLoadMore}
            className="h-11 px-5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            Muat lebih banyak transaksi
          </button>
        ) : transactions.length > 0 ? (
          <p className="text-xs text-slate-400">Seluruh transaksi sudah ditampilkan</p>
        ) : null}
      </div>
    </div>
  );
}
