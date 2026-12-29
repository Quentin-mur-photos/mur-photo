'use strict';
// Impression des souvenirs sur macOS (et Linux) via CUPS : lpstat, lpoptions, lp.
// Aucune dépendance : la photo est placée dans un petit PDF (JPEG intégré tel quel,
// recadrée pour remplir le papier, avec un bandeau de texte facultatif), puis envoyée avec « lp ».
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const ENV = { ...process.env, LC_ALL: 'C', LANG: 'C' };
const run = (cmd, args, cb, timeout = 20000) => execFile(cmd, args, { timeout, env: ENV, maxBuffer: 4 * 1024 * 1024 }, cb);
const missing = (e, cmd) => e && e.code === 'ENOENT' ? new Error('Commande « ' + cmd + ' » introuvable : le système d\'impression (CUPS) n\'est pas disponible sur cet ordinateur.') : e;

// Dimensions (en centièmes de pouce, comme sous Windows) déduites du nom d'un format de papier CUPS
function paperSize(name) {
  let m = /w(\d+(?:\.\d+)?)h(\d+(?:\.\d+)?)/i.exec(name || '');
  if (m) return { w: Math.round(Number(m[1]) / 0.72), h: Math.round(Number(m[2]) / 0.72) };
  m = /(?:^|[^\d.])(\d{1,2}(?:\.\d+)?)x(\d{1,2}(?:\.\d+)?)(?![\d])/i.exec(name || '');
  if (m) return { w: Math.round(Number(m[1]) * 100), h: Math.round(Number(m[2]) * 100) };
  const known = { Letter: [850, 1100], A4: [827, 1169], A5: [583, 827], A6: [413, 583], Legal: [850, 1400] };
  const k = Object.keys(known).find((x) => String(name).toLowerCase().startsWith(x.toLowerCase()));
  return k ? { w: known[k][0], h: known[k][1] } : { w: 0, h: 0 };
}

// Liste les imprimantes, l'imprimante par défaut et les formats de papier de l'imprimante choisie
function list(printer, cb) {
  run('lpstat', ['-p'], (e, out) => {
    if (e && e.code === 'ENOENT') return cb(missing(e, 'lpstat'));
    const printers = [];
    String(out || '').split(/\r?\n/).forEach((l) => { const m = /^printer\s+(\S+)/.exec(l); if (m) printers.push(m[1]); });
    run('lpstat', ['-d'], (e2, out2) => {
      const m = /destination:\s*(\S+)/i.exec(String(out2 || ''));
      const def = m ? m[1] : '';
      const target = printer && printers.includes(printer) ? printer : (def || printers[0] || '');
      const done = (papers) => cb(null, { default: def, printers, papers });
      if (!target) return done([]);
      run('lpoptions', ['-p', target, '-l'], (e3, out3) => {
        const papers = [];
        String(out3 || '').split(/\r?\n/).forEach((l) => {
          if (!/^(PageSize|media)\b/i.test(l)) return;
          const opts = l.slice(l.indexOf(':') + 1).trim().split(/\s+/).filter(Boolean);
          opts.forEach((o) => { const n = o.replace(/^\*/, ''); if (n && !papers.some((p) => p.name === n)) papers.push({ name: n, ...paperSize(n) }); });
        });
        done(papers);
      });
    });
  });
}

// ----- Lecture d'un JPEG (dimensions et nombre de composantes) -----
function jpegInfo(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const mk = buf[i + 1];
    if (mk === 0xff) { i++; continue; }
    if (mk === 0xd8 || mk === 0x01 || (mk >= 0xd0 && mk <= 0xd7)) { i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    if ((mk >= 0xc0 && mk <= 0xcf) && mk !== 0xc4 && mk !== 0xc8 && mk !== 0xcc) {
      return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7), comps: buf[i + 9] };
    }
    i += 2 + len;
  }
  return null;
}

// Largeurs de Helvetica-Bold (caractères ASCII 32 à 126), en millièmes d'em
const HB = [278, 333, 474, 556, 556, 889, 722, 278, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
  975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
  333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];
const CP1252 = { 0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e,
  0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f };
function winAnsi(str) {   // texte -> octets WinAnsi (les caractères inconnus deviennent « ? »)
  const out = [];
  for (const ch of String(str)) {
    const c = ch.codePointAt(0);
    out.push(c >= 32 && c < 127 ? c : (c >= 160 && c <= 255 ? c : (CP1252[c] || 63)));
  }
  return out;
}
const charW = (b) => (b >= 32 && b <= 126 ? HB[b - 32] : 580);

// ----- Fabrication du PDF -----
function buildPdf({ jpeg, iw, ih, comps, pw, ph, banner }) {
  const text = String(banner || '').replace(/[\r\n\t]+/g, ' ').trim();
  const band = text ? Math.round(ph * 0.07 * 100) / 100 : 0;
  const ah = ph - band;
  const sc = Math.max(pw / iw, ah / ih), dw = iw * sc, dh = ih * sc;
  const x = (pw - dw) / 2, y = band + (ah - dh) / 2;
  const f = (n) => (Math.round(n * 100) / 100).toString();
  let content = `q\n0 ${f(band)} ${f(pw)} ${f(ah)} re W n\nq ${f(dw)} 0 0 ${f(dh)} ${f(x)} ${f(y)} cm /Im0 Do Q\nQ\n`;
  if (band > 0) {
    const fs_ = band * 0.42, maxW = pw * 0.92;
    let bytes = winAnsi(text);
    const width = (b) => b.reduce((a, c) => a + charW(c), 0) * fs_ / 1000;
    if (width(bytes) > maxW) { while (bytes.length > 1 && width(bytes) + 3 * 556 * fs_ / 1000 > maxW) bytes.pop(); bytes = bytes.concat([46, 46, 46]); }
    const tx = (pw - width(bytes)) / 2, ty = (band - 0.72 * fs_) / 2;
    const esc = bytes.map((c) => (c === 40 || c === 41 || c === 92 ? '\\' + String.fromCharCode(c) : (c < 32 || c > 126 ? '\\' + c.toString(8).padStart(3, '0') : String.fromCharCode(c)))).join('');
    content += `q 1 1 1 rg 0 0 ${f(pw)} ${f(band)} re f Q\nBT /F1 ${f(fs_)} Tf 0 g ${f(tx)} ${f(ty)} Td (${esc}) Tj ET\n`;
  }
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(pw)} ${f(ph)}] /Resources << /XObject << /Im0 5 0 R >> /Font << /F1 6 0 R >> >> /Contents 4 0 R >>`,
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}endstream`,
    null,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ];
  const parts = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
  const offs = []; let pos = parts[0].length;
  objs.forEach((o, i) => {
    offs.push(pos);
    const b = o === null
      ? Buffer.concat([Buffer.from(`${i + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${iw} /Height ${ih} /ColorSpace ${comps === 1 ? '/DeviceGray' : '/DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, 'latin1'), jpeg, Buffer.from('\nendstream\nendobj\n', 'latin1')])
      : Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`, 'latin1');
    parts.push(b); pos += b.length;
  });
  let xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  offs.forEach((o) => { xref += String(o).padStart(10, '0') + ' 00000 n \n'; });
  xref += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${pos}\n%%EOF\n`;
  parts.push(Buffer.from(xref, 'latin1'));
  return Buffer.concat(parts);
}

// ----- Impression -----
// opts : { photo, printer, paper, banner }   ->   cb(err)
function print(opts, cb) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'murphoto-'));
  const cleanup = () => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {} };
  const fail = (e) => { cleanup(); cb(e instanceof Error ? e : new Error(String(e))); };
  const prepare = (file, next) => {
    let buf; try { buf = fs.readFileSync(file); } catch (e) { return fail(e); }
    let info = jpegInfo(buf);
    if (info && info.comps !== 4 && info.w && info.h) return next(buf, info);
    // Autre format (PNG, WebP, HEIC...) : conversion en JPEG avec « sips », fourni avec macOS
    const out = path.join(tmp, 'photo.jpg');
    run('sips', ['-s', 'format', 'jpeg', file, '--out', out], (e) => {
      if (e) return fail(new Error(e.code === 'ENOENT' ? 'Format de photo non pris en charge pour l\'impression.' : 'Conversion de la photo impossible.'));
      try { buf = fs.readFileSync(out); } catch (e2) { return fail(e2); }
      info = jpegInfo(buf);
      if (!info || info.comps === 4) return fail(new Error('Format de photo non pris en charge pour l\'impression.'));
      next(buf, info);
    }, 30000);
  };
  prepare(opts.photo, (jpeg, info) => {
    let { w, h } = paperSize(opts.paper);
    if (!w || !h) { w = 400; h = 600; }                      // 10 × 15 cm (4 × 6 po) par défaut
    let pw = w * 0.72, ph = h * 0.72;
    if ((info.w > info.h) !== (pw > ph)) [pw, ph] = [ph, pw]; // la page suit l'orientation de la photo
    let pdf;
    try { pdf = buildPdf({ jpeg, iw: info.w, ih: info.h, comps: info.comps, pw, ph, banner: opts.banner }); } catch (e) { return fail(e); }
    const file = path.join(tmp, 'souvenir.pdf');
    fs.writeFileSync(file, pdf);
    const args = [];
    if (opts.printer) args.push('-d', opts.printer);
    if (opts.paper) args.push('-o', 'media=' + opts.paper);
    args.push('-o', 'fit-to-page', '-n', '1', file);
    run('lp', args, (e, out, err) => {
      if (e) return fail(e.code === 'ENOENT' ? missing(e, 'lp') : new Error(String(err || e.message).trim().split('\n')[0]));
      cleanup(); cb(null, String(out || '').trim());
    }, 60000);
  });
}

module.exports = { list, print, buildPdf, jpegInfo, paperSize };
