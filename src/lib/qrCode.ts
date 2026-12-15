// Pure TypeScript ISO/IEC 18004 QR Code Generator (Versions 1–6, Byte Mode, EC Level M)

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function getGeneratorPoly(degree: number): Uint8Array {
  let poly: Uint8Array = new Uint8Array([1]);
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function computeReedSolomon(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = getGeneratorPoly(ecCount);
  const res = new Uint8Array(data.length + ecCount);
  res.set(data);
  for (let i = 0; i < data.length; i += 1) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j += 1) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

// Version specs for Error Correction Level M (1-8)
// Format: { version, size, totalDataBytes, ecBytesPerBlock, blocks: number[], align: number[] }
interface QrVersionSpec {
  version: number;
  size: number;
  dataBytes: number;
  ecBytesPerBlock: number;
  blocks: number[];
  align: number[];
}

const QR_M_SPECS: QrVersionSpec[] = [
  { version: 1, size: 21, dataBytes: 16, ecBytesPerBlock: 10, blocks: [16], align: [] },
  { version: 2, size: 25, dataBytes: 28, ecBytesPerBlock: 16, blocks: [28], align: [6, 18] },
  { version: 3, size: 29, dataBytes: 44, ecBytesPerBlock: 26, blocks: [44], align: [6, 22] },
  { version: 4, size: 33, dataBytes: 64, ecBytesPerBlock: 18, blocks: [32, 32], align: [6, 26] },
  { version: 5, size: 37, dataBytes: 86, ecBytesPerBlock: 24, blocks: [43, 43], align: [6, 30] },
  { version: 6, size: 41, dataBytes: 108, ecBytesPerBlock: 16, blocks: [27, 27, 27, 27], align: [6, 34] },
  { version: 7, size: 45, dataBytes: 124, ecBytesPerBlock: 18, blocks: [31, 31, 31, 31], align: [6, 22, 38] },
  { version: 8, size: 49, dataBytes: 154, ecBytesPerBlock: 22, blocks: [38, 38, 39, 39], align: [6, 24, 42] },
];

class BitBuffer {
  bits: number[] = [];
  push(value: number, length: number) {
    for (let i = length - 1; i >= 0; i -= 1) {
      this.bits.push((value >>> i) & 1);
    }
  }
}

function buildFormatBits(mask: number): number {
  // EC Level M = 00
  const data = (0 << 3) | (mask & 7);
  let rem = data << 10;
  const poly = 0x537;
  for (let i = 14; i >= 10; i -= 1) {
    if ((rem >>> i) & 1) {
      rem ^= poly << (i - 10);
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function placeFinder(grid: Int8Array, reserved: Uint8Array, size: number, r0: number, c0: number) {
  for (let dr = -1; dr <= 7; dr += 1) {
    for (let dc = -1; dc <= 7; dc += 1) {
      const r = r0 + dr;
      const c = c0 + dc;
      if (r < 0 || r >= size || c < 0 || c >= size) continue;
      const idx = r * size + c;
      reserved[idx] = 1;
      if (dr === -1 || dr === 7 || dc === -1 || dc === 7) {
        grid[idx] = 0;
      } else if (
        dr === 0 ||
        dr === 6 ||
        dc === 0 ||
        dc === 6 ||
        (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)
      ) {
        grid[idx] = 1;
      } else {
        grid[idx] = 0;
      }
    }
  }
}

function placeAlignment(grid: Int8Array, reserved: Uint8Array, size: number, cr: number, cc: number) {
  for (let dr = -2; dr <= 2; dr += 1) {
    for (let dc = -2; dc <= 2; dc += 1) {
      const r = cr + dr;
      const c = cc + dc;
      const idx = r * size + c;
      reserved[idx] = 1;
      grid[idx] =
        Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0) ? 1 : 0;
    }
  }
}

function applyMaskPattern(mask: number, r: number, c: number): boolean {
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

function penaltyScore(grid: Int8Array, size: number): number {
  let score = 0;
  for (let r = 0; r < size; r += 1) {
    let run = 1;
    for (let c = 1; c < size; c += 1) {
      if (grid[r * size + c] === grid[r * size + c - 1]) {
        run += 1;
        if (run === 5) score += 3;
        else if (run > 5) score += 1;
      } else {
        run = 1;
      }
    }
  }
  for (let c = 0; c < size; c += 1) {
    let run = 1;
    for (let r = 1; r < size; r += 1) {
      if (grid[r * size + c] === grid[(r - 1) * size + c]) {
        run += 1;
        if (run === 5) score += 3;
        else if (run > 5) score += 1;
      } else {
        run = 1;
      }
    }
  }
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      const v = grid[r * size + c];
      if (
        grid[r * size + c + 1] === v &&
        grid[(r + 1) * size + c] === v &&
        grid[(r + 1) * size + c + 1] === v
      ) {
        score += 3;
      }
    }
  }
  return score;
}

export interface QrMatrixResult {
  size: number;
  version: number;
  modules: boolean[][];
}

export function generateQrMatrix(rawText: string): QrMatrixResult | null {
  const bytes = new TextEncoder().encode(rawText);
  if (bytes.length === 0) return null;

  const spec = QR_M_SPECS.find((s) => bytes.length + 2 <= s.dataBytes);
  if (!spec) return null;

  const bb = new BitBuffer();
  bb.push(0b0100, 4); // Byte mode
  bb.push(bytes.length, 8); // Versions 1..9 byte length uses 8 bits
  for (const b of bytes) bb.push(b, 8);

  const totalDataBits = spec.dataBytes * 8;
  const terminator = Math.min(4, totalDataBits - bb.bits.length);
  bb.push(0, terminator);
  while (bb.bits.length % 8 !== 0) bb.bits.push(0);

  const dataBytes = new Uint8Array(spec.dataBytes);
  for (let i = 0; i < bb.bits.length / 8; i += 1) {
    let val = 0;
    for (let b = 0; b < 8; b += 1) {
      val = (val << 1) | bb.bits[i * 8 + b];
    }
    dataBytes[i] = val;
  }
  let padToggle = 0;
  for (let i = bb.bits.length / 8; i < spec.dataBytes; i += 1) {
    dataBytes[i] = padToggle === 0 ? 0xec : 0x11;
    padToggle ^= 1;
  }

  // Split into blocks & interleave
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (const bLen of spec.blocks) {
    const slice = dataBytes.slice(offset, offset + bLen);
    offset += bLen;
    dataBlocks.push(slice);
    ecBlocks.push(computeReedSolomon(slice, spec.ecBytesPerBlock));
  }

  const codewords: number[] = [];
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i += 1) {
    for (const blk of dataBlocks) {
      if (i < blk.length) codewords.push(blk[i]);
    }
  }
  for (let i = 0; i < spec.ecBytesPerBlock; i += 1) {
    for (const blk of ecBlocks) {
      codewords.push(blk[i]);
    }
  }

  const size = spec.size;
  const baseGrid = new Int8Array(size * size);
  const reserved = new Uint8Array(size * size);

  placeFinder(baseGrid, reserved, size, 0, 0);
  placeFinder(baseGrid, reserved, size, 0, size - 7);
  placeFinder(baseGrid, reserved, size, size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    reserved[6 * size + i] = 1;
    baseGrid[6 * size + i] = i % 2 === 0 ? 1 : 0;
    reserved[i * size + 6] = 1;
    baseGrid[i * size + 6] = i % 2 === 0 ? 1 : 0;
  }

  // Dark module
  reserved[(size - 8) * size + 8] = 1;
  baseGrid[(size - 8) * size + 8] = 1;

  // Alignment patterns
  for (const ar of spec.align) {
    for (const ac of spec.align) {
      const overlapsFinder =
        (ar <= 8 && ac <= 8) ||
        (ar <= 8 && ac >= size - 9) ||
        (ar >= size - 9 && ac <= 8);
      if (!overlapsFinder) {
        placeAlignment(baseGrid, reserved, size, ar, ac);
      }
    }
  }

  // Reserve format info slots
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      reserved[8 * size + i] = 1;
      reserved[i * size + 8] = 1;
    }
  }
  for (let i = size - 8; i < size; i += 1) {
    reserved[8 * size + i] = 1;
    reserved[i * size + 8] = 1;
  }

  // Reserve version info for version >= 7
  if (spec.version >= 7) {
    const vBits = spec.version === 7 ? 0x07c94 : 0x085bc;
    for (let i = 0; i < 18; i += 1) {
      const bit = (vBits >>> i) & 1;
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      reserved[r * size + c] = 1;
      baseGrid[r * size + c] = bit;
      reserved[c * size + r] = 1;
      baseGrid[c * size + r] = bit;
    }
  }

  // Place data bits zigzag
  const bitStream: number[] = [];
  for (const cw of codewords) {
    for (let b = 7; b >= 0; b -= 1) bitStream.push((cw >>> b) & 1);
  }

  let bitIdx = 0;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < size; step += 1) {
      const r = upward ? size - 1 - step : step;
      for (let dc = 0; dc <= 1; dc += 1) {
        const c = col - dc;
        const idx = r * size + c;
        if (!reserved[idx]) {
          baseGrid[idx] = bitIdx < bitStream.length ? bitStream[bitIdx++] : 0;
        }
      }
    }
    upward = !upward;
  }

  // Evaluate best mask
  let bestGrid = baseGrid;
  let bestPenalty = Infinity;

  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = new Int8Array(baseGrid);
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        const idx = r * size + c;
        if (!reserved[idx] && applyMaskPattern(mask, r, c)) {
          candidate[idx] ^= 1;
        }
      }
    }

    const fmt = buildFormatBits(mask);
    for (let i = 0; i < 15; i += 1) {
      const bit = (fmt >>> i) & 1;
      // Vertical + horizontal copies
      if (i < 6) candidate[i * size + 8] = bit;
      else if (i < 8) candidate[(i + 1) * size + 8] = bit;
      else candidate[(size - 15 + i) * size + 8] = bit;

      if (i < 8) candidate[8 * size + (size - 1 - i)] = bit;
      else if (i === 8) candidate[8 * size + 7] = bit;
      else candidate[8 * size + (14 - i)] = bit;
    }

    const score = penaltyScore(candidate, size);
    if (score < bestPenalty) {
      bestPenalty = score;
      bestGrid = candidate;
    }
  }

  const modules: boolean[][] = [];
  for (let r = 0; r < size; r += 1) {
    const row: boolean[] = [];
    for (let c = 0; c < size; c += 1) {
      row.push(bestGrid[r * size + c] === 1);
    }
    modules.push(row);
  }

  return { size, version: spec.version, modules };
}

export function qrMatrixToSvg(matrix: QrMatrixResult, quietZone = 3): string {
  const total = matrix.size + quietZone * 2;
  const rects: string[] = [];
  for (let r = 0; r < matrix.size; r += 1) {
    for (let c = 0; c < matrix.size; c += 1) {
      if (matrix.modules[r][c]) {
        rects.push(`<rect x="${c + quietZone}" y="${r + quietZone}" width="1" height="1"/>`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#ffffff"/><g fill="#000000">${rects.join('')}</g></svg>`;
}
