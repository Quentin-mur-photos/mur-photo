'use strict';
// Mise à jour du mur photo (Node.js 18+, aucune dépendance)
//   node update.js --auto       vérifie au lancement (silencieux si hors-ligne)
//   node update.js --check      vérifie maintenant
//   node update.js --rollback   revient à la version précédente
//   node update.js --toggle     active / désactive les mises à jour automatiques
//   node update.js --repo X/Y   définit le dépôt GitHub (ex : pseudo/mur-photo)
//   node update.js --status     affiche l'état
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');

const ROOT = __dirname;
const CFG = path.join(ROOT, 'update.json');
const VER = path.join(ROOT, 'version.json');
const BAK = path.join(ROOT, 'backup');
const BLOCKED_EXT = new Set(['.bat', '.cmd', '.ps1', '.exe', '.dll', '.vbs', '.msi', '.com', '.scr', '.command', '.sh']);
const args = process.argv.slice(2);
const mode = args[0] || '--auto';

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return d; } };
const cfg = () => ({ repo: '', branch: 'main', baseUrl: '', enabled: true, ...readJson(CFG, {}) });
const saveCfg = (c) => fs.writeFileSync(CFG, JSON.stringify(c, null, 2));
const local = () => readJson(VER, { build: 0, version: '?', files: {} });
const say = (t) => console.log(t);

function base(c) {
  if (c.baseUrl) return c.baseUrl.replace(/\/*$/, '/');
  if (!c.repo) return '';
  return `https://raw.githubusercontent.com/${c.repo}/${c.branch || 'main'}/`;
}

// Chemins autorisés : relatifs, dans le dossier, jamais de programmes ni de données
function safe(rel) {
  if (typeof rel !== 'string' || !rel || rel.includes('\\') || rel.includes('\0')) return false;
  if (path.posix.isAbsolute(rel) || rel.split('/').includes('..') || rel.split('/').includes('.')) return false;
  if (/^(data|backup)\//.test(rel) || /^(version|update)\.json$/.test(rel)) return false;
  if (BLOCKED_EXT.has(path.posix.extname(rel).toLowerCase())) return false;
  return true;
}

async function get(url, ms) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'Cache-Control': 'no-cache' } });
  if (!r.ok) throw new Error(`HTTP ${r.status} (${url})`);
  return Buffer.from(await r.arrayBuffer());
}

async function fetchManifest(c) {
  const m = JSON.parse((await get(base(c) + 'version.json?t=' + Date.now(), 6000)).toString('utf8'));
  if (!m || !Number.isInteger(m.build) || !m.files || typeof m.files !== 'object') throw new Error('version.json invalide');
  return m;
}

function walk(dir, pre = '') {
  let out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = pre ? pre + '/' + e.name : e.name;
    if (e.isDirectory()) out = out.concat(walk(path.join(dir, e.name), rel)); else out.push(rel);
  }
  return out;
}

function ask(q, defYes, secs) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const t = setTimeout(() => { rl.close(); say(''); resolve(defYes); }, secs * 1000);
    rl.question(q, (a) => { clearTimeout(t); rl.close(); resolve(!/^n/i.test(a.trim())); });
    rl.on('close', () => { clearTimeout(t); });
  });
}

function restore(dir) {
  const meta = readJson(path.join(dir, 'meta.json'), { created: [] });
  const fdir = path.join(dir, 'files');
  if (fs.existsSync(fdir)) {
    for (const rel of walk(fdir)) {
      const dst = path.join(ROOT, rel);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(path.join(fdir, rel), dst);
    }
  }
  for (const rel of meta.created || []) { try { fs.unlinkSync(path.join(ROOT, rel)); } catch (_) {} }
  const v = path.join(dir, 'version.json');
  if (fs.existsSync(v)) fs.copyFileSync(v, VER); else { try { fs.unlinkSync(VER); } catch (_) {} }
  fs.rmSync(dir, { recursive: true, force: true });
}

function backups() {
  if (!fs.existsSync(BAK)) return [];
  return fs.readdirSync(BAK).filter((n) => fs.statSync(path.join(BAK, n)).isDirectory()).sort();
}

async function apply(remote, c) {
  const b = base(c);
  const todo = [];
  for (const [rel, h] of Object.entries(remote.files)) {
    if (!safe(rel)) throw new Error('chemin refusé : ' + rel);
    if (!/^[0-9a-f]{64}$/.test(h)) throw new Error('empreinte invalide : ' + rel);
    const f = path.join(ROOT, rel);
    if (!fs.existsSync(f) || sha(fs.readFileSync(f)) !== h) todo.push(rel);
  }
  // 1) tout télécharger et vérifier AVANT de toucher à quoi que ce soit
  const dl = [];
  for (const rel of todo) {
    const buf = await get(b + rel, 30000);
    if (sha(buf) !== remote.files[rel]) throw new Error('fichier corrompu : ' + rel);
    dl.push([rel, buf]);
  }
  // 2) sauvegarde de la version actuelle
  const lv = local();
  const dir = path.join(BAK, `${String(lv.build).padStart(5, '0')}-${Date.now()}`);
  fs.mkdirSync(path.join(dir, 'files'), { recursive: true });
  const created = [];
  for (const [rel] of dl) {
    const f = path.join(ROOT, rel);
    if (fs.existsSync(f)) {
      const dst = path.join(dir, 'files', rel);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(f, dst);
    } else created.push(rel);
  }
  if (fs.existsSync(VER)) fs.copyFileSync(VER, path.join(dir, 'version.json'));
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ from: lv.build, created }));
  // 3) installation (retour automatique en arrière en cas de problème)
  try {
    for (const [rel, buf] of dl) {
      const f = path.join(ROOT, rel);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f + '.new', buf);
      fs.renameSync(f + '.new', f);
    }
    fs.writeFileSync(VER, JSON.stringify(remote, null, 2));
  } catch (e) {
    restore(dir);
    throw e;
  }
  // 4) on garde les 3 dernières sauvegardes
  const all = backups();
  for (const n of all.slice(0, Math.max(0, all.length - 3))) fs.rmSync(path.join(BAK, n), { recursive: true, force: true });
  return todo.length;
}

async function main() {
  const c = cfg();
  const auto = mode === '--auto';
  if (typeof fetch !== 'function') { say('  Mise à jour impossible : Node.js trop ancien (version 18 minimum).'); return; }

  if (mode === '--status') {
    const lv = local();
    say(`  Version installée : ${lv.version} (build ${lv.build})`);
    say(`  Dépôt GitHub      : ${c.baseUrl || c.repo || '(non configuré)'}`);
    say(`  Mises à jour auto : ${c.enabled ? 'activées' : 'DÉSACTIVÉES (version figée)'}`);
    say(`  Sauvegardes       : ${backups().length}`);
    return;
  }
  if (mode === '--toggle') {
    c.enabled = !c.enabled; saveCfg(c);
    say(c.enabled ? '  Mises à jour automatiques ACTIVÉES.' : '  Mises à jour automatiques DÉSACTIVÉES : la version est figée.');
    return;
  }
  if (mode === '--repo') {
    const r = (args[1] || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, '');
    if (!/^[\w.-]+\/[\w.-]+$/.test(r)) { say('  Format attendu : pseudo/nom-du-depot'); return; }
    c.repo = r; c.baseUrl = ''; saveCfg(c);
    say(`  Dépôt défini : ${r}`);
    return;
  }
  if (mode === '--rollback') {
    const list = backups();
    if (!list.length) { say('  Aucune sauvegarde : impossible de revenir en arrière.'); return; }
    restore(path.join(BAK, list[list.length - 1]));
    say(`  Retour à la version ${local().version} effectué. Relancez le logiciel.`);
    return;
  }

  if (auto && !c.enabled) { say('  Mises à jour automatiques désactivées (version figée).'); return; }
  if (!base(c)) { if (!auto) say('  Aucun dépôt configuré. Utilisez le menu "Définir le dépôt".'); return; }

  let remote;
  try { remote = await fetchManifest(c); }
  catch (e) { say(auto ? '  (Mise à jour : pas de connexion, on continue avec la version actuelle.)' : '  Impossible de vérifier : ' + e.message); return; }

  const lv = local();
  if (remote.build <= lv.build) { say(`  Logiciel à jour (version ${lv.version}).`); return; }
  say('');
  say(`  Mise à jour disponible : ${lv.version} -> ${remote.version}`);
  if (remote.notes) say('  Nouveautés : ' + remote.notes);
  const ok = await ask('  Installer maintenant ? (O/n - automatique dans 10 s) ', true, auto ? 10 : 120);
  if (!ok) { say('  Mise à jour reportée.'); return; }
  try {
    const n = await apply(remote, c);
    say(`  Mise à jour installée (${n} fichier${n > 1 ? 's' : ''}). Version ${remote.version}.`);
  } catch (e) {
    say('  Échec de la mise à jour : ' + e.message);
    say('  La version actuelle est conservée.');
  }
}

main().catch((e) => { console.log('  Erreur de mise à jour : ' + e.message); });
