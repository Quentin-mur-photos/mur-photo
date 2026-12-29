'use strict';
// Outil de publication (côté développeur) : génère version.json avant de pousser sur GitHub.
//   node tools/publier.js "1.2" "Nouveau thème X"
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const BLOCKED_EXT = new Set(['.bat', '.cmd', '.ps1', '.exe', '.dll', '.vbs', '.msi', '.command', '.sh']);
const SKIP_TOP = new Set(['data', 'backup', 'tools', 'node_modules', '.git']);
const SKIP_FILE = new Set(['version.json', 'update.json', '.gitignore']);

function walk(dir, pre = '') {
  let out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = pre ? pre + '/' + e.name : e.name;
    if (e.isDirectory()) { if (!pre && SKIP_TOP.has(e.name)) continue; out = out.concat(walk(path.join(dir, e.name), rel)); }
    else if (!SKIP_FILE.has(e.name) && !e.name.endsWith('.new') && !BLOCKED_EXT.has(path.extname(e.name).toLowerCase())) out.push(rel);
  }
  return out;
}

let prev = { build: 0 };
try { prev = JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8')); } catch (_) {}
const files = {};
for (const rel of walk(ROOT).sort()) files[rel] = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex');
const m = { build: (prev.build || 0) + 1, version: process.argv[2] || String((prev.build || 0) + 1), notes: process.argv[3] || '', files };
fs.writeFileSync(path.join(ROOT, 'version.json'), JSON.stringify(m, null, 2) + '\n');
console.log(`version.json : build ${m.build}, version ${m.version}, ${Object.keys(files).length} fichiers`);
