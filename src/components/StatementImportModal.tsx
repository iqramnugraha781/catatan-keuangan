import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import type {
  Account,
  Category,
  FamilyProfile,
  Transaction,
  TransactionType,
} from '../types';
import { ACCOUNT_TYPE_LABELS } from '../types';
import type { SaveTransactionInput } from '../services/firestoreService';
import { formatDateID, formatRupiah, getTodayISO } from '../utils/format';

interface ParsedStatementRow {
  date: string;
  description: string;
  merchant: string;
  amount: number;
  type: TransactionType;
  categoryName: string;
}

type MatchStatus = 'new' | 'similar' | 'matched';

interface ReconciledRow extends ParsedStatementRow {
  key: string;
  categoryId: string;
  selected: boolean;
  matchStatus: MatchStatus;
  matchDetail: string;
}

interface StatementImportModalProps {
  isOpen: boolean;
  accounts: Account[];
  categories: Category[];
  profiles: FamilyProfile[];
  activeProfile: FamilyProfile;
  existingTransactions: Transaction[];
  onClose: () => void;
  onImportTransactions: (items: SaveTransactionInput[]) => Promise<void>;
  onSeedDefaultAccounts?: () => Promise<void>;
}

function diffDays(dateA: string, dateB: string): number {
  const a = new Date(`${dateA}T00:00:00`).getTime();
  const b = new Date(`${dateB}T00:00:00`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 999;
  return Math.round(Math.abs(a - b) / (1000 * 60 * 60 * 24));
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file PDF.'));
    reader.readAsDataURL(file);
  });
}

export function StatementImportModal({
  isOpen,
  accounts,
  categories,
  profiles,
  activeProfile,
  existingTransactions,
  onClose,
  onImportTransactions,
  onSeedDefaultAccounts,
}: StatementImportModalProps) {
  const [accountId, setAccountId] = useState('');
  const [profileId, setProfileId] = useState(activeProfile.id);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [meta, setMeta] = useState<{
    bankOrWallet: string;
    statementPeriod: string;
    openingBalance: number | null;
    closingBalance: number | null;
  } | null>(null);
  const [rows, setRows] = useState<ReconciledRow[]>([]);
  const [filterMode, setFilterMode] = useState<'all' | MatchStatus>('all');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setMeta(null);
    setRows([]);
    setSelectedFile(null);
    setFilterMode('all');
    setProfileId(activeProfile.id);
    const defaultBank = accounts.find((a) => a.type === 'bank') || accounts[0];
    setAccountId(defaultBank?.id || '');
  }, [isOpen, accounts, activeProfile.id]);

  const findCategoryForRow = (categoryName: string, type: TransactionType): Category | undefined => {
    const list = categories.filter((c) => c.type === type);
    const norm = categoryName.trim().toLowerCase();
    return (
      list.find((c) => c.name.toLowerCase() === norm) ||
      list.find((c) => c.name.toLowerCase().includes(norm) || norm.includes(c.name.toLowerCase())) ||
      list.find((c) => c.name.toLowerCase() === 'lain-lain') ||
      list[0]
    );
  };

  const reconcileRows = (parsed: ParsedStatementRow[], targetAccountId: string): ReconciledRow[] => {
    const usedTxIds = new Set<string>();

    return parsed.map((item, idx) => {
      // Exact match: same type, exact amount, within 2 days, and same account (or legacy tx without accountId)
      const exactMatch = existingTransactions.find((tx) => {
        if (usedTxIds.has(tx.id)) return false;
        if (tx.type !== item.type || tx.amount !== item.amount) return false;
        if (diffDays(tx.date, item.date) > 2) return false;
        if (tx.accountId && targetAccountId && tx.accountId !== targetAccountId) return false;
        return true;
      });

      let matchStatus: MatchStatus = 'new';
      let matchDetail = '';

      if (exactMatch) {
        usedTxIds.add(exactMatch.id);
        matchStatus = 'matched';
        matchDetail = `Cocok: ${exactMatch.merchant || exactMatch.note || exactMatch.categoryName} (${formatDateID(exactMatch.date)})`;
      } else {
        const similarMatch = existingTransactions.find((tx) => {
          if (usedTxIds.has(tx.id)) return false;
          if (tx.amount !== item.amount) return false;
          return diffDays(tx.date, item.date) <= 4;
        });
        if (similarMatch) {
          matchStatus = 'similar';
          const accLabel = similarMatch.accountName ? ` · ${similarMatch.accountName}` : '';
          matchDetail = `Mirip: ${similarMatch.merchant || similarMatch.note || similarMatch.categoryName}${accLabel} (${formatDateID(similarMatch.date)})`;
        }
      }

      const cat = findCategoryForRow(item.categoryName, item.type);
      return {
        ...item,
        key: `stmt_${idx}_${item.date}_${item.amount}`,
        categoryId: cat?.id || '',
        categoryName: cat?.name || item.categoryName,
        selected: matchStatus === 'new',
        matchStatus,
        matchDetail,
      };
    });
  };

  const handleFileChange = (file: File | null) => {
    setErrorMsg('');
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMsg('Pilih file e-statement dengan format PDF (.pdf).');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setErrorMsg('Ukuran PDF maksimal 12 MB. Gunakan e-statement bulanan agar lebih ringan.');
      return;
    }
    setSelectedFile(file);
  };

  const handleParse = async () => {
    if (!selectedFile) {
      setErrorMsg('Pilih file PDF e-statement terlebih dahulu.');
      return;
    }
    setErrorMsg('');
    setParsing(true);
    try {
      const pdfBase64 = await fileToBase64(selectedFile);
      const targetAccount = accounts.find((a) => a.id === accountId);

      const response = await fetch('/api/parse-estatement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pdfBase64,
          accountName: targetAccount?.name || '',
          accountType: targetAccount?.type || '',
          todayDate: getTodayISO(),
          categories: categories.map((c) => ({ name: c.name, type: c.type })),
        }),
      });

      const data = (await response.json()) as {
        error?: string;
        bankOrWallet?: string;
        statementPeriod?: string;
        openingBalance?: number | null;
        closingBalance?: number | null;
        transactions?: ParsedStatementRow[];
      };

      if (!response.ok) {
        throw new Error(data.error || 'Gagal membaca e-statement PDF.');
      }

      const extracted = data.transactions || [];
      setMeta({
        bankOrWallet: data.bankOrWallet || targetAccount?.name || 'e-Statement',
        statementPeriod: data.statementPeriod || '',
        openingBalance: data.openingBalance ?? null,
        closingBalance: data.closingBalance ?? null,
      });

      // Auto-select matching wallet if user hasn't picked one or if bank name matches better?
      // Respect user's explicit selection so reconciliation stays predictable.
      setRows(reconcileRows(extracted, accountId));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca file PDF.');
    } finally {
      setParsing(false);
    }
  };

  const stats = useMemo(() => {
    let income = 0;
    let expense = 0;
    let newCount = 0;
    let similarCount = 0;
    let matchedCount = 0;
    let selectedCount = 0;
    for (const r of rows) {
      if (r.type === 'income') income += r.amount;
      else expense += r.amount;
      if (r.matchStatus === 'new') newCount += 1;
      else if (r.matchStatus === 'similar') similarCount += 1;
      else matchedCount += 1;
      if (r.selected) selectedCount += 1;
    }
    return { income, expense, newCount, similarCount, matchedCount, selectedCount };
  }, [rows]);

  const visibleRows = useMemo(() => {
    if (filterMode === 'all') return rows;
    return rows.filter((r) => r.matchStatus === filterMode);
  }, [rows, filterMode]);

  const handleImportSubmit = async () => {
    const chosen = rows.filter((r) => r.selected);
    if (chosen.length === 0) {
      setErrorMsg('Pilih minimal satu transaksi untuk diimpor.');
      return;
    }
    const targetProfile = profiles.find((p) => p.id === profileId) || activeProfile;
    const targetAccount = accounts.find((a) => a.id === accountId);

    setImporting(true);
    setErrorMsg('');
    try {
      const payload: SaveTransactionInput[] = chosen.map((r) => {
        const cat = categories.find((c) => c.id === r.categoryId) || findCategoryForRow(r.categoryName, r.type);
        return {
          type: r.type,
          amount: r.amount,
          categoryId: cat?.id || '',
          categoryName: cat?.name || r.categoryName,
          profileId: targetProfile.id,
          profileName: targetProfile.name,
          accountId: targetAccount?.id,
          accountName: targetAccount?.name,
          accountType: targetAccount?.type,
          merchant: r.merchant,
          note: r.description,
          date: r.date,
          source: 'statement',
        };
      });
      await onImportTransactions(payload);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengimpor transaksi.');
    } finally {
      setImporting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-sm sm:p-4 animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget && !parsing && !importing) onClose();
      }}
    >
      <div className="w-full sm:max-w-2xl max-h-[92vh] bg-white rounded-t-3xl sm:rounded-2xl shadow-xl flex flex-col overflow-hidden animate-sheet-up">
        {/* Header */}
        <div className="px-5 pt-3 pb-3 border-b border-slate-100 shrink-0">
          <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mb-3 sm:hidden" />
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center shrink-0">
                <FileText className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900 truncate">Import e-Statement (PDF)</h2>
                <p className="text-[11px] text-slate-500 truncate">
                  Cocokkan mutasi bank / e-wallet dengan catatan keluarga
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={parsing || importing}
              onClick={onClose}
              className="min-w-[40px] min-h-[40px] rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center"
              aria-label="Tutup modal import"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {errorMsg && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 leading-relaxed">
              {errorMsg}
            </div>
          )}

          {rows.length === 0 ? (
            <div className="space-y-4">
              {accounts.length === 0 && onSeedDefaultAccounts && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-amber-800">
                    Anda belum memiliki daftar dompet (Cash, Bank, DANA, GoPay, ShopeePay).
                  </p>
                  <button
                    type="button"
                    onClick={() => void onSeedDefaultAccounts()}
                    className="h-9 px-3 rounded-lg bg-amber-700 text-white text-xs font-semibold hover:bg-amber-800 whitespace-nowrap"
                  >
                    Aktifkan Dompet Default
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">
                    Dompet / Rekening Tujuan
                  </label>
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    disabled={accounts.length === 0}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:border-[#0F766E]"
                  >
                    {accounts.length === 0 ? (
                      <option value="">Tanpa dompet</option>
                    ) : (
                      accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} ({ACCOUNT_TYPE_LABELS[acc.type]})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">
                    Dicatat atas nama
                  </label>
                  <select
                    value={profileId}
                    onChange={(e) => setProfileId(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:border-[#0F766E]"
                  >
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  handleFileChange(file);
                  e.target.value = '';
                }}
              />

              <button
                type="button"
                disabled={parsing}
                onClick={() => fileInputRef.current?.click()}
                className="w-full rounded-2xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100/70 transition-colors p-7 text-center space-y-2.5"
              >
                <div className="w-12 h-12 rounded-2xl bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center mx-auto">
                  {parsing ? <Loader2 className="w-6 h-6 animate-spin" /> : <Upload className="w-6 h-6" />}
                </div>
                {selectedFile ? (
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{selectedFile.name}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {(selectedFile.size / 1024).toFixed(0)} KB · Ketuk untuk mengganti file
                    </p>
                  </div>
                ) : (
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Pilih File PDF e-Statement</p>
                    <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto leading-relaxed">
                      Mendukung mutasi BCA, Mandiri, BRI, BNI, BSI, SeaBank, Jago, DANA, GoPay, dan ShopeePay (PDF tanpa password, maks 12 MB).
                    </p>
                  </div>
                )}
              </button>

              {parsing && (
                <div className="rounded-xl bg-teal-50 border border-teal-200 px-4 py-3 text-xs text-teal-800 flex items-center gap-2.5">
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Sedang membaca mutasi dan mencocokkan dengan catatan yang sudah ada...</span>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Statement Summary */}
              {meta && (
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900">{meta.bankOrWallet}</p>
                      <p className="text-xs text-slate-500">
                        {meta.statementPeriod || 'Periode tidak tertulis'} · {rows.length} mutasi terbaca
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setRows([]);
                        setMeta(null);
                      }}
                      className="text-xs font-semibold text-[#0F766E] hover:underline"
                    >
                      Ganti PDF
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-200/70 text-xs">
                    <div>
                      <p className="text-slate-500">Pemasukan PDF</p>
                      <p className="font-mono font-semibold text-emerald-700 mt-0.5">
                        +{formatRupiah(stats.income)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Pengeluaran PDF</p>
                      <p className="font-mono font-semibold text-rose-700 mt-0.5">
                        -{formatRupiah(stats.expense)}
                      </p>
                    </div>
                    {meta.openingBalance !== null && (
                      <div>
                        <p className="text-slate-500">Saldo Awal</p>
                        <p className="font-mono font-semibold text-slate-800 mt-0.5">
                          {formatRupiah(meta.openingBalance)}
                        </p>
                      </div>
                    )}
                    {meta.closingBalance !== null && (
                      <div>
                        <p className="text-slate-500">Saldo Akhir</p>
                        <p className="font-mono font-semibold text-slate-800 mt-0.5">
                          {formatRupiah(meta.closingBalance)}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Filter & Bulk Select */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-[11px]">
                  {([
                    { id: 'all', label: `Semua (${rows.length})` },
                    { id: 'new', label: `Baru (${stats.newCount})` },
                    { id: 'similar', label: `Mirip (${stats.similarCount})` },
                    { id: 'matched', label: `Cocok (${stats.matchedCount})` },
                  ] as const).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFilterMode(tab.id)}
                      className={`px-2.5 py-1.5 rounded-md font-medium whitespace-nowrap transition-colors ${
                        filterMode === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => setRows((prev) => prev.map((r) => ({ ...r, selected: r.matchStatus === 'new' })))}
                    className="text-[#0F766E] hover:underline"
                  >
                    Pilih Baru
                  </button>
                  <span className="text-slate-300">·</span>
                  <button
                    type="button"
                    onClick={() => setRows((prev) => prev.map((r) => ({ ...r, selected: true })))}
                    className="text-slate-600 hover:text-slate-900"
                  >
                    Semua
                  </button>
                  <span className="text-slate-300">·</span>
                  <button
                    type="button"
                    onClick={() => setRows((prev) => prev.map((r) => ({ ...r, selected: false })))}
                    className="text-slate-600 hover:text-slate-900"
                  >
                    Batal
                  </button>
                </div>
              </div>

              {/* Row List */}
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                {visibleRows.map((row) => {
                  const typeCats = categories.filter((c) => c.type === row.type);
                  return (
                    <div
                      key={row.key}
                      className={`p-3.5 transition-colors ${
                        row.selected ? 'bg-teal-50/35' : 'bg-white'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={row.selected}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setRows((prev) =>
                              prev.map((item) => (item.key === row.key ? { ...item, selected: checked } : item)),
                            );
                          }}
                          className="mt-1 w-4.5 h-4.5 accent-[#0F766E] shrink-0"
                        />

                        <div className="flex-1 min-w-0 space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900 truncate">
                                {row.merchant || row.description || 'Transaksi'}
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                {formatDateID(row.date)}
                                {' · '}
                                <span
                                  className={
                                    row.matchStatus === 'matched'
                                      ? 'text-slate-500 font-medium'
                                      : row.matchStatus === 'similar'
                                        ? 'text-amber-700 font-semibold'
                                        : 'text-emerald-700 font-semibold'
                                  }
                                >
                                  {row.matchStatus === 'matched'
                                    ? 'Cocok'
                                    : row.matchStatus === 'similar'
                                      ? 'Mirip'
                                      : 'Baru'}
                                </span>
                              </p>
                            </div>

                            <p
                              className={`text-sm font-semibold font-mono tabular-nums whitespace-nowrap ${
                                row.type === 'income' ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {row.type === 'income' ? '+' : '-'}
                              {formatRupiah(row.amount)}
                            </p>
                          </div>

                          {row.description && row.merchant && (
                            <p className="text-[11px] text-slate-500 line-clamp-1">{row.description}</p>
                          )}

                          {row.matchDetail && (
                            <p className="text-[11px] inline-flex items-center gap-1 text-slate-600">
                              {row.matchStatus === 'matched' ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              ) : (
                                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                              )}
                              <span className="truncate">{row.matchDetail}</span>
                            </p>
                          )}

                          <div className="pt-0.5">
                            <select
                              value={row.categoryId}
                              onChange={(e) => {
                                const nextId = e.target.value;
                                const cat = categories.find((c) => c.id === nextId);
                                setRows((prev) =>
                                  prev.map((item) =>
                                    item.key === row.key
                                      ? { ...item, categoryId: nextId, categoryName: cat?.name || item.categoryName }
                                      : item,
                                  ),
                                );
                              }}
                              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:border-[#0F766E]"
                            >
                              {typeCats.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {visibleRows.length === 0 && (
                  <div className="p-6 text-center text-xs text-slate-500">
                    Tidak ada transaksi pada filter ini.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-100 bg-white shrink-0 pb-safe flex items-center gap-2.5">
          {rows.length === 0 ? (
            <button
              type="button"
              disabled={!selectedFile || parsing}
              onClick={() => void handleParse()}
              className="w-full h-12 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-50 inline-flex items-center justify-center gap-2"
            >
              {parsing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Menganalisis PDF...</span>
                </>
              ) : (
                <>
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Baca &amp; Cocokkan e-Statement</span>
                </>
              )}
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={importing}
                onClick={onClose}
                className="h-12 px-4 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Tutup
              </button>
              <button
                type="button"
                disabled={importing || stats.selectedCount === 0}
                onClick={() => void handleImportSubmit()}
                className="flex-1 h-12 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                {importing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Mengimpor...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Import {stats.selectedCount} Transaksi</span>
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
