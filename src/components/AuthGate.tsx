import { useState } from 'react';
import { signInWithPopup, type User } from 'firebase/auth';
import { ArrowRight, KeyRound, Lock, ShieldCheck, Users, Wallet, X } from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { initializeHousehold, joinHouseholdWithInvite } from '../services/firestoreService';
import type { FamilyProfile, UserHouseholdLink } from '../types';
import { getLocalFriendlyError, hashPin } from '../utils/format';
import { CategoryIcon } from './CategoryIcon';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthGateProps {
  user: User | null;
  onHouseholdReady: (link: UserHouseholdLink) => void;
  prefillJoin?: { householdId: string; code: string } | null;
}

export function AuthGate({ user, onHouseholdReady, prefillJoin }: AuthGateProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'create' | 'join'>(prefillJoin ? 'join' : 'create');
  const [householdName, setHouseholdName] = useState('Keluarga Saya');
  const [initialProfileId, setInitialProfileId] = useState<'suami' | 'istri' | 'anak'>('suami');
  const [joinHouseholdId, setJoinHouseholdId] = useState(prefillJoin?.householdId || '');
  const [joinInviteCode, setJoinInviteCode] = useState(prefillJoin?.code || '');

  const handleGoogleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(getLocalFriendlyError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleCreateHousehold = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError('');
    setLoading(true);
    try {
      const link = await initializeHousehold({
        uid: user.uid,
        displayName: user.displayName || 'Anggota Keluarga',
        householdName,
        initialProfileId,
      });
      onHouseholdReady(link);
    } catch (err) {
      setError(getLocalFriendlyError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleJoinHousehold = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError('');
    setLoading(true);
    try {
      const link = await joinHouseholdWithInvite({
        householdId: joinHouseholdId,
        inviteCode: joinInviteCode,
        displayName: user.displayName || 'Anggota Keluarga',
        preferredProfileId: initialProfileId,
      });
      onHouseholdReady(link);
    } catch (err) {
      setError(getLocalFriendlyError(err));
    } finally {
      setLoading(false);
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex flex-col justify-center items-center px-5 py-10">
        <div className="w-full max-w-4xl grid lg:grid-cols-12 gap-8 items-stretch">
          {/* Left Hero / Brand */}
          <div className="lg:col-span-7 flex flex-col justify-center">
            <div className="inline-flex items-center gap-2.5 mb-6">
              <div className="w-11 h-11 rounded-2xl bg-[#0F766E] text-white flex items-center justify-center shadow-sm">
                <Wallet className="w-5 h-5" />
              </div>
              <span className="text-xl font-bold tracking-tight text-slate-900">KasKeluarga</span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-[1.15] text-balance">
              Catat uang harian keluarga lebih ringan dan rapi.
            </h1>
            <p className="mt-4 text-base text-slate-600 leading-relaxed max-w-xl">
              Satu buku kas bersama untuk Suami, Istri, dan Anak dengan saldo masing-masing anggota, batas anggaran bulanan, scan struk kamera, input suara, serta laporan Excel dan PDF.
            </p>

            <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-200 pt-6">
              <div>
                <p className="text-sm font-semibold text-slate-900">3 Profil Keluarga</p>
                <p className="text-xs text-slate-500 mt-1">Hak akses sama, jelas siapa yang mencatat.</p>
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">Struk & Suara</p>
                <p className="text-xs text-slate-500 mt-1">Foto struk atau ucapkan transaksi harian.</p>
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">Pengingat 20:00</p>
                <p className="text-xs text-slate-500 mt-1">Pengingat malam dan batas anggaran aktif.</p>
              </div>
            </div>
          </div>

          {/* Right Login Card */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-col justify-between shadow-sm">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Masuk ke Buku Kas</h2>
              <p className="text-sm text-slate-500 mt-1.5 leading-relaxed">
                Gunakan akun Google untuk menyinkronkan catatan keuangan keluarga di HP dan desktop secara aman.
              </p>

              {error && (
                <div className="mt-4 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 leading-relaxed">
                  {error}
                </div>
              )}

              <button
                type="button"
                disabled={loading}
                onClick={() => void handleGoogleSignIn()}
                className="mt-6 w-full h-12 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] active:scale-[0.99] disabled:opacity-60 transition flex items-center justify-center gap-2.5 shadow-sm"
              >
                {loading ? (
                  <span>Menghubungkan...</span>
                ) : (
                  <>
                    <span>Masuk dengan Google</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              <div className="mt-4 flex justify-center">
                <PWAInstallButton />
              </div>
            </div>

            <div className="mt-8 pt-4 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-500">
              <ShieldCheck className="w-4 h-4 text-[#0F766E] shrink-0" />
              <span>Data keluarga tersimpan privat dan terlindungi.</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center px-5 py-10">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="flex items-center gap-2.5 mb-2">
          <div className="w-9 h-9 rounded-xl bg-[#0F766E] text-white flex items-center justify-center">
            <Users className="w-4.5 h-4.5" />
          </div>
          <span className="text-base font-bold text-slate-900">KasKeluarga</span>
        </div>

        <h1 className="text-xl font-bold text-slate-900 mt-4">Siapkan Buku Kas Keluarga</h1>
        <p className="text-sm text-slate-500 mt-1">
          Masuk sebagai <strong className="text-slate-700">{user.displayName || user.email}</strong>
        </p>

        {/* Segmented Control */}
        <div className="mt-5 grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setMode('create');
              setError('');
            }}
            className={`h-10 rounded-lg text-xs font-semibold transition-colors ${
              mode === 'create' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Buat Keluarga Baru
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('join');
              setError('');
            }}
            className={`h-10 rounded-lg text-xs font-semibold transition-colors ${
              mode === 'join' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Gabung Kode Undangan
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 leading-relaxed">
            {error}
          </div>
        )}

        {mode === 'create' ? (
          <form onSubmit={(e) => void handleCreateHousehold(e)} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Nama Keluarga</label>
              <input
                type="text"
                required
                maxLength={80}
                value={householdName}
                onChange={(e) => setHouseholdName(e.target.value)}
                placeholder="Contoh: Keluarga Nugraha"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Masuk sebagai profil awal</label>
              <div className="grid grid-cols-3 gap-2">
                {(['suami', 'istri', 'anak'] as const).map((pid) => (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => setInitialProfileId(pid)}
                    className={`h-11 rounded-xl border text-sm font-medium capitalize transition-colors ${
                      initialProfileId === pid
                        ? 'border-[#0F766E] bg-[#0F766E]/10 text-[#0F766E]'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {pid}
                  </button>
                ))}
              </div>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed">
              Sistem akan menyiapkan 3 profil anggota (Suami, Istri, Anak) serta 9 kategori awal (Gaji, Bonus, Makan, Transport, Tagihan, Belanja Rumah, Jajan, Cicilan, Lain-lain).
            </p>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-12 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-60 transition"
            >
              {loading ? 'Menyiapkan Buku Kas...' : 'Mulai Catat Keuangan'}
            </button>
          </form>
        ) : (
          <form onSubmit={(e) => void handleJoinHousehold(e)} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">ID Keluarga</label>
              <input
                type="text"
                required
                value={joinHouseholdId}
                onChange={(e) => setJoinHouseholdId(e.target.value.trim())}
                placeholder="Contoh: hh_abc123..."
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-white text-sm font-mono text-slate-900 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Kode Undangan</label>
              <input
                type="text"
                required
                maxLength={12}
                value={joinInviteCode}
                onChange={(e) => setJoinInviteCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder="Contoh: AB12CD34"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-white text-sm font-mono tracking-wider uppercase text-slate-900 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Pilih profil Anda</label>
              <div className="grid grid-cols-3 gap-2">
                {(['suami', 'istri', 'anak'] as const).map((pid) => (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => setInitialProfileId(pid)}
                    className={`h-11 rounded-xl border text-sm font-medium capitalize transition-colors ${
                      initialProfileId === pid
                        ? 'border-[#0F766E] bg-[#0F766E]/10 text-[#0F766E]'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {pid}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-12 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-60 transition inline-flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              <span>{loading ? 'Bergabung...' : 'Gabung Keluarga'}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

interface ProfileSwitcherModalProps {
  isOpen: boolean;
  profiles: FamilyProfile[];
  activeProfileId: string;
  onSelect: (profile: FamilyProfile) => void;
  onClose: () => void;
}

export function ProfileSwitcherModal({
  isOpen,
  profiles,
  activeProfileId,
  onSelect,
  onClose,
}: ProfileSwitcherModalProps) {
  const [pinTarget, setPinTarget] = useState<FamilyProfile | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  if (!isOpen) return null;

  const handleChoose = (profile: FamilyProfile) => {
    if (profile.pinHash && profile.id !== activeProfileId) {
      setPinTarget(profile);
      setPinInput('');
      setPinError('');
      return;
    }
    onSelect(profile);
    onClose();
  };

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinTarget) return;
    const hashed = await hashPin(pinInput);
    if (hashed !== pinTarget.pinHash) {
      setPinError('PIN salah. Silakan coba lagi.');
      return;
    }
    onSelect(pinTarget);
    setPinTarget(null);
    setPinInput('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-sm p-0 sm:p-4 animate-fade-in">
      <div className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-2xl p-6 shadow-xl animate-sheet-up">
        <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mb-4 sm:hidden" />
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              {pinTarget ? `Masukkan PIN ${pinTarget.name}` : 'Pilih Profil Pencatat'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {pinTarget
                ? 'Profil ini menggunakan kunci PIN 4 digit.'
                : 'Semua anggota memiliki hak akses yang sama.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setPinTarget(null);
              onClose();
            }}
            className="min-w-[40px] min-h-[40px] rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {pinTarget ? (
          <form onSubmit={(e) => void handleVerifyPin(e)} className="mt-5 space-y-3">
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              autoFocus
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
              placeholder="PIN"
              className="w-full h-12 text-center text-xl font-mono tracking-[0.4em] rounded-xl border border-slate-200 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
            />
            {pinError && <p className="text-xs text-rose-600 text-center">{pinError}</p>}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPinTarget(null)}
                className="h-11 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Kembali
              </button>
              <button
                type="submit"
                className="h-11 rounded-xl bg-[#0F766E] text-white text-sm font-medium hover:bg-[#115E59]"
              >
                Masuk
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-4 space-y-2.5">
            {profiles.map((profile) => {
              const isActive = profile.id === activeProfileId;
              return (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() => handleChoose(profile)}
                  className={`w-full min-h-[60px] px-4 rounded-xl border flex items-center justify-between transition ${
                    isActive
                      ? 'border-[#0F766E] bg-[#0F766E]/5'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="w-10 h-10 rounded-full text-white flex items-center justify-center shrink-0"
                      style={{ backgroundColor: profile.color }}
                    >
                      <CategoryIcon name={profile.avatarKey} className="w-5 h-5" />
                    </div>
                    <div className="text-left">
                      <p className="text-sm font-semibold text-slate-900">{profile.name}</p>
                      <p className="text-xs text-slate-500">
                        {profile.roleLabel}
                        {isActive ? ' · Aktif sekarang' : ''}
                      </p>
                    </div>
                  </div>
                  {profile.pinHash ? <Lock className="w-4 h-4 text-slate-400" /> : null}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
