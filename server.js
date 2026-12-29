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
const DATA = process.env.DATA_DIR || path.join(ROOT, 'data');
const PHOTOS = path.join(DATA, 'photos');
const TPL = path.join(DATA, 'templates');
const MUSIC = path.join(DATA, 'music');
const BG = path.join(DATA, 'bg');
const STATE_FILE = path.join(DATA, 'state.json');
const GALERIE = path.join(DATA, 'galerie-en-ligne');
const MAX_UPLOAD = 15 * 1024 * 1024;
const MAX_VIDEO = 60 * 1024 * 1024;
const VIDEO_MAX_S = 10;

fs.mkdirSync(PHOTOS, { recursive: true });
fs.mkdirSync(TPL, { recursive: true });
fs.mkdirSync(MUSIC, { recursive: true });
fs.mkdirSync(BG, { recursive: true });

const THEMES = ['slideshow', 'polaroid', 'mosaic', 'party', 'dolce', 'bounce', 'rain', 'film', 'space', 'comic', 'potpourri', 'noel', 'riviera'];
const REACTIONS = ['❤️', '😂', '😮', '👏', '🔥'];
const DEFAULT_PIN = '1234';
const DEFAULTS = {
  title: 'Joyeux anniversaire !',
  subtitle: 'Scanne le QR code et envoie tes photos',
  theme: 'polaroid',
  interval: 6,
  moderation: true,
  showQR: true,
  qrSize: 100,
  fxQuality: 'normal',
  qrShowUrl: true,
  qrPos: 'br',
  showNames: true,
  fun: true,
  allowVideo: false,
  videoSound: true,
  videoReplay: false,
  allowDecor: true,
  garland: 'mix',
  bgFile: '',
  heroEffect: 'mix',
  heroEmojis: '🎈🎉⭐💖🍰🥳🎁🍋',
  heroEntries: ['pop', 'spin', 'drop', 'flip', 'zoom', 'slide', 'rise'],
  heroExit: 'fly',
  heroSeconds: 6,
  heroBadge: 'funny',
  heroBadgeText: '📸 Nouvelle photo de {prenom} !',
  stickers: '🕶️🥳😎🎈🌟🦄🤡🎉🍕🐣💖🔥🎸🍋🍾',
  hats: '👑🎩🎓🪩🎀',
  pin: DEFAULT_PIN,
  publicUrl: '',
  eventCode: '',
  maxPerGuest: 0,
  allowReactions: true,
  allowMessages: false,
  galleryOpen: false,
  galleryTitle: '',
  galleryIntro: '',
  galleryStyle: 'party',
  galleryUrl: '',
  music: false,
  musicVolume: 40,
  themeAuto: false,
  themeAutoMinutes: 5,
  themeAutoList: ['polaroid', 'slideshow', 'mosaic', 'party', 'dolce', 'potpourri'],
  backupDir: '',
  keepAwake: true,
  printEnabled: false,
  printerName: '',
  printPaper: '',
  printAuto: false,
  printMax: 2,
  printBanner: '',
};

let state = { settings: { ...DEFAULTS }, photos: [], templates: [], messages: [], prints: [], nextSeq: 1, stats: { views: 0, zip: 0, dl: 0, files: {}, people: {}, export: null } };
try {
  const saved = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  state.settings = { ...DEFAULTS, ...(saved.settings || {}) };
  state.photos = Array.isArray(saved.photos) ? saved.photos : [];
  state.templates = Array.isArray(saved.templates) ? saved.templates : [];
  state.messages = Array.isArray(saved.messages) ? saved.messages : [];
  state.prints = Array.isArray(saved.prints) ? saved.prints : [];
  state.nextSeq = Number(saved.nextSeq) || 1;
  if (saved.stats && typeof saved.stats === 'object') state.stats = { views: 0, zip: 0, dl: 0, files: {}, people: {}, export: null, ...saved.stats };
} catch (_) { /* premier lancement */ }
// Une impression interrompue par un arrêt du logiciel n'est pas relancée toute seule (risque de doublon)
state.prints.forEach((j) => { if (j.status === 'printing') { j.status = 'failed'; j.err = 'Interrompue (le logiciel a été arrêté)'; } });
// Numéro d'envoi de chaque photo (1, 2, 3…) : jamais réutilisé, même si une photo est supprimée
{
  let mx = Math.max(0, state.nextSeq - 1, ...state.photos.map((x) => x.seq || 0));
  state.photos.filter((x) => !x.seq).sort((a, b) => a.ts - b.ts).forEach((x) => { x.seq = ++mx; });
  state.nextSeq = mx + 1;
}

// Une adresse de tunnel d'une session précédente n'est plus valable
if (/trycloudflare\.com/.test(state.settings.publicUrl || '')) state.settings.publicUrl = '';

// Copie de secours (clé USB, autre disque…) : chaque photo et l'état sont recopiés au fil de l'eau
let backupStatus = { ok: null, last: 0, err: '' };
function backupCopy(file, sub, asName) {
  const dir = String(state.settings.backupDir || '').trim();
  if (!dir) return;
  try {
    const d = path.join(dir, sub);
    fs.mkdirSync(d, { recursive: true });
    fs.copyFile(file, path.join(d, asName || path.basename(file)), (e) => { backupStatus = { ok: !e, last: Date.now(), err: e ? e.message : '' }; });
  } catch (e) { backupStatus = { ok: false, last: Date.now(), err: e.message }; }
}
// Sauvegarde : seulement l'original de bonne qualité (pas les miniatures), nommé par son numéro d'envoi : 1.jpg, 2.jpg…
function backupPhoto(photo) {
  const f = photo.video || photo.file; if (!f || !photo.seq) return;
  backupCopy(path.join(PHOTOS, f), 'photos', photo.seq + path.extname(f).toLowerCase());
}
function backupAll() {
  state.photos.forEach(backupPhoto);
  for (const [dir, sub] of [[TPL, 'templates'], [MUSIC, 'music'], [BG, 'bg']]) {
    try { for (const f of fs.readdirSync(dir)) backupCopy(path.join(dir, f), sub); } catch (_) {}
  }
  backupCopy(STATE_FILE, '');
}

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.writeFile(STATE_FILE, JSON.stringify(state, null, 2), () => backupCopy(STATE_FILE, ''));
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
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm',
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

const fails = new Map();
function isAdmin(req, url) {
  if (isLocal(req)) return true;
  const ip = clientIp(req), f = fails.get(ip);
  if (f && f.until > Date.now()) { req._why = 'locked'; return false; }
  const pin = String(req.headers['x-pin'] || url.searchParams.get('pin') || '');
  if (pin && pin === String(state.settings.pin)) {
    if (pin === DEFAULT_PIN) { req._why = 'default'; return false; } // le code d'origine ne suffit pas à distance
    fails.delete(ip); return true;
  }
  if (pin) { const n = ((f && f.n) || 0) + 1; fails.set(ip, n >= 6 ? { n: 0, until: Date.now() + 600000 } : { n, until: 0 }); req._why = 'bad'; }
  else req._why = 'none';
  return false;
}
function deny(req, res) {
  const msgs = { locked: 'Trop d\'essais. Réessaie dans 10 minutes.', default: 'Pour te connecter à distance, change d\'abord le code PIN depuis l\'ordinateur.', bad: 'Code incorrect.' };
  return json(res, { error: msgs[req._why] || 'PIN requis', why: req._why || 'none' }, 401);
}

// Code de l'événement : le QR code le contient, l'invité n'a rien à saisir
function guestOk(req, url) {
  const code = String(state.settings.eventCode || '').trim().toLowerCase();
  if (!code) return true;
  let given = String(req.headers['x-code'] || url.searchParams.get('c') || '');
  try { given = decodeURIComponent(given); } catch (_) {}
  return given.trim().toLowerCase() === code;
}
const badCode = (res) => json(res, { error: 'Code de l\'événement incorrect.', code: true }, 403);
function guestId(req) {
  const g = String(req.headers['x-guest'] || '');
  return /^[0-9a-z]{6,40}$/i.test(g) ? g : 'ip:' + clientIp(req);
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

function guestUrl() {
  const code = String(state.settings.eventCode || '').trim();
  return baseUrl() + (code ? '/?c=' + encodeURIComponent(code) : '');
}

function baseUrl() {
  const custom = (state.settings.publicUrl || '').trim();
  if (custom) return custom.replace(/\/+$/, '');
  const ip = lanAddresses()[0] || 'localhost';
  return `http://${ip}:${PORT}`;
}

function publicPhoto(p) {
  return { id: p.id, url: `/photos/${p.file}`, thumb: p.thumb ? `/photos/${p.thumb}` : undefined, video: p.video ? `/photos/${p.video}` : undefined, name: state.settings.showNames ? p.name : '', caption: p.caption, ts: p.ts, reacts: p.reacts };
}
const publicMessage = (m) => ({ id: m.id, name: state.settings.showNames ? m.name : '', text: m.text });
function musicFiles() {
  try { return fs.readdirSync(MUSIC).filter((f) => /\.(mp3|ogg|wav|m4a|aac)$/i.test(f)).sort(); } catch (_) { return []; }
}
function removePhotoFiles(photo) {
  for (const f of [photo.file, photo.thumb, photo.video]) if (f) fs.unlink(path.join(PHOTOS, f), () => {});
}
// Fenêtre glissante par clé (adresse, action…)
const buckets = new Map();
function limit(key, max, winMs) {
  const now = Date.now(), arr = (buckets.get(key) || []).filter((t) => now - t < winMs);
  arr.push(now); buckets.set(key, arr);
  return arr.length > max;
}

function publicTemplate(t) {
  return { id: t.id, name: t.name, url: `/templates/${t.file}`, w: t.w, h: t.h, overlay: !!t.overlay, slots: t.slots, texts: t.texts || [] };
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
  if (Array.isArray(input.texts)) t.texts = cleanTexts(input.texts);
}

// Zones de texte d'un cadre (titre, prénom, date…) : position en fractions, texte par défaut, police, couleur
function cleanTexts(arr) {
  const num = (v, lo, hi) => Math.min(hi, Math.max(lo, Number(v) || 0));
  const color = (c, d) => (/^#[0-9a-fA-F]{6}$/.test(String(c || '')) ? String(c).toLowerCase() : d);
  return arr.slice(0, 4).map((q) => {
    const x = num(q && q.x, 0, 1), y = num(q && q.y, 0, 1);
    return {
      x: +x.toFixed(4), y: +y.toFixed(4), w: +num(q && q.w, .05, 1 - x).toFixed(4), h: +num(q && q.h, .02, 1 - y).toFixed(4),
      text: cleanText(q && q.text, 60), label: cleanText(q && q.label, 30) || 'Texte',
      kind: ['text', 'name', 'date'].includes(q && q.kind) ? q.kind : 'text',
      font: ['script', 'serif', 'sans', 'fun'].includes(q && q.font) ? q.font : 'sans',
      color: color(q && q.color, '#ffffff'), stroke: q && q.stroke ? color(q.stroke, '') : '',
      edit: !(q && q.edit === false),
    };
  }).filter((q) => q.w >= .05 && q.h >= .02);
}

// Cadres fournis avec le logiciel (dossier frames/ : un par thème)
const FRAMES_DIR = path.join(__dirname, 'frames');
function bundledFrames() {
  try { return JSON.parse(fs.readFileSync(path.join(FRAMES_DIR, 'index.json'), 'utf8')); } catch (_) { return []; }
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

function detectVideo(buf) {
  if (buf.length > 12 && buf.slice(4, 8).toString('latin1') === 'ftyp') return buf.slice(8, 12).toString('latin1') === 'qt  ' ? '.mov' : '.mp4';
  if (buf.length > 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return '.webm';
  return null;
}
function findBox(buf, start, end, type) {
  let pos = start;
  while (pos + 8 <= end) {
    let size = buf.readUInt32BE(pos), hdr = 8;
    const t = buf.toString('latin1', pos + 4, pos + 8);
    if (size === 1) { size = Number(buf.readBigUInt64BE(pos + 8)); hdr = 16; } else if (size === 0) size = end - pos;
    if (size < hdr) return null;
    if (t === type) return { start: pos + hdr, end: Math.min(end, pos + size) };
    pos += size;
  }
  return null;
}
function mp4Duration(buf) { // durée lue dans l'en-tête MP4/MOV (null si introuvable)
  try {
    const moov = findBox(buf, 0, buf.length, 'moov'); if (!moov) return null;
    const mv = findBox(buf, moov.start, moov.end, 'mvhd'); if (!mv) return null;
    if (buf[mv.start] === 1) { const ts = buf.readUInt32BE(mv.start + 20); return ts ? Number(buf.readBigUInt64BE(mv.start + 24)) / ts : null; }
    const ts = buf.readUInt32BE(mv.start + 12); return ts ? buf.readUInt32BE(mv.start + 16) / ts : null;
  } catch (_) { return null; }
}

// Images d'aperçu envoyées juste avant une vidéo
const posters = new Map();
function cleanPosters() {
  const now = Date.now();
  for (const [id, v] of posters) if (now - v.ts > 15 * 60000) { posters.delete(id); fs.unlink(path.join(PHOTOS, v.file), () => {}); }
}

// Lecture par morceaux (indispensable pour les vidéos dans le navigateur)
function sendRanged(req, res, file) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('Introuvable'); }
    const base = { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=31536000, immutable' };
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (!m || (m[1] === '' && m[2] === '')) { res.writeHead(200, { ...base, 'Content-Length': st.size }); return fs.createReadStream(file).pipe(res); }
    let a = m[1] === '' ? Math.max(0, st.size - Number(m[2])) : Number(m[1]);
    let b = m[1] === '' || m[2] === '' ? st.size - 1 : Math.min(Number(m[2]), st.size - 1);
    if (a > b || a >= st.size) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
    res.writeHead(206, { ...base, 'Content-Range': `bytes ${a}-${b}/${st.size}`, 'Content-Length': b - a + 1 });
    fs.createReadStream(file, { start: a, end: b }).pipe(res);
  });
}

function cleanText(s, max) {
  let t = '';
  try { t = decodeURIComponent(String(s || '')); } catch (_) { t = String(s || ''); }
  return t.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max);
}

// Anti-abus simple : 40 envois / 10 min / adresse
const rateLimited = (ip) => limit('u' + ip, 40, 600000);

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


// ---------- Statistiques de téléchargement (visites qui passent par ce PC) ----------
function recordStat(req, t, id) {
  if (isLocal(req) && !process.env.MURPHOTO_STATS_LOCAL) return;      // l'aperçu de l'organisateur ne compte pas
  const st = state.stats;
  const key = crypto.createHash('sha1').update(clientIp(req) + '|' + String(req.headers['user-agent'] || '') + '|mur').digest('hex').slice(0, 10);
  if (!st.people[key]) { if (Object.keys(st.people).length >= 5000) return; st.people[key] = { first: Date.now(), v: 0, d: 0 }; }
  const me = st.people[key];
  if (t === 'view') { st.views++; me.v++; }
  else if (t === 'zip') { st.zip++; me.d++; }
  else if (t === 'dl') {
    if (!state.photos.some((x) => x.id === id)) return;
    st.dl++; me.d++; st.files[id] = (st.files[id] || 0) + 1;
  } else return;
  save();
}
function statsSummary() {
  const st = state.stats, people = Object.values(st.people);
  const top = Object.entries(st.files).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id, n]) => {
    const ph = state.photos.find((x) => x.id === id);
    return ph ? { id, n, seq: ph.seq, name: ph.name || '', thumb: `/photos/${ph.thumb || ph.file}` } : null;
  }).filter(Boolean);
  return { views: st.views, visitors: people.length, downloaders: people.filter((x) => x.d > 0).length, photos: st.dl, zip: st.zip, top, export: st.export || null };
}

// ---------- Galerie en ligne : un petit site statique (dossier à publier) ----------
function exportGallery() {
  const st = state.settings;
  const list = state.photos.filter((x) => x.status === 'approved').sort((a, b) => (a.seq || 0) - (b.seq || 0));
  fs.rmSync(GALERIE, { recursive: true, force: true });
  fs.mkdirSync(path.join(GALERIE, 'p'), { recursive: true });
  fs.mkdirSync(path.join(GALERIE, 't'), { recursive: true });
  const items = []; let bytes = 0, big = 0, videos = 0;
  for (const x of list) {
    const main = x.video || x.file;
    try {
      const size = fs.statSync(path.join(PHOTOS, main)).size;
      fs.copyFileSync(path.join(PHOTOS, main), path.join(GALERIE, 'p', main));
      if (x.video && x.file) fs.copyFileSync(path.join(PHOTOS, x.file), path.join(GALERIE, 'p', x.file));
      let t = 'p/' + x.file;
      if (x.thumb) { try { fs.copyFileSync(path.join(PHOTOS, x.thumb), path.join(GALERIE, 't', x.thumb)); t = 't/' + x.thumb; } catch (_) {} }
      bytes += size; if (size > 25 * 1048576) big++; if (x.video) videos++;
      items.push({ id: x.id, s: x.seq, n: st.showNames ? (x.name || '') : '', c: x.caption || '', t, f: 'p/' + x.file, v: x.video ? 'p/' + x.video : '', z: size });
    } catch (_) { /* fichier manquant : ignoré */ }
  }
  const msgs = state.messages.filter((m) => m.status === 'approved').map((m) => ({ n: st.showNames ? (m.name || '') : '', t: m.text }));
  const data = {
    id: crypto.createHash('sha1').update(String(st.title) + (list[0] ? list[0].ts : '')).digest('hex').slice(0, 8),
    title: st.galleryTitle || st.title || 'Galerie photo',
    intro: st.galleryIntro || '', style: st.galleryStyle || 'party', items, msgs,
  };
  const tpl = fs.readFileSync(path.join(PUB, 'galerie-modele.html'), 'utf8');
  const jsonData = JSON.stringify(data).replace(/</g, '\\u003c').split(String.fromCharCode(0x2028)).join('\\u2028').split(String.fromCharCode(0x2029)).join('\\u2029');
  fs.writeFileSync(path.join(GALERIE, 'index.html'), tpl.replace('/*__DATA__*/null', () => jsonData));
  fs.writeFileSync(path.join(GALERIE, 'LISEZ-MOI.txt'), [
    'GALERIE EN LIGNE – ' + data.title, '',
    'Ce dossier est un petit site web complet : index.html + les photos (p/ et t/).',
    'Pour le mettre en ligne gratuitement :',
    '  1. Va sur https://app.netlify.com/drop',
    '  2. Glisse tout ce dossier dans la page.',
    '  3. Copie l\'adresse obtenue (ex. https://xxxx.netlify.app) et envoie-la aux invités.',
    '', 'Toute personne qui a l\'adresse peut voir les photos : envoie-la en message privé, pas en public.',
    'Autre possibilité gratuite : Cloudflare Pages (« Direct Upload »). Fichiers de plus de 25 Mo : ' + big + '.', ''].join('\r\n'));
  const info = { ts: Date.now(), count: items.length, videos, bytes, big, dir: GALERIE };
  state.stats.export = info; save();
  return info;
}

// ---------- Réglages ----------

// ---------- Impression (imprimante photo, ex. DNP DS620, papier 10x15) ----------
const PRINT_DRY = process.env.MURPHOTO_PRINT_DRY === '1';      // essai sans imprimante
const PS_PRINT = String.raw`param([string]$Photo,[string]$Printer,[string]$Paper,[string]$Banner)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$img = [System.Drawing.Image]::FromFile($Photo)
try {
  $pd = New-Object System.Drawing.Printing.PrintDocument
  if ($Printer) { $pd.PrinterSettings.PrinterName = $Printer }
  if (-not $pd.PrinterSettings.IsValid) { throw "Imprimante introuvable : $Printer" }
  $sizes = @($pd.PrinterSettings.PaperSizes)
  $ps = $sizes | Where-Object { $_.PaperName -eq $Paper } | Select-Object -First 1
  if (-not $ps) { $ps = $sizes | Where-Object { ($_.Width -eq 400 -and $_.Height -eq 600) -or ($_.Width -eq 600 -and $_.Height -eq 400) } | Select-Object -First 1 }
  if ($ps) { $pd.DefaultPageSettings.PaperSize = $ps }
  $pd.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(0,0,0,0)
  $pd.OriginAtMargins = $false
  $paperSize = $pd.DefaultPageSettings.PaperSize
  $pd.DefaultPageSettings.Landscape = (($img.Width -gt $img.Height) -ne ($paperSize.Width -gt $paperSize.Height))
  $pd.PrintController = New-Object System.Drawing.Printing.StandardPrintController
  $pd.add_PrintPage({
    param($sender, $e)
    $g = $e.Graphics
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $W = [double]$e.PageBounds.Width; $H = [double]$e.PageBounds.Height
    $band = 0.0; if (-not [string]::IsNullOrWhiteSpace($Banner)) { $band = [Math]::Round($H * 0.07) }
    $ah = $H - $band
    $sc = [Math]::Max($W / $img.Width, $ah / $img.Height)
    $sw = $W / $sc; $sh = $ah / $sc
    $src = New-Object System.Drawing.RectangleF(([single](($img.Width - $sw) / 2)), ([single](($img.Height - $sh) / 2)), ([single]$sw), ([single]$sh))
    $dst = New-Object System.Drawing.RectangleF(0, 0, ([single]$W), ([single]$ah))
    $g.DrawImage($img, $dst, $src, [System.Drawing.GraphicsUnit]::Pixel)
    if ($band -gt 0) {
      $g.FillRectangle([System.Drawing.Brushes]::White, 0, $ah, $W, $band)
      $font = New-Object System.Drawing.Font('Segoe UI', [single]($band * 0.42), [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::World)
      $fmt = New-Object System.Drawing.StringFormat; $fmt.Alignment = 'Center'; $fmt.LineAlignment = 'Center'; $fmt.Trimming = 'EllipsisCharacter'
      $rect = New-Object System.Drawing.RectangleF(0, ([single]$ah), ([single]$W), ([single]$band))
      $g.DrawString($Banner, $font, [System.Drawing.Brushes]::Black, $rect, $fmt)
    }
    $e.HasMorePages = $false
  })
  $pd.Print()
} finally { $img.Dispose() }
`;
const PS_LIST = String.raw`param([string]$Printer)
Add-Type -AssemblyName System.Drawing
$d = New-Object System.Drawing.Printing.PrinterSettings
Write-Output ('DEFAULT|' + $d.PrinterName)
foreach ($n in [System.Drawing.Printing.PrinterSettings]::InstalledPrinters) { Write-Output ('P|' + $n) }
$t = New-Object System.Drawing.Printing.PrinterSettings
if ($Printer) { $t.PrinterName = $Printer }
foreach ($z in $t.PaperSizes) { Write-Output ('Z|' + $z.PaperName + '|' + $z.Width + '|' + $z.Height) }
`;
function writeScript(name, body) {
  const f = path.join(DATA, name);
  const want = '\ufeff' + body.replace(/\r?\n/g, '\r\n');
  try { if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== want) fs.writeFileSync(f, want, 'utf8'); } catch (_) {}
  return f;
}
function listPrinters(printer, cb) {
  if (PRINT_DRY) return cb(null, { dry: true, default: 'Imprimante de test', printers: ['Imprimante de test', 'DNP DS620 (essai)'], papers: [{ name: '4x6 (10x15 cm)', w: 400, h: 600 }, { name: '5x7', w: 500, h: 700 }] });
  if (process.platform !== 'win32') return require('./macprint').list(printer, cb);   // macOS / Linux : CUPS
  const script = writeScript('list-printers.ps1', PS_LIST);
  require('child_process').execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Printer', printer || ''], { timeout: 20000, windowsHide: true }, (e, out, err) => {
    if (e) return cb(new Error((err || e.message).toString().trim().split('\n')[0]));
    const r = { default: '', printers: [], papers: [] };
    String(out).split(/\r?\n/).forEach((l) => {
      const a = l.trim().split('|');
      if (a[0] === 'DEFAULT') r.default = a[1] || ''; else if (a[0] === 'P') r.printers.push(a[1]);
      else if (a[0] === 'Z') r.papers.push({ name: a[1], w: Number(a[2]), h: Number(a[3]) });
    });
    cb(null, r);
  });
}
let printBusy = false;
const printLabel = (j) => ({ pending: 'en attente', approved: 'en file', printing: 'impression', done: 'imprimée', failed: 'échec', rejected: 'refusée' }[j.status] || j.status);
function printNext() {
  if (printBusy) return;
  const job = state.prints.filter((j) => j.status === 'approved').sort((a, b) => a.ts - b.ts)[0];
  if (!job) return;
  const ph = state.photos.find((x) => x.id === job.photoId);
  const done = (ok, err) => {
    job.status = ok ? 'done' : 'failed'; job.err = ok ? '' : String(err || 'Erreur inconnue').slice(0, 240); job.end = Date.now();
    printBusy = false; save(); broadcast('prints'); setTimeout(printNext, ok ? 1500 : 800);
  };
  printBusy = true; job.status = 'printing'; save(); broadcast('prints');
  if (!ph) return done(false, 'Photo introuvable');
  if (PRINT_DRY) return setTimeout(() => done(true), 700);
  const st = state.settings;
  if (process.platform !== 'win32') {   // macOS / Linux : CUPS
    return require('./macprint').print({ photo: path.join(PHOTOS, ph.file), printer: st.printerName || '', paper: st.printPaper || '', banner: st.printBanner || '' }, (e) => done(!e, e && e.message));
  }
  const script = writeScript('print-photo.ps1', PS_PRINT);
  require('child_process').execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Photo', path.join(PHOTOS, ph.file), '-Printer', st.printerName || '', '-Paper', st.printPaper || '', '-Banner', st.printBanner || ''],
    { timeout: 120000, windowsHide: true }, (e, out, err) => {
      if (e) return done(false, (String(err).trim().split('\n')[0] || e.message));
      done(true);
    });
}
const printCount = (gid) => state.prints.filter((j) => j.guest === gid && ['pending', 'approved', 'printing', 'done'].includes(j.status)).length;
function addPrint(photo, gid, auto) {
  const job = { id: crypto.randomBytes(5).toString('hex'), photoId: photo.id, guest: gid, ts: Date.now(), status: auto ? 'approved' : 'pending', err: '' };
  state.prints.push(job); if (state.prints.length > 500) state.prints.splice(0, state.prints.length - 500);
  save(); broadcast('prints'); if (auto) printNext();
  return job;
}
setTimeout(printNext, 1500);

function applySettings(input) {
  const s = state.settings;
  const wasOpen = !!s.galleryOpen;
  const str = (k, max) => { if (typeof input[k] === 'string') s[k] = input[k].trim().slice(0, max); };
  const bool = (k) => { if (typeof input[k] === 'boolean') s[k] = input[k]; };
  str('title', 80); str('subtitle', 120); str('publicUrl', 200);
  if (typeof input.pin === 'string' && /^[0-9A-Za-z]{3,12}$/.test(input.pin)) s.pin = input.pin;
  if (THEMES.includes(input.theme)) s.theme = input.theme;
  if (Number.isFinite(input.interval)) s.interval = Math.min(30, Math.max(2, Math.round(input.interval)));
  bool('moderation'); bool('showQR'); bool('qrShowUrl');
  if (Number.isFinite(input.qrSize)) s.qrSize = Math.min(250, Math.max(50, Math.round(input.qrSize))); bool('showNames'); bool('fun'); bool('allowVideo'); bool('videoSound'); bool('videoReplay'); bool('allowDecor');
  bool('printEnabled'); bool('printAuto'); str('printerName', 120); str('printPaper', 80); str('printBanner', 60);
  if (Number.isFinite(input.printMax)) s.printMax = Math.min(20, Math.max(0, Math.round(input.printMax)));
  bool('allowReactions'); bool('allowMessages'); bool('galleryOpen'); bool('music'); bool('themeAuto'); bool('keepAwake');
  if (typeof input.eventCode === 'string') s.eventCode = input.eventCode.replace(/[^0-9A-Za-zÀ-ÿ_-]/g, '').slice(0, 20);
  if (Number.isFinite(input.maxPerGuest)) s.maxPerGuest = Math.min(50, Math.max(0, Math.round(input.maxPerGuest)));
  if (Number.isFinite(input.musicVolume)) s.musicVolume = Math.min(100, Math.max(0, Math.round(input.musicVolume)));
  if (Number.isFinite(input.themeAutoMinutes)) s.themeAutoMinutes = Math.min(60, Math.max(1, Math.round(input.themeAutoMinutes)));
  if (Array.isArray(input.themeAutoList)) { const ok = input.themeAutoList.filter((x) => THEMES.includes(x)); s.themeAutoList = ok.length ? ok : ['polaroid']; }
  if (typeof input.backupDir === 'string') {
    const before = s.backupDir; s.backupDir = input.backupDir.trim().slice(0, 240);
    if (s.backupDir && s.backupDir !== before) { try { fs.mkdirSync(s.backupDir, { recursive: true }); backupAll(); } catch (e) { backupStatus = { ok: false, last: Date.now(), err: e.message }; } }
  }
  const ENTRIES = ['pop', 'spin', 'drop', 'flip', 'zoom', 'slide', 'rise', 'swing', 'blur', 'roll', 'jelly', 'tv'];
  const oneOf = (k, list) => { if (list.includes(input[k])) s[k] = input[k]; };
  const emo = (k, max) => { if (typeof input[k] === 'string') s[k] = input[k].replace(/[\u0000-\u001f<>"'&\\]/g, '').trim().slice(0, max); };
  oneOf('garland', ['mix', 'twinkle', 'chase', 'fade', 'steady']);
  oneOf('fxQuality', ['high', 'normal', 'low']);
  oneOf('qrPos', ['br', 'bl', 'tr']);
  oneOf('galleryStyle', ['party', 'dolce', 'noel', 'sobre']);
  str('galleryTitle', 80); str('galleryIntro', 400);
  if (typeof input.galleryUrl === 'string') s.galleryUrl = /^https?:\/\/[^\s<>"']{3,280}$/i.test(input.galleryUrl.trim()) ? input.galleryUrl.trim() : '';
  // Ouverture de l'album = la fête est finie : on prépare aussi la galerie en ligne
  if (!wasOpen && s.galleryOpen) setImmediate(() => { try { exportGallery(); } catch (e) { console.error('Galerie :', e.message); } });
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
      if (p === '/qr') return sendFile(res, path.join(PUB, 'qr.html'));
      if (p === '/album') return sendFile(res, path.join(PUB, 'album.html'));
      if (p === '/galerie') { res.writeHead(302, { Location: '/galerie/' + url.search }); return res.end(); }
      if (p.startsWith('/galerie/')) {
        const mine = isLocal(req) || isAdmin(req, url);
        if (!mine && !state.settings.galleryOpen) return json(res, { error: 'La galerie n\'est pas encore ouverte.' }, 403);
        const rel = p.slice(9) || 'index.html';
        if (rel === 'index.html' && !mine && !guestOk(req, url)) return badCode(res);
        const file = path.normalize(path.join(GALERIE, rel));
        if (!file.startsWith(GALERIE + path.sep)) { res.writeHead(404); return res.end('Introuvable'); }
        if (rel === 'index.html' && !fs.existsSync(file)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('La galerie n\'a pas encore été générée.'); }
        if (/\.(mp4|mov|webm)$/i.test(file)) return sendRanged(req, res, file);
        return sendFile(res, file, { 'Cache-Control': rel === 'index.html' ? 'no-store' : 'public, max-age=3600' });
      }

      if (p.startsWith('/music/')) return sendRanged(req, res, path.join(MUSIC, path.basename(p)));
      if (p === '/api/music') return json(res, { files: musicFiles().map((f) => ({ file: f, name: f.replace(/^[0-9a-f]+-/, '').replace(/\.[^.]+$/, '') })) });
      if (p === '/api/messages') return json(res, { messages: state.messages.filter((m) => m.status === 'approved').slice(-100).map(publicMessage) });
      if (p === '/api/config') {
        const st = state.settings;
        return json(res, { title: st.title, requiresCode: !!String(st.eventCode || '').trim(), allowVideo: !!st.allowVideo, allowReactions: !!st.allowReactions, allowMessages: !!st.allowMessages, galleryUrl: st.galleryUrl || '', galleryOpen: !!st.galleryOpen, maxPerGuest: st.maxPerGuest || 0, allowPrint: !!st.printEnabled, allowDecor: st.allowDecor !== false, printMax: st.printMax || 0 });
      }
      if (p === '/api/print-status') {
        const gid = guestId(req), st = state.settings;
        return json(res, { enabled: !!st.printEnabled, max: st.printMax || 0, used: printCount(gid), jobs: state.prints.filter((j) => j.guest === gid).slice(-30).map((j) => ({ photoId: j.photoId, status: j.status, label: printLabel(j) })) });
      }
      if (p === '/api/admin/printers') {
        if (!isAdmin(req, url)) return deny(req, res);
        return listPrinters(url.searchParams.get('printer') || state.settings.printerName || '', (e, r) => json(res, e ? { error: e.message } : r, e ? 500 : 200));
      }
      if (p === '/api/gallery') {
        if (!state.settings.allowReactions && !state.settings.printEnabled) return json(res, { error: 'Galerie fermée.' }, 403);
        if (!guestOk(req, url)) return badCode(res);
        const list = state.photos.filter((x) => x.status === 'approved').sort((a, b) => b.ts - a.ts).slice(0, 300).map(publicPhoto);
        return json(res, { photos: list, reactions: REACTIONS });
      }
      if (p === '/api/album' || p === '/api/album.zip') {
        if (!state.settings.galleryOpen) return json(res, { error: 'L\'album n\'est pas encore ouvert.' }, 403);
        if (!guestOk(req, url)) return badCode(res);
        const list = state.photos.filter((x) => x.status === 'approved').sort((a, b) => a.ts - b.ts);
        if (p === '/api/album') { recordStat(req, 'view'); return json(res, { title: state.settings.title, photos: list.map(publicPhoto) }); }
        recordStat(req, 'zip');
        const files = list.flatMap((x) => {
          try { const f = x.video || x.file; return [{ name: `${x.seq}_${(x.name || 'invite').replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 30) || 'invite'}${path.extname(f)}`, data: fs.readFileSync(path.join(PHOTOS, f)) }]; } catch (_) { return []; }
        });
        const zip = makeZip(files);
        res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="album.zip"', 'Content-Length': zip.length });
        return res.end(zip);
      }

      if (p.startsWith('/photos/')) {
        const file = path.basename(p);
        if (/\.(mp4|mov|webm)$/i.test(file)) return sendRanged(req, res, path.join(PHOTOS, file));
        return sendFile(res, path.join(PHOTOS, file), { 'Cache-Control': 'public, max-age=31536000, immutable' });
      }

      if (p.startsWith('/bg/')) return sendFile(res, path.join(BG, path.basename(p)), { 'Cache-Control': 'public, max-age=86400' });
      if (p.startsWith('/templates/')) {
        return sendFile(res, path.join(TPL, path.basename(p)), { 'Cache-Control': 'public, max-age=31536000, immutable' });
      }
      if (p === '/api/templates') return json(res, { templates: state.templates.filter((t) => t.slots.length && t.w).map(publicTemplate) });
      if (p === '/api/admin/frames') {
        if (!isAdmin(req, url)) return deny(req, res);
        const have = new Set(state.templates.map((t) => t.key).filter(Boolean));
        return json(res, { frames: bundledFrames().map((f) => ({ key: f.key, name: f.name, installed: have.has(f.key) })) });
      }
      if (p === '/api/admin/templates') {
        if (!isAdmin(req, url)) return deny(req, res);
        return json(res, { templates: state.templates.map(publicTemplate) });
      }

      if (p === '/api/photos') return json(res, { settings: publicSettings(), photos: approvedPhotos() });

      if (p === '/api/info') {
        return json(res, { url: baseUrl(), guestUrl: guestUrl(), albumUrl: baseUrl() + '/album' + (state.settings.eventCode ? '?c=' + encodeURIComponent(state.settings.eventCode) : ''), addresses: lanAddresses().map((ip) => `http://${ip}:${PORT}`) });
      }

      if (p === '/api/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
        res.write('retry: 2000\n\n');
        clients.add(res);
        req.on('close', () => clients.delete(res));
        return;
      }

      if (p === '/api/admin/photos') {
        if (!isAdmin(req, url)) return deny(req, res);
        const all = state.photos.slice().sort((a, b) => b.ts - a.ts)
          .map((x) => ({ id: x.id, url: `/photos/${x.file}`, thumb: x.thumb ? `/photos/${x.thumb}` : undefined, video: x.video ? `/photos/${x.video}` : undefined, name: x.name, caption: x.caption, ts: x.ts, status: x.status, reacts: x.reacts }));
        return json(res, { settings: state.settings, photos: all, messages: state.messages.slice().sort((a, b) => b.ts - a.ts), prints: state.prints.slice().sort((a, b) => b.ts - a.ts).slice(0, 80).map((j) => { const ph = state.photos.find((x) => x.id === j.photoId) || {}; return { id: j.id, status: j.status, label: printLabel(j), err: j.err, ts: j.ts, name: ph.name || '', thumb: ph.thumb ? `/photos/${ph.thumb}` : (ph.file ? `/photos/${ph.file}` : ''), seq: ph.seq, guest: j.guest === 'admin' ? 'Essai' : '' }; }), backup: backupStatus, stats: statsSummary(), info: { version: appVersion(), url: baseUrl(), guestUrl: guestUrl(), addresses: lanAddresses().map((ip) => `http://${ip}:${PORT}`) } });
      }

      if (p === '/api/admin/export') {
        if (!isAdmin(req, url)) return deny(req, res);
        const files = state.photos.slice().sort((a, b) => a.ts - b.ts).flatMap((x) => {
          try {
            const safe = (x.name || 'invite').replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 30) || 'invite';
            const f = x.video || x.file;
            return [{ name: `${x.seq}_${safe}${path.extname(f)}`, data: fs.readFileSync(path.join(PHOTOS, f)) }];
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
      // Contrôles communs aux envois des invités (code, fréquence, limite par personne)
      const blocked = () => {
        if (!guestOk(req, url)) { badCode(res); return true; }
        if (rateLimited(clientIp(req))) { json(res, { error: 'Trop d\'envois, patiente un peu.' }, 429); return true; }
        const max = state.settings.maxPerGuest || 0;
        if (max > 0) {
          const g = guestId(req);
          if (state.photos.filter((x) => x.guest === g && x.status !== 'rejected').length >= max) {
            json(res, { error: `Limite atteinte : ${max} envoi${max > 1 ? 's' : ''} par personne.` }, 429); return true;
          }
        }
        return false;
      };
      const addPhoto = (extra) => {
        const photo = Object.assign({
          ts: Date.now(), seq: state.nextSeq++, name: cleanText(req.headers['x-name'], 30), caption: cleanText(req.headers['x-caption'], 100),
          guest: guestId(req), status: state.settings.moderation ? 'pending' : 'approved',
        }, extra);
        state.photos.push(photo); save(); broadcast('photos');
        if (photo.status === 'approved') broadcast('new', publicPhoto(photo));
        backupPhoto(photo);
        return photo;
      };

      if (p === '/api/print') {
        const st = state.settings;
        if (!st.printEnabled) return json(res, { error: 'L\'impression n\'est pas ouverte.' }, 403);
        if (!guestOk(req, url)) return badCode(res);
        if (limit('pr' + clientIp(req), 20, 600000)) return json(res, { error: 'Doucement, patiente un peu.' }, 429);
        const b = JSON.parse((await readBody(req, 2000)).toString() || '{}');
        const ph = state.photos.find((x) => x.id === b.id && x.status === 'approved' && !x.video);
        if (!ph) return json(res, { error: 'Photo introuvable.' }, 404);
        const gid = guestId(req);
        if (state.prints.some((j) => j.guest === gid && j.photoId === ph.id && ['pending', 'approved', 'printing'].includes(j.status))) return json(res, { error: 'Cette photo est déjà en cours d\'impression.' }, 409);
        if (st.printMax && printCount(gid) >= st.printMax) return json(res, { error: `Tu as déjà demandé ${st.printMax} impression${st.printMax > 1 ? 's' : ''} : c\'est la limite.`, left: 0 }, 429);
        const job = addPrint(ph, gid, !!st.printAuto);
        return json(res, { ok: true, status: job.status, left: st.printMax ? Math.max(0, st.printMax - printCount(gid)) : null });
      }

      if (p === '/api/stat') {
        if (!limit('st' + clientIp(req), 120, 60000)) {
          try { const b = JSON.parse((await readBody(req, 600)).toString() || '{}'); recordStat(req, String(b.t || ''), String(b.id || '')); } catch (_) {}
        }
        res.writeHead(204); return res.end();
      }
      if (p === '/api/react') {
        if (!state.settings.allowReactions) return json(res, { error: 'Réactions désactivées.' }, 403);
        if (!guestOk(req, url)) return badCode(res);
        if (limit('r' + clientIp(req), 120, 60000)) return json(res, { error: 'Doucement !' }, 429);
        const b = JSON.parse((await readBody(req, 2000)).toString() || '{}');
        const ph = state.photos.find((x) => x.id === b.id && x.status === 'approved');
        if (!ph || !REACTIONS.includes(b.emoji)) return json(res, { error: 'Introuvable' }, 404);
        ph.reacts = ph.reacts || {}; ph.reacts[b.emoji] = (ph.reacts[b.emoji] || 0) + 1; save();
        broadcast('react', { id: ph.id, emoji: b.emoji });
        return json(res, { ok: true, reacts: ph.reacts });
      }

      if (p === '/api/message') {
        if (!state.settings.allowMessages) return json(res, { error: 'Les messages sont désactivés.' }, 403);
        if (!guestOk(req, url)) return badCode(res);
        if (limit('m' + clientIp(req), 10, 600000)) return json(res, { error: 'Trop de messages, patiente un peu.' }, 429);
        const b = JSON.parse((await readBody(req, 4000)).toString() || '{}');
        const text = cleanText(encodeURIComponent(String(b.text || '')), 140);
        if (!text) return json(res, { error: 'Message vide.' }, 400);
        const msg = { id: crypto.randomBytes(5).toString('hex'), ts: Date.now(), name: cleanText(encodeURIComponent(String(b.name || '')), 30), text, status: state.settings.moderation ? 'pending' : 'approved' };
        state.messages.push(msg); save(); broadcast('messages');
        if (msg.status === 'approved') broadcast('msg', publicMessage(msg));
        return json(res, { ok: true, status: msg.status });
      }

      if (p === '/api/upload-poster') {
        if (!state.settings.allowVideo) return json(res, { error: 'Les vidéos sont désactivées.' }, 403);
        if (!guestOk(req, url)) return badCode(res);
        if (rateLimited(clientIp(req))) return json(res, { error: 'Trop d\'envois, patiente un peu.' }, 429);
        const buf = await readBody(req, 3 * 1024 * 1024);
        const ext = detectType(buf);
        if (!ext) return json(res, { error: 'Aperçu non supporté.' }, 415);
        cleanPosters();
        if (posters.size > 300) return json(res, { error: 'Réessaie dans un instant.' }, 429);
        const id = crypto.randomBytes(6).toString('hex'), file = id + ext;
        fs.writeFileSync(path.join(PHOTOS, file), buf);
        posters.set(id, { file, ts: Date.now() });
        return json(res, { poster: id });
      }

      if (p === '/api/upload' && req.headers['x-kind'] === 'video') {
        if (!state.settings.allowVideo) return json(res, { error: 'Les vidéos sont désactivées.' }, 403);
        if (blocked()) return;
        const poster = posters.get(String(req.headers['x-poster'] || ''));
        const buf = await readBody(req, MAX_VIDEO);
        const ext = detectVideo(buf);
        if (!ext) return json(res, { error: 'Format vidéo non supporté (MP4, MOV ou WebM).' }, 415);
        if (!poster) return json(res, { error: 'Aperçu manquant, réessaie.' }, 400);
        const dur = ext === '.webm' ? null : mp4Duration(buf);
        if (dur !== null && dur > VIDEO_MAX_S + 0.8) return json(res, { error: `Vidéo trop longue (${Math.round(dur)} s) : ${VIDEO_MAX_S} secondes maximum.` }, 400);
        const id = crypto.randomBytes(6).toString('hex'), vfile = id + ext;
        fs.writeFileSync(path.join(PHOTOS, vfile), buf);
        posters.delete(String(req.headers['x-poster']));
        const photo = addPhoto({ id, file: poster.file, video: vfile });
        return json(res, { ok: true, status: photo.status });
      }

      if (p === '/api/upload') {
        if (blocked()) return;
        let buf = await readBody(req, MAX_UPLOAD + 400 * 1024);
        // Le téléphone peut joindre une miniature : [miniature JPEG][photo], longueur dans x-thumb
        const tl = parseInt(req.headers['x-thumb'] || '0', 10);
        let thumbBuf = null;
        if (tl > 0 && tl <= 400 * 1024 && tl < buf.length && detectType(buf.slice(0, tl)) === '.jpg') { thumbBuf = buf.slice(0, tl); buf = buf.slice(tl); }
        if (buf.length > MAX_UPLOAD) return json(res, { error: 'Fichier trop lourd.' }, 413);
        const ext = detectType(buf);
        if (!ext) return json(res, { error: 'Format non supporté (JPEG, PNG ou WebP).' }, 415);
        const id = crypto.randomBytes(6).toString('hex');
        fs.writeFileSync(path.join(PHOTOS, id + ext), buf);
        let thumb;
        if (thumbBuf) { thumb = id + '.t.jpg'; fs.writeFileSync(path.join(PHOTOS, thumb), thumbBuf); }
        const photo = addPhoto({ id, file: id + ext, thumb });
        return json(res, { ok: true, status: photo.status });
      }

      if (p.startsWith('/api/admin/')) {
        if (!isAdmin(req, url)) return deny(req, res);

        if (p === '/api/admin/settings') {
          const body = JSON.parse((await readBody(req, 100000)).toString() || '{}');
          applySettings(body);
          return json(res, { ok: true, settings: state.settings, backup: backupStatus });
        }
        if (p === '/api/admin/frames/install') { // ajoute les cadres fournis qui ne sont pas déjà là
          const have = new Set(state.templates.map((t) => t.key).filter(Boolean));
          let n = 0;
          for (const f of bundledFrames()) {
            if (have.has(f.key) || state.templates.length >= 30) continue;
            const src = path.join(FRAMES_DIR, path.basename(String(f.file)));
            if (!fs.existsSync(src)) continue;
            const id = crypto.randomBytes(5).toString('hex'), file = id + '.png';
            fs.copyFileSync(src, path.join(TPL, file));
            const t = { id, file, key: f.key, name: cleanText(f.name, 40) || 'Cadre', w: f.w, h: f.h, overlay: true, slots: [], texts: [] };
            applyTemplate(t, { slots: f.slots, texts: f.texts });
            state.templates.push(t); n++;
          }
          save(); broadcast('templates');
          return json(res, { ok: true, added: n, total: bundledFrames().length });
        }
        if (p === '/api/admin/templates') { // ajout d'un cadre (image brute)
          const buf = await readBody(req, 10 * 1024 * 1024);
          const ext = detectType(buf);
          if (!ext) return json(res, { error: 'Format non supporté (PNG, JPEG ou WebP).' }, 415);
          if (state.templates.length >= 30) return json(res, { error: '30 cadres maximum : supprime-en un d\'abord.' }, 400);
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
        if (p === '/api/admin/music') { // ajout d'un morceau (fichier brut)
          const buf = await readBody(req, 30 * 1024 * 1024);
          const orig = cleanText(req.headers['x-name'], 80), m = /\.(mp3|ogg|wav|m4a|aac)$/i.exec(orig);
          const head = buf.slice(0, 12).toString('latin1');
          const okMagic = head.startsWith('ID3') || head.startsWith('OggS') || head.startsWith('RIFF') || head.slice(4, 8) === 'ftyp' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0);
          if (!m || !okMagic) return json(res, { error: 'Format non supporté (MP3, OGG, WAV ou M4A).' }, 415);
          if (musicFiles().length >= 30) return json(res, { error: '30 morceaux maximum.' }, 400);
          const base = orig.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 40) || 'morceau';
          const file = `${crypto.randomBytes(3).toString('hex')}-${base}.${m[1].toLowerCase()}`;
          fs.writeFileSync(path.join(MUSIC, file), buf); backupCopy(path.join(MUSIC, file), 'music'); broadcast('settings');
          return json(res, { ok: true, file });
        }
        const mu = p.match(/^\/api\/admin\/music\/([^/]+)\/delete$/);
        if (mu) { fs.unlink(path.join(MUSIC, path.basename(mu[1])), () => {}); broadcast('settings'); return json(res, { ok: true }); }
        const mg = p.match(/^\/api\/admin\/messages\/([0-9a-f]+)\/(approve|reject|delete)$/);
        if (mg) {
          const idx = state.messages.findIndex((x) => x.id === mg[1]);
          if (idx < 0) return json(res, { error: 'Message introuvable' }, 404);
          const msg = state.messages[idx];
          if (mg[2] === 'approve') { msg.status = 'approved'; broadcast('msg', publicMessage(msg)); }
          else if (mg[2] === 'reject') msg.status = 'rejected';
          else state.messages.splice(idx, 1);
          save(); broadcast('messages');
          return json(res, { ok: true });
        }
        if (p === '/api/admin/preview') { broadcast('preview'); return json(res, { ok: true }); }

        // Image de fond personnalisée (thème Dolce Vita Riviera)
        if (p === '/api/admin/bg') {
          const buf = await readBody(req, 14 * 1024 * 1024);
          const ext = detectType(buf);
          if (!ext) return json(res, { error: 'Format non supporté (JPEG, PNG ou WebP).' }, 415);
          const old = state.settings.bgFile;
          const file = 'bg-' + crypto.randomBytes(4).toString('hex') + ext;
          fs.writeFileSync(path.join(BG, file), buf);
          state.settings.bgFile = file; if (old) fs.unlink(path.join(BG, old), () => {});
          save(); backupCopy(path.join(BG, file), 'bg'); broadcast('settings');
          return json(res, { ok: true, file });
        }
        if (p === '/api/admin/bg/delete') {
          const old = state.settings.bgFile; state.settings.bgFile = '';
          if (old) fs.unlink(path.join(BG, old), () => {});
          save(); broadcast('settings');
          return json(res, { ok: true });
        }
        // File d'impression
        const pj = p.match(/^\/api\/admin\/prints\/([0-9a-f]+)\/(approve|reject|retry|delete)$/);
        if (pj) {
          const idx = state.prints.findIndex((x) => x.id === pj[1]);
          if (idx < 0) return json(res, { error: 'Demande introuvable' }, 404);
          const job = state.prints[idx];
          if (pj[2] === 'approve' || pj[2] === 'retry') { if (job.status !== 'printing') { job.status = 'approved'; job.err = ''; } }
          else if (pj[2] === 'reject') { if (job.status !== 'printing') job.status = 'rejected'; }
          else if (job.status !== 'printing') state.prints.splice(idx, 1);
          save(); broadcast('prints'); printNext();
          return json(res, { ok: true });
        }
        if (p === '/api/admin/prints/approve-all') {
          state.prints.forEach((j) => { if (j.status === 'pending') j.status = 'approved'; });
          save(); broadcast('prints'); printNext();
          return json(res, { ok: true });
        }
        if (p === '/api/admin/print-test') {
          const ph = state.photos.filter((x) => x.status === 'approved' && !x.video).sort((a, b) => b.ts - a.ts)[0];
          if (!ph) return json(res, { error: 'Aucune photo validée à imprimer pour l\'essai.' }, 400);
          addPrint(ph, 'admin', true);
          return json(res, { ok: true });
        }

        // Remise à zéro : titre/sous-titre, photos et vidéos, messages des invités (la sauvegarde n'est pas touchée)
        if (p === '/api/admin/stats/reset') {
          state.stats = { ...state.stats, views: 0, zip: 0, dl: 0, files: {}, people: {} }; save();
          return json(res, { ok: true });
        }
        if (p === '/api/admin/gallery/export') {
          const b = JSON.parse((await readBody(req, 8192)).toString() || '{}');
          applySettings({ galleryTitle: b.title, galleryIntro: b.intro, galleryStyle: b.style });
          try { const info = exportGallery(); broadcast('settings'); return json(res, { ok: true, ...info }); }
          catch (e) { return json(res, { error: 'Échec : ' + e.message }, 500); }
        }
        if (p === '/api/admin/gallery/open') {
          if (process.platform === 'darwin' && fs.existsSync(GALERIE)) { try { require('child_process').execFile('open', [GALERIE], () => {}); return json(res, { ok: true, dir: GALERIE }); } catch (_) {} }
          if (process.platform === 'win32' && fs.existsSync(GALERIE)) { try { require('child_process').execFile('explorer.exe', [GALERIE], () => {}); return json(res, { ok: true, dir: GALERIE }); } catch (_) {} }
          return json(res, { ok: false, dir: GALERIE });
        }
        if (p === '/api/admin/reset') {
          const b = JSON.parse((await readBody(req, 4096)).toString() || '{}');
          if (b.title) { state.settings.title = ''; state.settings.subtitle = ''; }
          if (b.photos) {
            state.photos.forEach(removePhotoFiles);
            state.photos = []; state.prints = [];
            broadcast('photos'); broadcast('prints');
          }
          if (b.messages) { state.messages = []; broadcast('messages'); }
          save(); broadcast('settings');
          return json(res, { ok: true });
        }
        if (p === '/api/admin/approve-all') {
          for (const x of state.photos) {
            if (x.status === 'pending') { x.status = 'approved'; broadcast('new', publicPhoto(x)); }
          }
          for (const x of state.messages) { if (x.status === 'pending') { x.status = 'approved'; broadcast('msg', publicMessage(x)); } }
          broadcast('messages');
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
            removePhotoFiles(photo);
            state.photos.splice(idx, 1);
          }
          save(); broadcast('photos');
          return json(res, { ok: true });
        }
      }
    }

    res.writeHead(404); res.end('Introuvable');
  } catch (err) {
    if (err && err.code === 413) { try { json(res, { error: 'Fichier trop lourd.' }, 413); } catch (_) {} return; }
    console.error(err);
    try { json(res, { error: 'Erreur serveur' }, 500); } catch (_) {}
  }
});

// Une erreur imprévue ne doit jamais arrêter le mur
process.on('uncaughtException', (e) => console.error('Erreur imprévue :', e));
process.on('unhandledRejection', (e) => console.error('Promesse rejetée :', e));

// Empêche Windows de mettre l'ordinateur ou l'écran en veille tant que le serveur tourne
function keepAwake() {
  if (state.settings.keepAwake === false) return;
  if (process.platform === 'darwin') {   // macOS : « caffeinate » garde le Mac éveillé tant que ce programme tourne
    try { const c = require('child_process').spawn('caffeinate', ['-dims', '-w', String(process.pid)], { stdio: 'ignore' }); c.on('error', () => {}); c.unref(); console.log('  Mise en veille bloquée tant que le mur tourne.'); } catch (_) {}
    return;
  }
  if (process.platform !== 'win32') return;
  const ps = "Add-Type -Namespace W -Name K -MemberDefinition '[DllImport(\"kernel32.dll\")] public static extern uint SetThreadExecutionState(uint f);'; " +
    `while ($true) { [W.K]::SetThreadExecutionState([uint32]2147483651) | Out-Null; Start-Sleep 30; if (-not (Get-Process -Id ${process.pid} -ErrorAction SilentlyContinue)) { break } }`;
  try {
    const c = require('child_process').spawn('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', ps], { stdio: 'ignore', windowsHide: true });
    c.on('error', () => {}); c.unref();
    console.log('  Mise en veille bloquée tant que le mur tourne.');
  } catch (_) {}
}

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
  keepAwake();
});
