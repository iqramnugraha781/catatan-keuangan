import { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  Copy,
  FileText,
  KeyRound,
  LogOut,
  Plus,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  ACCOUNT_ICON_OPTIONS,
  ACCOUNT_TYPE_LABELS,
  CATEGORY_COLOR_OPTIONS,
  CATEGORY_ICON_OPTIONS,
  type Account,
  type AccountType,
  type AppNotification,
  type Category,
  type FamilyProfile,
  type Household,
  type HouseholdInvite,
  type HouseholdMember,
  type HouseholdSettings,
  type Transaction,
  type TransactionType,
} from '../types';
import {
  formatInputNumber,
  formatMonthLabelID,
  formatRupiah,
  getCurrentMonthKey,
  hashPin,
  parseRupiahInput,
} from '../utils/format';
import { CategoryIcon } from './CategoryIcon';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  initialSection?: 'categories' | 'accounts' | 'reminders' | 'family';
  household: Household;
  members: HouseholdMember[];
  invites: HouseholdInvite[];
  profiles: FamilyProfile[];
  activeProfile: FamilyProfile;
  categories: Category[];
  accounts: Account[];
  yearTransactions: Transaction[];
  allLoadedTransactions: Transaction[];
  notifications: AppNotification[];
  settings: HouseholdSettings;
  onSaveCategory: (data: {
    id?: string;
    name: string;
    type: TransactionType;
    monthlyBudget: number;
    icon: string;
    color: string;
  }) => Promise<void>;
  onDeleteCategory: (cat: Category) => Promise<void>;
  onSaveAccount: (data: {
    id?: string;
    name: string;
    type: AccountType;
    initialBalance: number;
    icon: string;
    color: string;
  }) => Promise<void>;
  onDeleteAccount: (acc: Account) => Promise<void>;
  onSeedDefaultAccounts: () => Promise<void>;
  onOpenImportStatement: () => void;
  onSaveSettings: (updates: {
    dailyReminderEnabled: boolean;
    dailyReminderTime: string;
    budgetAlertEnabled: boolean;
  }) => Promise<void>;
  onRequestNotificationPermission: () => Promise<void>;
  onTestReminder: () => void;
  onMarkNotificationRead: (id: string) => Promise<void>;
  onDeleteNotification: (id: string) => Promise<void>;
  onUpdateHouseholdName: (name: string) => Promise<void>;
  onUpdateProfile: (profileId: string, updates: { name?: string; pinHash?: string }) => Promise<void>;
  onSwitchProfile: (profile: FamilyProfile) => void;
  onCreateInvite: (email: string) => Promise<HouseholdInvite>;
  onDeleteInvite: (code: string) => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function SettingsView({
  initialSection = 'categories',
  household,
  members,
  invites,
  profiles,
  activeProfile,
  categories,
  accounts,
  yearTransactions,
  allLoadedTransactions,
  notifications,
  settings,
  onSaveCategory,
  onDeleteCategory,
  onSaveAccount,
  onDeleteAccount,
  onSeedDefaultAccounts,
  onOpenImportStatement,
  onSaveSettings,
  onRequestNotificationPermission,
  onTestReminder,
  onMarkNotificationRead,
  onDeleteNotification,
  onUpdateHouseholdName,
  onUpdateProfile,
  onSwitchProfile,
  onCreateInvite,
  onDeleteInvite,
  onSignOut,
}: SettingsViewProps) {
  const [section, setSection] = useState<'categories' | 'accounts' | 'reminders' | 'family'>(initialSection);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  // Category form state
  const [catName, setCatName] = useState('');
  const [catType, setCatType] = useState<TransactionType>('expense');
  const [catBudget, setCatBudget] = useState(0);
  const [catIcon, setCatIcon] = useState('shopping-cart');
  const [catColor, setCatColor] = useState('#0F766E');
  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
  const [editingBudgetValue, setEditingBudgetValue] = useState(0);

  // Account / Wallet form state
  const [accEditingId, setAccEditingId] = useState<string | null>(null);
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<AccountType>('ewallet');
  const [accInitialBalance, setAccInitialBalance] = useState(0);
  const [accIcon, setAccIcon] = useState('smartphone');
  const [accColor, setAccColor] = useState('#0F766E');

  // Reminder state
  const [reminderEnabled, setReminderEnabled] = useState(settings.dailyReminderEnabled);
  const [reminderTime, setReminderTime] = useState(settings.dailyReminderTime || '20:00');
  const [budgetAlertEnabled, setBudgetAlertEnabled] = useState(settings.budgetAlertEnabled);

  // Family state
  const [hhName, setHhName] = useState(household.name);
  const [inviteEmail, setInviteEmail] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [profileNameDraft, setProfileNameDraft] = useState('');
  const [profilePinDraft, setProfilePinDraft] = useState('');

  const currentMonthKey = getCurrentMonthKey();

  const flash = (msg: string) => {
    setErrorMsg('');
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 3000);
  };

  const spentByCategory = (catId: string) =>
    yearTransactions
      .filter((t) => t.type === 'expense' && t.categoryId === catId && t.monthKey === currentMonthKey)
      .reduce((s, t) => s + t.amount, 0);

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    setErrorMsg('');
    try {
      await onSaveCategory({
        name: catName.trim(),
        type: catType,
        monthlyBudget: catType === 'expense' ? catBudget : 0,
        icon: catIcon,
        color: catColor,
      });
      setCatName('');
      setCatBudget(0);
      flash('Kategori baru berhasil ditambahkan.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menambah kategori.');
    }
  };

  const handleSaveBudget = async (cat: Category) => {
    setErrorMsg('');
    try {
      await onSaveCategory({
        id: cat.id,
        name: cat.name,
        type: cat.type,
        monthlyBudget: editingBudgetValue,
        icon: cat.icon,
        color: cat.color,
      });
      setEditingBudgetId(null);
      flash(`Anggaran ${cat.name} berhasil diperbarui.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan anggaran.');
    }
  };

  const handleSaveReminderSettings = async () => {
    setErrorMsg('');
    try {
      await onSaveSettings({
        dailyReminderEnabled: reminderEnabled,
        dailyReminderTime: reminderTime,
        budgetAlertEnabled,
      });
      flash('Pengaturan pengingat berhasil disimpan.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    }
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      await onCreateInvite(inviteEmail);
      setInviteEmail('');
      flash('Kode undangan berhasil dibuat.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat undangan.');
    }
  };

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmitAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accName.trim()) return;
    setErrorMsg('');
    try {
      await onSaveAccount({
        id: accEditingId || undefined,
        name: accName.trim(),
        type: accType,
        initialBalance: accInitialBalance,
        icon: accIcon,
        color: accColor,
      });
      flash(accEditingId ? 'Dompet berhasil diperbarui.' : 'Dompet baru berhasil ditambahkan.');
      setAccEditingId(null);
      setAccName('');
      setAccType('ewallet');
      setAccInitialBalance(0);
      setAccIcon('smartphone');
      setAccColor('#0F766E');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan dompet.');
    }
  };

  const accountBalance = (acc: Account) => {
    const txs = allLoadedTransactions.filter((t) => t.accountId === acc.id);
    const inc = txs.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
    const exp = txs.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    return acc.initialBalance + inc - exp;
  };

  const notificationPermission =
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="bg-white border border-slate-200 rounded-2xl p-1.5 grid grid-cols-4 gap-1">
        <button
          type="button"
          onClick={() => setSection('categories')}
          className={`h-10 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
            section === 'categories' ? 'bg-[#0F766E] text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          Kategori
        </button>
        <button
          type="button"
          onClick={() => setSection('accounts')}
          className={`h-10 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
            section === 'accounts' ? 'bg-[#0F766E] text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          Dompet
        </button>
        <button
          type="button"
          onClick={() => setSection('reminders')}
          className={`h-10 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
            section === 'reminders' ? 'bg-[#0F766E] text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          Pengingat
        </button>
        <button
          type="button"
          onClick={() => setSection('family')}
          className={`h-10 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
            section === 'family' ? 'bg-[#0F766E] text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          Keluarga
        </button>
      </div>

      {feedback && (
        <div className="rounded-xl bg-teal-50 border border-teal-200 px-4 py-2.5 text-xs font-medium text-teal-800">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-medium text-rose-700">
          {errorMsg}
        </div>
      )}

      {/* CATEGORIES & BUDGET */}
      {section === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Add Category Form */}
          <form
            onSubmit={(e) => void handleAddCategory(e)}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
          >
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Tambah Kategori Baru</h3>
              <p className="text-xs text-slate-500 mt-0.5">Tambahkan kategori pemasukan atau pengeluaran keluarga.</p>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setCatType('expense')}
                className={`h-9 rounded-lg text-xs font-semibold transition-colors ${
                  catType === 'expense' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Pengeluaran
              </button>
              <button
                type="button"
                onClick={() => setCatType('income')}
                className={`h-9 rounded-lg text-xs font-semibold transition-colors ${
                  catType === 'income' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Pemasukan
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Nama Kategori</label>
              <input
                type="text"
                required
                maxLength={50}
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Contoh: Pendidikan, Kesehatan, Investasi"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#0F766E]"
              />
            </div>

            {catType === 'expense' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Budget Bulanan (Rp)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={formatInputNumber(catBudget)}
                  onChange={(e) => setCatBudget(parseRupiahInput(e.target.value))}
                  placeholder="0 (tanpa batas)"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0F766E]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Ikon</label>
              <div className="grid grid-cols-8 gap-1.5">
                {CATEGORY_ICON_OPTIONS.map((icon) => (
                  <button
                    key={icon}
                    type="button"
                    onClick={() => setCatIcon(icon)}
                    className={`h-9 rounded-lg border flex items-center justify-center transition ${
                      catIcon === icon ? 'border-[#0F766E] bg-[#0F766E]/10 text-[#0F766E]' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <CategoryIcon name={icon} className="w-4 h-4" />
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Warna</label>
              <div className="flex flex-wrap gap-2">
                {CATEGORY_COLOR_OPTIONS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setCatColor(color)}
                    className={`w-7 h-7 rounded-full transition ${
                      catColor === color ? 'ring-2 ring-offset-2 ring-slate-900' : ''
                    }`}
                    style={{ backgroundColor: color }}
                    aria-label={`Pilih warna ${color}`}
                  />
                ))}
              </div>
            </div>

            <button
              type="submit"
              className="w-full h-11 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] inline-flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Kategori</span>
            </button>
          </form>

          {/* Category List */}
          <div className="lg:col-span-7 space-y-4">
            {(['expense', 'income'] as const).map((groupType) => {
              const list = categories.filter((c) => c.type === groupType);
              return (
                <div key={groupType} className="bg-white border border-slate-200 rounded-2xl p-5">
                  <h3 className="text-sm font-semibold text-slate-900 mb-1">
                    {groupType === 'expense' ? 'Kategori Pengeluaran & Budget' : 'Kategori Pemasukan'}
                  </h3>
                  {groupType === 'expense' && (
                    <p className="text-xs text-slate-500 mb-3">
                      Pemakaian bulan {formatMonthLabelID(currentMonthKey)} dibandingkan batas anggaran
                    </p>
                  )}
                  <div className="divide-y divide-slate-100">
                    {list.map((cat) => {
                      const spent = groupType === 'expense' ? spentByCategory(cat.id) : 0;
                      const pct = cat.monthlyBudget > 0 ? Math.round((spent / cat.monthlyBudget) * 100) : 0;
                      const isEditing = editingBudgetId === cat.id;

                      return (
                        <div key={cat.id} className="py-3 space-y-2">
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className="w-9 h-9 rounded-full text-white flex items-center justify-center shrink-0"
                                style={{ backgroundColor: cat.color }}
                              >
                                <CategoryIcon name={cat.icon} className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-slate-900 truncate">{cat.name}</p>
                                {groupType === 'expense' && (
                                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                                    Terpakai {formatRupiah(spent)}
                                    {cat.monthlyBudget > 0 ? ` / ${formatRupiah(cat.monthlyBudget)} (${pct}%)` : ' · Tanpa batas'}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {groupType === 'expense' && !isEditing && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingBudgetId(cat.id);
                                    setEditingBudgetValue(cat.monthlyBudget);
                                  }}
                                  className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                                >
                                  Budget
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  void onDeleteCategory(cat);
                                }}
                                className="min-w-[36px] min-h-[36px] rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 flex items-center justify-center transition-colors"
                                aria-label={`Hapus ${cat.name}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {groupType === 'expense' && cat.monthlyBudget > 0 && !isEditing && (
                            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${Math.min(pct, 100)}%`,
                                  backgroundColor: pct >= 100 ? '#BE123C' : pct >= 80 ? '#B45309' : '#0F766E',
                                }}
                              />
                            </div>
                          )}

                          {isEditing && (
                            <div className="flex items-center gap-2 pt-1">
                              <input
                                type="text"
                                inputMode="numeric"
                                autoFocus
                                value={formatInputNumber(editingBudgetValue)}
                                onChange={(e) => setEditingBudgetValue(parseRupiahInput(e.target.value))}
                                placeholder="0 = tanpa batas"
                                className="flex-1 h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0F766E]"
                              />
                              <button
                                type="button"
                                onClick={() => void handleSaveBudget(cat)}
                                className="h-10 px-3.5 rounded-xl bg-[#0F766E] text-white text-xs font-semibold"
                              >
                                Simpan
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingBudgetId(null)}
                                className="h-10 px-3 rounded-xl border border-slate-200 text-xs font-medium text-slate-600"
                              >
                                Batal
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ACCOUNTS / DOMPET */}
      {section === 'accounts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Add/Edit Wallet Form */}
          <form
            onSubmit={(e) => void handleSubmitAccount(e)}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {accEditingId ? 'Ubah Dompet / Rekening' : 'Tambah Dompet / Rekening'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pisahkan Cash, Bank, DANA, GoPay, ShopeePay, OVO, atau dompet lainnya.
                </p>
              </div>
              {accEditingId && (
                <button
                  type="button"
                  onClick={() => {
                    setAccEditingId(null);
                    setAccName('');
                    setAccType('ewallet');
                    setAccInitialBalance(0);
                    setAccIcon('smartphone');
                    setAccColor('#0F766E');
                  }}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900"
                >
                  Batal
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Nama Dompet / Bank</label>
              <input
                type="text"
                required
                maxLength={50}
                value={accName}
                onChange={(e) => setAccName(e.target.value)}
                placeholder="Contoh: BCA, Mandiri, OVO, LinkAja, Kas Rumah"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#0F766E]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Jenis</label>
              <select
                value={accType}
                onChange={(e) => setAccType(e.target.value as AccountType)}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:border-[#0F766E]"
              >
                <option value="cash">Tunai / Cash</option>
                <option value="bank">Bank</option>
                <option value="ewallet">E-Wallet (DANA, GoPay, ShopeePay, dll.)</option>
                <option value="other">Lainnya</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Saldo Awal (Rp)</label>
              <input
                type="text"
                inputMode="numeric"
                value={formatInputNumber(accInitialBalance)}
                onChange={(e) => setAccInitialBalance(parseRupiahInput(e.target.value))}
                placeholder="0"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0F766E]"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Opsional, untuk menyesuaikan saldo awal sebelum pencatatan di KasKeluarga.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Ikon</label>
              <div className="grid grid-cols-5 gap-1.5">
                {ACCOUNT_ICON_OPTIONS.map((icon) => (
                  <button
                    key={icon}
                    type="button"
                    onClick={() => setAccIcon(icon)}
                    className={`h-10 rounded-lg border flex items-center justify-center transition ${
                      accIcon === icon
                        ? 'border-[#0F766E] bg-[#0F766E]/10 text-[#0F766E]'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <CategoryIcon name={icon} className="w-4.5 h-4.5" />
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Warna</label>
              <div className="flex flex-wrap gap-2">
                {CATEGORY_COLOR_OPTIONS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setAccColor(color)}
                    className={`w-7 h-7 rounded-full transition ${
                      accColor === color ? 'ring-2 ring-offset-2 ring-slate-900' : ''
                    }`}
                    style={{ backgroundColor: color }}
                    aria-label={`Pilih warna ${color}`}
                  />
                ))}
              </div>
            </div>

            <button
              type="submit"
              className="w-full h-11 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] inline-flex items-center justify-center gap-2"
            >
              {accEditingId ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              <span>{accEditingId ? 'Simpan Perubahan' : 'Tambah Dompet'}</span>
            </button>
          </form>

          {/* Wallet List & e-Statement trigger */}
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Daftar Dompet &amp; Sumber Dana</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Saldo dihitung dari saldo awal ditambah transaksi yang tercatat pada dompet tersebut.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenImportStatement}
                  className="h-9 px-3 rounded-xl border border-[#0F766E] text-[#0F766E] text-xs font-semibold hover:bg-[#0F766E]/5 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Import e-Statement</span>
                </button>
              </div>

              {accounts.length === 0 ? (
                <div className="py-8 text-center space-y-3 border-t border-slate-100">
                  <p className="text-xs text-slate-600">
                    Belum ada dompet yang aktif. Aktifkan daftar default (Cash, Bank, DANA, GoPay, ShopeePay) dengan satu ketukan.
                  </p>
                  <button
                    type="button"
                    onClick={() => void onSeedDefaultAccounts().then(() => flash('5 dompet default berhasil diaktifkan.'))}
                    className="h-10 px-4 rounded-xl bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#115E59]"
                  >
                    Aktifkan Dompet Default
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {accounts.map((acc) => {
                    const bal = accountBalance(acc);
                    return (
                      <div key={acc.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="w-10 h-10 rounded-full text-white flex items-center justify-center shrink-0"
                            style={{ backgroundColor: acc.color }}
                          >
                            <CategoryIcon name={acc.icon} className="w-4.5 h-4.5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 truncate">{acc.name}</p>
                            <p className="text-xs text-slate-500 font-mono tabular-nums truncate">
                              {ACCOUNT_TYPE_LABELS[acc.type]} · Awal {formatRupiah(acc.initialBalance)}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`text-sm font-bold font-mono tabular-nums ${
                              bal < 0 ? 'text-rose-700' : 'text-slate-900'
                            }`}
                          >
                            {bal < 0 ? '-' : ''}
                            {formatRupiah(Math.abs(bal))}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setAccEditingId(acc.id);
                              setAccName(acc.name);
                              setAccType(acc.type);
                              setAccInitialBalance(acc.initialBalance);
                              setAccIcon(acc.icon);
                              setAccColor(acc.color);
                            }}
                            className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Ubah
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteAccount(acc)}
                            className="min-w-[34px] min-h-[34px] rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 flex items-center justify-center transition-colors"
                            aria-label={`Hapus ${acc.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* REMINDERS & NOTIFICATIONS */}
      {section === 'reminders' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Pengingat Harian & Anggaran</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Selalu ingatkan keluarga untuk mencatat setiap transaksi sekecil apa pun.
              </p>
            </div>

            <div className="space-y-3 pt-1">
              <label className="flex items-center justify-between gap-3 py-2 cursor-pointer">
                <div>
                  <p className="text-sm font-medium text-slate-900">Pengingat malam harian</p>
                  <p className="text-xs text-slate-500">Kirim pengingat setiap malam untuk rekap transaksi</p>
                </div>
                <input
                  type="checkbox"
                  checked={reminderEnabled}
                  onChange={(e) => setReminderEnabled(e.target.checked)}
                  className="w-5 h-5 accent-[#0F766E]"
                />
              </label>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Jam Pengingat</label>
                <input
                  type="time"
                  value={reminderTime}
                  onChange={(e) => setReminderTime(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 font-mono text-sm focus:outline-none focus:border-[#0F766E]"
                />
                <p className="text-[11px] text-slate-400 mt-1">Default: 20:00 (jam 8 malam).</p>
              </div>

              <label className="flex items-center justify-between gap-3 py-2 border-t border-slate-100 cursor-pointer">
                <div>
                  <p className="text-sm font-medium text-slate-900">Peringatan batas anggaran</p>
                  <p className="text-xs text-slate-500">Beri tahu saat kategori mencapai 80% atau melewati 100%</p>
                </div>
                <input
                  type="checkbox"
                  checked={budgetAlertEnabled}
                  onChange={(e) => setBudgetAlertEnabled(e.target.checked)}
                  className="w-5 h-5 accent-[#0F766E]"
                />
              </label>
            </div>

            <button
              type="button"
              onClick={() => void handleSaveReminderSettings()}
              className="w-full h-11 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59]"
            >
              Simpan Pengaturan
            </button>

            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600">Izin notifikasi perangkat</span>
                <span className="font-semibold text-slate-900">
                  {notificationPermission === 'granted'
                    ? 'Aktif'
                    : notificationPermission === 'denied'
                      ? 'Diblokir'
                      : notificationPermission === 'unsupported'
                        ? 'Tidak didukung'
                        : 'Belum aktif'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {notificationPermission !== 'granted' && notificationPermission !== 'unsupported' && (
                  <button
                    type="button"
                    onClick={() => void onRequestNotificationPermission()}
                    className="h-10 rounded-xl border border-[#0F766E] text-[#0F766E] text-xs font-semibold hover:bg-[#0F766E]/5"
                  >
                    Izinkan Notifikasi
                  </button>
                )}
                <button
                  type="button"
                  onClick={onTestReminder}
                  className={`h-10 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 ${
                    notificationPermission === 'granted' || notificationPermission === 'unsupported' ? 'col-span-2' : ''
                  }`}
                >
                  Tes Pengingat Sekarang
                </button>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Pada web/PWA tanpa server push eksternal, pengingat otomatis jam {reminderTime} dikirim saat aplikasi terbuka atau berada di tab aktif.
              </p>
            </div>
          </div>

          {/* Notification Center */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#0F766E]" />
                <h3 className="text-sm font-semibold text-slate-900">Riwayat Notifikasi</h3>
              </div>
              <span className="text-xs text-slate-500">
                {notifications.filter((n) => !n.isRead).length} belum dibaca
              </span>
            </div>

            {notifications.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Belum ada peringatan anggaran atau pengingat malam.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {notifications.map((n) => (
                  <div key={n.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className={`text-sm font-semibold ${n.type === 'budget_exceeded' ? 'text-rose-700' : n.type === 'budget_warning' ? 'text-amber-700' : 'text-slate-900'}`}>
                        {n.title}
                        {!n.isRead && <span className="ml-2 text-[11px] font-medium text-[#0F766E]">· Baru</span>}
                      </p>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">{n.message}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {!n.isRead && (
                        <button
                          type="button"
                          onClick={() => void onMarkNotificationRead(n.id)}
                          className="min-w-[36px] min-h-[36px] rounded-lg text-[#0F766E] hover:bg-teal-50 flex items-center justify-center"
                          aria-label="Tandai sudah dibaca"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void onDeleteNotification(n.id)}
                        className="min-w-[36px] min-h-[36px] rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 flex items-center justify-center"
                        aria-label="Hapus notifikasi"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* FAMILY & ACCOUNTS */}
      {section === 'family' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Household & Profiles */}
          <div className="lg:col-span-6 space-y-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900">Identitas Keluarga</h3>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={80}
                  value={hhName}
                  onChange={(e) => setHhName(e.target.value)}
                  className="flex-1 h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#0F766E]"
                />
                <button
                  type="button"
                  onClick={() => {
                    void onUpdateHouseholdName(hhName).then(() => flash('Nama keluarga diperbarui.'));
                  }}
                  className="h-11 px-4 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap"
                >
                  Simpan
                </button>
              </div>
              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <PWAInstallButton compact />
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="min-h-[40px] px-3.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 inline-flex items-center gap-1.5"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Keluar Akun</span>
                </button>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">Profil Anggota Keluarga</h3>
                <span className="text-xs text-slate-500">Hak akses sama</span>
              </div>
              <div className="divide-y divide-slate-100">
                {profiles.map((p) => {
                  const isEditing = editingProfileId === p.id;
                  const isActive = p.id === activeProfile.id;
                  return (
                    <div key={p.id} className="py-3 space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="w-10 h-10 rounded-full text-white flex items-center justify-center shrink-0"
                            style={{ backgroundColor: p.color }}
                          >
                            <CategoryIcon name={p.avatarKey} className="w-4.5 h-4.5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 truncate">
                              {p.name}
                              {isActive ? ' · Aktif' : ''}
                            </p>
                            <p className="text-xs text-slate-500">
                              {p.roleLabel} {p.pinHash ? '· PIN aktif' : '· Tanpa PIN'}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {!isActive && (
                            <button
                              type="button"
                              onClick={() => onSwitchProfile(p)}
                              className="min-h-[36px] px-2.5 rounded-lg bg-[#0F766E]/10 text-[#0F766E] text-xs font-semibold hover:bg-[#0F766E]/20"
                            >
                              Pakai
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProfileId(isEditing ? null : p.id);
                              setProfileNameDraft(p.name);
                              setProfilePinDraft('');
                            }}
                            className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Ubah
                          </button>
                        </div>
                      </div>

                      {isEditing && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          <input
                            type="text"
                            maxLength={40}
                            value={profileNameDraft}
                            onChange={(e) => setProfileNameDraft(e.target.value)}
                            placeholder="Nama tampilan"
                            className="h-10 px-3 rounded-xl border border-slate-300 text-xs focus:outline-none focus:border-[#0F766E]"
                          />
                          <input
                            type="password"
                            inputMode="numeric"
                            maxLength={6}
                            value={profilePinDraft}
                            onChange={(e) => setProfilePinDraft(e.target.value.replace(/\D/g, ''))}
                            placeholder="PIN baru (opsional)"
                            className="h-10 px-3 rounded-xl border border-slate-300 text-xs font-mono focus:outline-none focus:border-[#0F766E]"
                          />
                          <div className="sm:col-span-2 flex gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                void (async () => {
                                  const updates: { name?: string; pinHash?: string } = { name: profileNameDraft };
                                  if (profilePinDraft.length >= 4) {
                                    updates.pinHash = await hashPin(profilePinDraft);
                                  }
                                  await onUpdateProfile(p.id, updates);
                                  setEditingProfileId(null);
                                  flash(`Profil ${profileNameDraft} berhasil diperbarui.`);
                                })();
                              }}
                              className="h-9 px-4 rounded-xl bg-[#0F766E] text-white text-xs font-semibold"
                            >
                              Simpan Profil
                            </button>
                            {p.pinHash && (
                              <button
                                type="button"
                                onClick={() => {
                                  void onUpdateProfile(p.id, { pinHash: '' }).then(() => {
                                    setEditingProfileId(null);
                                    flash('PIN profil dihapus.');
                                  });
                                }}
                                className="h-9 px-3 rounded-xl border border-rose-200 text-rose-700 text-xs font-medium"
                              >
                                Hapus PIN
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Multi-device Invite */}
          <div className="lg:col-span-6 space-y-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-[#0F766E]" />
                <h3 className="text-sm font-semibold text-slate-900">Undang Akun Google Anggota Keluarga</h3>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Jika Suami, Istri, atau Anak memakai HP dan akun Google berbeda, masukkan email Google mereka untuk membuat kode undangan agar berbagi buku kas yang sama.
              </p>

              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-500">ID Keluarga</p>
                  <p className="text-xs font-mono font-semibold text-slate-900 truncate">{household.id}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText(household.id, 'hhid')}
                  className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 inline-flex items-center gap-1 shrink-0"
                >
                  {copiedKey === 'hhid' ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'hhid' ? 'Disalin' : 'Salin'}</span>
                </button>
              </div>

              <form onSubmit={(e) => void handleInviteSubmit(e)} className="flex gap-2">
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="email.keluarga@gmail.com"
                  className="flex-1 h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#0F766E]"
                />
                <button
                  type="submit"
                  className="h-11 px-4 rounded-xl bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#115E59] whitespace-nowrap"
                >
                  Buat Kode
                </button>
              </form>

              {invites.length > 0 && (
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <p className="text-xs font-medium text-slate-600">Daftar Kode Undangan</p>
                  {invites.map((inv) => (
                    <div key={inv.code} className="rounded-xl border border-slate-200 px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-mono font-semibold text-slate-900 inline-flex items-center gap-1.5">
                          <KeyRound className="w-3.5 h-3.5 text-[#0F766E]" />
                          {inv.code}
                          <span className="text-[11px] font-sans font-normal text-slate-500">
                            · {inv.used ? 'Sudah dipakai' : 'Aktif'}
                          </span>
                        </p>
                        <p className="text-slate-500 truncate">{inv.email}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {!inv.used && (
                          <button
                            type="button"
                            onClick={() =>
                              void copyText(
                                `ID Keluarga: ${household.id}\nKode Undangan: ${inv.code}`,
                                inv.code,
                              )
                            }
                            className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
                          >
                            {copiedKey === inv.code ? 'Disalin' : 'Salin'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void onDeleteInvite(inv.code)}
                          className="min-w-[34px] min-h-[34px] rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 flex items-center justify-center"
                          aria-label="Hapus undangan"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2.5">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#0F766E]" />
                <h3 className="text-sm font-semibold text-slate-900">Akun Terhubung ({members.length})</h3>
              </div>
              <div className="divide-y divide-slate-100">
                {members.map((m) => (
                  <div key={m.uid} className="py-2 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-900">{m.displayName}</span>
                    <span className="text-slate-500">{m.role === 'owner' ? 'Pembuat' : 'Anggota'}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
