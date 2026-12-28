import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Category, Transaction } from '../types';
import { formatDateID, formatRupiah } from './format';

export interface ReportSummaryRow {
  categoryName: string;
  type: 'Pemasukan' | 'Pengeluaran';
  total: number;
  budget: number;
  variance: number;
  count: number;
}

function buildCategorySummary(transactions: Transaction[], categories: Category[], multiplier = 1): ReportSummaryRow[] {
  const map = new Map<string, ReportSummaryRow>();
  for (const cat of categories) {
    map.set(cat.id, {
      categoryName: cat.name,
      type: cat.type === 'income' ? 'Pemasukan' : 'Pengeluaran',
      total: 0,
      budget: cat.type === 'expense' ? cat.monthlyBudget * multiplier : 0,
      variance: cat.type === 'expense' ? cat.monthlyBudget * multiplier : 0,
      count: 0,
    });
  }
  for (const tx of transactions) {
    const existing = map.get(tx.categoryId);
    if (existing) {
      existing.total += tx.amount;
      existing.count += 1;
      existing.variance = existing.type === 'Pengeluaran' ? existing.budget - existing.total : 0;
    } else {
      map.set(tx.categoryId || tx.categoryName, {
        categoryName: tx.categoryName,
        type: tx.type === 'income' ? 'Pemasukan' : 'Pengeluaran',
        total: tx.amount,
        budget: 0,
        variance: 0,
        count: 1,
      });
    }
  }
  return Array.from(map.values())
    .filter((row) => row.total > 0 || row.budget > 0)
    .sort((a, b) => {
      if (a.type !== b.type) return a.type === 'Pemasukan' ? -1 : 1;
      return b.total - a.total;
    });
}

export function exportToExcel(options: {
  title: string;
  periodLabel: string;
  filename: string;
  transactions: Transaction[];
  categories: Category[];
  monthMultiplier?: number;
}): void {
  const { title, periodLabel, filename, transactions, categories, monthMultiplier = 1 } = options;
  const totalIncome = transactions.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const totalExpense = transactions.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const balance = totalIncome - totalExpense;

  const summaryRows = [
    [title],
    ['Periode', periodLabel],
    ['Total Pemasukan', totalIncome],
    ['Total Pengeluaran', totalExpense],
    ['Saldo Bersih', balance],
    ['Jumlah Transaksi', transactions.length],
    [],
    ['Ringkasan per Kategori'],
    ['Kategori', 'Jenis', 'Jumlah Transaksi', 'Realisasi (Rp)', 'Budget (Rp)', 'Sisa / Selisih (Rp)'],
    ...buildCategorySummary(transactions, categories, monthMultiplier).map((r) => [
      r.categoryName,
      r.type,
      r.count,
      r.total,
      r.budget,
      r.type === 'Pengeluaran' && r.budget > 0 ? r.variance : '',
    ]),
  ];

  const txRows = transactions.map((tx) => ({
    Tanggal: tx.date,
    Jenis: tx.type === 'income' ? 'Pemasukan' : 'Pengeluaran',
    Kategori: tx.categoryName,
    Dompet: tx.accountName || '-',
    'Nominal (Rp)': tx.amount,
    Anggota: tx.profileName,
    Toko: tx.merchant || '-',
    Catatan: tx.note || '-',
    Sumber:
      tx.source === 'receipt'
        ? 'Scan Struk'
        : tx.source === 'voice'
          ? 'Suara'
          : tx.source === 'statement'
            ? 'e-Statement'
            : 'Manual',
  }));

  const workbook = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 24 }, { wch: 16 }, { wch: 16 }, { wch: 18 }, { wch: 18 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(workbook, wsSummary, 'Ringkasan');

  const wsTx = XLSX.utils.json_to_sheet(txRows);
  wsTx['!cols'] = [
    { wch: 13 },
    { wch: 13 },
    { wch: 18 },
    { wch: 14 },
    { wch: 16 },
    { wch: 14 },
    { wch: 20 },
    { wch: 32 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(workbook, wsTx, 'Transaksi');

  XLSX.writeFile(workbook, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportToPDF(options: {
  title: string;
  periodLabel: string;
  householdName: string;
  filename: string;
  transactions: Transaction[];
  categories: Category[];
  monthMultiplier?: number;
}): void {
  const { title, periodLabel, householdName, filename, transactions, categories, monthMultiplier = 1 } = options;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const totalIncome = transactions.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const totalExpense = transactions.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const balance = totalIncome - totalExpense;

  // Header
  doc.setFillColor(15, 118, 110);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(title, 14, 13);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(`${householdName}  |  Periode: ${periodLabel}`, 14, 21);

  // Summary block
  doc.setTextColor(17, 24, 39);
  autoTable(doc, {
    startY: 34,
    head: [['Total Pemasukan', 'Total Pengeluaran', 'Selisih / Saldo', 'Jumlah Transaksi']],
    body: [[formatRupiah(totalIncome), formatRupiah(totalExpense), formatRupiah(balance), String(transactions.length)]],
    theme: 'grid',
    headStyles: { fillColor: [241, 245, 249], textColor: [17, 24, 39], fontStyle: 'bold' },
    styles: { fontSize: 10, cellPadding: 4, halign: 'left' },
  });

  // Category summary
  const summaryRows = buildCategorySummary(transactions, categories, monthMultiplier);
  const afterFirst = (doc as jsPDF & { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 58;
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('Ringkasan per Kategori', 14, afterFirst + 10);

  autoTable(doc, {
    startY: afterFirst + 14,
    head: [['Kategori', 'Jenis', 'Transaksi', 'Realisasi', 'Anggaran', 'Sisa / Lebih']],
    body: summaryRows.map((r) => [
      r.categoryName,
      r.type,
      String(r.count),
      formatRupiah(r.total),
      r.budget > 0 ? formatRupiah(r.budget) : '-',
      r.type === 'Pengeluaran' && r.budget > 0 ? formatRupiah(r.variance) : '-',
    ]),
    theme: 'striped',
    headStyles: { fillColor: [15, 118, 110], textColor: [255, 255, 255] },
    styles: { fontSize: 8.5, cellPadding: 2.8 },
    columnStyles: {
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
    },
  });

  // Detailed transactions (capped safely at 150 rows for compact printable PDF)
  const afterSecond = (doc as jsPDF & { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 110;
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text(
    `Rincian Transaksi${transactions.length > 150 ? ' (150 terbaru)' : ''}`,
    14,
    afterSecond + 10,
  );

  autoTable(doc, {
    startY: afterSecond + 14,
    head: [['Tanggal', 'Kategori', 'Dompet', 'Anggota', 'Catatan / Toko', 'Nominal']],
    body: transactions.slice(0, 150).map((tx) => [
      formatDateID(tx.date),
      tx.categoryName,
      tx.accountName || '-',
      tx.profileName,
      [tx.merchant, tx.note].filter(Boolean).join(' - ') || '-',
      `${tx.type === 'income' ? '+' : '-'}${formatRupiah(tx.amount)}`,
    ]),
    theme: 'striped',
    headStyles: { fillColor: [15, 118, 110], textColor: [255, 255, 255] },
    styles: { fontSize: 7.5, cellPadding: 2 },
    columnStyles: {
      5: { halign: 'right' },
    },
  });

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}
