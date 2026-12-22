import { isValid } from 'date-fns';
import type { PaymentMethod, TransactionType } from '@/db/types';
import { MAX_IDR_AMOUNT, MIN_IDR_AMOUNT } from './constants';

export interface OcrTextBox {
  text: string;
  confidence?: number;
  box:
    | number[][]
    | {
        x: number;
        y: number;
        width: number;
        height: number;
      };
}

export interface ReceiptAmountCandidate {
  amount: number;
  label: string;
  score: number;
}

export interface ReceiptAccountOption {
  id: string;
  name: string;
  provider?: string;
  type: string;
}

export interface ReceiptCategoryOption {
  id: string;
  name: string;
  type: TransactionType;
  isArchived?: boolean;
}

export interface ParseReceiptOptions {
  accounts?: readonly ReceiptAccountOption[];
  categories?: readonly ReceiptCategoryOption[];
}

export interface ParsedReceiptResult {
  type: TransactionType;
  amount: number | null;
  amountCandidates: ReceiptAmountCandidate[];
  adminFee: number | null;
  date: string | null;
  merchant: string | null;
  detectedItems: string[];
  suggestedPaymentMethod: PaymentMethod | null;
  suggestedAccountId: string | null;
  suggestedCategoryId: string | null;
  suggestedNote: string;
  rawText: string;
}

interface NormalizedBoxMetrics {
  text: string;
  left: number;
  cy: number;
  height: number;
}

function getBoxMetrics(item: OcrTextBox): NormalizedBoxMetrics | null {
  const text = item.text.trim();
  if (!text) return null;

  if (Array.isArray(item.box)) {
    const pts = item.box.filter((p) => Array.isArray(p) && p.length >= 2);
    if (pts.length === 0) return null;
    const xs = pts.map((p) => Number(p[0] ?? 0));
    const ys = pts.map((p) => Number(p[1] ?? 0));
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    return {
      text,
      left: minX,
      cy: (minY + maxY) / 2,
      height: Math.max(1, maxY - minY),
    };
  }

  const { x, y, height } = item.box;
  const safeHeight = Math.max(1, height);
  return {
    text,
    left: x,
    cy: y + safeHeight / 2,
    height: safeHeight,
  };
}

/**
 * Reconstructs horizontal lines from 2D OCR bounding boxes so 2-column thermal
 * receipts ("TOTAL BAYAR" on the left, "Rp 48.500" on the right) merge cleanly.
 */
export function reconstructSpatialReceiptLines(boxes: readonly OcrTextBox[]): string[] {
  const metrics = boxes
    .map(getBoxMetrics)
    .filter((m): m is NormalizedBoxMetrics => m !== null);

  if (metrics.length === 0) return [];

  const heights = metrics.map((m) => m.height).sort((a, b) => a - b);
  const medianHeight = heights[Math.floor(heights.length / 2)] ?? 16;
  const rowTolerance = Math.max(8, medianHeight * 0.58);

  const sorted = [...metrics].sort((a, b) => a.cy - b.cy || a.left - b.left);
  const rows: Array<{ items: NormalizedBoxMetrics[]; meanCy: number }> = [];

  for (const item of sorted) {
    let bestRow: { items: NormalizedBoxMetrics[]; meanCy: number } | null = null;
    let bestDiff = Infinity;

    for (const row of rows) {
      const diff = Math.abs(item.cy - row.meanCy);
      if (diff <= rowTolerance && diff < bestDiff) {
        bestDiff = diff;
        bestRow = row;
      }
    }

    if (bestRow) {
      bestRow.items.push(item);
      bestRow.meanCy =
        bestRow.items.reduce((acc, cur) => acc + cur.cy, 0) / bestRow.items.length;
    } else {
      rows.push({ items: [item], meanCy: item.cy });
    }
  }

  rows.sort((a, b) => a.meanCy - b.meanCy);

  return rows.map((row) =>
    row.items
      .sort((a, b) => a.left - b.left)
      .map((i) => i.text)
      .join('   ')
  );
}

const INDONESIAN_MONTHS: Record<string, number> = {
  jan: 1,
  januari: 1,
  january: 1,
  feb: 2,
  februari: 2,
  february: 2,
  mar: 3,
  maret: 3,
  march: 3,
  apr: 4,
  april: 4,
  mei: 5,
  may: 5,
  jun: 6,
  juni: 6,
  june: 6,
  jul: 7,
  juli: 7,
  july: 7,
  agu: 8,
  ags: 8,
  agustus: 8,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  okt: 10,
  oktober: 10,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  des: 12,
  desember: 12,
  dec: 12,
  december: 12,
};

const INCOME_PATTERNS: readonly RegExp[] = [
  /\btransfer\s+masuk\b/i,
  /\bdana\s+masuk\b/i,
  /\buang\s+masuk\b/i,
  /\bsaldo\s+masuk\b/i,
  /\bpemasukan\b/i,
  /\bberhasil\s+diterima\b/i,
  /\bterima\s+dana\b/i,
  /\buang\s+diterima\b/i,
  /\bditerima\s+dari\b/i,
];

const ADMIN_FEE_LINE_RE =
  /\b(biaya\s*(admin|layanan|transaksi|transfer|jasa(?:\s+aplikasi)?|platform|penanganan|bi-?fast)|admin\s*fee|bi-?fast\s*fee)\b/i;

const PRINCIPAL_TRANSFER_RE =
  /\b(nominal\s*transfer|jumlah\s*transfer|nominal\s*kirim|nominal\s*pembayaran|nominal\s*transaksi|nominal\s*pokok)\b/i;

const HIGH_PRIORITY_TOTAL_RE =
  /\b(grand\s*total|total\s*bayar|total\s*pembayaran|total\s*transaksi|total\s*tagihan|total\s*belanja|total\s*debet|total\s*debit|jumlah\s*bayar|jumlah\s*transfer|nominal\s*transfer|total\s*harga|total\s*akhir|total)\b/i;

const MEDIUM_PRIORITY_AMOUNT_RE =
  /\b(sub\s*total|subtotal|nominal|jumlah|bayar|tagihan|amount|price|harga)\b/i;

const STACKED_AMOUNT_LABEL_RE =
  /^\s*(?:grand\s*total|total\s*bayar|total\s*pembayaran|total\s*transaksi|total\s*tagihan|total\s*belanja|total\s*debet|total\s*debit|total\s*harga|total\s*akhir|total|jumlah\s*bayar|jumlah\s*transfer|nominal\s*transfer|nominal\s*kirim|nominal\s*pembayaran|nominal\s*transaksi|nominal|jumlah|subtotal|sub\s*total|tagihan|biaya\s*(?:admin|layanan|transaksi|transfer|jasa(?:\s+aplikasi)?|platform|penanganan|bi-?fast)|admin\s*fee|bi-?fast\s*fee)\s*[:=-]?\s*$/i;

const PENALTY_LINE_RE =
  /\b(kembali|kembalian|change|tunai\s*diterima|uang\s*tunai|tunai|cash|saldo|poin|point|hemat|anda\s*hemat|diskon|discount|potongan|voucher|ppn|pajak|tax|dpp|rounding|pembulatan|qty|item|pcs|kg|gr|gram|liter|ltr|nmid|id\s*transaksi|no\.?\s*ref|no\.?\s*rek|no\.?\s*kartu|npwp|nik|stroom|token|va\b|virtual\s*account)\b/i;

const MERCHANT_LABEL_RE =
  /^\s*(?:nama\s+)?(?:merchant|penerima|tujuan|bayar\s+ke|dibayar\s+ke|toko|nama\s+toko|store|outlet|kepada)\s*[:=-]\s*(.+)$/i;

const STACKED_MERCHANT_LABEL_RE =
  /^\s*(?:nama\s+)?(?:merchant|penerima|tujuan|bayar\s+ke|dibayar\s+ke|toko|nama\s+toko|store|outlet|kepada)\s*[:=-]?\s*$/i;

const SKIP_HEADER_RE =
  /\b(berhasil|transaksi|transfer|pembayaran|bukti|struk|receipt|invoice|tanggal|tgl|waktu|jam|ref|referensi|id\s*transaksi|status|rincian|detail|terima\s*kasih|thank\s*you|jl\.|jalan|telp|hp|no\.|npwp|nik|nmid|stroom|token|www\.|http|qr|qris|total|subtotal|sub\s*total|nominal|jumlah|biaya|admin|layanan|saldo|tunai|kembali|kembalian|diskon|hemat|anda\s*hemat|ppn|pajak|dpp|wib|wita|wit|bi-?fast|rekening|sumber\s*dana|metode|catatan|referensi)\b/i;

const NOISE_LINE_RE =
  /\b(nmid|no\.?\s*ref|no\.?\s*rek|no\.?\s*kartu|ref\.?\s*id|id\s*transaksi|id\s*pelanggan|stroom|token|npwp|nik|kode\s*bayar|virtual\s*account|rrn|approval|trace|auth)\b/i;

const PAYMENT_KEYWORDS: ReadonlyArray<{
  pattern: RegExp;
  method: PaymentMethod;
  accountHint?: string;
}> = [
  { pattern: /\bqris\b/i, method: 'e_wallet' },
  { pattern: /\bgopay\b|\bgo-?pay\b/i, method: 'e_wallet', accountHint: 'gopay' },
  { pattern: /\bovo\b/i, method: 'e_wallet', accountHint: 'ovo' },
  { pattern: /\bdana\b/i, method: 'e_wallet', accountHint: 'dana' },
  { pattern: /\bshopeepay\b|\bshopee\s*pay\b|\bspay\b/i, method: 'e_wallet', accountHint: 'shopeepay' },
  { pattern: /\blinkaja\b|\blink\s*aja\b/i, method: 'e_wallet', accountHint: 'linkaja' },
  { pattern: /\bbsi\b|\bbyond\b|\bbank\s+syariah\s+indonesia\b/i, method: 'bank_transfer', accountHint: 'bsi' },
  { pattern: /\bmybca\b|\bbca\b|\bblu\b|\bbank\s+central\s+asia\b/i, method: 'bank_transfer', accountHint: 'bca' },
  { pattern: /\bbrimo\b|\bbri\b|\bbank\s+rakyat\s+indonesia\b/i, method: 'bank_transfer', accountHint: 'bri' },
  { pattern: /\blivin['’]?\b|\bmandiri\b/i, method: 'bank_transfer', accountHint: 'mandiri' },
  { pattern: /\bwondr\b|\bbni\b/i, method: 'bank_transfer', accountHint: 'bni' },
  { pattern: /\bbank\s+jago\b|\bjago\b/i, method: 'bank_transfer', accountHint: 'jago' },
  { pattern: /\bseabank\b|\bsea\s*bank\b/i, method: 'bank_transfer', accountHint: 'seabank' },
  { pattern: /\bjenius\b|\bbtpn\b/i, method: 'bank_transfer', accountHint: 'jenius' },
  { pattern: /\bocto\b|\bcimb\b/i, method: 'bank_transfer', accountHint: 'cimb' },
  { pattern: /\bpermata\b|\bbtn\b|\bdanamon\b/i, method: 'bank_transfer' },
  { pattern: /\bbi-?fast\b|\btransfer\s*bank\b|\bvirtual\s*account\b|\bva\b/i, method: 'bank_transfer' },
  { pattern: /\bkartu\s*debit\b|\bdebit\b/i, method: 'debit_card' },
  { pattern: /\bkartu\s*kredit\b|\bcredit\s*card\b/i, method: 'credit_card' },
  { pattern: /\btunai\b|\bcash\b/i, method: 'cash', accountHint: 'tunai' },
];

const CATEGORY_RULES: ReadonlyArray<{
  systemId: string;
  fallbackNames: readonly string[];
  pattern: RegExp;
}> = [
  {
    systemId: 'cat-sys-bills',
    fallbackNames: ['tagihan', 'utilitas'],
    pattern:
      /\b(pln|token\s*listrik|listrik|stroom|pdam|bpjs|indihome|telkomsel|xl\b|axis\b|indosat|im3|by\.?u|tri\b|smartfren|biznet|myrepublic|first\s*media|iconnet|pulsa|paket\s*data|vps|hosting|domain|iuran|wifi|internet|gas\s*pgn|cicilan|pbb|pajak\s*kendaraan|asuransi)\b/i,
  },
  {
    systemId: 'cat-sys-transport',
    fallbackNames: ['transportasi', 'transport'],
    pattern:
      /\b(gojek|goride|gocar|grab|grabcar|grabbike|maxim|indrive|blue\s*bird|pertamina|spbu|pertalite|pertamax|shell|vivo|bp\s*akr|kai\b|commuter|krl|mrt|lrt|transjakarta|bus|angkot|parkir|e-?toll|tol\b|bensin|bbm|traveloka|tiket\.com|pelni|garuda|lion\s*air|citilink|super\s*air\s*jet|whoosh)\b/i,
  },
  {
    systemId: 'cat-sys-health',
    fallbackNames: ['kesehatan', 'health'],
    pattern:
      /\b(apotek|apotik|kimia\s*farma|k-?24|century|guardian|watsons|halodoc|alodokter|klinik|puskesmas|rumah\s*sakit|\brs\b|rsud|dokter|lab\b|prodia|obat|vitamin|medis|bpjs\s*kesehatan)\b/i,
  },
  {
    systemId: 'cat-sys-education',
    fallbackNames: ['pendidikan', 'edukasi'],
    pattern:
      /\b(gramedia|udemy|coursera|ruangguru|kampus|universitas|sekolah|spp|ukt|kursus|buku|les\b|skripsi|fotokopi|stationery|atk)\b/i,
  },
  {
    systemId: 'cat-sys-entertainment',
    fallbackNames: ['hiburan', 'entertainment'],
    pattern:
      /\b(netflix|spotify|youtube|google\s*one|disney|vidio|viu|bioskop|xxi|cgv|cinepolis|cinema|steam|playstation|valorant|mobile\s*legends|genshin|game|karaoke|konser|ticketbox)\b/i,
  },
  {
    systemId: 'cat-sys-food',
    fallbackNames: ['makanan', 'minuman', 'kuliner'],
    pattern:
      /\b(warteg|warkop|warung|resto|restoran|cafe|kafe|kopi|coffee|starbucks|fore\b|kenangan|janji\s*jiwa|tuku|tomoro|mixue|kfc|mcd|mcdonald|hokben|richeese|sederhana|padang|bakso|mie\s*gacoan|solaria|marugame|pizza|burger|boba|gofood|grabfood|shopeefood|bakery|roti|ayam|sate|nasi|geprek|martabak|seblak|es\s*teh)\b/i,
  },
  {
    systemId: 'cat-sys-shopping',
    fallbackNames: ['belanja', 'shopping'],
    pattern:
      /\b(indomaret|alfamart|alfamidi|lawson|familymart|circle\s*k|superindo|hypermart|transmart|lottemart|ranch\s*market|farmers\s*market|shopee|tokopedia|blibli|lazada|bukalapak|tiktok\s*shop|uniqlo|zara|h&m|ikea|ace\s*hardware|azko|mr\.?\s*diy|miniso|erajaya|ibox|sociolla|zalora)\b/i,
  },
];

function fixOcrDigits(raw: string): string {
  // Replace common OCR letter confusions only when adjacent to digits or separators
  return raw
    .replace(/(\d)[Oo](?=\d|[.,\s]|$)/g, '$10')
    .replace(/([.,\s]|^)[Oo](?=\d)/g, '$10')
    .replace(/(\d)[Oo](?=\d)/g, '$10')
    .replace(/(\d)[lI](?=\d|[.,]|$)/g, '$11')
    .replace(/([.,]|^)[lI](?=\d)/g, '$11');
}

export function parseIndonesianReceiptAmount(raw: string): number | null {
  if (!raw) return null;

  let cleaned = fixOcrDigits(raw.trim());
  // Ignore phone numbers starting with 08, +62, or 628 without separators
  const rawDigitsOnly = cleaned.replace(/\D/g, '');
  if (
    !cleaned.includes('.') &&
    !cleaned.includes(',') &&
    /^(08|628)\d{7,}$/.test(rawDigitsOnly)
  ) {
    return null;
  }

  // Ignore unformatted long IDs / reference numbers (>= 10 digits with no separators)
  if (!cleaned.includes('.') && !cleaned.includes(',') && rawDigitsOnly.length >= 10) {
    return null;
  }

  // Strip leading currency prefix
  cleaned = cleaned.replace(/^(?:rp\.?|idr)\s*/i, '').trim();
  // Strip trailing currency markers like ",-" or "/-"
  cleaned = cleaned.replace(/(?:[,-]\s*-|\/-)\s*$/, '').trim();
  // Remove internal spaces around separators
  cleaned = cleaned.replace(/\s*([.,])\s*/g, '$1').replace(/\s+/g, '');

  if (!cleaned || !/^\d[\d.,]*$/.test(cleaned)) return null;

  // Handle decimal suffix (,00 or .00 or ,50) at the end
  if (/[.,]\d{1,2}$/.test(cleaned)) {
    const sepMatch = cleaned.match(/^([\d.,]+)[.,](\d{1,2})$/);
    if (sepMatch) {
      const intPart = sepMatch[1] ?? '';
      const fracPart = sepMatch[2] ?? '';
      if (fracPart.length <= 2) {
        cleaned = intPart;
      }
    }
  }

  const digits = cleaned.replace(/[.,]/g, '');
  if (!digits || !/^\d+$/.test(digits)) return null;

  const value = Number.parseInt(digits, 10);
  if (!Number.isSafeInteger(value) || value < MIN_IDR_AMOUNT || value > MAX_IDR_AMOUNT) {
    return null;
  }
  return value;
}

function stripReceiptNoise(line: string): string {
  return line
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')
    .replace(/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g, ' ')
    // Strip Indonesian dot/colon times ("14:22", "14:22:05", "14.22 WIB", "14.22.05 WITA")
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:WIB|WITA|WIT))?\b/gi, ' ')
    .replace(/\b\d{1,2}\.\d{2}(?:\.\d{2})?\s*(?:WIB|WITA|WIT)\b/gi, ' ')
    // Strip PLN 20-digit token groups ("1234-5678-9012-3456-7890")
    .replace(/\b\d{4}(?:[-\s]\d{4}){3,4}\b/g, ' ')
    // Strip NMID codes ("ID1024338899001")
    .replace(/\bID\d{10,}\b/gi, ' ')
    // Strip quantities and units ("2 x", "500 gr", "1.5 L")
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:x|pcs|pc|item|qty|kg|gr|gram|ml|l|ltr)\b/gi, ' ')
    // Strip phone numbers (+62 8xx, 08xx)
    .replace(/(?:\+?62|0)8\d{7,12}\b/g, ' ');
}

function extractAmountsFromLine(line: string): number[] {
  const sanitized = stripReceiptNoise(line);
  const results: number[] = [];
  const tokenRe = /(?:rp\.?|idr)?\s*(\d[\d.,oOlI]{0,18})(?:\s*,-)?/gi;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(sanitized)) !== null) {
    const fullToken = match[0] ?? '';
    const numToken = match[1] ?? '';
    const hasCurrencyPrefix = /\b(?:rp\.?|idr)/i.test(fullToken);
    const hasSeparator = /[.,]/.test(numToken);

    const parsed = parseIndonesianReceiptAmount(hasCurrencyPrefix ? fullToken : numToken);
    if (parsed === null) continue;
    if (!hasCurrencyPrefix && !hasSeparator && parsed < 500) continue;

    // Exclude bare 4-digit years like 2024, 2025, 2026, 2027
    if (!hasCurrencyPrefix && !hasSeparator && parsed >= 1990 && parsed <= 2100) {
      continue;
    }

    results.push(parsed);
  }
  return results;
}

function toValidLocalIsoDate(year: number, month: number, day: number): string | null {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const dt = new Date(year, month - 1, day);
  if (
    !isValid(dt) ||
    dt.getFullYear() !== year ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day
  ) {
    return null;
  }
  const yyyy = String(year).padStart(4, '0');
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function extractReceiptDate(text: string): string | null {
  // 1. YYYY-MM-DD
  const isoMatch = text.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
  if (isoMatch) {
    const parsed = toValidLocalIsoDate(
      Number(isoMatch[1]),
      Number(isoMatch[2]),
      Number(isoMatch[3])
    );
    if (parsed) return parsed;
  }

  // 2. DD Mon YYYY (Indonesian or English month names)
  const namedMonthRe = /\b(\d{1,2})\s+([a-zA-Z]{3,12})\.?\s*,?\s*(20\d{2})\b/g;
  let m: RegExpExecArray | null;
  while ((m = namedMonthRe.exec(text)) !== null) {
    const day = Number(m[1]);
    const monthKey = (m[2] ?? '').toLowerCase();
    const month = INDONESIAN_MONTHS[monthKey];
    const year = Number(m[3]);
    if (month) {
      const parsed = toValidLocalIsoDate(year, month, day);
      if (parsed) return parsed;
    }
  }

  // 3. DD/MM/YYYY or DD-MM-YYYY (also supports 2-digit year like 16/12/26)
  const dmyMatch = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    let year = Number(dmyMatch[3]);
    if (year < 100) year += 2000;
    const parsed = toValidLocalIsoDate(year, month, day);
    if (parsed) return parsed;
  }

  return null;
}

function cleanMerchantName(raw: string): string | null {
  const cleaned = raw
    .replace(/\s+/g, ' ')
    .replace(/^[*\-_=:|•\s]+|[*\-_=:|•\s]+$/g, '')
    .trim();
  if (cleaned.length < 2 || cleaned.length > 80) return null;
  if (/^\d[\d\s\-*]+$/.test(cleaned)) return null;
  if (/^(?:rp\.?|idr)\s*\d/i.test(cleaned)) return null;
  return cleaned;
}

function extractMerchant(lines: readonly string[]): string | null {
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    const inlineMatch = line.match(MERCHANT_LABEL_RE);
    if (inlineMatch?.[1]) {
      const candidate = cleanMerchantName(inlineMatch[1]);
      if (candidate && !SKIP_HEADER_RE.test(candidate)) return candidate;
    }

    // Stacked mobile banking / e-wallet layout:
    // Line i: "Penerima" / "Merchant"
    // Line i+1: "Warkop Kopi Kenangan"
    if (STACKED_MERCHANT_LABEL_RE.test(line) && i + 1 < lines.length) {
      const nextLine = lines[i + 1]!;
      if (
        !SKIP_HEADER_RE.test(nextLine) &&
        !NOISE_LINE_RE.test(nextLine) &&
        extractAmountsFromLine(nextLine).length === 0
      ) {
        const candidate = cleanMerchantName(nextLine);
        if (candidate && /[a-zA-Z]{2,}/.test(candidate)) {
          return candidate;
        }
      }
    }
  }

  // Fallback to first clean header line near the top of a receipt
  for (const line of lines.slice(0, 6)) {
    if (SKIP_HEADER_RE.test(line) || NOISE_LINE_RE.test(line)) continue;
    if (extractAmountsFromLine(line).length > 0) continue;
    const candidate = cleanMerchantName(line);
    if (candidate && /[a-zA-Z]{3,}/.test(candidate)) {
      return candidate;
    }
  }

  return null;
}

function extractLineItems(lines: readonly string[], merchant: string | null): string[] {
  const items: string[] = [];
  const seen = new Set<string>();
  const merchantLower = (merchant ?? '').toLowerCase();

  for (const line of lines) {
    if (
      HIGH_PRIORITY_TOTAL_RE.test(line) ||
      MEDIUM_PRIORITY_AMOUNT_RE.test(line) ||
      ADMIN_FEE_LINE_RE.test(line) ||
      PENALTY_LINE_RE.test(line) ||
      SKIP_HEADER_RE.test(line) ||
      NOISE_LINE_RE.test(line)
    ) {
      continue;
    }

    const amounts = extractAmountsFromLine(line);
    if (amounts.length === 0) continue;

    // Extract the leading product name before the qty/price columns
    const stripped = line
      .replace(/(?:rp\.?|idr)\s*[\d.,oOlI]+.*$/i, '')
      .replace(/\s+\d+(?:[.,]\d+)?\s*(?:x|pcs|pc|item|qty|kg|gr|gram|ml|l|ltr)\b.*$/i, '')
      .replace(/\s{2,}\d[\d.,]*.*$/, '')
      .replace(/\s+\d{1,3}(?:[.,]\d{3})+.*$/, '')
      .replace(/^[*\-•\d.\s]+/, '')
      .trim();

    if (stripped.length < 3 || stripped.length > 40) continue;
    if (!/[a-zA-Z]{3,}/.test(stripped)) continue;
    if (merchantLower && stripped.toLowerCase() === merchantLower) continue;

    const key = stripped.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      items.push(stripped);
      if (items.length >= 3) break;
    }
  }

  return items;
}

function detectPaymentAndAccount(
  text: string,
  accounts: readonly ReceiptAccountOption[]
): { method: PaymentMethod | null; accountId: string | null } {
  const lower = text.toLowerCase();

  // Direct match against user's configured account names/providers first
  let matchedAccount: ReceiptAccountOption | null = null;
  for (const acc of accounts) {
    const nameLower = acc.name.trim().toLowerCase();
    const providerLower = (acc.provider ?? '').trim().toLowerCase();
    if (
      nameLower.length >= 3 &&
      new RegExp(`\\b${escapeRegExp(nameLower)}\\b`, 'i').test(lower)
    ) {
      matchedAccount = acc;
      break;
    }
    if (
      providerLower.length >= 3 &&
      new RegExp(`\\b${escapeRegExp(providerLower)}\\b`, 'i').test(lower)
    ) {
      matchedAccount = acc;
      break;
    }
  }

  let method: PaymentMethod | null = null;
  let hint: string | undefined;
  for (const rule of PAYMENT_KEYWORDS) {
    if (rule.pattern.test(text)) {
      method = rule.method;
      hint = rule.accountHint;
      break;
    }
  }

  if (!matchedAccount && hint) {
    matchedAccount =
      accounts.find(
        (a) =>
          a.name.toLowerCase().includes(hint!) ||
          (a.provider ?? '').toLowerCase().includes(hint!)
      ) ?? null;
  }

  if (!matchedAccount && method) {
    if (method === 'cash') {
      matchedAccount = accounts.find((a) => a.type === 'cash') ?? null;
    } else if (method === 'e_wallet') {
      matchedAccount = accounts.find((a) => a.type === 'e_wallet') ?? null;
    } else if (method === 'bank_transfer' || method === 'debit_card') {
      matchedAccount = accounts.find((a) => a.type === 'bank') ?? null;
    } else if (method === 'credit_card') {
      matchedAccount = accounts.find((a) => a.type === 'credit_card') ?? null;
    }
  }

  return { method, accountId: matchedAccount?.id ?? null };
}

function detectCategory(
  searchText: string,
  type: TransactionType,
  categories: readonly ReceiptCategoryOption[]
): string | null {
  if (type === 'income') {
    const salaryCat = categories.find(
      (c) => c.type === 'income' && !c.isArchived && /gaji|salary/i.test(c.name)
    );
    if (/gaji|salary|payroll/i.test(searchText) && salaryCat) {
      return salaryCat.id;
    }
    return null;
  }

  for (const rule of CATEGORY_RULES) {
    if (!rule.pattern.test(searchText)) continue;
    const byId = categories.find(
      (c) => c.id === rule.systemId && c.type === 'expense' && !c.isArchived
    );
    if (byId) return byId.id;
    const byName = categories.find(
      (c) =>
        c.type === 'expense' &&
        !c.isArchived &&
        rule.fallbackNames.some((kw) => c.name.toLowerCase().includes(kw))
    );
    if (byName) return byName.id;
  }

  return null;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function pairStackedKeyValues(lines: readonly string[]): string[] {
  const paired: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const current = lines[i]!;
    const currentAmounts = extractAmountsFromLine(current);
    if (
      currentAmounts.length === 0 &&
      STACKED_AMOUNT_LABEL_RE.test(current) &&
      i + 1 < lines.length
    ) {
      const next = lines[i + 1]!;
      const nextAmounts = extractAmountsFromLine(next);
      if (nextAmounts.length > 0 && /^\s*(?:rp\.?|idr|\d)/i.test(next)) {
        paired.push(`${current}   ${next}`);
        i += 1;
        continue;
      }
    }
    paired.push(current);
  }
  return paired;
}

export function parseReceiptText(
  rawText: string,
  options: ParseReceiptOptions = {}
): ParsedReceiptResult {
  const accounts = options.accounts ?? [];
  const categories = options.categories ?? [];
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = normalized
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const lines = pairStackedKeyValues(rawLines);

  const type: TransactionType = INCOME_PATTERNS.some((re) => re.test(normalized))
    ? 'income'
    : 'expense';

  let rawAdminFee: number | null = null;
  let principalTransferAmount: number | null = null;
  let totalAmount: number | null = null;
  let totalAmountScore = -1;
  const candidateMap = new Map<number, ReceiptAmountCandidate>();

  const recordCandidate = (amount: number, label: string, score: number) => {
    const existing = candidateMap.get(amount);
    if (!existing || score > existing.score) {
      candidateMap.set(amount, { amount, label, score });
    }
  };

  for (const line of lines) {
    // Ignore pure ID/NMID/token lines unless they also explicitly carry a currency label
    if (NOISE_LINE_RE.test(line) && !HIGH_PRIORITY_TOTAL_RE.test(line) && !ADMIN_FEE_LINE_RE.test(line)) {
      continue;
    }

    const amounts = extractAmountsFromLine(line);
    if (amounts.length === 0) continue;

    const lineValue = amounts[amounts.length - 1]!;

    if (ADMIN_FEE_LINE_RE.test(line)) {
      if (lineValue >= 1 && lineValue <= 500_000) {
        rawAdminFee = lineValue;
      }
      recordCandidate(lineValue, 'Biaya Admin', 5);
      continue;
    }

    let score = 20;
    let label = 'Terdeteksi';

    if (PENALTY_LINE_RE.test(line) && !HIGH_PRIORITY_TOTAL_RE.test(line)) {
      score = 10;
      label = 'Nominal lain';
    } else if (PRINCIPAL_TRANSFER_RE.test(line)) {
      principalTransferAmount = lineValue;
      score = 92;
      label = 'Nominal Transfer';
    } else if (HIGH_PRIORITY_TOTAL_RE.test(line)) {
      if (
        /grand\s*total|total\s*bayar|total\s*pembayaran|total\s*transaksi|total\s*tagihan|total\s*debet|total\s*debit/i.test(
          line
        )
      ) {
        score = 100;
        label = 'Total Bayar';
      } else {
        score = 88;
        label = 'Total';
      }
      if (score >= totalAmountScore) {
        totalAmountScore = score;
        totalAmount = lineValue;
      }
    } else if (MEDIUM_PRIORITY_AMOUNT_RE.test(line)) {
      score = 65;
      label = /sub\s*total|subtotal/i.test(line) ? 'Subtotal' : 'Nominal';
    } else if (/\b(?:rp\.?|idr)\b/i.test(line)) {
      score = 45;
      label = 'Rupiah';
    }

    for (const amt of amounts) {
      recordCandidate(
        amt,
        amt === lineValue ? label : 'Terdeteksi',
        amt === lineValue ? score : Math.min(score, 30)
      );
    }
  }

  const sortedCandidates = Array.from(candidateMap.values())
    .sort((a, b) => b.score - a.score || b.amount - a.amount)
    .slice(0, 6);

  let selectedAmount: number | null = sortedCandidates[0]?.amount ?? null;
  let effectiveAdminFee: number | null = null;

  // Smart reconciliation between principal, adminFee, and all-in total:
  // 1. Transfer receipt with explicit principal + adminFee (and total absent or equal to sum):
  //    split into principal + separate adminFee so Finora doesn't double-count.
  // 2. Marketplace/delivery checkout with total already including service fee (and no matching principal):
  //    keep total as amount and omit adminFee to prevent double-charging.
  if (type === 'expense' && rawAdminFee !== null && rawAdminFee > 0) {
    // Also recognize plain "Nominal" / "Subtotal" when it adds up exactly to Total - adminFee
    let effectivePrincipal = principalTransferAmount;
    if (effectivePrincipal === null && totalAmount !== null && totalAmount > rawAdminFee) {
      const targetPrincipal = totalAmount - rawAdminFee;
      const matchingCandidate = Array.from(candidateMap.values()).find(
        (c) => c.amount === targetPrincipal && c.score >= 60
      );
      if (matchingCandidate) {
        effectivePrincipal = matchingCandidate.amount;
      }
    }

    if (
      effectivePrincipal !== null &&
      (totalAmount === null || totalAmount === effectivePrincipal + rawAdminFee)
    ) {
      selectedAmount = effectivePrincipal;
      effectiveAdminFee = rawAdminFee;
    } else if (totalAmount !== null && totalAmount > rawAdminFee) {
      selectedAmount = totalAmount;
      effectiveAdminFee = null;
    } else if (effectivePrincipal === null && selectedAmount === null) {
      effectiveAdminFee = null;
    }
  }

  const date = extractReceiptDate(normalized);
  const merchant = extractMerchant(rawLines);
  const detectedItems = extractLineItems(rawLines, merchant);
  const { method: suggestedPaymentMethod, accountId: suggestedAccountId } =
    detectPaymentAndAccount(normalized, accounts);
  const suggestedCategoryId = detectCategory(
    `${merchant ?? ''}\n${detectedItems.join(' ')}\n${normalized}`,
    type,
    categories
  );

  const methodTag =
    suggestedPaymentMethod === 'e_wallet' && /\bqris\b/i.test(normalized)
      ? 'QRIS'
      : suggestedPaymentMethod === 'bank_transfer'
        ? 'Transfer'
        : null;

  let suggestedNote = '';
  if (merchant && methodTag && !merchant.toLowerCase().includes(methodTag.toLowerCase())) {
    suggestedNote = `${methodTag} - ${merchant}`;
  } else if (merchant) {
    suggestedNote = merchant;
  } else if (methodTag) {
    suggestedNote = `Transaksi ${methodTag}`;
  }
  if (suggestedNote.length > 500) {
    suggestedNote = suggestedNote.slice(0, 500);
  }

  return {
    type,
    amount: selectedAmount,
    amountCandidates: sortedCandidates,
    adminFee: effectiveAdminFee,
    date,
    merchant,
    detectedItems,
    suggestedPaymentMethod,
    suggestedAccountId,
    suggestedCategoryId,
    suggestedNote,
    rawText: normalized.trim(),
  };
}
