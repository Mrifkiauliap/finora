import type { TransactionType } from '@/db/types';
import { MAX_IDR_AMOUNT } from './constants';
import { isValidCalendarDate } from './dates';

export interface CsvColumnMapping {
  dateCol: number;
  amountCol: number;
  typeCol: number | null;
  categoryCol: number | null;
  accountCol: number | null;
  noteCol: number | null;
  paymentMethodCol: number | null;
}

export function detectCsvDelimiter(sample: string): ',' | ';' {
  const cleaned = sample.replace(/^\uFEFF/, '');
  const firstLine = cleaned.split(/\r?\n/).find((line) => line.trim().length > 0) ?? '';
  let commaCount = 0;
  let semiCount = 0;
  let inQuotes = false;

  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (ch === '"') {
      if (inQuotes && firstLine[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes) {
      if (ch === ',') commaCount++;
      else if (ch === ';') semiCount++;
    }
  }

  return semiCount > commaCount ? ';' : ',';
}

export function parseCsvText(rawText: string): {
  headers: string[];
  rows: string[][];
  delimiter: ',' | ';';
} {
  const text = rawText.replace(/^\uFEFF/, '');
  const delimiter = detectCsvDelimiter(text);
  const parsedRows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentCell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        parsedRows.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else if (ch === '\n') {
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        parsedRows.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((cell) => cell.length > 0)) {
      parsedRows.push(currentRow);
    }
  }

  if (parsedRows.length === 0) {
    return { headers: [], rows: [], delimiter };
  }

  const [headers, ...rows] = parsedRows;
  return { headers: headers!, rows, delimiter };
}

export function autoDetectColumnMapping(headers: string[]): CsvColumnMapping {
  const normalized = headers.map((h) => h.trim().toLowerCase());

  const findIndex = (patterns: RegExp[]): number | null => {
    for (const pat of patterns) {
      const idx = normalized.findIndex((h) => pat.test(h));
      if (idx !== -1) return idx;
    }
    return null;
  };

  return {
    dateCol: findIndex([/^tanggal$/, /date/, /tgl/, /waktu/]) ?? 0,
    amountCol:
      findIndex([/^nominal/, /amount/, /jumlah/, /nilai/, /total/]) ??
      Math.min(1, Math.max(0, headers.length - 1)),
    typeCol: findIndex([/^tipe$/, /^type$/, /^jenis$/, /arus/]),
    categoryCol: findIndex([/kategori/, /category/]),
    accountCol: findIndex([/akun/, /dompet/, /account/, /rekening/, /wallet/]),
    noteCol: findIndex([/catatan/, /note/, /keterangan/, /deskripsi/, /desc/, /memo/]),
    paymentMethodCol: findIndex([/metode/, /payment/, /cara bayar/]),
  };
}

export function parseFlexibleDate(raw: string): string | null {
  const trimmed = raw.trim().replace(/^'/, '');
  if (!trimmed) return null;

  if (isValidCalendarDate(trimmed)) {
    return trimmed;
  }

  const isoPrefix = trimmed.slice(0, 10);
  if (isValidCalendarDate(isoPrefix)) {
    return isoPrefix;
  }

  // YYYY/MM/DD
  const ymdSlash = /^(\d{4})[\/.](\d{1,2})[\/.](\d{1,2})$/.exec(trimmed);
  if (ymdSlash) {
    const candidate = `${ymdSlash[1]}-${ymdSlash[2]!.padStart(2, '0')}-${ymdSlash[3]!.padStart(2, '0')}`;
    return isValidCalendarDate(candidate) ? candidate : null;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/.exec(trimmed);
  if (dmy) {
    const candidate = `${dmy[3]}-${dmy[2]!.padStart(2, '0')}-${dmy[1]!.padStart(2, '0')}`;
    return isValidCalendarDate(candidate) ? candidate : null;
  }

  return null;
}

export function parseFlexibleIdrAmount(
  raw: string
): { amount: number; isNegative: boolean } | null {
  const trimmed = raw.trim().replace(/^'/, '');
  if (!trimmed) return null;

  const isNegative = trimmed.startsWith('-') || /^\(.*\)$/.test(trimmed);
  let cleaned = trimmed.replace(/rp/gi, '').replace(/\s+/g, '').replace(/[()\-+]/g, '');

  if (!cleaned) return null;

  // Handle decimal suffix like ,00 or .00 at the very end
  cleaned = cleaned.replace(/[.,]00$/, '');
  const digitsOnly = cleaned.replace(/[.,]/g, '');

  if (!/^\d+$/.test(digitsOnly)) {
    return null;
  }

  const amount = Number(digitsOnly);
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > MAX_IDR_AMOUNT) {
    return null;
  }

  return { amount, isNegative };
}

export function parseTransactionTypeCell(
  raw: string,
  isNegativeAmount: boolean
): TransactionType {
  const normalized = raw.trim().replace(/^'/, '').toLowerCase();
  if (/^(pemasukan|income|masuk|kredit|cr|\+)$/.test(normalized)) {
    return 'income';
  }
  if (/^(pengeluaran|expense|keluar|debit|db|-)$/.test(normalized)) {
    return 'expense';
  }
  return isNegativeAmount ? 'expense' : 'income';
}
