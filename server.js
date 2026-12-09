'use strict';
// Mur photo interactif - serveur sans dépendance (Node.js 18+)
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
const DATA = path.join(ROOT, 'data');
const PHOTOS = path.join(DATA, 'photos');
const TPL = path.join(DATA, 'templates');
const STATE_FILE = path.join(DATA, 'state.json');
const MAX_UPLOAD = 15 * 1024 * 1024;

fs.mkdirSync(PHOTOS, { recursive: true });
fs.mkdirSync(TPL, { recursive: true });

const DEFAULTS = {
  title: 'Joyeux anniversaire !',
  subtitle: 'Scanne le QR code et envoie tes photos',
  theme: 'polaroid',
  interval: 6,
  moderation: true,
  showQR: true,
  showNames: true,
  fun: true,
  heroEffect: 'mix',
  heroEmojis: '🎈🎉⭐💖🍰🥳🎁🍋',
  heroEntries: ['pop', 'spin', 'drop', 'flip', 'zoom', 'slide', 'rise'],
  heroExit: 'fly',
  heroSeconds: 6,
  heroBadge: 'funny',
  heroBadgeText: '📸 Nouvelle photo de {prenom} !',
  stickers: '🕶️🥳😎🎈🌟🦄🤡🎉🍕🐣💖🔥🎸🍋🍾',
  hats: '👑🎩🎓🪩🎀',
  pin: '1234',
  publicUrl: '',
};

let state = { settings: { ...DEFAULTS }, photos: [], templates: [] };
try {
  const saved = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  state.settings = { ...DEFAULTS, ...(saved.settings || {}) };
  state.photos = Array.isArray(saved.photos) ? saved.photos : [];
  state.templates = Array.isArray(saved.templates) ? saved.templates : [];
} catch (_) { /* premier lancement */ }

// Une adresse de tunnel d'une session précédente n'est plus valable
if (/trycloudflare\.com/.test(state.settings.publicUrl || '')) state.settings.publicUrl = '';

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.writeFile(STATE_FILE, JSON.stringify(state, null, 2), () => {});
  }, 200);
}

// ---------- Temps réel (Server-Sent Events) ----------
const clients = new Set();
function broadcast(event, data) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data || {})}\n\n`;
  for (const c of clients) c.write(msg);
}

// ---------- Utilitaires ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

function json(res, obj, code = 200) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  res.end(body);
}

function sendFile(res, file, extraHeaders = {}) {
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Introuvable'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', ...extraHeaders });
    res.end(buf);
  });
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('trop gros'), { code: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// Adresse réelle du visiteur (derrière un tunnel, le serveur ne voit que 127.0.0.1)
function clientIp(req) {
  const h = req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || '';
  return String(h).split(',')[0].trim() || req.socket.remoteAddress || '';
}

function isLocal(req) {
  // Une requête passée par un tunnel/proxy n'est jamais considérée comme locale
  if (req.headers['x-forwarded-for'] || req.headers['cf-connecting-ip'] || req.headers['x-forwarded-host']) return false;
  const a = req.socket.remoteAddress || '';
  return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
}

function isAdmin(req, url) {
  if (isLocal(req)) return true;
  const pin = req.headers['x-pin'] || url.searchParams.get('pin') || '';
  return String(pin) === String(state.settings.pin);
}

function lanAddresses() {
  const list = [];
  for (const addrs of Object.values(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family === 'IPv4' && !a.internal) list.push(a.address);
    }
  }
  // Le point d'accès mobile de Windows utilise 192.168.137.1 : on le met en premier
  list.sort((a, b) => (b.startsWith('192.168.137.') ? 1 : 0) - (a.startsWith('192.168.137.') ? 1 : 0));
  return list;
}

function appVersion() {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8')).version || ''; } catch (_) { return ''; }
}

function baseUrl() {
  const custom = (state.settings.publicUrl || '').trim();
  if (custom) return custom.replace(/\/+$/, '');
  const ip = lanAddresses()[0] || 'localhost';
  return `http://${ip}:${PORT}`;
}

function publicPhoto(p) {
  return { id: p.id, url: `/photos/${p.file}`, name: state.settings.showNames ? p.name : '', caption: p.caption, ts: p.ts };
}

function publicTemplate(t) {
  return { id: t.id, name: t.name, url: `/templates/${t.file}`, w: t.w, h: t.h, overlay: !!t.overlay, slots: t.slots };
}

function applyTemplate(t, input) {
  const num = (v, lo, hi) => Math.min(hi, Math.max(lo, Number(v) || 0));
  if (typeof input.name === 'string') t.name = cleanText(input.name, 40) || 'Cadre';
  if (Number.isFinite(input.w) && Number.isFinite(input.h)) { t.w = Math.round(num(input.w, 1, 10000)); t.h = Math.round(num(input.h, 1, 10000)); }
  if (typeof input.overlay === 'boolean') t.overlay = input.overlay;
  if (Array.isArray(input.slots)) {
    t.slots = input.slots.slice(0, 6).map((q) => {
      const x = num(q && q.x, 0, 1), y = num(q && q.y, 0, 1);
      return { x: +x.toFixed(4), y: +y.toFixed(4), w: +num(q && q.w, .03, 1 - x).toFixed(4), h: +num(q && q.h, .03, 1 - y).toFixed(4) };
    }).filter((q) => q.w >= .03 && q.h >= .03);
  }
}

function approvedPhotos() {
  return state.photos.filter((p) => p.status === 'approved').sort((a, b) => a.ts - b.ts).map(publicPhoto);
}

function publicSettings() {
  const { pin, ...rest } = state.settings;
  return rest;
}

function detectType(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return '.png';
  if (buf.length > 12 && buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return '.webp';
  return null;
}

function cleanText(s, max) {
  let t = '';
  try { t = decodeURIComponent(String(s || '')); } catch (_) { t = String(s || ''); }
  return t.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max);
}

// Anti-abus simple : 40 envois / 10 min / adresse
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 600000);
  arr.push(now);
  hits.set(ip, arr);
  return arr.length > 40;
}

// ---------- Export ZIP (sans compression, sans dépendance) ----------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function makeZip(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8');
    const crc = crc32(f.data);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6);
    h.writeUInt16LE(0, 8); h.writeUInt16LE(0, 10); h.writeUInt16LE(0x21, 12);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(f.data.length, 18); h.writeUInt32LE(f.data.length, 22);
    h.writeUInt16LE(name.length, 26); h.writeUInt16LE(0, 28);
    parts.push(h, name, f.data);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(0, 10); c.writeUInt16LE(0, 12); c.writeUInt16LE(0x21, 14);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(f.data.length, 20); c.writeUInt32LE(f.data.length, 24);
    c.writeUInt16LE(name.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, name);
    offset += 30 + name.length + f.data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}

// ---------- Réglages ----------
function applySettings(input) {
  const s = state.settings;
  const str = (k, max) => { if (typeof input[k] === 'string') s[k] = input[k].trim().slice(0, max); };
  const bool = (k) => { if (typeof input[k] === 'boolean') s[k] = input[k]; };
  str('title', 80); str('subtitle', 120); str('publicUrl', 200);
  if (typeof input.pin === 'string' && /^[0-9A-Za-z]{3,12}$/.test(input.pin)) s.pin = input.pin;
  if (['slideshow', 'polaroid', 'mosaic', 'party', 'dolce', 'bounce', 'rain', 'film', 'space', 'comic', 'potpourri'].includes(input.theme)) s.theme = input.theme;
  if (Number.isFinite(input.interval)) s.interval = Math.min(30, Math.max(2, Math.round(input.interval)));
  bool('moderation'); bool('showQR'); bool('showNames'); bool('fun');
  const ENTRIES = ['pop', 'spin', 'drop', 'flip', 'zoom', 'slide', 'rise', 'swing', 'blur', 'roll', 'jelly', 'tv'];
  const oneOf = (k, list) => { if (list.includes(input[k])) s[k] = input[k]; };
  const emo = (k, max) => { if (typeof input[k] === 'string') s[k] = input[k].replace(/[\u0000-\u001f<>"'&\\]/g, '').trim().slice(0, max); };
  oneOf('heroEffect', ['mix', 'confetti', 'emoji', 'rain', 'hearts', 'snow', 'fireworks', 'none']);
  oneOf('heroExit', ['fly', 'fade', 'shrink', 'spin', 'drop', 'up', 'random']);
  oneOf('heroBadge', ['funny', 'simple', 'custom', 'none']);
  emo('heroEmojis', 200); emo('stickers', 200); emo('hats', 100); emo('heroBadgeText', 80);
  if (Array.isArray(input.heroEntries)) {
    const ok = input.heroEntries.filter((x) => ENTRIES.includes(x));
    s.heroEntries = ok.length ? ok : ['pop'];
  }
  if (Number.isFinite(input.heroSeconds)) s.heroSeconds = Math.min(15, Math.max(3, Math.round(input.heroSeconds)));
  save();
  broadcast('settings');
}

// ---------- Serveur ----------
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const p = decodeURIComponent(url.pathname);
    const m = req.method;

    if (m === 'GET') {
      if (p === '/') return sendFile(res, path.join(PUB, 'upload.html'));
      if (p === '/wall') return sendFile(res, path.join(PUB, 'wall.html'));
      if (p === '/admin') return sendFile(res, path.join(PUB, 'admin.html'));

      if (p.startsWith('/photos/')) {
        const file = path.basename(p);
        return sendFile(res, path.join(PHOTOS, file), { 'Cache-Control': 'public, max-age=31536000, immutable' });
      }

      if (p.startsWith('/templates/')) {
        return sendFile(res, path.join(TPL, path.basename(p)), { 'Cache-Control': 'public, max-age=31536000, immutable' });
      }
      if (p === '/api/templates') return json(res, { templates: state.templates.filter((t) => t.slots.length && t.w).map(publicTemplate) });
      if (p === '/api/admin/templates') {
        if (!isAdmin(req, url)) return json(res, { error: 'PIN requis' }, 401);
        return json(res, { templates: state.templates.map(publicTemplate) });
      }

      if (p === '/api/photos') return json(res, { settings: publicSettings(), photos: approvedPhotos() });

      if (p === '/api/info') {
        return json(res, { url: baseUrl(), addresses: lanAddresses().map((ip) => `http://${ip}:${PORT}`) });
      }

      if (p === '/api/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
        res.write('retry: 2000\n\n');
        clients.add(res);
        req.on('close', () => clients.delete(res));
        return;
      }

      if (p === '/api/admin/photos') {
        if (!isAdmin(req, url)) return json(res, { error: 'PIN requis' }, 401);
        const all = state.photos.slice().sort((a, b) => b.ts - a.ts)
          .map((x) => ({ id: x.id, url: `/photos/${x.file}`, name: x.name, caption: x.caption, ts: x.ts, status: x.status }));
        return json(res, { settings: state.settings, photos: all, info: { version: appVersion(), url: baseUrl(), addresses: lanAddresses().map((ip) => `http://${ip}:${PORT}`) } });
      }

      if (p === '/api/admin/export') {
        if (!isAdmin(req, url)) return json(res, { error: 'PIN requis' }, 401);
        const files = state.photos.slice().sort((a, b) => a.ts - b.ts).flatMap((x, i) => {
          try {
            const safe = (x.name || 'invite').replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 30) || 'invite';
            return [{ name: `${String(i + 1).padStart(3, '0')}_${safe}${path.extname(x.file)}`, data: fs.readFileSync(path.join(PHOTOS, x.file)) }];
          } catch (_) { return []; }
        });
        const zip = makeZip(files);
        res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="photos-evenement.zip"', 'Content-Length': zip.length });
        return res.end(zip);
      }

      // Fichiers statiques (qr.js, etc.)
      const file = path.normalize(path.join(PUB, p));
      if (file.startsWith(PUB + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) return sendFile(res, file);
      res.writeHead(404); return res.end('Introuvable');
    }

    if (m === 'POST') {
      if (p === '/api/upload') {
        if (rateLimited(clientIp(req))) return json(res, { error: 'Trop d\'envois, patiente un peu.' }, 429);
        const buf = await readBody(req, MAX_UPLOAD);
        const ext = detectType(buf);
        if (!ext) return json(res, { error: 'Format non supporté (JPEG, PNG ou WebP).' }, 415);
        const id = crypto.randomBytes(6).toString('hex');
        const file = id + ext;
        fs.writeFileSync(path.join(PHOTOS, file), buf);
        const photo = {
          id, file, ts: Date.now(),
          name: cleanText(req.headers['x-name'], 30),
          caption: cleanText(req.headers['x-caption'], 100),
          status: state.settings.moderation ? 'pending' : 'approved',
        };
        state.photos.push(photo);
        save();
        broadcast('photos');
        if (photo.status === 'approved') broadcast('new', publicPhoto(photo));
        return json(res, { ok: true, status: photo.status });
      }

      if (p.startsWith('/api/admin/')) {
        if (!isAdmin(req, url)) return json(res, { error: 'PIN requis' }, 401);

        if (p === '/api/admin/settings') {
          const body = JSON.parse((await readBody(req, 100000)).toString() || '{}');
          applySettings(body);
          return json(res, { ok: true, settings: state.settings });
        }
        if (p === '/api/admin/templates') { // ajout d'un cadre (image brute)
          const buf = await readBody(req, 10 * 1024 * 1024);
          const ext = detectType(buf);
          if (!ext) return json(res, { error: 'Format non supporté (PNG, JPEG ou WebP).' }, 415);
          if (state.templates.length >= 12) return json(res, { error: '12 cadres maximum : supprime-en un d\'abord.' }, 400);
          const id = crypto.randomBytes(5).toString('hex'), file = id + ext;
          fs.writeFileSync(path.join(TPL, file), buf);
          const t = { id, file, name: cleanText(req.headers['x-name'], 40) || 'Cadre', w: 0, h: 0, overlay: false, slots: [] };
          state.templates.push(t); save(); broadcast('templates');
          return json(res, publicTemplate(t));
        }
        const tm = p.match(/^\/api\/admin\/templates\/([0-9a-f]+)(\/delete)?$/);
        if (tm) {
          const idx = state.templates.findIndex((t) => t.id === tm[1]);
          if (idx < 0) return json(res, { error: 'Cadre introuvable' }, 404);
          if (tm[2]) {
            fs.unlink(path.join(TPL, state.templates[idx].file), () => {});
            state.templates.splice(idx, 1);
          } else {
            applyTemplate(state.templates[idx], JSON.parse((await readBody(req, 100000)).toString() || '{}'));
          }
          save(); broadcast('templates');
          return json(res, { ok: true, template: state.templates[idx] ? publicTemplate(state.templates[idx]) : null });
        }
        if (p === '/api/admin/preview') { broadcast('preview'); return json(res, { ok: true }); }

        if (p === '/api/admin/approve-all') {
          for (const x of state.photos) {
            if (x.status === 'pending') { x.status = 'approved'; broadcast('new', publicPhoto(x)); }
          }
          save(); broadcast('photos');
          return json(res, { ok: true });
        }
        const mm = p.match(/^\/api\/admin\/photos\/([0-9a-f]+)\/(approve|reject|delete)$/);
        if (mm) {
          const idx = state.photos.findIndex((x) => x.id === mm[1]);
          if (idx < 0) return json(res, { error: 'Photo introuvable' }, 404);
          const photo = state.photos[idx];
          if (mm[2] === 'approve') { photo.status = 'approved'; broadcast('new', publicPhoto(photo)); }
          else if (mm[2] === 'reject') photo.status = 'rejected';
          else {
            fs.unlink(path.join(PHOTOS, photo.file), () => {});
            state.photos.splice(idx, 1);
          }
          save(); broadcast('photos');
          return json(res, { ok: true });
        }
      }
    }

    res.writeHead(404); res.end('Introuvable');
  } catch (err) {
    if (err && err.code === 413) { try { json(res, { error: 'Photo trop lourde (15 Mo max).' }, 413); } catch (_) {} return; }
    console.error(err);
    try { json(res, { error: 'Erreur serveur' }, 500); } catch (_) {}
  }
});

// Ping pour garder les connexions SSE ouvertes
setInterval(() => { for (const c of clients) c.write(': ping\n\n'); }, 25000);

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n  === MUR PHOTO ===\n');
  console.log(`  Mur (vidéoprojecteur) : http://localhost:${PORT}/wall`);
  console.log(`  Administration        : http://localhost:${PORT}/admin   (PIN depuis un autre appareil : ${state.settings.pin})`);
  console.log(`  Adresse pour les invités : ${baseUrl()}`);
  const others = lanAddresses();
  if (others.length > 1) console.log(`  Autres adresses possibles : ${others.map((ip) => `http://${ip}:${PORT}`).join('  ')}`);
  console.log('\n  Ctrl+C pour arrêter.\n');
});
