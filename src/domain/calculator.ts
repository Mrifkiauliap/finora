import { MAX_IDR_AMOUNT } from './constants';

export type CalculatorOp = '+' | '-' | '*' | '/';

type Token =
  | { kind: 'num'; value: number }
  | { kind: 'op'; value: CalculatorOp };

const OP_SET = new Set<string>(['+', '-', '*', '/']);

function normalizeOperators(raw: string): string {
  return raw
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/\s+/g, '');
}

/**
 * Mengevaluasi ekspresi aritmatika kalkulator murni tanpa eval() (patuh CSP ketat).
 * Mendukung prioritas perkalian & pembagian di atas penjumlahan & pengurangan.
 */
export function evaluateCalculatorExpression(
  rawExpr: string
): { ok: true; value: number } | { ok: false; error: string } {
  const cleaned = normalizeOperators(rawExpr).replace(/[+\-*/]+$/, '');
  if (!cleaned) {
    return { ok: true, value: 0 };
  }

  const tokens: Token[] = [];
  let i = 0;

  // Izinkan tanda minus di awal ekspresi sebagai angka negatif awal
  while (i < cleaned.length) {
    const ch = cleaned[i]!;
    if (
      (ch === '-' && i === 0) ||
      (ch >= '0' && ch <= '9')
    ) {
      let numStr = ch;
      i += 1;
      while (i < cleaned.length) {
        const nextCh = cleaned[i]!;
        if (nextCh >= '0' && nextCh <= '9') {
          numStr += nextCh;
          i += 1;
        } else {
          break;
        }
      }
      const parsed = Number(numStr);
      if (!Number.isFinite(parsed)) {
        return { ok: false, error: 'Angka tidak valid.' };
      }
      tokens.push({ kind: 'num', value: parsed });
    } else if (OP_SET.has(ch)) {
      if (tokens.length === 0 || tokens[tokens.length - 1]?.kind === 'op') {
        return { ok: false, error: 'Urutan operator tidak valid.' };
      }
      tokens.push({ kind: 'op', value: ch as CalculatorOp });
      i += 1;
    } else {
      return { ok: false, error: 'Karakter tidak dikenali dalam perhitungan.' };
    }
  }

  if (tokens.length === 0) {
    return { ok: true, value: 0 };
  }

  // Pass 1: Evaluasi * dan /
  const reduced: Token[] = [];
  let idx = 0;
  while (idx < tokens.length) {
    const current = tokens[idx]!;
    if (current.kind === 'op' && (current.value === '*' || current.value === '/')) {
      const left = reduced.pop();
      const right = tokens[idx + 1];
      if (!left || left.kind !== 'num' || !right || right.kind !== 'num') {
        return { ok: false, error: 'Ekspresi perhitungan belum lengkap.' };
      }
      if (current.value === '/' && right.value === 0) {
        return { ok: false, error: 'Tidak dapat membagi dengan nol.' };
      }
      const val =
        current.value === '*' ? left.value * right.value : left.value / right.value;
      reduced.push({ kind: 'num', value: val });
      idx += 2;
    } else {
      reduced.push(current);
      idx += 1;
    }
  }

  // Pass 2: Evaluasi + dan -
  const first = reduced[0];
  if (!first || first.kind !== 'num') {
    return { ok: false, error: 'Ekspresi perhitungan tidak valid.' };
  }
  let acc = first.value;
  for (let k = 1; k < reduced.length; k += 2) {
    const opTok = reduced[k];
    const numTok = reduced[k + 1];
    if (!opTok || opTok.kind !== 'op' || !numTok || numTok.kind !== 'num') {
      return { ok: false, error: 'Ekspresi perhitungan tidak valid.' };
    }
    acc = opTok.value === '+' ? acc + numTok.value : acc - numTok.value;
  }

  if (!Number.isFinite(acc)) {
    return { ok: false, error: 'Hasil perhitungan melebihi batas numerik.' };
  }

  const rounded = Math.round(acc);
  const clamped = Math.max(0, Math.min(MAX_IDR_AMOUNT, rounded));
  return { ok: true, value: clamped };
}

const digitFormatter = new Intl.NumberFormat('id-ID', {
  maximumFractionDigits: 0,
});

/**
 * Memformat ekspresi kalkulator agar setiap angka memiliki pemisah ribuan Indonesia
 * dan simbol operator tampil ramah dibaca (×, ÷, −, +).
 */
export function formatCalculatorExpressionDisplay(rawExpr: string): string {
  const cleaned = normalizeOperators(rawExpr);
  if (!cleaned) return '0';

  const parts = cleaned.split(/([+\-*/])/g).filter(Boolean);
  return parts
    .map((part) => {
      if (part === '*') return ' × ';
      if (part === '/') return ' ÷ ';
      if (part === '+') return ' + ';
      if (part === '-') return ' − ';
      const num = Number(part);
      return Number.isFinite(num) ? digitFormatter.format(num) : part;
    })
    .join('')
    .trim();
}
