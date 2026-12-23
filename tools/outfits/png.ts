// A small PNG writer and reader (8-bit RGB, no interlace) for the outfit sheets, on Node's own zlib.
import { crc32, deflateSync, inflateSync } from 'node:zlib';

const paeth = (a: number, b: number, c: number): number => {
  const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};
const filtered = (f: number, a: number, b: number, c: number): number => (f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : f === 4 ? paeth(a, b, c) : 0);

export function encodePng(w: number, h: number, rgb: Uint8Array): Buffer {
  const stride = w * 3, raw = Buffer.alloc((stride + 1) * h), row = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    let best = Infinity;
    for (const f of [0, 1, 2, 4]) {
      let score = 0;
      for (let i = 0; i < stride; i++) {
        const o = y * stride + i, a = i >= 3 ? rgb[o - 3] : 0, b = y ? rgb[o - stride] : 0, c = y && i >= 3 ? rgb[o - stride - 3] : 0;
        const v = (rgb[o] - filtered(f, a, b, c)) & 255;
        row[i] = v; score += v < 128 ? v : 256 - v;
      }
      if (score < best) { best = score; raw[y * (stride + 1)] = f; raw.set(row, y * (stride + 1) + 1); }
    }
  }
  const chunk = (type: string, data: Buffer): Buffer => {
    const b = Buffer.alloc(12 + data.length);
    b.writeUInt32BE(data.length, 0); b.write(type, 4, 'ascii'); data.copy(b, 8);
    b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length);
    return b;
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

export function decodePng(file: Buffer): { w: number; h: number; rgb: Uint8Array } {
  const w = file.readUInt32BE(16), h = file.readUInt32BE(20);
  if (file[24] !== 8 || file[25] !== 2 || file[28] !== 0) throw new Error('decodePng: only 8-bit RGB without interlace');
  const parts: Buffer[] = [];
  for (let o = 8; o < file.length;) { const n = file.readUInt32BE(o); if (file.toString('ascii', o + 4, o + 8) === 'IDAT') parts.push(file.subarray(o + 8, o + 8 + n)); o += 12 + n; }
  const raw = inflateSync(Buffer.concat(parts)), stride = w * 3, rgb = new Uint8Array(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i++) {
      const o = y * stride + i, a = i >= 3 ? rgb[o - 3] : 0, b = y ? rgb[o - stride] : 0, c = y && i >= 3 ? rgb[o - stride - 3] : 0;
      rgb[o] = raw[y * (stride + 1) + 1 + i] + filtered(f, a, b, c);
    }
  }
  return { w, h, rgb };
}
