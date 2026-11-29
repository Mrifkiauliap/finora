/**
 * Encoder QR Code standar ISO/IEC 18004 murni (Byte Mode, Error Correction Level L, Versi 1..25)
 * tanpa dependency eksternal sehingga aman untuk CSP ketat dan offline-first.
 */

interface VersionEccSpec {
  ecPerBlock: number;
  g1Blocks: number;
  g1DataCw: number;
  g2Blocks: number;
  g2DataCw: number;
}

// Tabel ECC Level L (ISO/IEC 18004 Table 9) untuk Versi 1..25
const ECC_L_SPECS: readonly VersionEccSpec[] = [
  { ecPerBlock: 7, g1Blocks: 1, g1DataCw: 19, g2Blocks: 0, g2DataCw: 0 }, // V1
  { ecPerBlock: 10, g1Blocks: 1, g1DataCw: 34, g2Blocks: 0, g2DataCw: 0 }, // V2
  { ecPerBlock: 15, g1Blocks: 1, g1DataCw: 55, g2Blocks: 0, g2DataCw: 0 }, // V3
  { ecPerBlock: 20, g1Blocks: 1, g1DataCw: 80, g2Blocks: 0, g2DataCw: 0 }, // V4
  { ecPerBlock: 26, g1Blocks: 1, g1DataCw: 108, g2Blocks: 0, g2DataCw: 0 }, // V5
  { ecPerBlock: 18, g1Blocks: 2, g1DataCw: 68, g2Blocks: 0, g2DataCw: 0 }, // V6
  { ecPerBlock: 20, g1Blocks: 2, g1DataCw: 78, g2Blocks: 0, g2DataCw: 0 }, // V7
  { ecPerBlock: 24, g1Blocks: 2, g1DataCw: 97, g2Blocks: 0, g2DataCw: 0 }, // V8
  { ecPerBlock: 30, g1Blocks: 2, g1DataCw: 116, g2Blocks: 0, g2DataCw: 0 }, // V9
  { ecPerBlock: 18, g1Blocks: 2, g1DataCw: 68, g2Blocks: 2, g2DataCw: 69 }, // V10
  { ecPerBlock: 20, g1Blocks: 4, g1DataCw: 81, g2Blocks: 0, g2DataCw: 0 }, // V11
  { ecPerBlock: 24, g1Blocks: 2, g1DataCw: 92, g2Blocks: 2, g2DataCw: 93 }, // V12
  { ecPerBlock: 26, g1Blocks: 4, g1DataCw: 107, g2Blocks: 0, g2DataCw: 0 }, // V13
  { ecPerBlock: 30, g1Blocks: 3, g1DataCw: 115, g2Blocks: 1, g2DataCw: 116 }, // V14
  { ecPerBlock: 22, g1Blocks: 5, g1DataCw: 87, g2Blocks: 1, g2DataCw: 88 }, // V15
  { ecPerBlock: 24, g1Blocks: 5, g1DataCw: 98, g2Blocks: 1, g2DataCw: 99 }, // V16
  { ecPerBlock: 28, g1Blocks: 1, g1DataCw: 107, g2Blocks: 5, g2DataCw: 108 }, // V17
  { ecPerBlock: 30, g1Blocks: 5, g1DataCw: 120, g2Blocks: 1, g2DataCw: 121 }, // V18
  { ecPerBlock: 28, g1Blocks: 3, g1DataCw: 113, g2Blocks: 4, g2DataCw: 114 }, // V19
  { ecPerBlock: 28, g1Blocks: 3, g1DataCw: 107, g2Blocks: 5, g2DataCw: 108 }, // V20
  { ecPerBlock: 28, g1Blocks: 4, g1DataCw: 116, g2Blocks: 4, g2DataCw: 117 }, // V21
  { ecPerBlock: 28, g1Blocks: 2, g1DataCw: 111, g2Blocks: 7, g2DataCw: 112 }, // V22
  { ecPerBlock: 30, g1Blocks: 4, g1DataCw: 121, g2Blocks: 5, g2DataCw: 122 }, // V23
  { ecPerBlock: 30, g1Blocks: 6, g1DataCw: 117, g2Blocks: 4, g2DataCw: 118 }, // V24
  { ecPerBlock: 26, g1Blocks: 8, g1DataCw: 106, g2Blocks: 4, g2DataCw: 107 }, // V25
];

const ALIGNMENT_POSITIONS: readonly (readonly number[])[] = [
  [], // V1
  [6, 18], // V2
  [6, 22], // V3
  [6, 26], // V4
  [6, 30], // V5
  [6, 34], // V6
  [6, 22, 38], // V7
  [6, 24, 42], // V8
  [6, 26, 46], // V9
  [6, 28, 50], // V10
  [6, 30, 54], // V11
  [6, 32, 58], // V12
  [6, 34, 62], // V13
  [6, 26, 46, 66], // V14
  [6, 26, 48, 70], // V15
  [6, 26, 50, 74], // V16
  [6, 30, 54, 78], // V17
  [6, 30, 56, 82], // V18
  [6, 30, 58, 86], // V19
  [6, 34, 62, 90], // V20
  [6, 28, 50, 72, 94], // V21
  [6, 26, 50, 74, 98], // V22
  [6, 30, 54, 78, 102], // V23
  [6, 28, 54, 80, 106], // V24
  [6, 32, 58, 84, 110], // V25
];

// Tabel log/exp GF(256) dengan polinomial primitif 0x11d
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255]!;
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[(GF_LOG[a]! + GF_LOG[b]!) % 255]!;
}

function buildRsGenerator(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i]!;
    for (let j = 0; j < poly.length; j++) {
      next[j] = (next[j]! ^ poly[j]!) & 0xff;
      next[j + 1] = (next[j + 1]! ^ gfMul(poly[j]!, factor)) & 0xff;
    }
    poly = next;
  }
  return poly;
}

function computeRsRemainder(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = buildRsGenerator(ecCount);
  const res = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i]! ^ res[0]!;
    res.copyWithin(0, 1);
    res[ecCount - 1] = 0;
    for (let j = 0; j < ecCount; j++) {
      res[j] = res[j]! ^ gfMul(gen[j + 1]!, factor);
    }
  }
  return res;
}

class BitBuffer {
  private bits: number[] = [];

  appendBits(value: number, bitLength: number): void {
    for (let i = bitLength - 1; i >= 0; i--) {
      this.bits.push((value >>> i) & 1);
    }
  }

  get length(): number {
    return this.bits.length;
  }

  toBytes(): Uint8Array {
    const out = new Uint8Array(Math.ceil(this.bits.length / 8));
    for (let i = 0; i < this.bits.length; i++) {
      if (this.bits[i]) {
        out[i >> 3] = out[i >> 3]! | (0x80 >>> (i & 7));
      }
    }
    return out;
  }
}

function getTotalDataCodewords(spec: VersionEccSpec): number {
  return spec.g1Blocks * spec.g1DataCw + spec.g2Blocks * spec.g2DataCw;
}

function selectVersion(byteLength: number): { version: number; spec: VersionEccSpec } {
  for (let idx = 0; idx < ECC_L_SPECS.length; idx++) {
    const version = idx + 1;
    const spec = ECC_L_SPECS[idx]!;
    const totalDataBits = getTotalDataCodewords(spec) * 8;
    const charCountBits = version <= 9 ? 8 : 16;
    const requiredBits = 4 + charCountBits + byteLength * 8;
    if (requiredBits <= totalDataBits) {
      return { version, spec };
    }
  }
  throw new Error(
    `Data QR terlalu besar (${byteLength} byte). Gunakan salin-tempel kode teks untuk payload di atas 1.273 byte.`
  );
}

function buildCodewords(bytes: Uint8Array, version: number, spec: VersionEccSpec): number[] {
  const totalDataCw = getTotalDataCodewords(spec);
  const bb = new BitBuffer();

  // Byte Mode indicator = 0100
  bb.appendBits(0b0100, 4);
  bb.appendBits(bytes.length, version <= 9 ? 8 : 16);
  for (let i = 0; i < bytes.length; i++) {
    bb.appendBits(bytes[i]!, 8);
  }

  const maxBits = totalDataCw * 8;
  const terminatorLen = Math.min(4, maxBits - bb.length);
  bb.appendBits(0, terminatorLen);

  while (bb.length % 8 !== 0) {
    bb.appendBits(0, 1);
  }

  let padIndex = 0;
  const padBytes = [0xec, 0x11];
  while (bb.length < maxBits) {
    bb.appendBits(padBytes[padIndex & 1]!, 8);
    padIndex += 1;
  }

  const dataBytes = bb.toBytes();
  const dataBlocks: Uint8Array[] = [];
  const eccBlocks: Uint8Array[] = [];

  let offset = 0;
  for (let b = 0; b < spec.g1Blocks; b++) {
    const block = dataBytes.subarray(offset, offset + spec.g1DataCw);
    dataBlocks.push(block);
    eccBlocks.push(computeRsRemainder(block, spec.ecPerBlock));
    offset += spec.g1DataCw;
  }
  for (let b = 0; b < spec.g2Blocks; b++) {
    const block = dataBytes.subarray(offset, offset + spec.g2DataCw);
    dataBlocks.push(block);
    eccBlocks.push(computeRsRemainder(block, spec.ecPerBlock));
    offset += spec.g2DataCw;
  }

  const interleaved: number[] = [];
  const maxDataLen = Math.max(spec.g1DataCw, spec.g2DataCw);
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) interleaved.push(blk[i]!);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const ecc of eccBlocks) {
      interleaved.push(ecc[i]!);
    }
  }

  return interleaved;
}

function getFormatBits(maskPattern: number): number {
  // ECC Level L = 01
  const data = (0b01 << 3) | maskPattern;
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) {
      rem ^= 0b10100110111 << (i - 10);
    }
  }
  return ((data << 10) | rem) ^ 0b101010000010010;
}

function getVersionBits(version: number): number {
  let rem = version << 12;
  for (let i = 17; i >= 12; i--) {
    if ((rem >>> i) & 1) {
      rem ^= 0b1111100100101 << (i - 12);
    }
  }
  return (version << 12) | rem;
}

function isMaskMatched(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function calculatePenalty(modules: boolean[][]): number {
  const n = modules.length;
  let penalty = 0;

  // Rule 1: 5+ consecutive same-color modules in row/col
  for (let r = 0; r < n; r++) {
    let runColor = modules[r]![0]!;
    let runLen = 1;
    for (let c = 1; c < n; c++) {
      if (modules[r]![c] === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = modules[r]![c]!;
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }
  for (let c = 0; c < n; c++) {
    let runColor = modules[0]![c]!;
    let runLen = 1;
    for (let r = 1; r < n; r++) {
      if (modules[r]![c] === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = modules[r]![c]!;
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }

  // Rule 2: 2x2 blocks
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const val = modules[r]![c]!;
      if (
        modules[r]![c + 1] === val &&
        modules[r + 1]![c] === val &&
        modules[r + 1]![c + 1] === val
      ) {
        penalty += 3;
      }
    }
  }

  // Rule 3: Finder-like 1:1:3:1:1 patterns
  const matchPattern = (arr: boolean[], start: number): boolean => {
    const p1 = [true, false, true, true, true, false, true, false, false, false, false];
    const p2 = [false, false, false, false, true, false, true, true, true, false, true];
    let m1 = true;
    let m2 = true;
    for (let k = 0; k < 11; k++) {
      if (arr[start + k] !== p1[k]) m1 = false;
      if (arr[start + k] !== p2[k]) m2 = false;
    }
    return m1 || m2;
  };
  for (let r = 0; r < n; r++) {
    const row = modules[r]!;
    for (let c = 0; c <= n - 11; c++) {
      if (matchPattern(row, c)) penalty += 40;
    }
  }
  const colArr = new Array<boolean>(n);
  for (let c = 0; c < n; c++) {
    for (let r = 0; r < n; r++) colArr[r] = modules[r]![c]!;
    for (let r = 0; r <= n - 11; r++) {
      if (matchPattern(colArr, r)) penalty += 40;
    }
  }

  // Rule 4: Dark proportion
  let darkCount = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (modules[r]![c]) darkCount += 1;
    }
  }
  const pct = (darkCount * 100) / (n * n);
  const prev5 = Math.floor(pct / 5) * 5;
  const next5 = prev5 + 5;
  penalty += Math.min(Math.abs(prev5 - 50) / 5, Math.abs(next5 - 50) / 5) * 10;

  return penalty;
}

export interface QrMatrixResult {
  size: number;
  version: number;
  modules: boolean[][];
}

export function generateQrMatrix(text: string): QrMatrixResult {
  const bytes = new TextEncoder().encode(text);
  const { version, spec } = selectVersion(bytes.length);
  const size = version * 4 + 17;

  const baseModules: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => false)
  );
  const isFunction: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => false)
  );

  const setFunctionModule = (r: number, c: number, dark: boolean) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    baseModules[r]![c] = dark;
    isFunction[r]![c] = true;
  };

  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunctionModule(r, c, inOuter && (onBorder || inCenter));
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    const dark = i % 2 === 0;
    setFunctionModule(6, i, dark);
    setFunctionModule(i, 6, dark);
  }

  // Alignment patterns (hanya lewati 3 sudut yang bertumpuk dengan finder pattern)
  const alignCoords = ALIGNMENT_POSITIONS[version - 1] ?? [];
  for (const ar of alignCoords) {
    for (const ac of alignCoords) {
      const overlapsTopLeft = ar <= 8 && ac <= 8;
      const overlapsTopRight = ar <= 8 && ac >= size - 9;
      const overlapsBottomLeft = ar >= size - 9 && ac <= 8;
      if (overlapsTopLeft || overlapsTopRight || overlapsBottomLeft) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFunctionModule(ar + dr, ac + dc, dark);
        }
      }
    }
  }

  // Reserve format info & dark module
  for (let i = 0; i <= 8; i++) {
    if (!isFunction[8]![i]) setFunctionModule(8, i, false);
    if (!isFunction[i]![8]) setFunctionModule(i, 8, false);
    if (i < 8) {
      setFunctionModule(8, size - 1 - i, false);
      setFunctionModule(size - 1 - i, 8, false);
    }
  }
  setFunctionModule(4 * version + 9, 8, true);

  // Reserve & write version info for V7+
  if (version >= 7) {
    const verBits = getVersionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = ((verBits >>> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setFunctionModule(a, b, bit);
      setFunctionModule(b, a, bit);
    }
  }

  // Place data & ECC bits in zig-zag order
  const codewords = buildCodewords(bytes, version, spec);
  let bitIdx = 0;
  const totalCodewordBits = codewords.length * 8;

  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        const upward = ((right + 1) & 2) === 0;
        const r = upward ? size - 1 - vert : vert;
        if (!isFunction[r]![c]!) {
          let dark = false;
          if (bitIdx < totalCodewordBits) {
            const cw = codewords[bitIdx >> 3]!;
            dark = ((cw >>> (7 - (bitIdx & 7))) & 1) === 1;
            bitIdx += 1;
          }
          baseModules[r]![c] = dark;
        }
      }
    }
  }

  // Evaluate 8 mask patterns and pick lowest penalty
  let bestMask = 0;
  let bestPenalty = Number.POSITIVE_INFINITY;
  let bestModules = baseModules;

  for (let mask = 0; mask < 8; mask++) {
    const candidate = baseModules.map((row, r) =>
      row.map((val, c) =>
        isFunction[r]![c]! ? val : isMaskMatched(mask, r, c) ? !val : val
      )
    );

    const fmtBits = getFormatBits(mask);
    for (let i = 0; i < 15; i++) {
      const bit = ((fmtBits >>> i) & 1) === 1;
      if (i < 6) candidate[i]![8] = bit;
      else if (i < 8) candidate[i + 1]![8] = bit;
      else candidate[size - 15 + i]![8] = bit;

      if (i < 8) candidate[8]![size - 1 - i] = bit;
      else if (i < 9) candidate[8]![15 - i] = bit;
      else candidate[8]![14 - i] = bit;
    }

    const penalty = calculatePenalty(candidate);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = mask;
      bestModules = candidate;
    }
  }

  void bestMask;
  return { size, version, modules: bestModules };
}

export function buildQrSvgPath(matrix: QrMatrixResult, margin: number = 4): {
  viewBoxSize: number;
  pathData: string;
} {
  const viewBoxSize = matrix.size + margin * 2;
  const segments: string[] = [];
  for (let r = 0; r < matrix.size; r++) {
    for (let c = 0; c < matrix.size; c++) {
      if (matrix.modules[r]![c]) {
        segments.push(`M${c + margin},${r + margin}h1v1h-1z`);
      }
    }
  }
  return { viewBoxSize, pathData: segments.join('') };
}
