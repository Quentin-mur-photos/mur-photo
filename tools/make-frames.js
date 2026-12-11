// Génère les cadres photo fournis avec le logiciel (un par thème) dans ../frames
// Usage : NODE_PATH=$(npm root -g) node tools/make-frames.js
// Chaque cadre est un PNG 1000x1500 (format 10x15) avec des trous transparents pour les photos,
// plus des zones de texte personnalisables décrites dans frames/index.json.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const OUT = path.join(__dirname, '..', 'frames');
const W = 1000, H = 1500;

// ---------- utilitaires ----------
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const holes = (slots) => `M0 0H${W}V${H}H0Z` + slots.map((s) => `M${s.x} ${s.y}h${s.w}v${s.h}h${-s.w}Z`).join('');
const inRect = (x, y, r, m) => x > r.x - m && x < r.x + r.w + m && y > r.y - m && y < r.y + r.h + m;
// sème des emojis dans les zones libres (hors photos et textes)
function scatter(list, n, avoid, opt = {}) {
  const out = []; let tries = 0;
  const [smin, smax] = opt.size || [70, 120];
  while (out.length < n && tries++ < 4000) {
    const s = smin + rnd() * (smax - smin), x = 10 + rnd() * (W - 20 - s), y = 10 + rnd() * (H - 20 - s);
    const c = [x + s / 2, y + s / 2];
    if (avoid.some((r) => inRect(c[0], c[1], r, s * .55))) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.y - y) < (o.s + s) * .52)) continue;
    out.push({ x, y, s, r: (rnd() - .5) * 50, e: list[out.length % list.length] });
  }
  return out.map((o) => `<i class="em" style="left:${o.x.toFixed(0)}px;top:${o.y.toFixed(0)}px;font-size:${o.s.toFixed(0)}px;transform:rotate(${o.r.toFixed(0)}deg)">${o.e}</i>`).join('');
}
const em = (e, x, y, s, r = 0) => `<i class="em" style="left:${x}px;top:${y}px;font-size:${s}px;transform:rotate(${r}deg)">${e}</i>`;
const box = (x, y, w, h, css) => `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;${css}"></div>`;
const T = (x, y, w, h, o) => Object.assign({ x, y, w, h }, o);   // zone de texte en pixels

// ---------- mises en page ----------
const L3 = [{ x: 70, y: 210, w: 860, h: 470 }, { x: 70, y: 720, w: 420, h: 420 }, { x: 510, y: 720, w: 420, h: 420 }];
const L2 = [{ x: 70, y: 210, w: 860, h: 500 }, { x: 70, y: 750, w: 860, h: 500 }];
const L4 = [{ x: 70, y: 200, w: 420, h: 420 }, { x: 510, y: 200, w: 420, h: 420 }, { x: 70, y: 660, w: 420, h: 420 }, { x: 510, y: 660, w: 420, h: 420 }];

const SCRIPT = 'script', SERIF = 'serif', SANS = 'sans', FUN = 'fun';
const tx = (zone) => ({ edit: true, kind: 'text', font: SANS, color: '#ffffff', text: '', label: 'Texte', ...zone });

const FRAMES = [
  // ---- Noël ----
  {
    key: 'noel', name: 'Noël', slots: L3,
    bg: 'background: radial-gradient(circle at 50% 0%, #26995c, #0d4a2e 55%, #08331f);',
    html: () => box(0, 0, W, H, 'box-shadow: inset 0 0 0 30px #b3121f, inset 0 0 0 40px #f4c542, inset 0 0 0 46px #b3121f;') +
      box(0, 0, W, H, 'background-image: radial-gradient(circle, rgba(255,255,255,.85) 0 3px, transparent 4px), radial-gradient(circle, rgba(255,255,255,.6) 0 2px, transparent 3px); background-size: 97px 113px, 61px 79px; background-position: 10px 20px, 40px 60px;') +
      [...Array(15)].map((_, i) => { const x = 70 + i * 60, y = 62 + Math.sin(i * .9) * 14, c = ['#ff4b4b', '#ffd23d', '#4fc3ff', '#c77dff', '#7dff9b'][i % 5];
        return box(x, y, 34, 44, `border-radius:50% 50% 55% 55%;background:radial-gradient(circle at 35% 30%, #fff 0 8%, ${c} 12%, rgba(0,0,0,.45) 140%);box-shadow:0 0 22px ${c};`); }).join('') +
      box(40, 70, 920, 6, 'background:#143d27;border-radius:3px;opacity:.8;') +
      scatter(['🎄', '🎅🏻', '🤶🏻', '❄️', '⛄', '🦌', '🎁', '🔔', '⭐', '🍬', '🧦', '❄️'], 26, [...L3, { x: 0, y: 1160, w: 1000, h: 200 }, { x: 0, y: 0, w: 1000, h: 130 }], { size: [60, 110] }) +
      em('🎄', 30, 1320, 150) + em('🎁', 185, 1365, 100) + em('⛄', 730, 1350, 115) + em('🎅🏻', 850, 1325, 130),
    texts: [tx(T(150, 1170, 700, 150, { text: 'Joyeux Noël', font: SCRIPT, label: 'Texte', color: '#ffffff', stroke: '#8e0f18' })),
      tx(T(300, 1318, 420, 70, { text: '', kind: 'name', label: 'Prénom', font: SCRIPT, color: '#ffe27a', stroke: '#5a0a10' }))],
  },
  // ---- Dolce Vita ----
  {
    key: 'dolce', name: 'Dolce Vita', slots: L3,
    bg: 'background: linear-gradient(#fff6d2, #fffbea 55%, #ffeeb0);',
    html: () => {
      const tiles = 'background: radial-gradient(circle, #f2c200 0 11%, transparent 12%), conic-gradient(from 45deg, #1e5aa8 0 25%, #fff 0 50%, #1e5aa8 0 75%, #fff 0); background-size: 62px 62px;';
      return box(0, 0, W, 110, tiles) + box(0, H - 110, W, 110, tiles) + box(0, 110, W, 8, 'background:#f2c200') + box(0, H - 118, W, 8, 'background:#f2c200') +
        box(130, 1180, 740, 130, 'background:linear-gradient(#ffe36a,#f7c71a);border:6px solid #d9a400;border-radius:14px;box-shadow:0 10px 24px rgba(0,0,0,.25);') +
        box(70, 1325, 860, 2, '') +
        scatter(['🍋', '🌿', '🌸', '🍋', '🌺', '🍃'], 22, [...L3, { x: 100, y: 120, w: 800, h: 90 }, { x: 120, y: 1170, w: 760, h: 150 }, { x: 0, y: 0, w: 1000, h: 120 }, { x: 0, y: 1390, w: 1000, h: 110 }], { size: [60, 105] }) +
        em('🛵', 700, 1318, 120) + em('⛵', 80, 1322, 105) + em('🍋', 460, 1330, 100);
    },
    texts: [tx(T(100, 124, 800, 84, { text: 'La Dolce Vita', font: SCRIPT, color: '#1b4fa0', stroke: '#ffffff', label: 'Titre' })),
      tx(T(150, 1186, 700, 78, { text: '', kind: 'name', font: SCRIPT, color: '#1b4fa0', label: 'Prénom' })),
      tx(T(200, 1262, 600, 44, { text: '', kind: 'date', font: SANS, color: '#0f3f86', label: 'Date' }))],
  },
  // ---- Dolce Vita Riviera ----
  {
    key: 'riviera', name: 'Dolce Vita Riviera', slots: L2,
    bg: 'background: linear-gradient(#a9dcf7 0%, #d9f0fb 35%, #fff3cc 62%, #4aa3dd 63%, #1e6fb5 100%);',
    html: () => {
      const tiles = 'background: radial-gradient(circle, #f2c200 0 11%, transparent 12%), conic-gradient(from 45deg, #1e5aa8 0 25%, #fff 0 50%, #1e5aa8 0 75%, #fff 0); background-size: 62px 62px;';
      return box(0, 0, W, 96, tiles) + box(0, H - 96, W, 96, tiles) +
        box(0, 1262, W, 140, 'background: repeating-radial-gradient(ellipse at 50% 100%, rgba(255,255,255,.28) 0 10px, transparent 11px 34px);') +
        box(130, 1290, 740, 100, 'background:linear-gradient(#ffe36a,#f7c71a);border:6px solid #d9a400;border-radius:14px;box-shadow:0 8px 20px rgba(0,0,0,.3);') +
        em('🌺', 8, 96, 150, -10) + em('🌺', 850, 100, 130, 12) + em('🍋', 18, 640, 110, -20) + em('🍋', 872, 700, 120, 18) + em('🌿', 6, 380, 120, 15) + em('🌿', 880, 440, 120, -12) +
        em('⛵', 780, 1215, 110) + em('🛵', 56, 1230, 120) + em('🏘️', 430, 1230, 90) + em('🌸', 860, 1260, 90, 15) + em('🍋', 40, 1340, 70);
    },
    texts: [tx(T(110, 102, 780, 96, { text: 'Dolce Vita', font: SCRIPT, color: '#1b4fa0', stroke: '#ffffff', label: 'Titre' })),
      tx(T(170, 1292, 660, 60, { text: '', kind: 'name', font: SCRIPT, color: '#0f3f86', label: 'Prénom ou texte' })),
      tx(T(300, 1350, 400, 36, { text: '', kind: 'date', font: SANS, color: '#0f3f86', label: 'Date' }))],
  },
  // ---- Diaporama (classique doré) ----
  {
    key: 'slideshow', name: 'Classique doré', slots: [{ x: 90, y: 150, w: 820, h: 1000 }],
    bg: 'background: linear-gradient(160deg, #fbf4e4, #efe0bd);',
    html: () => box(30, 30, 940, 1440, 'border:6px solid #b8923a;border-radius:8px;') + box(52, 52, 896, 1396, 'border:2px solid #d9bd72;border-radius:4px;') +
      em('❖', 450, 62, 60).replace('class="em"', 'class="em" style="color:#b8923a"') + box(250, 1196, 500, 3, 'background:linear-gradient(90deg,transparent,#b8923a,transparent)') + box(250, 1400, 500, 3, 'background:linear-gradient(90deg,transparent,#b8923a,transparent)'),
    texts: [tx(T(120, 1215, 760, 110, { text: '', kind: 'text', font: SERIF, color: '#5a4313', label: 'Légende' })),
      tx(T(250, 1325, 500, 64, { text: '', kind: 'date', font: SERIF, color: '#7a5f1d', label: 'Date' }))],
  },
  // ---- Polaroïds ----
  {
    key: 'polaroid', name: 'Polaroïds', slots: [{ x: 120, y: 140, w: 760, h: 500 }, { x: 120, y: 840, w: 760, h: 500 }],
    bg: 'background: repeating-linear-gradient(45deg, #f2d7c6 0 22px, #f7e3d6 22px 44px);',
    html: () => box(70, 90, 860, 700, 'background:#fffef8;box-shadow:0 14px 34px rgba(0,0,0,.35);') + box(70, 790, 860, 700, 'background:#fffef8;box-shadow:0 14px 34px rgba(0,0,0,.35);') +
      box(450, 60, 100, 44, 'background:rgba(255,220,120,.85);transform:rotate(-4deg);') + box(450, 770, 100, 44, 'background:rgba(255,220,120,.85);transform:rotate(3deg);') +
      em('📌', 60, 20, 70, -20) + em('💗', 14, 760, 70, -12) + em('✨', 860, 690, 70, 12) + em('📸', 880, 12, 80, 14),
    texts: [tx(T(140, 665, 720, 100, { text: '', font: FUN, color: '#3b2f4a', label: 'Légende 1' })),
      tx(T(140, 1365, 720, 100, { text: '', font: FUN, color: '#3b2f4a', label: 'Légende 2' }))],
  },
  // ---- Mosaïque ----
  {
    key: 'mosaic', name: 'Mosaïque', slots: L4,
    bg: 'background: linear-gradient(135deg, #2b1055, #7597de 130%);',
    html: () => ['#ff5e7e', '#ffd23d', '#5ee3a1', '#4fc3ff'].map((c, i) => { const s = L4[i]; return box(s.x - 14, s.y - 14, s.w + 28, s.h + 28, `background:${c};border-radius:6px;`); }).join('') +
      box(0, 1130, W, 370, 'background:linear-gradient(transparent,rgba(0,0,0,.35));') +
      scatter(['🟥', '🟨', '🟩', '🟦', '✨', '💠'], 14, [...L4, { x: 0, y: 1120, w: 1000, h: 260 }], { size: [44, 70] }) + em('📷', 60, 1370, 90) + em('🖼️', 850, 1370, 90),
    texts: [tx(T(100, 1150, 800, 130, { text: 'Souvenirs', font: FUN, color: '#ffffff', label: 'Titre', stroke: '#2b1055' })),
      tx(T(250, 1280, 500, 70, { text: '', kind: 'name', font: FUN, color: '#ffe27a', label: 'Prénom', stroke: '#2b1055' }))],
  },
  // ---- Fête ----
  {
    key: 'party', name: 'Fête', slots: L2,
    bg: 'background: linear-gradient(160deg, #ff5fa2, #8e44ff 60%, #3a7bff);',
    html: () => box(0, 0, W, H, 'background-image: radial-gradient(circle, #ffd23d 0 5px, transparent 6px), radial-gradient(circle, #5ee3a1 0 4px, transparent 5px), radial-gradient(circle, #fff 0 3px, transparent 4px); background-size: 88px 93px, 71px 67px, 53px 59px; background-position: 4px 9px, 30px 40px, 11px 70px;') +
      scatter(['🎈', '🎉', '🥳', '🎊', '🎂', '🎁', '🪅'.replace('🪅', '🎀'), '🍾', '🎇', '⭐'], 22, [...L2, { x: 0, y: 1250, w: 1000, h: 250 }, { x: 0, y: 0, w: 1000, h: 140 }], { size: [60, 115] }) +
      em('🎂', 60, 1360, 120) + em('🥂', 820, 1360, 110) + em('🎈', 20, 20, 130, -10) + em('🎈', 840, 20, 130, 10),
    texts: [tx(T(120, 40, 760, 140, { text: 'Joyeux anniversaire', font: SCRIPT, color: '#ffffff', stroke: '#6b1fb3', label: 'Titre' })),
      tx(T(200, 1275, 600, 110, { text: '', kind: 'name', font: SCRIPT, color: '#ffe27a', stroke: '#6b1fb3', label: 'Prénom' })),
      tx(T(300, 1390, 400, 56, { text: '', kind: 'date', font: SANS, color: '#ffffff', stroke: '#6b1fb3', label: 'Date' }))],
  },
  // ---- Rebond ----
  {
    key: 'bounce', name: 'Rebond', slots: L2,
    bg: 'background: linear-gradient(#ffe259, #ffa751);',
    html: () => ['#ff3d71', '#3d8bff', '#26d07c', '#8b3dff', '#ffffff'].map((c, i) => { const s = [120, 90, 160, 70, 110][i]; return [[40, 1290], [880, 1260], [740, 1330], [260, 1410], [470, 1500]].map(([x, y], j) => (j === i ? box(x, y, s, s, `border-radius:50%;background:radial-gradient(circle at 32% 30%, #fff 0 8%, ${c} 14%, rgba(0,0,0,.35) 150%);box-shadow:0 10px 18px rgba(0,0,0,.25);`) : '')).join(''); }).join('') +
      [[20, 20, 150, '#ff3d71'], [800, 10, 170, '#3d8bff'], [880, 600, 90, '#26d07c'], [14, 700, 100, '#8b3dff'], [430, 20, 80, '#ff3d71']].map(([x, y, s, c]) => box(x, y, s, s, `border-radius:50%;background:radial-gradient(circle at 32% 30%, #fff 0 8%, ${c} 14%, rgba(0,0,0,.35) 150%);box-shadow:0 10px 18px rgba(0,0,0,.25);`)).join('') +
      em('⚽', 150, 20, 100, 20) + em('🏀', 650, 30, 100, -20) + em('⭐', 20, 1180, 70) + em('⭐', 900, 1160, 70),
    texts: [tx(T(130, 1260, 740, 130, { text: 'Ça rebondit !', font: FUN, color: '#ffffff', stroke: '#c2410c', label: 'Titre' })),
      tx(T(250, 1385, 500, 70, { text: '', kind: 'name', font: FUN, color: '#7c2d12', label: 'Prénom' }))],
  },
  // ---- Pluie de photos ----
  {
    key: 'rain', name: 'Pluie de photos', slots: L3,
    bg: 'background: linear-gradient(#5b86c9, #9cc3ee 60%, #cfe6fb);',
    html: () => box(0, 0, W, H, 'background-image: linear-gradient(100deg, transparent 47%, rgba(255,255,255,.55) 48% 52%, transparent 53%); background-size: 46px 78px;') +
      em('☁️', 20, 10, 170) + em('☁️', 300, 30, 150) + em('☁️', 640, 0, 190) + em('☁️', 820, 70, 130) +
      scatter(['💧', '☔', '🌈', '💦', '🐸'], 16, [...L3, { x: 0, y: 1160, w: 1000, h: 220 }, { x: 0, y: 0, w: 1000, h: 210 }], { size: [50, 90] }) + em('☔', 40, 1330, 140) + em('🌈', 780, 1320, 150) + em('🐸', 440, 1360, 100),
    texts: [tx(T(150, 1180, 700, 130, { text: 'Pluie de souvenirs', font: SCRIPT, color: '#ffffff', stroke: '#27518f', label: 'Titre' })),
      tx(T(300, 1305, 400, 64, { text: '', kind: 'name', font: SCRIPT, color: '#16396b', label: 'Prénom' }))],
  },
  // ---- Pellicule ----
  {
    key: 'film', name: 'Pellicule', slots: [{ x: 150, y: 100, w: 700, h: 400 }, { x: 150, y: 560, w: 700, h: 400 }, { x: 150, y: 1020, w: 700, h: 400 }],
    bg: 'background: #14110f;',
    html: () => [60, 900].map((x) => [...Array(17)].map((_, i) => box(x, 40 + i * 86, 40, 56, 'background:#f4efe4;border-radius:8px;')).join('')).join('') +
      box(120, 0, 3, H, 'background:#3a332c') + box(877, 0, 3, H, 'background:#3a332c') +
      [0, 1, 2].map((i) => em('', 0, 0, 0)).join('') + box(150, 500, 700, 2, 'background:#3a332c'),
    texts: [tx(T(150, 1432, 700, 56, { text: '', kind: 'date', font: FUN, color: '#ffb347', label: 'Date ou titre' }))],
  },
  // ---- Voyage spatial ----
  {
    key: 'space', name: 'Voyage spatial', slots: L2,
    bg: 'background: radial-gradient(circle at 70% 20%, #3b2a7a, #0b1033 55%, #02030f);',
    html: () => box(0, 0, W, H, 'background-image: radial-gradient(circle, #fff 0 2px, transparent 3px), radial-gradient(circle, rgba(255,255,255,.7) 0 1.5px, transparent 2.5px); background-size: 93px 71px, 47px 59px; background-position: 12px 19px, 33px 7px;') +
      em('🪐', 790, 40, 150, 18) + em('🌙', 30, 40, 120, -10) + em('🚀', 780, 1250, 160, 15) + em('👽', 40, 1260, 120, -8) + em('🌍', 400, 1300, 110) + em('☄️', 860, 700, 100, 20) +
      scatter(['✨', '⭐', '🌟', '✨'], 16, [...L2, { x: 0, y: 1230, w: 1000, h: 270 }, { x: 0, y: 0, w: 1000, h: 200 }], { size: [34, 60] }),
    texts: [tx(T(190, 40, 620, 140, { text: 'Voyage spatial', font: FUN, color: '#ffffff', stroke: '#3b2a7a', label: 'Titre' })),
      tx(T(220, 1290, 560, 90, { text: '', kind: 'name', font: FUN, color: '#8fe3ff', label: 'Prénom' })),
      tx(T(300, 1390, 400, 54, { text: '', kind: 'date', font: SANS, color: '#c9b8ff', label: 'Date' }))],
  },
  // ---- BD pop-art ----
  {
    key: 'comic', name: 'BD pop-art', slots: L3,
    bg: 'background: #ffd93d;',
    html: () => box(0, 0, W, H, 'background-image: radial-gradient(circle, #ff3d71 0 6px, transparent 7px); background-size: 28px 28px;opacity:.55;') +
      L3.map((s) => box(s.x - 12, s.y - 12, s.w + 24, s.h + 24, 'background:#111;')).join('') +
      box(40, 24, 520, 150, 'background:#fff;border:8px solid #111;border-radius:50%/60%;box-shadow:10px 10px 0 #111;') +
      box(60, 1175, 880, 200, 'background:#fff;border:8px solid #111;box-shadow:10px 10px 0 #111;') +
      `<div style="position:absolute;left:600px;top:18px;font:900 120px Impact,Arial Black,sans-serif;color:#2ea8ff;-webkit-text-stroke:6px #111;transform:rotate(8deg);letter-spacing:4px">POW!</div>` +
      `<div style="position:absolute;left:640px;top:1395px;font:900 80px Impact,Arial Black,sans-serif;color:#ff3d71;-webkit-text-stroke:5px #111;transform:rotate(-6deg)">BAM!</div>`,
    texts: [tx(T(70, 50, 500, 100, { text: 'Hé, regardez !', font: FUN, color: '#111111', label: 'Bulle' })),
      tx(T(90, 1195, 820, 160, { text: '', font: FUN, color: '#111111', label: 'Légende' }))],
  },
  // ---- Pot-pourri ----
  {
    key: 'potpourri', name: 'Pot-pourri', slots: L4,
    bg: 'background: linear-gradient(135deg, #ffd1dc, #ffe9a8 50%, #bfeaff);',
    html: () => L4.map((s, i) => box(s.x - 16, s.y - 16, s.w + 32, s.h + 32, `background:${['#ff7aa2', '#ffc93d', '#7fd6a2', '#6ab7ff'][i]};border-radius:22px;`)).join('') +
      scatter(['❤️', '💛', '💚', '💙', '💜', '🧡', '⭐', '🌸'], 30, [...L4, { x: 0, y: 1120, w: 1000, h: 250 }], { size: [44, 80] }) + em('💖', 60, 1340, 110) + em('💖', 830, 1340, 110),
    texts: [tx(T(120, 1140, 760, 130, { text: 'Pot-pourri de souvenirs', font: SCRIPT, color: '#ffffff', stroke: '#c2185b', label: 'Titre' })),
      tx(T(250, 1275, 500, 70, { text: '', kind: 'name', font: SCRIPT, color: '#8a1f4d', label: 'Prénom' }))],
  },
];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: W, height: H } });
  const index = [];
  for (const f of FRAMES) {
    seed = 7 + f.key.length * 13;
    const html = `<!doctype html><meta charset="utf-8"><style>
      html,body{margin:0;background:transparent}
      #f{position:relative;width:${W}px;height:${H}px;overflow:hidden;${f.bg}}
      #f>*{box-sizing:border-box}
      .em{position:absolute;font-style:normal;line-height:1;font-family:"Noto Color Emoji","Apple Color Emoji","Segoe UI Emoji",sans-serif;filter:drop-shadow(0 4px 5px rgba(0,0,0,.3))}
    </style><div id="f">${f.html()}</div>`;
    await pg.setContent(html); await pg.waitForTimeout(150);
    await pg.evaluate((d) => { document.getElementById('f').style.clipPath = `path(evenodd, "${d}")`; }, holes(f.slots));
    const file = `${f.key}.png`;
    await pg.screenshot({ path: path.join(OUT, file), omitBackground: true, clip: { x: 0, y: 0, width: W, height: H } });
    index.push({
      key: f.key, name: f.name, file, w: W, h: H, overlay: true,
      slots: f.slots.map((s) => ({ x: +(s.x / W).toFixed(4), y: +(s.y / H).toFixed(4), w: +(s.w / W).toFixed(4), h: +(s.h / H).toFixed(4) })),
      texts: f.texts.map((t) => ({ x: +(t.x / W).toFixed(4), y: +(t.y / H).toFixed(4), w: +(t.w / W).toFixed(4), h: +(t.h / H).toFixed(4), text: t.text, label: t.label, kind: t.kind, font: t.font, color: t.color, stroke: t.stroke || '', edit: t.edit })),
    });
    console.log('ok', f.key, (fs.statSync(path.join(OUT, file)).size / 1024).toFixed(0) + ' Ko');
  }
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 1));
  await br.close();
  // réduit chaque PNG à 256 couleurs (transparence conservée) : environ 14 fois plus léger
  try {
    require('child_process').execFileSync('python3', ['-I', '-c', `
import glob
from PIL import Image
for f in glob.glob(${JSON.stringify(OUT)} + '/*.png'):
    Image.open(f).convert('RGBA').quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.FLOYDSTEINBERG).save(f, optimize=True)
`]);
  } catch (e) { console.log('quantification ignorée :', e.message); }
})();
