import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
  type DocumentSnapshot,
} from 'firebase/firestore';
import {
  BarChart3,
  Bell,
  History,
  Home,
  Loader2,
  Plus,
  Settings,
  Wallet,
  X,
} from 'lucide-react';
import { AuthGate, ProfileSwitcherModal } from './components/AuthGate';
import { CategoryIcon } from './components/CategoryIcon';
import { DashboardView } from './components/DashboardView';
import { HistoryView } from './components/HistoryView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { StatementImportModal } from './components/StatementImportModal';
import { TransactionModal } from './components/TransactionModal';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  batchImportTransactions,
  createHouseholdInvite,
  createNotificationIfNeeded,
  deleteAccount,
  deleteCategory,
  deleteHouseholdInvite,
  deleteNotification,
  deleteTransaction,
  evaluateBudgetAlert,
  fetchTransactionsByYear,
  fetchTransactionsPage,
  getHousehold,
  getHouseholdInvites,
  getHouseholdMembers,
  getUserHouseholdLink,
  markNotificationRead,
  saveAccount,
  saveCategory,
  saveHouseholdSettings,
  saveTransaction,
  seedDefaultAccounts,
  updateActiveProfileLink,
  updateHouseholdName,
  updateProfile,
  type SaveTransactionInput,
} from './services/firestoreService';
import {
  DEFAULT_PROFILES,
  type Account,
  type AppNotification,
  type Category,
  type FamilyProfile,
  type Household,
  type HouseholdInvite,
  type HouseholdMember,
  type HouseholdSettings,
  type NavTab,
  type Transaction,
  type UserHouseholdLink,
} from './types';
import { exportToExcel, exportToPDF } from './utils/export';
import { getCurrentYearKey, getTodayISO } from './utils/format';

interface ToastState {
  title: string;
  message: string;
  tone: 'info' | 'warning' | 'danger' | 'success';
}

const DEFAULT_SETTINGS: HouseholdSettings = {
  householdId: '',
  dailyReminderEnabled: true,
  dailyReminderTime: '20:00',
  budgetAlertEnabled: true,
  currency: 'IDR',
  updatedByUid: '',
};

function sendBrowserNotification(title: string, body: string) {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;
  try {
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.ready.then((reg) => {
        if (reg.showNotification) {
          void reg.showNotification(title, {
            body,
            icon: '/pwa-192x192.png',
            badge: '/pwa-192x192.png',
          });
        } else {
          new Notification(title, { body, icon: '/pwa-192x192.png' });
        }
      });
    } else {
      new Notification(title, { body, icon: '/pwa-192x192.png' });
    }
  } catch {
    // ignore notification API restrictions in some webviews
  }
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userLink, setUserLink] = useState<UserHouseholdLink | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);

  const [household, setHousehold] = useState<Household | null>(null);
  const [members, setMembers] = useState<HouseholdMember[]>([]);
  const [invites, setInvites] = useState<HouseholdInvite[]>([]);
  const [profiles, setProfiles] = useState<FamilyProfile[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [settings, setSettings] = useState<HouseholdSettings>(DEFAULT_SETTINGS);

  const [selectedYear, setSelectedYear] = useState(getCurrentYearKey());
  const [yearTransactions, setYearTransactions] = useState<Transaction[]>([]);
  const [historyItems, setHistoryItems] = useState<Transaction[]>([]);
  const [historyLastDoc, setHistoryLastDoc] = useState<DocumentSnapshot | null>(null);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [loadingMoreHistory, setLoadingMoreHistory] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [settingsSection, setSettingsSection] = useState<'categories' | 'accounts' | 'reminders' | 'family'>('categories');
  const [historyProfileFilter, setHistoryProfileFilter] = useState<string>('all');
  const [historyAccountFilter, setHistoryAccountFilter] = useState<string>('all');

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txModalMode, setTxModalMode] = useState<'manual' | 'receipt' | 'voice'>('manual');
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [statementModalOpen, setStatementModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [confirmDeleteCat, setConfirmDeleteCat] = useState<Category | null>(null);
  const [confirmDeleteAcc, setConfirmDeleteAcc] = useState<Account | null>(null);

  const showToast = useCallback((next: ToastState) => {
    setToast(next);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setUserLink(null);
        setHousehold(null);
        setProfiles([]);
        setCategories([]);
        setAccounts([]);
        setNotifications([]);
        setYearTransactions([]);
        setHistoryItems([]);
      }
    });
    return unsub;
  }, []);

  // Load user -> household link
  useEffect(() => {
    if (!authReady || !user) return;
    let cancelled = false;
    setLoadingWorkspace(true);
    void (async () => {
      try {
        const link = await getUserHouseholdLink(user.uid);
        if (!cancelled) setUserLink(link);
      } finally {
        if (!cancelled) setLoadingWorkspace(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  const householdId = userLink?.householdId || '';

  // Load household metadata + live small collections
  useEffect(() => {
    if (!authReady || !user || !householdId) return;

    void (async () => {
      const [hh, mems, invs] = await Promise.all([
        getHousehold(householdId),
        getHouseholdMembers(householdId),
        getHouseholdInvites(householdId),
      ]);
      setHousehold(hh);
      setMembers(mems);
      setInvites(invs);
    })();

    const unsubProfiles = onSnapshot(
      query(collection(db, 'households', householdId, 'profiles'), where('householdId', '==', householdId), limit(10)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as FamilyProfile);
        const order = { suami: 0, istri: 1, anak: 2 } as Record<string, number>;
        list.sort((a, b) => (order[a.id] ?? 9) - (order[b.id] ?? 9));
        setProfiles(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `households/${householdId}/profiles`),
    );

    const unsubCategories = onSnapshot(
      query(collection(db, 'households', householdId, 'categories'), where('householdId', '==', householdId), limit(50)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Category);
        list.sort((a, b) => {
          if (a.type !== b.type) return a.type === 'income' ? -1 : 1;
          return a.name.localeCompare(b.name);
        });
        setCategories(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `households/${householdId}/categories`),
    );

    const unsubAccounts = onSnapshot(
      query(collection(db, 'households', householdId, 'accounts'), where('householdId', '==', householdId), limit(50)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Account);
        const typeOrder = { cash: 0, bank: 1, ewallet: 2, other: 3 } as Record<string, number>;
        list.sort((a, b) => {
          const diff = (typeOrder[a.type] ?? 9) - (typeOrder[b.type] ?? 9);
          return diff !== 0 ? diff : a.name.localeCompare(b.name);
        });
        setAccounts(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `households/${householdId}/accounts`),
    );

    const unsubNotifications = onSnapshot(
      query(
        collection(db, 'households', householdId, 'notifications'),
        where('householdId', '==', householdId),
        limit(30),
      ),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as AppNotification);
        list.sort((a, b) => b.id.localeCompare(a.id));
        setNotifications(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `households/${householdId}/notifications`),
    );

    const unsubSettings = onSnapshot(
      doc(db, 'households', householdId, 'settings', 'preferences'),
      (snap) => {
        if (snap.exists()) {
          setSettings(snap.data() as HouseholdSettings);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `households/${householdId}/settings/preferences`),
    );

    return () => {
      unsubProfiles();
      unsubCategories();
      unsubAccounts();
      unsubNotifications();
      unsubSettings();
    };
  }, [authReady, user, householdId]);

  const reloadTransactions = useCallback(
    async (hid: string, year: string) => {
      if (!hid) return;
      const [yearItems, firstPage] = await Promise.all([
        fetchTransactionsByYear(hid, year),
        fetchTransactionsPage({ householdId: hid, pageSize: 25, lastDoc: null }),
      ]);
      setYearTransactions(yearItems);
      setHistoryItems(firstPage.items);
      setHistoryLastDoc(firstPage.lastDoc);
      setHistoryHasMore(firstPage.hasMore);
    },
    [],
  );

  useEffect(() => {
    if (!authReady || !user || !householdId) return;
    void reloadTransactions(householdId, selectedYear);
  }, [authReady, user, householdId, selectedYear, reloadTransactions]);

  const handleLoadMoreHistory = useCallback(() => {
    if (!householdId || !historyHasMore || loadingMoreHistory || !historyLastDoc) return;
    setLoadingMoreHistory(true);
    void (async () => {
      try {
        const nextPage = await fetchTransactionsPage({
          householdId,
          pageSize: 25,
          lastDoc: historyLastDoc,
        });
        setHistoryItems((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...nextPage.items.filter((i) => !seen.has(i.id))];
        });
        setHistoryLastDoc(nextPage.lastDoc);
        setHistoryHasMore(nextPage.hasMore);
      } finally {
        setLoadingMoreHistory(false);
      }
    })();
  }, [householdId, historyHasMore, loadingMoreHistory, historyLastDoc]);

  const activeProfile = useMemo<FamilyProfile>(() => {
    const found = profiles.find((p) => p.id === userLink?.activeProfileId);
    if (found) return found;
    if (profiles.length > 0) return profiles[0];
    return {
      id: DEFAULT_PROFILES[0].id,
      householdId,
      name: DEFAULT_PROFILES[0].name,
      roleLabel: DEFAULT_PROFILES[0].roleLabel,
      color: DEFAULT_PROFILES[0].color,
      avatarKey: DEFAULT_PROFILES[0].avatarKey,
    };
  }, [profiles, userLink?.activeProfileId, householdId]);

  const unreadCount = useMemo(() => notifications.filter((n) => !n.isRead).length, [notifications]);

  const allUniqueTransactions = useMemo(() => {
    const map = new Map<string, Transaction>();
    for (const tx of yearTransactions) map.set(tx.id, tx);
    for (const tx of historyItems) map.set(tx.id, tx);
    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  }, [yearTransactions, historyItems]);

  // Nightly 20:00 (or custom) daily reminder scheduler while app is active
  const triggerDailyReminder = useCallback(
    async (isTest = false) => {
      if (!householdId) return;
      const todayKey = getTodayISO();
      const title = 'Pengingat Catat Keuangan Malam';
      const message =
        'Sudah malam! Jangan lupa catat setiap pemasukan dan pengeluaran keluarga sekecil apa pun hari ini agar anggaran tetap terkendali.';
      if (!isTest) {
        const id = `daily_${todayKey.replace(/-/g, '')}`;
        await createNotificationIfNeeded({
          householdId,
          id,
          type: 'daily_reminder',
          title,
          message,
          monthKey: todayKey.slice(0, 7),
        });
        localStorage.setItem('kaskeluarga_last_reminder_date', todayKey);
      }
      showToast({ title, message, tone: 'info' });
      sendBrowserNotification(title, message);
    },
    [householdId, showToast],
  );

  useEffect(() => {
    if (!householdId || !settings.dailyReminderEnabled) return;
    const checkReminder = () => {
      const now = new Date();
      const [targetH, targetM] = (settings.dailyReminderTime || '20:00').split(':').map(Number);
      const todayKey = getTodayISO();
      const alreadySent = localStorage.getItem('kaskeluarga_last_reminder_date') === todayKey;
      const reachedTime =
        now.getHours() > (targetH ?? 20) ||
        (now.getHours() === (targetH ?? 20) && now.getMinutes() >= (targetM ?? 0));
      if (!alreadySent && reachedTime) {
        void triggerDailyReminder(false);
      }
    };
    checkReminder();
    const interval = window.setInterval(checkReminder, 60_000);
    return () => window.clearInterval(interval);
  }, [householdId, settings.dailyReminderEnabled, settings.dailyReminderTime, triggerDailyReminder]);

  const handleSaveTransaction = async (input: SaveTransactionInput) => {
    if (!householdId) return;
    const saved = await saveTransaction(householdId, input);

    // Optimistic state update
    setYearTransactions((prev) => {
      const exists = prev.some((t) => t.id === saved.id);
      let next = prev;
      if (saved.yearKey === selectedYear) {
        next = exists ? prev.map((t) => (t.id === saved.id ? saved : t)) : [saved, ...prev];
      } else if (exists) {
        next = prev.filter((t) => t.id !== saved.id);
      }
      return next.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
    });

    setHistoryItems((prev) => {
      const exists = prev.some((t) => t.id === saved.id);
      const next = exists ? prev.map((t) => (t.id === saved.id ? saved : t)) : [saved, ...prev];
      return next.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
    });

    // Check budget alert for expenses
    if (saved.type === 'expense') {
      const cat = categories.find((c) => c.id === saved.categoryId);
      if (cat) {
        const updatedList = yearTransactions.some((t) => t.id === saved.id)
          ? yearTransactions.map((t) => (t.id === saved.id ? saved : t))
          : [saved, ...yearTransactions];
        const alert = await evaluateBudgetAlert({
          householdId,
          category: cat,
          monthKey: saved.monthKey,
          allTransactions: updatedList,
          budgetAlertEnabled: settings.budgetAlertEnabled,
        });
        if (alert) {
          showToast({
            title: alert.title,
            message: alert.message,
            tone: alert.type === 'budget_exceeded' ? 'danger' : 'warning',
          });
          sendBrowserNotification(alert.title, alert.message);
          return;
        }
      }
    }

    showToast({
      title: input.id ? 'Transaksi diperbarui' : 'Transaksi tersimpan',
      message: `${saved.categoryName} · ${saved.profileName}`,
      tone: 'success',
    });
  };

  const handleDeleteTransaction = async (tx: Transaction) => {
    if (!householdId) return;
    await deleteTransaction(householdId, tx.id);
    setYearTransactions((prev) => prev.filter((t) => t.id !== tx.id));
    setHistoryItems((prev) => prev.filter((t) => t.id !== tx.id));
    showToast({
      title: 'Transaksi dihapus',
      message: `${tx.categoryName} berhasil dihapus.`,
      tone: 'info',
    });
  };

  const handleImportStatementTransactions = async (items: SaveTransactionInput[]) => {
    if (!householdId) return;
    const imported = await batchImportTransactions(householdId, items);
    await reloadTransactions(householdId, selectedYear);
    showToast({
      title: 'Import e-Statement berhasil',
      message: `${imported.length} transaksi telah ditambahkan ke buku kas keluarga.`,
      tone: 'success',
    });
  };

  const handleSelectProfile = (profile: FamilyProfile) => {
    if (!user || !userLink) return;
    setUserLink({ ...userLink, activeProfileId: profile.id });
    void updateActiveProfileLink(user.uid, profile.id);
    showToast({
      title: `Profil aktif: ${profile.name}`,
      message: `Transaksi baru akan dicatat atas nama ${profile.name}.`,
      tone: 'info',
    });
  };

  const handleExportExcel = (txs: Transaction[], label: string, multiplier = 1) => {
    exportToExcel({
      title: `Laporan Keuangan ${household?.name || 'Keluarga'}`,
      periodLabel: label,
      filename: `KasKeluarga_${label.replace(/\s+/g, '_')}.xlsx`,
      transactions: txs,
      categories,
      monthMultiplier: multiplier,
    });
    showToast({
      title: 'Excel berhasil diunduh',
      message: `${txs.length} transaksi diekspor ke file .xlsx.`,
      tone: 'success',
    });
  };

  const handleExportPDF = (txs: Transaction[], label: string, multiplier = 1) => {
    exportToPDF({
      title: 'Laporan Keuangan Keluarga',
      periodLabel: label,
      householdName: household?.name || 'Keluarga Saya',
      filename: `KasKeluarga_${label.replace(/\s+/g, '_')}.pdf`,
      transactions: txs,
      categories,
      monthMultiplier: multiplier,
    });
    showToast({
      title: 'PDF berhasil diunduh',
      message: `Laporan ${label} siap dicetak atau dibagikan.`,
      tone: 'success',
    });
  };

  const handleRequestNotificationPermission = async () => {
    if (typeof Notification === 'undefined') {
      showToast({
        title: 'Tidak didukung',
        message: 'Browser ini tidak mendukung notifikasi web.',
        tone: 'warning',
      });
      return;
    }
    const result = await Notification.requestPermission();
    showToast({
      title: result === 'granted' ? 'Notifikasi aktif' : 'Izin belum diberikan',
      message:
        result === 'granted'
          ? 'Pengingat jam 20:00 dan peringatan anggaran siap dikirim.'
          : 'Aktifkan izin notifikasi di pengaturan browser bila diperlukan.',
      tone: result === 'granted' ? 'success' : 'warning',
    });
  };

  const openNewTransaction = (mode: 'manual' | 'receipt' | 'voice' = 'manual') => {
    setEditingTx(null);
    setTxModalMode(mode);
    setTxModalOpen(true);
  };

  const handleEditTransaction = (tx: Transaction) => {
    setEditingTx(tx);
    setTxModalMode('manual');
    setTxModalOpen(true);
  };

  if (!authReady || loadingWorkspace) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex flex-col items-center justify-center gap-3 text-slate-600">
        <Loader2 className="w-7 h-7 animate-spin text-[#0F766E]" />
        <p className="text-sm font-medium">Memuat KasKeluarga...</p>
      </div>
    );
  }

  if (!user || !userLink) {
    return (
      <AuthGate
        user={user}
        onHouseholdReady={(link) => setUserLink(link)}
      />
    );
  }

  const navItems: Array<{ id: NavTab; label: string; icon: typeof Home }> = [
    { id: 'dashboard', label: 'Beranda', icon: Home },
    { id: 'history', label: 'Riwayat', icon: History },
    { id: 'reports', label: 'Laporan', icon: BarChart3 },
    { id: 'settings', label: 'Pengaturan', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#111827] flex flex-col">
      <OfflineIndicator />

      {/* Top Bar Contract: Single row, 3 zones (Brand — Nav links desktop — Profile action) */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 pt-safe">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Title */}
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className="inline-flex items-center gap-2 text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <Wallet className="w-5 h-5 text-[#0F766E]" />
            <span>KasKeluarga</span>
          </button>

          {/* Zone 2: Desktop Navigation Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    active
                      ? 'text-[#0F766E] border-[#0F766E] font-semibold'
                      : 'text-slate-600 border-transparent hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Active Profile & Alerts */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSettingsSection('reminders');
                setActiveTab('settings');
              }}
              className="relative min-w-[40px] min-h-[40px] rounded-xl text-slate-600 hover:bg-slate-100 flex items-center justify-center transition-colors"
              aria-label="Lihat pengingat dan notifikasi"
            >
              <Bell className="w-4.5 h-4.5" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setProfileModalOpen(true)}
              className="min-h-[40px] pl-1.5 pr-3 rounded-full border border-slate-200 bg-white hover:bg-slate-50 flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <span
                className="w-7 h-7 rounded-full text-white flex items-center justify-center shrink-0"
                style={{ backgroundColor: activeProfile.color }}
              >
                <CategoryIcon name={activeProfile.avatarKey} className="w-3.5 h-3.5" />
              </span>
              <span className="text-xs font-semibold text-slate-800 max-w-[80px] truncate">
                {activeProfile.name}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-32 lg:pb-24">
        {activeTab === 'dashboard' && (
          <DashboardView
            yearTransactions={yearTransactions}
            allLoadedTransactions={allUniqueTransactions}
            categories={categories}
            accounts={accounts}
            profiles={profiles}
            selectedYear={selectedYear}
            onEditTransaction={handleEditTransaction}
            onOpenNewTransaction={openNewTransaction}
            onOpenImportStatement={() => setStatementModalOpen(true)}
            onNavigateHistory={(profileFilter, accountFilter) => {
              setHistoryProfileFilter(profileFilter || 'all');
              setHistoryAccountFilter(accountFilter || 'all');
              setActiveTab('history');
            }}
            onNavigateSettings={(section) => {
              setSettingsSection(section || 'categories');
              setActiveTab('settings');
            }}
            onExportExcel={() => handleExportExcel(yearTransactions, `Tahun ${selectedYear}`, 12)}
          />
        )}

        {activeTab === 'history' && (
          <HistoryView
            transactions={historyItems}
            categories={categories}
            accounts={accounts}
            profiles={profiles}
            initialProfileFilter={historyProfileFilter}
            initialAccountFilter={historyAccountFilter}
            hasMore={historyHasMore}
            loadingMore={loadingMoreHistory}
            onLoadMore={handleLoadMoreHistory}
            onEditTransaction={handleEditTransaction}
            onExportExcel={(filtered, label) => handleExportExcel(filtered, label, 1)}
            onOpenImportStatement={() => setStatementModalOpen(true)}
          />
        )}

        {activeTab === 'reports' && (
          <ReportsView
            yearTransactions={yearTransactions}
            categories={categories}
            profiles={profiles}
            selectedYear={selectedYear}
            onChangeYear={setSelectedYear}
            onExportExcel={handleExportExcel}
            onExportPDF={handleExportPDF}
          />
        )}

        {activeTab === 'settings' && household && (
          <SettingsView
            initialSection={settingsSection}
            household={household}
            members={members}
            invites={invites}
            profiles={profiles}
            activeProfile={activeProfile}
            categories={categories}
            accounts={accounts}
            yearTransactions={yearTransactions}
            allLoadedTransactions={allUniqueTransactions}
            notifications={notifications}
            settings={settings}
            onSaveCategory={async (data) => {
              await saveCategory(householdId, data);
            }}
            onDeleteCategory={async (cat) => {
              setConfirmDeleteCat(cat);
            }}
            onSaveAccount={async (data) => {
              await saveAccount(householdId, data);
            }}
            onDeleteAccount={async (acc) => {
              setConfirmDeleteAcc(acc);
            }}
            onSeedDefaultAccounts={async () => {
              await seedDefaultAccounts(householdId);
            }}
            onOpenImportStatement={() => setStatementModalOpen(true)}
            onSaveSettings={async (updates) => {
              await saveHouseholdSettings(householdId, updates);
            }}
            onRequestNotificationPermission={handleRequestNotificationPermission}
            onTestReminder={() => void triggerDailyReminder(true)}
            onMarkNotificationRead={async (id) => {
              await markNotificationRead(householdId, id);
            }}
            onDeleteNotification={async (id) => {
              await deleteNotification(householdId, id);
            }}
            onUpdateHouseholdName={async (name) => {
              await updateHouseholdName(householdId, name);
              setHousehold((prev) => (prev ? { ...prev, name } : prev));
            }}
            onUpdateProfile={async (profileId, updates) => {
              await updateProfile(householdId, profileId, updates);
            }}
            onSwitchProfile={handleSelectProfile}
            onCreateInvite={async (email) => {
              const inv = await createHouseholdInvite(householdId, email);
              setInvites((prev) => [inv, ...prev]);
              return inv;
            }}
            onDeleteInvite={async (code) => {
              await deleteHouseholdInvite(householdId, code);
              setInvites((prev) => prev.filter((i) => i.code !== code));
            }}
            onSignOut={async () => {
              await signOut(auth);
            }}
          />
        )}
      </main>

      {/* Always-visible Floating Add Transaction Button across all pages & scrolling */}
      <button
        type="button"
        onClick={() => openNewTransaction('manual')}
        className="fixed bottom-[76px] md:bottom-8 right-4 md:right-8 z-40 h-14 px-5 rounded-full bg-[#0F766E] hover:bg-[#115E59] active:scale-[0.97] text-white font-semibold text-sm shadow-lg shadow-[#0F766E]/30 flex items-center gap-2 transition"
        aria-label="Tambah transaksi baru"
      >
        <Plus className="w-5 h-5" />
        <span>Catat</span>
      </button>

      {/* Mobile Fixed Bottom Navigation Tab Bar */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
        aria-label="Navigasi utama"
      >
        <div className="grid grid-cols-4 h-16 items-center">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`h-full min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors ${
                  active ? 'text-[#0F766E]' : 'text-slate-500'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={active ? 2.4 : 1.9} />
                <span className="text-[11px] font-medium leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Transaction Bottom Sheet */}
      <TransactionModal
        isOpen={txModalOpen}
        initialMode={txModalMode}
        editingTransaction={editingTx}
        categories={categories}
        accounts={accounts}
        profiles={profiles}
        activeProfile={activeProfile}
        onClose={() => setTxModalOpen(false)}
        onSave={handleSaveTransaction}
        onDelete={handleDeleteTransaction}
      />

      {/* e-Statement PDF Import & Reconciliation Modal */}
      <StatementImportModal
        isOpen={statementModalOpen}
        accounts={accounts}
        categories={categories}
        profiles={profiles}
        activeProfile={activeProfile}
        existingTransactions={allUniqueTransactions}
        onClose={() => setStatementModalOpen(false)}
        onImportTransactions={handleImportStatementTransactions}
        onSeedDefaultAccounts={async () => {
          await seedDefaultAccounts(householdId);
          showToast({
            title: 'Dompet default aktif',
            message: 'Cash, Bank, DANA, GoPay, dan ShopeePay siap dipakai.',
            tone: 'success',
          });
        }}
      />

      {/* Profile Switcher Modal */}
      <ProfileSwitcherModal
        isOpen={profileModalOpen}
        profiles={profiles}
        activeProfileId={activeProfile.id}
        onSelect={handleSelectProfile}
        onClose={() => setProfileModalOpen(false)}
      />

      {/* Delete Category Confirmation Dialog (never window.confirm) */}
      {confirmDeleteCat && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 animate-fade-in">
          <div className="w-full max-w-sm bg-white rounded-2xl p-6 shadow-xl space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Hapus Kategori?</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Kategori <strong>{confirmDeleteCat.name}</strong> akan dihapus dari daftar pilihan. Riwayat transaksi lama yang pernah memakai kategori ini tetap aman tersimpan.
            </p>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDeleteCat(null)}
                className="h-11 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = confirmDeleteCat;
                  setConfirmDeleteCat(null);
                  void deleteCategory(householdId, target.id).then(() => {
                    showToast({
                      title: 'Kategori dihapus',
                      message: `${target.name} telah dihapus.`,
                      tone: 'info',
                    });
                  });
                }}
                className="h-11 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700"
              >
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Account / Dompet Confirmation Dialog */}
      {confirmDeleteAcc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 animate-fade-in">
          <div className="w-full max-w-sm bg-white rounded-2xl p-6 shadow-xl space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Hapus Dompet?</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Dompet <strong>{confirmDeleteAcc.name}</strong> akan dihapus dari daftar pilihan. Riwayat transaksi lama yang pernah memakai dompet ini tetap aman tersimpan.
            </p>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDeleteAcc(null)}
                className="h-11 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = confirmDeleteAcc;
                  setConfirmDeleteAcc(null);
                  void deleteAccount(householdId, target.id).then(() => {
                    showToast({
                      title: 'Dompet dihapus',
                      message: `${target.name} telah dihapus.`,
                      tone: 'info',
                    });
                  });
                }}
                className="h-11 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700"
              >
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification Banner */}
      {toast && (
        <div
          className={`fixed top-16 right-4 left-4 sm:left-auto sm:w-96 z-50 rounded-2xl border p-4 shadow-lg flex items-start justify-between gap-3 animate-fade-in ${
            toast.tone === 'danger'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : toast.tone === 'warning'
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : toast.tone === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-white border-slate-200 text-slate-900'
          }`}
        >
          <div className="min-w-0">
            <p className="text-sm font-semibold">{toast.title}</p>
            <p className="text-xs mt-0.5 opacity-90 leading-relaxed">{toast.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center opacity-70 hover:opacity-100 shrink-0"
            aria-label="Tutup pemberitahuan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
