// Test de fumee : lance le serveur sur un dossier temporaire et verifie les principales fonctions.
// Usage : node tests/smoke.js
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 3400 + Math.floor(Math.random() * 400);
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'mur-test-'));
const BACKUP = fs.mkdtempSync(path.join(os.tmpdir(), 'mur-bak-'));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const FAKEJPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]);
let ok = 0, ko = 0;
const check = (name, cond, extra) => { if (cond) { ok++; console.log('  OK  ', name); } else { ko++; console.log('  ECHEC', name, extra === undefined ? '' : JSON.stringify(extra)); } };

function req(method, p, { body, headers = {}, raw } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : (Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body)));
    const r = http.request({ host: '127.0.0.1', port: PORT, path: p, method, headers: { ...(data ? { 'content-length': data.length } : {}), ...headers } }, (res) => {
      const chunks = []; res.on('data', (c) => chunks.push(c));
      res.on('end', () => { const b = Buffer.concat(chunks); let j = null; if (!raw) { try { j = JSON.parse(b.toString()); } catch (e) {} } resolve({ status: res.statusCode, json: j, buf: b, headers: res.headers }); });
    });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
}
const admin = (m, p, body, h = {}) => req(m, p, { body, headers: h });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, MURPHOTO_PRINT_DRY: '1', MURPHOTO_STATS_LOCAL: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; srv.stdout.on('data', (d) => log += d); srv.stderr.on('data', (d) => log += d);
  for (let i = 0; i < 40; i++) { try { await req('GET', '/api/info'); break; } catch (e) { await sleep(250); } }
  try {
    console.log('Reglages de base');
    let r = await admin('POST', '/api/admin/settings', { allowReactions: true, allowMessages: true, moderation: true, backupDir: BACKUP });
    check('reglages enregistres', r.status === 200, r.json);
    check('sauvegarde configuree', r.json && r.json.backup, r.json);
    await admin('POST', '/api/admin/settings', { qrPos: 'bl' });
    r = await req('GET', '/api/photos');
    check('position du QR enregistree (bl)', r.json && r.json.settings && r.json.settings.qrPos === 'bl', r.json && r.json.settings && r.json.settings.qrPos);
    await admin('POST', '/api/admin/settings', { qrPos: 'nimporte' });
    r = await req('GET', '/api/photos');
    check('position du QR invalide ignoree', r.json && r.json.settings && r.json.settings.qrPos === 'bl', r.json && r.json.settings && r.json.settings.qrPos);
    await admin('POST', '/api/admin/settings', { qrPos: 'br' });

    console.log('Envoi + miniature');
    r = await req('POST', '/api/upload', { body: Buffer.concat([FAKEJPG, PNG]), headers: { 'x-thumb': String(FAKEJPG.length), 'x-guest': 'invite0001' } });
    check('upload accepte', r.status === 200 && r.json.ok, r.json);
    r = await admin('GET', '/api/admin/photos');
    let ph = r.json.photos[0];
    check('photo en attente avec miniature', ph && ph.status === 'pending' && ph.thumb, ph);
    check('miniature servie', (await req('GET', '/photos/' + ph.thumb, { raw: true })).status === 200);
    r = await req('POST', '/api/upload', { body: Buffer.from('pas une image') });
    check('fichier invalide refuse (415)', r.status === 415, r.status);

    console.log('Moderation, reactions');
    r = await admin('POST', '/api/admin/photos/' + ph.id + '/approve');
    check('validation', r.status === 200, r.status);
    r = await req('POST', '/api/react', { body: { id: ph.id, emoji: '❤️' } });
    check('reaction acceptee', r.status === 200 && r.json.reacts['❤️'] === 1, r.json);
    r = await req('POST', '/api/react', { body: { id: ph.id, emoji: '💩' } });
    check('emoji interdit refuse', r.status === 404, r.status);

    console.log('Messages');
    r = await req('POST', '/api/message', { body: { name: 'Léa', text: 'Joyeux anniversaire !' } });
    check('message envoye (en attente)', r.status === 200 && r.json.status === 'pending', r.json);
    check('message non visible avant validation', (await req('GET', '/api/messages')).json.messages.length === 0);
    r = await admin('GET', '/api/admin/photos');
    const m = r.json.messages[0];
    check('message dans l\'admin', !!m, r.json.messages);
    await admin('POST', '/api/admin/messages/' + m.id + '/approve');
    r = await req('GET', '/api/messages');
    check('message visible apres validation', r.json.messages.length === 1 && /Joyeux/.test(r.json.messages[0].text), r.json);

    console.log('Limite par invite');
    await admin('POST', '/api/admin/settings', { maxPerGuest: 2 });
    let codes = [];
    for (let i = 0; i < 3; i++) codes.push((await req('POST', '/api/upload', { body: PNG, headers: { 'x-guest': 'invite0001' } })).status);
    check('2 photos max par invite (le 1er envoi compte deja)', codes.filter((c) => c === 200).length === 1 && codes.includes(429) || codes.includes(403), codes);
    r = await req('POST', '/api/upload', { body: PNG, headers: { 'x-guest': 'autreinvite2' } });
    check('un autre invite peut envoyer', r.status === 200, r.status);
    await admin('POST', '/api/admin/settings', { maxPerGuest: 0 });

    console.log('Code evenement');
    await admin('POST', '/api/admin/settings', { eventCode: 'FETE2026' });
    r = await req('POST', '/api/upload', { body: PNG });
    check('sans code : refuse (403)', r.status === 403, r.status);
    r = await req('POST', '/api/upload', { body: PNG, headers: { 'x-code': 'fete2026', 'x-guest': 'invite0003' } });
    check('avec code (casse ignoree) : accepte', r.status === 200, r.status);
    check('QR invites contient le code', /c=FETE2026/.test((await req('GET', '/api/info')).json.guestUrl), (await req('GET', '/api/info')).json);

    console.log('Album');
    r = await req('GET', '/api/album?c=FETE2026');
    check('album ferme par defaut (403)', r.status === 403, r.status);
    await admin('POST', '/api/admin/settings', { galleryOpen: true });
    r = await req('GET', '/api/album');
    check('album ouvert mais code requis (403)', r.status === 403, r.status);
    r = await req('GET', '/api/album?c=FETE2026');
    check('album avec code', r.status === 200 && Array.isArray(r.json.photos || r.json) , r.json);
    r = await req('GET', '/api/album.zip?c=FETE2026', { raw: true });
    check('album ZIP', r.status === 200 && r.buf.slice(0, 2).toString() === 'PK', r.status);

    console.log('Compteurs et galerie en ligne');
    r = await admin('GET', '/api/admin/photos');
    const appr = (r.json.photos || []).find((x) => x.status === 'approved');
    check('une photo validee existe pour les tests', !!appr, (r.json.photos || []).map((x) => x.status));
    const s0 = r.json.stats;
    check('stats presentes (vue album comptee)', s0 && s0.views >= 1 && s0.zip >= 1, s0);
    await req('POST', '/api/stat', { body: Buffer.from(JSON.stringify({ t: 'dl', id: appr.id })), headers: { 'user-agent': 'TelA' } });
    await req('POST', '/api/stat', { body: Buffer.from(JSON.stringify({ t: 'dl', id: appr.id })), headers: { 'user-agent': 'TelB' } });
    await req('POST', '/api/stat', { body: Buffer.from(JSON.stringify({ t: 'dl', id: 'inconnu' })), headers: { 'user-agent': 'TelA' } });
    await req('POST', '/api/stat', { body: Buffer.from(JSON.stringify({ t: 'zip' })), headers: { 'user-agent': 'TelC' } });
    r = await admin('GET', '/api/admin/photos');
    const s1 = r.json.stats;
    check('2 telechargements de photo comptes (id inconnu ignore)', s1.photos === s0.photos + 2, [s0.photos, s1.photos]);
    check('ZIP compte', s1.zip === s0.zip + 1, [s0.zip, s1.zip]);
    check('personnes distinctes comptees', s1.downloaders >= 3 && s1.visitors >= 3, s1);
    check('top des photos', s1.top.length >= 1 && s1.top[0].n === 2, s1.top);
    r = await admin('POST', '/api/admin/gallery/export', { title: 'Soiree test', intro: 'Merci <b>a tous</b>', style: 'dolce' });
    check('galerie generee', r.status === 200 && r.json.ok && r.json.count >= 1, r.json);
    r = await req('GET', '/galerie/', { raw: true });
    const html = r.buf.toString();
    check('page de galerie servie (apercu local)', r.status === 200 && html.includes('"title":"Soiree test"') && html.includes('"style":"dolce"'), r.status);
    check('donnees echappees (pas de balise injectee)', !html.includes('<b>a tous</b>') && html.includes('\\u003cb>'), 'echappement');
    const gi = JSON.parse(html.match(/window\.GALERIE = (\{.*\});<\/script>/)[1]);
    check('galerie : elements et fichiers', gi.items.length === r.json?.count || gi.items.length >= 1, gi.items.length);
    r = await req('GET', '/galerie/' + gi.items[0].f, { raw: true });
    check('photo de la galerie servie', r.status === 200 && r.buf.length > 0, r.status);
    r = await req('GET', '/galerie/' + gi.items[0].t, { raw: true });
    check('miniature de la galerie servie', r.status === 200, r.status);
    r = await req('GET', '/galerie/%2e%2e%2fstate.json', { raw: true });
    check('sortie du dossier galerie refusee', r.status === 404, r.status);
    const remoteG = { 'x-forwarded-for': '203.0.113.9' };
    r = await req('GET', '/galerie/', { raw: true, headers: remoteG });
    check('galerie a distance sans code refusee', r.status === 403, r.status);
    r = await req('GET', '/galerie/?c=FETE2026', { raw: true, headers: remoteG });
    check('galerie a distance avec code', r.status === 200 && r.buf.toString().includes('Soiree test'), r.status);
    r = await admin('POST', '/api/admin/stats/reset', {});
    r = await admin('GET', '/api/admin/photos');
    check('remise a zero des compteurs', r.json.stats.photos === 0 && r.json.stats.visitors === 0 && r.json.stats.zip === 0, r.json.stats);
    await admin('POST', '/api/admin/settings', { galleryUrl: 'javascript:alert(1)' });
    r = await req('GET', '/api/config');
    check('adresse de galerie invalide ignoree', r.json.galleryUrl === '', r.json.galleryUrl);
    await admin('POST', '/api/admin/settings', { galleryUrl: 'https://ma-galerie.netlify.app' });
    r = await req('GET', '/api/config');
    check('adresse de galerie valide gardee', r.json.galleryUrl === 'https://ma-galerie.netlify.app', r.json.galleryUrl);
    await admin('POST', '/api/admin/settings', { eventCode: '' });

    console.log('Impression (mode essai, sans imprimante)');
    r = await req('POST', '/api/print', { body: { id: ph.id }, headers: { 'x-guest': 'imprimeur01' } });
    check('impression fermee par defaut (403)', r.status === 403, r.status);
    await admin('POST', '/api/admin/settings', { printEnabled: true, printMax: 2, printAuto: false, printBanner: 'Fete' });
    check('config annonce l\'impression', (await req('GET', '/api/config')).json.allowPrint === true);
    r = await req('POST', '/api/print', { body: { id: ph.id }, headers: { 'x-guest': 'imprimeur01' } });
    check('demande creee en attente', r.status === 200 && r.json.status === 'pending' && r.json.left === 1, r.json);
    r = await req('POST', '/api/print', { body: { id: ph.id }, headers: { 'x-guest': 'imprimeur01' } });
    check('meme photo deja en cours (409)', r.status === 409, r.status);
    r = await admin('GET', '/api/admin/photos');
    const job = r.json.prints.find((j) => j.status === 'pending');
    check('demande visible dans l\'admin', !!job, r.json.prints);
    await admin('POST', '/api/admin/prints/' + job.id + '/approve');
    await sleep(2600);
    r = await admin('GET', '/api/admin/photos');
    check('impression terminee apres validation', r.json.prints.find((j) => j.id === job.id).status === 'done', r.json.prints);
    r = await req('GET', '/api/print-status', { headers: { 'x-guest': 'imprimeur01' } });
    check('statut cote invite', r.json.used === 1 && r.json.max === 2, r.json);
    await admin('POST', '/api/admin/settings', { printAuto: true });
    r = await req('POST', '/api/print', { body: { id: ph.id }, headers: { 'x-guest': 'imprimeur01' } });
    check('mode automatique : en file direct', r.status === 200 && ['approved', 'printing'].includes(r.json.status) && r.json.left === 0, r.json);
    await sleep(2600);
    r = await req('POST', '/api/print', { body: { id: ph.id }, headers: { 'x-guest': 'imprimeur01' } });
    check('limite de tirages atteinte (429)', r.status === 429, r.status);
    r = await admin('POST', '/api/admin/print-test');
    check('impression de test', r.status === 200, r.json);
    r = await admin('GET', '/api/admin/printers');
    check('liste des imprimantes (essai)', r.status === 200 && r.json.printers.length > 0 && r.json.papers.length > 0, r.json);
    await sleep(2600);
    r = await admin('GET', '/api/admin/photos');
    check('aucune impression bloquee', r.json.prints.every((j) => ['done', 'pending', 'rejected'].includes(j.status)), r.json.prints.map((j) => j.status));
    await admin('POST', '/api/admin/settings', { printEnabled: false });

    console.log('Pages');
    for (const pg of ['/wall', '/admin', '/', '/qr', '/album']) check('page ' + pg, (await req('GET', pg, { raw: true })).status === 200);

    console.log('Sauvegarde');
    await sleep(500);
    const bf = fs.existsSync(BACKUP) ? fs.readdirSync(BACKUP, { recursive: true }).map(String) : [];
    check('photos copiees dans le dossier de sauvegarde', bf.some((f) => /\.(png|jpg)$/.test(f)), bf);
    const bp = bf.filter((f) => /photos[\\/]/.test(f)).map((f) => path.basename(f)).sort();
    check('sauvegarde : numerotee dans l\'ordre d\'envoi, sans miniatures', bp.length > 0 && bp.every((f) => /^\d+\.(png|jpg|webp)$/.test(f)) && bp.includes('1.png') && bp.includes('2.png'), bp);
    check('etat sauvegarde', bf.some((f) => /state\.json$/.test(f)), bf);

    console.log('Cadres fournis et zones de texte');
    r = await admin('GET', '/api/admin/frames');
    check('cadres fournis : 13 listes, aucun installe', r.json.frames.length === 13 && r.json.frames.every((f) => !f.installed), r.json.frames.length);
    r = await admin('POST', '/api/admin/frames/install', {});
    check('cadres fournis : 13 installes', r.json.added === 13, r.json);
    r = await admin('POST', '/api/admin/frames/install', {});
    check('cadres fournis : pas de doublon a la 2e installation', r.json.added === 0, r.json);
    r = await req('GET', '/api/templates');
    const dv = r.json.templates.find((t) => t.name === 'Dolce Vita');
    check('cadre Dolce Vita : 3 photos et 3 textes', dv && dv.slots.length === 3 && dv.texts.length === 3 && dv.texts.some((t) => t.kind === 'name') && dv.texts.some((t) => t.kind === 'date'), dv && [dv.slots.length, dv.texts.length]);
    r = await req('GET', '/templates/' + dv.url.split('/').pop(), { raw: true });
    check('cadre Dolce Vita : image servie (PNG)', r.status === 200 && r.buf.slice(1, 4).toString() === 'PNG', r.status);
    r = await admin('POST', '/api/admin/templates/' + dv.id, { texts: [{ x: 0.1, y: 0.1, w: 0.5, h: 0.1, text: 'Hello <b>', label: 'Test', kind: 'bidon', font: 'zzz', color: 'rouge', edit: false }, { x: 2, y: 2, w: 0, h: 0 }] });
    check('zones de texte : valeurs nettoyees', r.json.template.texts.length === 1 && r.json.template.texts[0].kind === 'text' && r.json.template.texts[0].font === 'sans' && r.json.template.texts[0].color === '#ffffff' && r.json.template.texts[0].edit === false && !/[<>]/.test(r.json.template.texts[0].text), JSON.stringify(r.json.template && r.json.template.texts));

    console.log('Fond personnalise (theme Riviera)');
    r = await admin('POST', '/api/admin/bg', Buffer.from('pas une image'));
    check('fond : fichier non image refuse', r.status === 415, r.status);
    r = await admin('POST', '/api/admin/bg', PNG);
    check('fond : image acceptee', r.status === 200 && r.json && /^bg-.*\.png$/.test(r.json.file), r.json);
    const bgf = r.json && r.json.file;
    r = await req('GET', '/api/photos');
    check('fond : annonce au mur', r.json && r.json.settings && r.json.settings.bgFile === bgf, r.json && r.json.settings && r.json.settings.bgFile);
    r = await req('GET', '/bg/' + bgf, { raw: true });
    check('fond : servi', r.status === 200 && r.buf.length === PNG.length, r.status);
    await admin('POST', '/api/admin/settings', { theme: 'riviera' });
    r = await req('GET', '/api/photos');
    check('theme riviera accepte', r.json.settings.theme === 'riviera', r.json.settings.theme);
    r = await admin('POST', '/api/admin/bg/delete', {});
    check('fond : retire', r.status === 200, r.status);
    r = await req('GET', '/bg/' + bgf, { raw: true });
    check('fond : plus servi apres retrait', r.status === 404, r.status);
    await admin('POST', '/api/admin/settings', { theme: 'dolce' });

    console.log('Remise a zero');
    await admin('POST', '/api/admin/settings', { title: 'Soiree test', subtitle: 'Sous-titre' });
    let before = await admin('GET', '/api/admin/photos');
    const nb = before.json.photos.length;
    r = await admin('POST', '/api/admin/reset', { title: true });
    check('reset titre : ok', r.status === 200, r.status);
    let after = await admin('GET', '/api/admin/photos');
    check('reset titre : titre et sous-titre vides, photos gardees', after.json.settings.title === '' && after.json.settings.subtitle === '' && after.json.photos.length === nb && nb > 0, [after.json.settings.title, nb, after.json.photos.length]);
    const seqBefore = Math.max(...after.json.photos.map((x) => x.seq || 0));
    r = await admin('POST', '/api/admin/reset', { photos: true, messages: true });
    after = await admin('GET', '/api/admin/photos');
    check('reset photos : plus aucune photo ni message ni impression', after.json.photos.length === 0 && after.json.messages.length === 0 && after.json.prints.length === 0, [after.json.photos.length, after.json.messages.length, after.json.prints.length]);
    check('reset photos : fichiers supprimes', fs.readdirSync(path.join(DATA, 'photos')).length === 0, fs.readdirSync(path.join(DATA, 'photos')));
    r = await req('GET', '/api/photos');
    check('reset : le mur ne recoit plus rien', r.json.photos.length === 0, r.json.photos.length);

    console.log('Securite administration');
    const remote = { 'x-forwarded-for': '203.0.113.9' };
    r = await admin('GET', '/api/admin/photos', undefined, { ...remote, 'x-pin': '1234' });
    check('PIN par defaut refuse a distance', r.status === 401 && r.json && r.json.why === 'default', r.json);
    await admin('POST', '/api/admin/settings', { pin: '987654' });
    r = await admin('GET', '/api/admin/photos', undefined, { ...remote, 'x-pin': '987654' });
    check('bon PIN accepte a distance', r.status === 200, r.status);
    let last;
    for (let i = 0; i < 7; i++) last = await admin('GET', '/api/admin/photos', undefined, { ...remote, 'x-forwarded-for': '198.51.100.7', 'x-pin': '000' + i });
    check('blocage apres plusieurs erreurs', last.status === 429 || (last.json && last.json.why === 'locked'), [last.status, last.json]);
    r = await admin('GET', '/api/admin/photos', undefined, { ...remote, 'x-forwarded-for': '198.51.100.7', 'x-pin': '987654' });
    check('meme le bon PIN est refuse pendant le blocage', r.status !== 200, r.status);
  } catch (e) { ko++; console.log('ERREUR', e); }
  srv.kill();
  if (ko) console.log('\nLog serveur :\n' + log.slice(-1500));
  console.log(`\n${ok} reussis, ${ko} echecs`);
  fs.rmSync(DATA, { recursive: true, force: true }); fs.rmSync(BACKUP, { recursive: true, force: true });
  process.exit(ko ? 1 : 0);
})();
