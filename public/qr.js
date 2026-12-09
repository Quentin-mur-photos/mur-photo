// Mini générateur de QR code (mode octets, niveau de correction L, versions 1 à 6)
// Implémentation autonome, sans dépendance.
(function (root) {
  'use strict';
  const ECC = [-1, 7, 10, 15, 20, 26, 18];   // octets de correction par bloc (niveau L)
  const BLK = [-1, 1, 1, 1, 1, 1, 2];         // nombre de blocs (niveau L)

  function rawModules(v) {
    let r = (16 * v + 128) * v + 64;
    if (v >= 2) { const na = Math.floor(v / 7) + 2; r -= (25 * na - 10) * na - 55; }
    return r;
  }
  const dataCodewords = (v) => Math.floor(rawModules(v) / 8) - ECC[v] * BLK[v];

  function gfMul(x, y) {
    let z = 0;
    for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; }
    return z;
  }
  function rsDivisor(d) {
    const r = new Array(d).fill(0); r[d - 1] = 1;
    let root = 1;
    for (let i = 0; i < d; i++) {
      for (let j = 0; j < d; j++) { r[j] = gfMul(r[j], root); if (j + 1 < d) r[j] ^= r[j + 1]; }
      root = gfMul(root, 2);
    }
    return r;
  }
  function rsRemainder(data, div) {
    const r = new Array(div.length).fill(0);
    for (const b of data) {
      const f = b ^ r.shift(); r.push(0);
      for (let i = 0; i < div.length; i++) r[i] ^= gfMul(div[i], f);
    }
    return r;
  }

  function encodeData(text) {
    const bytes = Array.from(new TextEncoder().encode(text));
    let ver = 1;
    while (ver <= 6 && 4 + 8 + bytes.length * 8 > dataCodewords(ver) * 8) ver++;
    if (ver > 6) throw new Error('Adresse trop longue pour le QR code');
    const bits = [];
    const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    put(4, 4); put(bytes.length, 8);
    bytes.forEach((b) => put(b, 8));
    const cap = dataCodewords(ver) * 8;
    put(0, Math.min(4, cap - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) { let b = 0; for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j]; data.push(b); }
    for (let pad = 0xec; data.length < dataCodewords(ver); pad ^= 0xec ^ 0x11) data.push(pad);
    return { ver, data };
  }

  function addEccAndInterleave(data, ver) {
    const nb = BLK[ver], ecl = ECC[ver];
    const raw = Math.floor(rawModules(ver) / 8);
    const numShort = nb - (raw % nb), shortLen = Math.floor(raw / nb);
    const div = rsDivisor(ecl);
    const blocks = [];
    for (let i = 0, k = 0; i < nb; i++) {
      const len = shortLen - ecl + (i < numShort ? 0 : 1);
      const dat = data.slice(k, k + len); k += len;
      const ecc = rsRemainder(dat, div);
      if (i < numShort) dat.push(0);
      blocks.push(dat.concat(ecc));
    }
    const out = [];
    for (let i = 0; i < blocks[0].length; i++) {
      blocks.forEach((b, j) => { if (i !== shortLen - ecl || j >= numShort) out.push(b[i]); });
    }
    return out;
  }

  function alignPositions(ver) {
    if (ver === 1) return [];
    const n = Math.floor(ver / 7) + 2, size = ver * 4 + 17;
    const step = Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
    const res = [6];
    for (let pos = size - 7; res.length < n; pos -= step) res.splice(1, 0, pos);
    return res;
  }

  function build(text) {
    const { ver, data } = encodeData(text);
    const codewords = addEccAndInterleave(data, ver);
    const size = ver * 4 + 17;
    const mk = () => Array.from({ length: size }, () => new Array(size).fill(false));
    const mod = mk(), fn = mk();
    const set = (x, y, v) => { mod[y][x] = v; fn[y][x] = true; };

    for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    const finder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy;
        if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
      }
    };
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    const ap = alignPositions(ver);
    ap.forEach((ax, i) => ap.forEach((ay, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === ap.length - 1) || (i === ap.length - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));

    const formatBits = (m, target) => {
      const d = (1 << 3) | m;           // niveau L = 01
      let rem = d;
      for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const bits = ((d << 10) | rem) ^ 0x5412;
      const b = (i) => ((bits >>> i) & 1) !== 0;
      const s = (x, y, v) => { target.mod[y][x] = v; target.fn[y][x] = true; };
      for (let i = 0; i <= 5; i++) s(8, i, b(i));
      s(8, 7, b(6)); s(8, 8, b(7)); s(7, 8, b(8));
      for (let i = 9; i < 15; i++) s(14 - i, 8, b(i));
      for (let i = 0; i < 8; i++) s(size - 1 - i, 8, b(i));
      for (let i = 8; i < 15; i++) s(8, size - 15 + i, b(i));
      s(8, size - 8, true);
    };
    formatBits(0, { mod, fn });   // réserve les zones

    // Placement des données en zigzag
    let bi = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert;
          if (!fn[y][x] && bi < codewords.length * 8) {
            mod[y][x] = ((codewords[bi >>> 3] >>> (7 - (bi & 7))) & 1) !== 0; bi++;
          }
        }
      }
    }

    const maskFns = [
      (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
      (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
    ];
    const penalty = (g) => {
      let p = 0;
      for (let y = 0; y < size; y++) {
        for (const line of [g[y], g.map((r) => r[y])]) {
          let run = 1;
          for (let i = 1; i < size; i++) {
            if (line[i] === line[i - 1]) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1;
          }
        }
      }
      for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) {
        if (g[y][x] === g[y][x + 1] && g[y][x] === g[y + 1][x] && g[y][x] === g[y + 1][x + 1]) p += 3;
      }
      let dark = 0; g.forEach((r) => r.forEach((v) => { if (v) dark++; }));
      p += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
      return p;
    };

    let best = null, bestP = Infinity;
    for (let m = 0; m < 8; m++) {
      const t = { mod: mod.map((r) => r.slice()), fn: fn.map((r) => r.slice()) };
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        if (!t.fn[y][x] && maskFns[m](x, y)) t.mod[y][x] = !t.mod[y][x];
      }
      formatBits(m, t);
      const pen = penalty(t.mod);
      if (pen < bestP) { bestP = pen; best = t.mod; }
    }
    return best;
  }

  // Dessine le QR dans un <canvas> (fond blanc, zone de silence de 4 modules)
  function drawQR(canvas, text, px) {
    const g = build(text), quiet = 4, n = g.length + quiet * 2;
    const scale = Math.max(1, Math.floor(px / n));
    canvas.width = canvas.height = n * scale;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#000';
    for (let y = 0; y < g.length; y++) for (let x = 0; x < g.length; x++) {
      if (g[y][x]) ctx.fillRect((x + quiet) * scale, (y + quiet) * scale, scale, scale);
    }
  }

  root.QR = { build, drawQR };
  if (typeof module !== 'undefined') module.exports = root.QR;
})(typeof window !== 'undefined' ? window : globalThis);
