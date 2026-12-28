import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Shared Gemini client for fast structured extraction (receipts & parsed transactions)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated audio client (v1beta required for gemini-3.5-transcribe)
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '20mb' }));

interface CategoryHint {
  name: string;
  type: 'income' | 'expense';
}

interface AccountHint {
  name: string;
  type: 'cash' | 'bank' | 'ewallet' | 'other';
}

function sanitizeCategories(input: unknown): CategoryHint[] {
  if (!Array.isArray(input)) return [];
  return input
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item): CategoryHint => ({
      name: typeof item.name === 'string' ? item.name.trim().slice(0, 50) : '',
      type: item.type === 'income' ? 'income' : 'expense',
    }))
    .filter((item) => item.name.length > 0)
    .slice(0, 40);
}

function sanitizeAccounts(input: unknown): AccountHint[] {
  if (!Array.isArray(input)) return [];
  return input
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item): AccountHint => ({
      name: typeof item.name === 'string' ? item.name.trim().slice(0, 50) : '',
      type:
        item.type === 'cash' || item.type === 'bank' || item.type === 'ewallet' || item.type === 'other'
          ? item.type
          : 'other',
    }))
    .filter((item) => item.name.length > 0)
    .slice(0, 40);
}

function extractErrorMessage(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Kuota layanan Gemini sedang penuh. Coba lagi sebentar lagi.',
    };
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 500,
      message: 'Konfigurasi kunci API Gemini belum siap. Periksa Settings > Secrets.',
    };
  }
  return {
    status: 500,
    message: 'Gagal memproses permintaan saat ini. Silakan coba lagi atau input secara manual.',
  };
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.post('/api/scan-receipt', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'Kunci API Gemini belum tersedia di server. Silakan periksa Settings > Secrets.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const imageBase64 = typeof body?.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    const mimeType = typeof body?.mimeType === 'string' ? body.mimeType.trim() : 'image/jpeg';
    const todayDate = typeof body?.todayDate === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(body.todayDate)
      ? body.todayDate
      : new Date().toISOString().slice(0, 10);
    const categories = sanitizeCategories(body?.categories);
    const accounts = sanitizeAccounts(body?.accounts);

    if (!imageBase64 || imageBase64.length < 100) {
      res.status(400).json({ error: 'Gambar struk tidak valid atau kosong.' });
      return;
    }

    const allowedMimeTypes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
    const normalizedMime = allowedMimeTypes.has(mimeType.toLowerCase()) ? mimeType.toLowerCase().replace('image/jpg', 'image/jpeg') : 'image/jpeg';
    const cleanedBase64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;

    if (cleanedBase64.length > 8_500_000) {
      res.status(413).json({ error: 'Ukuran gambar terlalu besar. Gunakan foto yang lebih kecil.' });
      return;
    }

    const expenseCategoryNames = categories
      .filter((c) => c.type === 'expense')
      .map((c) => c.name);
    const categoryListText = expenseCategoryNames.length > 0
      ? expenseCategoryNames.join(', ')
      : 'Makan, Transport, Tagihan, Belanja Rumah, Jajan, Cicilan, Lain-lain';
    const accountListText = accounts.length > 0
      ? accounts.map((a) => a.name).join(', ')
      : 'Cash, Bank, DANA, GoPay, ShopeePay';

    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction:
        'Anda adalah pembaca struk belanja berbahasa Indonesia yang teliti. Ekstrak total akhir pembayaran dalam Rupiah (angka bulat tanpa titik/koma), nama toko/merchant, tanggal transaksi (format YYYY-MM-DD, gunakan tanggal hari ini jika tidak terlihat jelas), ringkasan singkat barang yang dibeli (maks 180 karakter), pilih satu kategori pengeluaran paling sesuai dari daftar yang diberikan, dan identifikasi metode pembayaran/dompet (mis. Cash, Bank, DANA, GoPay, ShopeePay) jika tertulis di struk (isi string kosong jika tidak terlihat). Jika foto bukan struk atau total tidak terbaca, isi amount: 0 dan jelaskan di note.',
      input: [
        {
          type: 'image',
          mime_type: normalizedMime,
          data: cleanedBase64,
        },
        {
          type: 'text',
          text: `Ekstrak informasi struk ini. Tanggal hari ini: ${todayDate}. Daftar kategori pengeluaran tersedia: ${categoryListText}. Daftar dompet/sumber dana tersedia: ${accountListText}.`,
        },
      ],
      generation_config: {
        thinking_level: 'minimal',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            merchant: { type: 'string', description: 'Nama toko atau merchant.' },
            amount: { type: 'number', description: 'Total akhir pembayaran dalam angka Rupiah bulat.' },
            date: { type: 'string', description: 'Tanggal transaksi dalam format YYYY-MM-DD.' },
            categoryName: { type: 'string', description: 'Nama kategori pengeluaran paling cocok dari daftar.' },
            accountName: { type: 'string', description: 'Nama dompet/metode pembayaran dari daftar jika terlihat, kosong jika tidak.' },
            note: { type: 'string', description: 'Ringkasan item belanja yang singkat dan rapi.' },
            confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
          },
          required: ['merchant', 'amount', 'date', 'categoryName', 'accountName', 'note', 'confidence'],
        },
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(rawText) as {
      merchant?: string;
      amount?: number;
      date?: string;
      categoryName?: string;
      accountName?: string;
      note?: string;
      confidence?: 'high' | 'medium' | 'low';
    };

    const safeAmount = Number.isFinite(Number(parsed.amount)) ? Math.max(0, Math.round(Number(parsed.amount))) : 0;
    const safeDate = typeof parsed.date === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(parsed.date)
      ? parsed.date
      : todayDate;

    res.json({
      merchant: (parsed.merchant || '').slice(0, 100),
      amount: safeAmount,
      date: safeDate,
      categoryName: (parsed.categoryName || 'Lain-lain').slice(0, 50),
      accountName: (parsed.accountName || '').slice(0, 50),
      note: (parsed.note || '').slice(0, 240),
      confidence: parsed.confidence || 'medium',
    });
  } catch (error) {
    console.error('Receipt scan error:', error);
    const mapped = extractErrorMessage(error);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

app.post('/api/parse-voice', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'Kunci API Gemini belum tersedia di server. Silakan periksa Settings > Secrets.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    let transcript = typeof body?.transcript === 'string' ? body.transcript.trim().slice(0, 600) : '';
    const audioBase64 = typeof body?.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    const audioMimeType = typeof body?.audioMimeType === 'string' ? body.audioMimeType.trim() : 'audio/webm';
    const todayDate = typeof body?.todayDate === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(body.todayDate)
      ? body.todayDate
      : new Date().toISOString().slice(0, 10);
    const categories = sanitizeCategories(body?.categories);
    const accounts = sanitizeAccounts(body?.accounts);

    if (!transcript && (!audioBase64 || audioBase64.length < 100)) {
      res.status(400).json({ error: 'Tidak ada teks atau rekaman suara yang diterima.' });
      return;
    }

    if (audioBase64.length > 8_500_000) {
      res.status(413).json({ error: 'Rekaman suara terlalu panjang. Coba rekam lebih singkat.' });
      return;
    }

    // Step 1: If audio was uploaded, transcribe it using dedicated Gemini audio transcription model
    if (!transcript && audioBase64) {
      const cleanedAudio = audioBase64.includes(',') ? audioBase64.split(',')[1] : audioBase64;
      const baseMime = audioMimeType.split(';')[0].trim().toLowerCase() || 'audio/webm';
      const transcribeResult = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            mime_type: baseMime,
            data: cleanedAudio,
          },
          {
            type: 'text',
            text: 'Transkripsikan rekaman suara berbahasa Indonesia ini secara akurat tanpa komentar tambahan.',
          },
        ],
        store: false,
      });
      transcript = (transcribeResult.output_text || '').trim().slice(0, 600);
      if (!transcript) {
        res.status(422).json({
          error: 'Suara tidak terdengar jelas. Coba ulangi lebih dekat ke mikrofon atau ketik kalimat transaksi.',
        });
        return;
      }
    }

    const incomeCats = categories.filter((c) => c.type === 'income').map((c) => c.name);
    const expenseCats = categories.filter((c) => c.type === 'expense').map((c) => c.name);
    const accountListText = accounts.length > 0
      ? accounts.map((a) => a.name).join(', ')
      : 'Cash, Bank, DANA, GoPay, ShopeePay';

    const promptText = `Ubah ucapan pencatatan keuangan keluarga berikut menjadi data transaksi terstruktur.
Tanggal hari ini: ${todayDate}.
Kategori pemasukan: ${incomeCats.length > 0 ? incomeCats.join(', ') : 'Gaji, Bonus'}.
Kategori pengeluaran: ${expenseCats.length > 0 ? expenseCats.join(', ') : 'Makan, Transport, Tagihan, Belanja Rumah, Jajan, Cicilan, Lain-lain'}.
Dompet/sumber dana tersedia: ${accountListText}.
Aturan angka Indonesia: "ribu"/"rb" = x1000, "juta"/"jt" = x1000000, "goceng" = 5000, "ceban" = 10000, "gocap" = 50000.
Kenali waktu relatif seperti "kemarin" (kurangi 1 hari dari hari ini) atau "hari ini".
Jika ucapan menyebut gaji/bonus/dapat uang/terima transfer/pemasukan maka type = "income", selain itu "expense".
Jika ucapan menyebut sumber dana seperti cash/tunai, bank/transfer/BCA/Mandiri/BRI/BNI, DANA, GoPay, ShopeePay, OVO, dsb., isi accountName dengan nama dompet paling cocok dari daftar (kosongkan jika tidak disebut).
Transkrip ucapan: "${transcript}"`;

    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction:
        'Anda adalah asisten pencatat keuangan keluarga berbahasa Indonesia. Kembalikan JSON valid sesuai skema tanpa teks tambahan.',
      input: promptText,
      generation_config: {
        thinking_level: 'minimal',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            transcript: { type: 'string', description: 'Transkrip ucapan asli dalam Bahasa Indonesia.' },
            type: { type: 'string', enum: ['income', 'expense'] },
            amount: { type: 'number', description: 'Nominal dalam Rupiah bulat.' },
            categoryName: { type: 'string', description: 'Nama kategori paling sesuai dari daftar.' },
            accountName: { type: 'string', description: 'Nama dompet/sumber dana dari daftar jika disebut, kosong jika tidak.' },
            note: { type: 'string', description: 'Catatan singkat transaksi.' },
            merchant: { type: 'string', description: 'Nama tempat/toko jika disebut, kosong jika tidak.' },
            date: { type: 'string', description: 'Tanggal format YYYY-MM-DD.' },
          },
          required: ['transcript', 'type', 'amount', 'categoryName', 'accountName', 'note', 'merchant', 'date'],
        },
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(rawText) as {
      transcript?: string;
      type?: 'income' | 'expense';
      amount?: number;
      categoryName?: string;
      accountName?: string;
      note?: string;
      merchant?: string;
      date?: string;
    };

    const safeAmount = Number.isFinite(Number(parsed.amount)) ? Math.max(0, Math.round(Number(parsed.amount))) : 0;
    const safeDate = typeof parsed.date === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(parsed.date)
      ? parsed.date
      : todayDate;

    res.json({
      transcript: (parsed.transcript || transcript).slice(0, 400),
      type: parsed.type === 'income' ? 'income' : 'expense',
      amount: safeAmount,
      categoryName: (parsed.categoryName || (parsed.type === 'income' ? 'Gaji' : 'Lain-lain')).slice(0, 50),
      accountName: (parsed.accountName || '').slice(0, 50),
      note: (parsed.note || '').slice(0, 240),
      merchant: (parsed.merchant || '').slice(0, 100),
      date: safeDate,
    });
  } catch (error) {
    console.error('Voice parse error:', error);
    const mapped = extractErrorMessage(error);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

app.post('/api/parse-estatement', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'Kunci API Gemini belum tersedia di server. Silakan periksa Settings > Secrets.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const pdfBase64 = typeof body?.pdfBase64 === 'string' ? body.pdfBase64.trim() : '';
    const accountName = typeof body?.accountName === 'string' ? body.accountName.trim().slice(0, 50) : '';
    const accountType = typeof body?.accountType === 'string' ? body.accountType.trim().slice(0, 20) : '';
    const todayDate = typeof body?.todayDate === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(body.todayDate)
      ? body.todayDate
      : new Date().toISOString().slice(0, 10);
    const categories = sanitizeCategories(body?.categories);

    if (!pdfBase64 || pdfBase64.length < 100) {
      res.status(400).json({ error: 'File PDF e-statement kosong atau tidak valid.' });
      return;
    }

    const cleanedBase64 = pdfBase64.includes(',') ? pdfBase64.split(',')[1] : pdfBase64;
    if (cleanedBase64.length > 18_000_000) {
      res.status(413).json({
        error: 'Ukuran file PDF terlalu besar (maksimal sekitar 12 MB). Gunakan e-statement per bulan.',
      });
      return;
    }

    const incomeCats = categories.filter((c) => c.type === 'income').map((c) => c.name);
    const expenseCats = categories.filter((c) => c.type === 'expense').map((c) => c.name);

    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction:
        'Anda adalah analis mutasi rekening bank dan e-wallet Indonesia (BCA, Mandiri, BRI, BNI, BSI, Bank Jago, SeaBank, DANA, GoPay, ShopeePay, OVO, dsb.). Baca seluruh transaksi dari dokumen PDF e-statement ini secara akurat. Jangan mengarang transaksi. Untuk setiap baris mutasi: gunakan tanggal format YYYY-MM-DD (lihat periode statement jika tahun tidak tercantum di baris), amount dalam angka Rupiah bulat positif tanpa desimal/tanda minus, type = "income" untuk uang masuk / CR / kredit / top up masuk / terima transfer / gaji / bonus / bunga / cashback, dan type = "expense" untuk uang keluar / DB / debit / bayar / transfer keluar / tarik tunai / biaya admin. Pilih categoryName paling cocok dari daftar yang tersedia. Abaikan baris saldo awal/saldo akhir/subtotal/total mutasi. Jika dokumen bukan e-statement atau terproteksi password/tidak terbaca, kembalikan transactions berupa array kosong.',
      input: [
        {
          type: 'document',
          mime_type: 'application/pdf',
          data: cleanedBase64,
        },
        {
          type: 'text',
          text: `Ekstrak semua transaksi dari e-statement PDF ini untuk dompet/rekening "${accountName || 'Umum'}" (${accountType || 'bank'}).
Tanggal hari ini: ${todayDate}.
Kategori pemasukan tersedia: ${incomeCats.length > 0 ? incomeCats.join(', ') : 'Gaji, Bonus'}.
Kategori pengeluaran tersedia: ${expenseCats.length > 0 ? expenseCats.join(', ') : 'Makan, Transport, Tagihan, Belanja Rumah, Jajan, Cicilan, Lain-lain'}.`,
        },
      ],
      generation_config: {
        thinking_level: 'minimal',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            bankOrWallet: { type: 'string', description: 'Nama bank atau e-wallet pada dokumen.' },
            statementPeriod: { type: 'string', description: 'Periode laporan statement jika tertulis, mis. Desember 2026.' },
            openingBalance: { type: 'number', description: 'Saldo awal dalam Rupiah bulat, atau -1 jika tidak tertulis.' },
            closingBalance: { type: 'number', description: 'Saldo akhir dalam Rupiah bulat, atau -1 jika tidak tertulis.' },
            transactions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  date: { type: 'string', description: 'Tanggal transaksi YYYY-MM-DD.' },
                  description: { type: 'string', description: 'Uraian mutasi ringkas dan jelas.' },
                  merchant: { type: 'string', description: 'Nama merchant/pihak lawan jika jelas, kosong jika tidak.' },
                  amount: { type: 'number', description: 'Nominal Rupiah bulat positif.' },
                  type: { type: 'string', enum: ['income', 'expense'] },
                  categoryName: { type: 'string', description: 'Nama kategori paling cocok dari daftar.' },
                },
                required: ['date', 'description', 'merchant', 'amount', 'type', 'categoryName'],
              },
            },
          },
          required: ['bankOrWallet', 'statementPeriod', 'openingBalance', 'closingBalance', 'transactions'],
        },
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(rawText) as {
      bankOrWallet?: string;
      statementPeriod?: string;
      openingBalance?: number;
      closingBalance?: number;
      transactions?: Array<{
        date?: string;
        description?: string;
        merchant?: string;
        amount?: number;
        type?: 'income' | 'expense';
        categoryName?: string;
      }>;
    };

    const safeTransactions = Array.isArray(parsed.transactions)
      ? parsed.transactions
          .map((item) => {
            const amt = Number(item?.amount);
            if (!Number.isFinite(amt) || amt <= 0) return null;
            const dateStr =
              typeof item?.date === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(item.date)
                ? item.date
                : todayDate;
            const txType: 'income' | 'expense' = item?.type === 'income' ? 'income' : 'expense';
            return {
              date: dateStr,
              description: (typeof item?.description === 'string' ? item.description.trim() : '').slice(0, 240),
              merchant: (typeof item?.merchant === 'string' ? item.merchant.trim() : '').slice(0, 100),
              amount: Math.min(Math.round(amt), 100_000_000_000),
              type: txType,
              categoryName: (
                typeof item?.categoryName === 'string' && item.categoryName.trim()
                  ? item.categoryName.trim()
                  : txType === 'income'
                    ? 'Gaji'
                    : 'Lain-lain'
              ).slice(0, 50),
            };
          })
          .filter((item): item is NonNullable<typeof item> => item !== null)
          .slice(0, 300)
      : [];

    if (safeTransactions.length === 0) {
      res.status(422).json({
        error:
          'Tidak ditemukan transaksi yang terbaca di PDF ini. Pastikan file adalah e-statement asli dan tidak terkunci password.',
      });
      return;
    }

    const openingBalance =
      Number.isFinite(Number(parsed.openingBalance)) && Number(parsed.openingBalance) >= 0
        ? Math.round(Number(parsed.openingBalance))
        : null;
    const closingBalance =
      Number.isFinite(Number(parsed.closingBalance)) && Number(parsed.closingBalance) >= 0
        ? Math.round(Number(parsed.closingBalance))
        : null;

    res.json({
      bankOrWallet: (typeof parsed.bankOrWallet === 'string' ? parsed.bankOrWallet.trim() : accountName).slice(0, 80),
      statementPeriod: (typeof parsed.statementPeriod === 'string' ? parsed.statementPeriod.trim() : '').slice(0, 80),
      openingBalance,
      closingBalance,
      transactions: safeTransactions,
    });
  } catch (error) {
    console.error('e-Statement parse error:', error);
    const raw = error instanceof Error ? error.message : String(error);
    if (raw.toLowerCase().includes('password') || raw.toLowerCase().includes('encrypted')) {
      res.status(422).json({
        error: 'PDF terkunci password. Simpan ulang atau hapus password PDF terlebih dahulu sebelum diunggah.',
      });
      return;
    }
    const mapped = extractErrorMessage(error);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

async function startServer() {
  if (!isProduction) {
    // Serve a WebSocket-free Vite client module in dev middleware mode so
    // preview proxies without HMR WebSocket upgrades never log connection errors.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const idx = url.indexOf('?');
  return idx === -1 ? url + '?' + queryToInject : url.slice(0, idx) + '?' + queryToInject + '&' + url.slice(idx + 1);
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KasKeluarga server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
