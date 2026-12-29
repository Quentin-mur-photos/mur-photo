// Test de l'impression macOS/Linux (CUPS) avec de FAUSSES commandes lp / lpstat / lpoptions.
//   node tests/macprint-test.js
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cups-test-'));
const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin);
const stub = (name, body) => { fs.writeFileSync(path.join(bin, name), '#!/bin/sh\n' + body + '\n', { mode: 0o755 }); };
stub('lpstat', 'if [ "$1" = "-p" ]; then echo "printer DNP_DS620 is idle.  enabled since Mon Dec 28 20:00:00 2026"; echo "printer Autre_Imprimante disabled"; elif [ "$1" = "-d" ]; then echo "system default destination: DNP_DS620"; fi');
stub('lpoptions', 'echo "PageSize/Media Size: *w288h432 w288h432-div2 w360h504 Letter A4 4x6"; echo "Resolution/Output Resolution: *300x300dpi"');
stub('lp', 'echo "$@" > "' + tmp + '/lp-args.txt"; for last; do :; done; cp "$last" "' + tmp + '/lp-last.pdf"; echo "request id is DNP_DS620-7 (1 file(s))"');
process.env.PATH = bin + path.delimiter + process.env.PATH;
const M = require('../macprint');
let ok = 0, ko = 0;
const check = (n, c, d) => { if (c) { ok++; console.log('  OK  ' + n); } else { ko++; console.log('  ECHEC  ' + n, d === undefined ? '' : JSON.stringify(d)); } };
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAoADwDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwC5WFqX/H9J+H8hR/aF1/z1/wDHR/hV62t4rqBZ503yNnJyRnBx2pUKEsql7evqnppvffrbsdVatHMY+xo6Na6/d0v3I9G/5bf8B/rVnUv+PGT8P5iq15/oOz7L+7353d846dfrUVtcS3U6wTvvjbORgDOBntROhKvV/tCPwKzt1tHfy6aahGtGjT+pS+La/T3tvPr2KNdNVX+z7X/nl/48f8azP7Quv+ev/jo/wqsR/wAK1vYacm9/Pta/Ymh/wmX9trzbW8vW3cNS/wCP6T8P5Cq1a9tbxXUCzzpvkbOTkjODjtUv9n2v/PL/AMeP+NbwzajhoqhNO8dHa1rrTuYzyyrXk60WrS1W/XXsVv7J/wCm/wD45/8AXo+1/Yf9G8vzNn8WcZzz0/GrP9oWv/PX/wAdP+FUbm3lup2ngTfG2MHIGcDHeuahOrXly5hpDpdcqv66dL6HRWjTox5sF8XW3vaemvWxL/yFP+mXlf8AAs5/L0o+yfYf9J8zzNn8OMZzx1/Giz/0Hf8Aav3e/G3vnHXp9akubiK6gaCB98jYwMEZwc96Jzqwq+xo/wADTpdWfxe9993fQIxpyp+1q/xvud1tp93TUj/tb/ph/wCP/wD1qP7J/wCm/wD45/8AXqr/AGfdf88v/Hh/jWn/AGha/wDPX/x0/wCFViP9nt/Z2t/it73pfe3Umh+/v9e0ttf3fXtfoVvtf2H/AEby/M2fxZxnPPT8aP7W/wCmH/j/AP8AWqK5t5bqdp4E3xtjByBnAx3qL+z7r/nl/wCPD/Gt4YfL5xUq7XO97ys79dL6a9DGdfGwk40U+VbaX06a210K1bmm/wDHjH+P8zRRVZ9/u0f8S/Jk5N/Hfp+qK2s/8sf+Bf0qrpv/AB/R/j/I0UUYT/kVP/DL9QxP/IyXrH9DdrmaKK5uH/8Al58v1OjO/wDl38/0NzTf+PGP8f5mrVFFeLjP95qf4n+Z6+E/gQ9F+R//2Q==', 'base64');
check('jpegInfo lit les dimensions', JSON.stringify(M.jpegInfo(JPEG)) === '{"h":40,"w":60,"comps":3}', M.jpegInfo(JPEG));
check('paperSize w288h432 = 4x6 po', JSON.stringify(M.paperSize('w288h432')) === '{"w":400,"h":600}', M.paperSize('w288h432'));
check('paperSize 4x6', JSON.stringify(M.paperSize('4x6')) === '{"w":400,"h":600}');
check('paperSize A4', M.paperSize('A4').w === 827);
M.list('', (e, r) => {
  check('liste : pas d\'erreur', !e, e && e.message);
  check('liste : 2 imprimantes', r && r.printers.length === 2 && r.printers[0] === 'DNP_DS620', r);
  check('liste : imprimante par defaut', r && r.default === 'DNP_DS620', r && r.default);
  check('liste : formats de papier', r && r.papers.length === 6 && r.papers[0].name === 'w288h432' && r.papers[0].w === 400 && r.papers[0].h === 600, r && r.papers);
  const photo = path.join(tmp, 'p.jpg'); fs.writeFileSync(photo, JPEG);
  M.print({ photo, printer: 'DNP_DS620', paper: 'w288h432', banner: "Anniversaire de Mélanie (30 ans) \\ œuvre" }, (e2, out) => {
    check('impression : pas d\'erreur', !e2, e2 && e2.message);
    check('impression : numero de travail renvoye', /DNP_DS620-7/.test(out || ''), out);
    const args = fs.existsSync(tmp + '/lp-args.txt') ? fs.readFileSync(tmp + '/lp-args.txt', 'utf8') : '';
    check('lp : bonne imprimante et bon papier', /-d DNP_DS620 -o media=w288h432 -o fit-to-page -n 1 /.test(args), args);
    const pdf = fs.existsSync(tmp + '/lp-last.pdf') ? fs.readFileSync(tmp + '/lp-last.pdf') : Buffer.alloc(0);
    check('PDF : en-tete et fin', pdf.slice(0, 5).toString() === '%PDF-' && pdf.slice(-6).toString().includes('%%EOF'), pdf.length);
    check('PDF : JPEG integre sans perte', pdf.includes(JPEG), 'jpeg');
    check('PDF : page 10x15 en paysage (photo paysage)', /MediaBox \[0 0 432 288\]/.test(pdf.toString('latin1')), pdf.toString('latin1').match(/MediaBox[^\]]*\]/));
    check('PDF : bandeau de texte', /BT \/F1 .*Tj ET/.test(pdf.toString('latin1')) && pdf.toString('latin1').includes('\\\\'), 'texte');
    if (process.env.KEEP_PDF) fs.copyFileSync(tmp + '/lp-last.pdf', process.env.KEEP_PDF);
    try { const q = cp.spawnSync('qpdf', ['--check', tmp + '/lp-last.pdf'], { encoding: 'utf8' }); if (q.status !== null && !q.error) check('PDF valide (qpdf)', q.status === 0, q.stdout + q.stderr); } catch (_) {}
    M.print({ photo: path.join(tmp, 'absent.jpg'), printer: '', paper: '', banner: '' }, (e3) => {
      check('photo absente : erreur claire', !!e3, null);
      fs.rmSync(tmp, { recursive: true, force: true });
      console.log('\n' + ok + ' reussis, ' + ko + ' echecs');
      process.exit(ko ? 1 : 0);
    });
  });
});
