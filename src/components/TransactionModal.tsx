import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Image as ImageIcon,
  Loader2,
  Mic,
  MicOff,
  PenLine,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  ACCOUNT_TYPE_LABELS,
  type Account,
  type AccountType,
  type Category,
  type FamilyProfile,
  type Transaction,
  type TransactionSource,
  type TransactionType,
} from '../types';
import {
  compressImageToBase64,
  formatInputNumber,
  getTodayISO,
  parseRupiahInput,
} from '../utils/format';
import { CategoryIcon } from './CategoryIcon';

type InputMode = 'manual' | 'receipt' | 'voice';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
  isFinal: boolean;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface TransactionModalProps {
  isOpen: boolean;
  initialMode?: InputMode;
  editingTransaction?: Transaction | null;
  categories: Category[];
  accounts: Account[];
  profiles: FamilyProfile[];
  activeProfile: FamilyProfile;
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    type: TransactionType;
    amount: number;
    categoryId: string;
    categoryName: string;
    profileId: string;
    profileName: string;
    accountId?: string;
    accountName?: string;
    accountType?: AccountType;
    note: string;
    merchant: string;
    date: string;
    source: TransactionSource;
  }) => Promise<void>;
  onDelete?: (transaction: Transaction) => Promise<void>;
}

export function TransactionModal({
  isOpen,
  initialMode = 'manual',
  editingTransaction = null,
  categories,
  accounts,
  profiles,
  activeProfile,
  onClose,
  onSave,
  onDelete,
}: TransactionModalProps) {
  const [mode, setMode] = useState<InputMode>(initialMode);
  const [type, setType] = useState<TransactionType>('expense');
  const [amount, setAmount] = useState(0);
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [profileId, setProfileId] = useState(activeProfile.id);
  const [date, setDate] = useState(getTodayISO());
  const [merchant, setMerchant] = useState('');
  const [note, setNote] = useState('');
  const [source, setSource] = useState<TransactionSource>('manual');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Receipt scanning state
  const [scanningReceipt, setScanningReceipt] = useState(false);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [receiptInfo, setReceiptInfo] = useState<string>('');
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraFileInputRef = useRef<HTMLInputElement | null>(null);

  // Voice recording state
  const [isListening, setIsListening] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [parsingVoice, setParsingVoice] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [manualVoiceText, setManualVoiceText] = useState('');
  const [voiceInfo, setVoiceInfo] = useState('');
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const filteredCategories = categories.filter((c) => c.type === type);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const stopVoice = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore stop errors
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore stop errors
      }
    }
    setIsListening(false);
    setRecordingSeconds(0);
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      stopVoice();
      return;
    }

    setFormError('');
    setReceiptInfo('');
    setVoiceInfo('');
    setReceiptPreview(null);
    setTranscript('');
    setManualVoiceText('');

    if (editingTransaction) {
      setMode('manual');
      setType(editingTransaction.type);
      setAmount(editingTransaction.amount);
      setCategoryId(editingTransaction.categoryId);
      setAccountId(editingTransaction.accountId || accounts[0]?.id || '');
      setProfileId(editingTransaction.profileId);
      setDate(editingTransaction.date);
      setMerchant(editingTransaction.merchant || '');
      setNote(editingTransaction.note || '');
      setSource(editingTransaction.source);
    } else {
      setMode(initialMode);
      setType('expense');
      setAmount(0);
      const firstExpense = categories.find((c) => c.type === 'expense');
      setCategoryId(firstExpense?.id || categories[0]?.id || '');
      const defaultAcc = accounts.find((a) => a.id === 'acc_cash') || accounts[0];
      setAccountId(defaultAcc?.id || '');
      setProfileId(activeProfile.id);
      setDate(getTodayISO());
      setMerchant('');
      setNote('');
      setSource(initialMode === 'receipt' ? 'receipt' : initialMode === 'voice' ? 'voice' : 'manual');
    }
  }, [isOpen, editingTransaction, initialMode, activeProfile.id, categories, accounts]);

  useEffect(() => {
    if (!isOpen) return;
    const valid = categories.some((c) => c.id === categoryId && c.type === type);
    if (!valid) {
      const first = categories.find((c) => c.type === type);
      setCategoryId(first?.id || '');
    }
  }, [type, categories, categoryId, isOpen]);

  useEffect(() => {
    return () => {
      stopCamera();
      stopVoice();
    };
  }, []);

  if (!isOpen) return null;

  const findCategoryByName = (name: string, targetType: TransactionType): Category | undefined => {
    const normalized = name.trim().toLowerCase();
    const list = categories.filter((c) => c.type === targetType);
    return (
      list.find((c) => c.name.toLowerCase() === normalized) ||
      list.find((c) => c.name.toLowerCase().includes(normalized) || normalized.includes(c.name.toLowerCase())) ||
      list.find((c) => c.name.toLowerCase() === 'lain-lain') ||
      list[0]
    );
  };

  const findAccountByName = (name?: string): Account | undefined => {
    if (!name || !name.trim() || accounts.length === 0) return undefined;
    const normalized = name.trim().toLowerCase();
    return (
      accounts.find((a) => a.name.toLowerCase() === normalized) ||
      accounts.find((a) => a.name.toLowerCase().includes(normalized) || normalized.includes(a.name.toLowerCase()))
    );
  };

  const processReceiptFile = async (file: File) => {
    setFormError('');
    setReceiptInfo('');
    setScanningReceipt(true);
    try {
      const previewUrl = URL.createObjectURL(file);
      setReceiptPreview(previewUrl);
      const { base64, mimeType } = await compressImageToBase64(file);

      const response = await fetch('/api/scan-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
          todayDate: getTodayISO(),
          categories: categories.map((c) => ({ name: c.name, type: c.type })),
          accounts: accounts.map((a) => ({ name: a.name, type: a.type })),
        }),
      });
      const data = (await response.json()) as {
        error?: string;
        merchant?: string;
        amount?: number;
        date?: string;
        categoryName?: string;
        accountName?: string;
        note?: string;
        confidence?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || 'Gagal membaca struk.');
      }

      setType('expense');
      setAmount(data.amount || 0);
      setMerchant(data.merchant || '');
      setDate(data.date || getTodayISO());
      setNote(data.note || '');
      setSource('receipt');

      const matched = findCategoryByName(data.categoryName || 'Lain-lain', 'expense');
      if (matched) setCategoryId(matched.id);

      const matchedAcc = findAccountByName(data.accountName);
      if (matchedAcc) setAccountId(matchedAcc.id);

      setReceiptInfo(
        data.amount && data.amount > 0
          ? `Struk berhasil terbaca (${data.confidence === 'high' ? 'akurasi tinggi' : data.confidence === 'low' ? 'periksa kembali' : 'akurasi sedang'}). Periksa nominal sebelum menyimpan.`
          : 'Foto sudah dianalisis, namun total tidak terbaca jelas. Silakan isi nominal secara manual.',
      );
      setMode('manual');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal memindai struk.');
    } finally {
      setScanningReceipt(false);
    }
  };

  const startLiveCamera = async () => {
    setFormError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch {
      // Fallback to native file camera picker if getUserMedia unavailable
      cameraFileInputRef.current?.click();
    }
  };

  const captureFromCamera = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1080;
    canvas.height = video.videoHeight || 1440;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    stopCamera();
    canvas.toBlob(
      (blob) => {
        if (blob) {
          const file = new File([blob], `struk_${Date.now()}.jpg`, { type: 'image/jpeg' });
          void processReceiptFile(file);
        }
      },
      'image/jpeg',
      0.85,
    );
  };

  const parseVoicePayload = async (payload: { transcript?: string; audioBase64?: string; audioMimeType?: string }) => {
    setFormError('');
    setVoiceInfo('');
    setParsingVoice(true);
    try {
      const response = await fetch('/api/parse-voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          todayDate: getTodayISO(),
          categories: categories.map((c) => ({ name: c.name, type: c.type })),
          accounts: accounts.map((a) => ({ name: a.name, type: a.type })),
        }),
      });
      const data = (await response.json()) as {
        error?: string;
        transcript?: string;
        type?: TransactionType;
        amount?: number;
        categoryName?: string;
        accountName?: string;
        note?: string;
        merchant?: string;
        date?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || 'Gagal mengenali ucapan transaksi.');
      }

      const nextType: TransactionType = data.type === 'income' ? 'income' : 'expense';
      setType(nextType);
      setAmount(data.amount || 0);
      setDate(data.date || getTodayISO());
      setMerchant(data.merchant || '');
      setNote(data.note || data.transcript || '');
      setSource('voice');

      const matched = findCategoryByName(data.categoryName || '', nextType);
      if (matched) setCategoryId(matched.id);

      const matchedAcc = findAccountByName(data.accountName);
      if (matchedAcc) setAccountId(matchedAcc.id);

      setVoiceInfo(`Terbaca: "${data.transcript || payload.transcript || ''}". Periksa lalu ketuk Simpan.`);
      setMode('manual');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal memproses suara.');
    } finally {
      setParsingVoice(false);
    }
  };

  const toggleVoiceRecording = async () => {
    if (isListening) {
      stopVoice();
      return;
    }

    setFormError('');
    setTranscript('');
    setVoiceInfo('');
    setRecordingSeconds(0);

    // Primary: Record audio via MediaRecorder -> Gemini 3.5 Transcribe + Gemini 3.5 Flash Lite
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined') {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const candidateTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
        const chosenMime = candidateTypes.find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
        const recorder = chosenMime
          ? new MediaRecorder(stream, { mimeType: chosenMime })
          : new MediaRecorder(stream);

        audioChunksRef.current = [];
        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) audioChunksRef.current.push(e.data);
        };
        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          const actualMime = recorder.mimeType || chosenMime || 'audio/webm';
          const blob = new Blob(audioChunksRef.current, { type: actualMime });
          if (blob.size < 400) {
            setFormError('Rekaman terlalu singkat atau tidak ada suara. Ketuk mikrofon, bicara jelas, lalu ketuk lagi untuk berhenti.');
            return;
          }
          const reader = new FileReader();
          reader.onload = () => {
            const dataUrl = String(reader.result || '');
            const base64 = dataUrl.split(',')[1] || '';
            void parseVoicePayload({ audioBase64: base64, audioMimeType: actualMime });
          };
          reader.readAsDataURL(blob);
        };
        recorder.onerror = () => {
          stream.getTracks().forEach((t) => t.stop());
          stopVoice();
          setFormError('Terjadi kendala saat merekam suara. Coba lagi atau ketik kalimat transaksi di bawah.');
        };

        mediaRecorderRef.current = recorder;
        recorder.start(250);
        setIsListening(true);
        timerRef.current = window.setInterval(() => {
          setRecordingSeconds((s) => {
            if (s >= 59) {
              stopVoice();
              return 0;
            }
            return s + 1;
          });
        }, 1000);
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.toLowerCase().includes('denied') || msg.toLowerCase().includes('notallowed')) {
          setFormError('Izin mikrofon ditolak oleh browser. Izinkan akses mikrofon di pengaturan browser atau ketik kalimat transaksi di bawah.');
          return;
        }
        // fall through to SpeechRecognition if MediaRecorder setup failed
      }
    }

    // Fallback: Web Speech API (id-ID)
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.lang = 'id-ID';
        rec.continuous = false;
        rec.interimResults = true;
        let finalTranscript = '';

        rec.onresult = (event) => {
          let combined = '';
          for (let i = 0; i < event.results.length; i++) {
            combined += event.results[i][0].transcript;
          }
          finalTranscript = combined.trim();
          setTranscript(finalTranscript);
        };
        rec.onerror = (event) => {
          setIsListening(false);
          setFormError(
            event.error === 'not-allowed'
              ? 'Izin mikrofon ditolak. Silakan izinkan mikrofon atau ketik kalimat transaksi di bawah.'
              : 'Suara tidak terdengar jelas. Silakan coba lagi atau ketik kalimat transaksi di bawah.',
          );
        };
        rec.onend = () => {
          setIsListening(false);
          if (finalTranscript.length >= 2) {
            void parseVoicePayload({ transcript: finalTranscript });
          }
        };

        recognitionRef.current = rec;
        rec.start();
        setIsListening(true);
        return;
      } catch {
        // fall through to error message
      }
    }

    setFormError('Browser tidak dapat mengakses mikrofon. Silakan ketik kalimat transaksi pada kolom di bawah.');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (amount <= 0) {
      setFormError('Masukkan nominal transaksi lebih dari Rp0.');
      return;
    }
    const chosenCat = categories.find((c) => c.id === categoryId) || filteredCategories[0];
    if (!chosenCat) {
      setFormError('Pilih kategori transaksi terlebih dahulu.');
      return;
    }
    const chosenProfile = profiles.find((p) => p.id === profileId) || activeProfile;
    const chosenAccount = accounts.find((a) => a.id === accountId);

    setSubmitting(true);
    try {
      await onSave({
        id: editingTransaction?.id,
        type,
        amount,
        categoryId: chosenCat.id,
        categoryName: chosenCat.name,
        profileId: chosenProfile.id,
        profileName: chosenProfile.name,
        accountId: chosenAccount?.id,
        accountName: chosenAccount?.name,
        accountType: chosenAccount?.type,
        note,
        merchant,
        date,
        source,
      });
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan transaksi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteClick = async () => {
    if (!editingTransaction || !onDelete) return;
    setSubmitting(true);
    try {
      await onDelete(editingTransaction);
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menghapus transaksi.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-sm sm:p-4 animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] bg-white rounded-t-3xl sm:rounded-2xl shadow-xl flex flex-col overflow-hidden animate-sheet-up">
        {/* Top Handle & Header */}
        <div className="px-5 pt-3 pb-3 border-b border-slate-100 shrink-0">
          <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mb-3 sm:hidden" />
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900">
              {editingTransaction ? 'Ubah Transaksi' : 'Catat Transaksi'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="min-w-[40px] min-h-[40px] rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center"
              aria-label="Tutup form"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {!editingTransaction && (
            <div className="mt-3 grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  stopVoice();
                  setMode('manual');
                }}
                className={`h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  mode === 'manual' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <PenLine className="w-3.5 h-3.5" />
                <span>Manual</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  stopVoice();
                  setMode('receipt');
                }}
                className={`h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  mode === 'receipt' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Scan Struk</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  setMode('voice');
                }}
                className={`h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  mode === 'voice' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Mic className="w-3.5 h-3.5" />
                <span>Suara</span>
              </button>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {formError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 leading-relaxed">
              {formError}
            </div>
          )}

          {receiptInfo && mode === 'manual' && (
            <div className="rounded-xl bg-teal-50 border border-teal-200 px-3.5 py-2.5 text-xs text-teal-800 leading-relaxed">
              {receiptInfo}
            </div>
          )}

          {voiceInfo && mode === 'manual' && (
            <div className="rounded-xl bg-teal-50 border border-teal-200 px-3.5 py-2.5 text-xs text-teal-800 leading-relaxed">
              {voiceInfo}
            </div>
          )}

          {/* RECEIPT SCANNER VIEW */}
          {mode === 'receipt' && (
            <div className="space-y-4 py-2">
              <input
                ref={cameraFileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void processReceiptFile(file);
                  e.target.value = '';
                }}
              />
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void processReceiptFile(file);
                  e.target.value = '';
                }}
              />

              {cameraActive ? (
                <div className="space-y-3">
                  <div className="relative rounded-2xl overflow-hidden bg-slate-900 aspect-[3/4] max-h-[380px] mx-auto">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="h-11 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={captureFromCamera}
                      className="h-11 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] inline-flex items-center justify-center gap-2"
                    >
                      <Camera className="w-4 h-4" />
                      <span>Ambil Foto</span>
                    </button>
                  </div>
                </div>
              ) : scanningReceipt ? (
                <div className="py-12 text-center space-y-3">
                  {receiptPreview && (
                    <img
                      src={receiptPreview}
                      alt="Pratinjau struk"
                      className="w-28 h-36 object-cover rounded-xl mx-auto border border-slate-200"
                    />
                  )}
                  <Loader2 className="w-7 h-7 animate-spin text-[#0F766E] mx-auto" />
                  <p className="text-sm font-semibold text-slate-900">Membaca total dan rincian struk...</p>
                  <p className="text-xs text-slate-500">Mohon tunggu beberapa detik.</p>
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center space-y-4">
                  <div className="w-14 h-14 rounded-2xl bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center mx-auto">
                    <Camera className="w-7 h-7" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">Pindai Struk Belanja</h3>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed max-w-xs mx-auto">
                      Arahkan kamera ke struk belanja agar nominal, tanggal, toko, dan kategori terisi otomatis.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => void startLiveCamera()}
                      className="h-12 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] inline-flex items-center justify-center gap-2"
                    >
                      <Camera className="w-4 h-4" />
                      <span>Buka Kamera</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="h-12 rounded-xl border border-slate-200 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 inline-flex items-center justify-center gap-2"
                    >
                      <ImageIcon className="w-4 h-4" />
                      <span>Pilih Galeri</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* VOICE INPUT VIEW */}
          {mode === 'voice' && (
            <div className="space-y-4 py-2">
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-6 text-center space-y-4">
                <button
                  type="button"
                  disabled={parsingVoice}
                  onClick={() => void toggleVoiceRecording()}
                  className={`w-20 h-20 rounded-full mx-auto flex items-center justify-center transition shadow-md ${
                    isListening
                      ? 'bg-rose-600 text-white scale-105'
                      : 'bg-[#0F766E] text-white hover:bg-[#115E59]'
                  }`}
                  aria-label={isListening ? 'Hentikan rekaman' : 'Mulai bicara'}
                >
                  {parsingVoice ? (
                    <Loader2 className="w-8 h-8 animate-spin" />
                  ) : isListening ? (
                    <Square className="w-7 h-7 fill-current" />
                  ) : (
                    <Mic className="w-8 h-8" />
                  )}
                </button>

                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {parsingVoice
                      ? 'Menganalisis ucapan transaksi...'
                      : isListening
                        ? `Merekam suara (${String(Math.floor(recordingSeconds / 60)).padStart(2, '0')}:${String(recordingSeconds % 60).padStart(2, '0')}) · ketuk untuk selesai`
                        : 'Ketuk mikrofon lalu ucapkan transaksi'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                    Contoh: &ldquo;Beli bensin 50 ribu hari ini&rdquo; atau &ldquo;Terima bonus 1,5 juta kemarin&rdquo;
                  </p>
                </div>

                {transcript && (
                  <div className="rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800">
                    &ldquo;{transcript}&rdquo;
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-600">
                  Atau ketik kalimat cepat jika mikrofon tidak tersedia
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={manualVoiceText}
                    onChange={(e) => setManualVoiceText(e.target.value)}
                    placeholder="Contoh: Jajan kopi 28 ribu"
                    className="flex-1 h-11 px-3.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                  />
                  <button
                    type="button"
                    disabled={parsingVoice || manualVoiceText.trim().length < 3}
                    onClick={() => void parseVoicePayload({ transcript: manualVoiceText.trim() })}
                    className="h-11 px-4 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                  >
                    Proses
                  </button>
                </div>
              </div>

              {isListening && (
                <button
                  type="button"
                  onClick={stopVoice}
                  className="w-full h-11 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-sm font-medium inline-flex items-center justify-center gap-2"
                >
                  <MicOff className="w-4 h-4" />
                  <span>Berhenti Mendengarkan</span>
                </button>
              )}
            </div>
          )}

          {/* MANUAL FORM */}
          {mode === 'manual' && (
            <form id="transaction-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              {/* Type toggle */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setType('expense')}
                  className={`h-10 rounded-lg text-sm font-semibold transition-colors ${
                    type === 'expense'
                      ? 'bg-rose-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Pengeluaran
                </button>
                <button
                  type="button"
                  onClick={() => setType('income')}
                  className={`h-10 rounded-lg text-sm font-semibold transition-colors ${
                    type === 'income'
                      ? 'bg-emerald-700 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Pemasukan
                </button>
              </div>

              {/* Amount */}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Nominal (Rp)</label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-lg font-semibold text-slate-400">
                    Rp
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={formatInputNumber(amount)}
                    onChange={(e) => setAmount(parseRupiahInput(e.target.value))}
                    placeholder="0"
                    className="w-full h-14 pl-12 pr-4 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-2xl font-bold font-mono tabular-nums text-slate-900 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                  />
                </div>
              </div>

              {/* Category selector */}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-2">Kategori</label>
                <div className="grid grid-cols-3 gap-2">
                  {filteredCategories.map((cat) => {
                    const selected = cat.id === categoryId;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategoryId(cat.id)}
                        className={`min-h-[60px] p-2 rounded-xl border flex flex-col items-center justify-center gap-1 transition ${
                          selected
                            ? 'border-[#0F766E] bg-[#0F766E]/10 text-[#0F766E]'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <CategoryIcon name={cat.icon} className="w-4.5 h-4.5" />
                        <span className="text-[11px] font-medium text-center leading-tight line-clamp-1">
                          {cat.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dompet / Sumber Dana */}
              {accounts.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">
                    Dompet / Sumber Dana
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {accounts.map((acc) => {
                      const selected = acc.id === accountId;
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => setAccountId(acc.id)}
                          className={`h-9 px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition ${
                            selected
                              ? 'border-[#0F766E] bg-[#0F766E]/10 text-[#0F766E]'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                          title={ACCOUNT_TYPE_LABELS[acc.type]}
                        >
                          <CategoryIcon name={acc.icon} className="w-3.5 h-3.5" />
                          <span>{acc.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Profile & Date */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Dicatat oleh</label>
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

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Tanggal</label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-white text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:border-[#0F766E]"
                  />
                </div>
              </div>

              {/* Merchant */}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Toko / Tempat (opsional)</label>
                <input
                  type="text"
                  maxLength={100}
                  value={merchant}
                  onChange={(e) => setMerchant(e.target.value)}
                  placeholder="Contoh: Alfamart, Warteg, Kantor"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#0F766E]"
                />
              </div>

              {/* Note */}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Catatan (opsional)</label>
                <input
                  type="text"
                  maxLength={240}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Contoh: Belanja sayur dan beras mingguan"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#0F766E]"
                />
              </div>
            </form>
          )}
        </div>

        {/* Sticky Footer Actions */}
        {mode === 'manual' && (
          <div className="px-5 py-3.5 border-t border-slate-100 bg-white shrink-0 pb-safe flex items-center gap-2.5">
            {editingTransaction && onDelete && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleDeleteClick()}
                className="h-12 px-4 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 transition flex items-center justify-center shrink-0"
                aria-label="Hapus transaksi"
              >
                <Trash2 className="w-4.5 h-4.5" />
              </button>
            )}
            <button
              type="submit"
              form="transaction-form"
              disabled={submitting}
              className="flex-1 h-12 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-60 active:scale-[0.99] transition flex items-center justify-center gap-2"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Menyimpan...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>{editingTransaction ? 'Simpan Perubahan' : 'Simpan Transaksi'}</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
