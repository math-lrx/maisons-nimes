/* Maisons Nîmes — interface. Données partagées : Firebase Realtime Database (branche maisons/<code>). */
(function () {
'use strict';
const CFG = window.MN_CONFIG, E = window.ENG;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = new Intl.NumberFormat('fr-FR');
const eur = v => v == null ? '—' : nf.format(Math.round(v)) + ' €';
const m2 = v => v == null ? '—' : nf.format(Math.round(v)) + ' m²';
const dfmt = t => t ? new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const dtfmt = t => t ? new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }, del(k) { try { localStorage.removeItem(k); } catch (e) { } } };
const median = a => { const s = a.filter(x => x != null).sort((x, y) => x - y); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.tm); toast.tm = setTimeout(() => el.hidden = true, 2800); }
const loadScript = src => new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => ko(new Error('script ' + src)); document.head.appendChild(s); });
const userKey = n => E.norm(n).replace(/ /g, '') || 'x';
const avCls = k => k === 'mathieu' ? 'av-m' : k === 'julia' ? 'av-j' : 'av-x';
const shortId = id => id.replace(/^NIM-/, '').replace(/-/g, '');
const avatar = (k, n) => `<span class="avatar ${avCls(k)}" aria-hidden="true">${esc((n || k || '?')[0].toUpperCase())}</span>`;

/* ================================================================ état */
let REF = null, STORE = null, ME = LS.get('mn-me', null), HASH = LS.get('mn-hash', null);
const DB = { annonces: {}, photos: {}, marks: {}, notes: {}, visites: {}, users: {}, carnets: {}, majs: {}, envs: {}, avisiter: {}, prio: {}, bilans: {}, prioVis: {} };
const AN = {};                 // analyses en cache
let SEL = new Set(LS.get('mn-sel', []));
const saveSel = () => LS.set('mn-sel', [...SEL]);
const DEF_F = { q: '', statut: 'actifs', communes: [], verdicts: [], prixMax: '', prixMin: '', surfMin: '', terrMin: '', chMin: '', wcMin: '', sdbMin: '', piscine: false, garage: false, clim: false, climRev: false, cave: false, plainpied: false, nonMitoyen: false, sansTravaux: false, logement2: false, dpe: [], anneeMin: '', visite: '', auteur: '', plateformes: [], loc: '', qpvMin: '', gare: '', juliaMax: '', rtMax: '', elimOk: false, scoreMin: '', zone: '', sort: 'score', dir: -1, view: 'cartes' };
let F = Object.assign({}, DEF_F, LS.get('mn-f', {}));
const saveF = () => LS.set('mn-f', F);

/* ================================================================ stockage */
async function sha(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 32); }
const clean = o => JSON.parse(JSON.stringify(o, (k, v) => v === undefined ? null : v));
function localStore() {        // mode démonstration : données dans ce navigateur seulement
  let data = LS.get('mn-demo', {}); const subs = [];
  const get = p => p.split('/').reduce((o, k) => o && o[k], data);
  const put = (p, v) => { const ks = p.split('/'); let o = data; ks.slice(0, -1).forEach(k => { if (typeof o[k] !== 'object' || !o[k]) o[k] = {}; o = o[k]; }); if (v == null) delete o[ks[ks.length - 1]]; else o[ks[ks.length - 1]] = clean(v); LS.set('mn-demo', data); subs.forEach(([sp, cb]) => { if (p.startsWith(sp) || sp.startsWith(p)) cb(get(sp) || {}); }); };
  return { demo: true, get: async p => get(p), on(p, cb) { subs.push([p, cb]); cb(get(p) || {}); }, set: async (p, v) => put(p, v), update: async (p, v) => { Object.entries(v).forEach(([k, x]) => put(p + '/' + k, x)); }, push: async (p, v) => { const k = '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); put(p + '/' + k, v); return k; }, remove: async p => put(p, null) };
}
async function fireStore(hash) {
  if (!window.firebase) { await loadScript('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js'); await loadScript('https://www.gstatic.com/firebasejs/10.14.1/firebase-database-compat.js'); }
  if (!firebase.apps.length) firebase.initializeApp(CFG.firebase);
  const base = firebase.database().ref(CFG.racine + '/' + hash);
  await base.child('users').once('value');        // échoue si le code est faux (règles)
  return { demo: false, get: p => base.child(p).once('value').then(s => s.val()), on(p, cb) { base.child(p).on('value', s => cb(s.val() || {}), e => { console.warn(e); toast('Accès refusé à la base : vérifie le code.'); }); }, set: (p, v) => base.child(p).set(v == null ? null : clean(v)), update: (p, v) => base.child(p).update(clean(v)), push: async (p, v) => (await base.child(p).push(clean(v))).key, remove: p => base.child(p).remove() };
}
function subscribe() {
  if (subscribe.done) { STORE.update('users/' + ME.key, { n: ME.name, t: Date.now() }); route(); return; }
  subscribe.done = true;
  let first = true;
  const rerender = () => { if (first) return; clearTimeout(subscribe.tm); subscribe.tm = setTimeout(() => route(true), 60); };
  ['annonces', 'photos', 'marks', 'notes', 'visites', 'users', 'carnets', 'majs', 'avisiter', 'prio', 'bilans', 'prioVis'].forEach(k => STORE.on(k, v => { DB[k] = v || {}; if (k === 'annonces' || k === 'users') for (const id in AN) delete AN[id]; rerender(); }));
  STORE.on('envs', v => { DB.envs = v || {}; });
  setTimeout(() => { first = false; route(); }, 50);
  STORE.update('users/' + ME.key, { n: ME.name, t: Date.now() });
}

/* ================================================================ accès aux données */
const list = () => Object.entries(DB.annonces).map(([id, a]) => Object.assign({ id }, a));
const ann = id => DB.annonces[id] ? Object.assign({ id }, DB.annonces[id]) : null;
function poids() { const u = ME && DB.users[ME.key]; return (u && u.poids) || {}; }
function wscore(x) { const W = poids(); let sc = 0, mx = 0; (x.parts || []).forEach(p => { const w = W[p.k] != null ? +W[p.k] : p.w; mx += w; if (p.v != null) sc += w * p.v; }); return mx ? Math.round(100 * sc / mx) : 0; }
function an(a) { if (!AN[a.id]) { const x = E.analyse(a, REF); x.score = wscore(x); AN[a.id] = x; } return AN[a.id]; }
const markOf = (id, k) => ((DB.marks[id] || {})[k] || {}).s || '';
const usersList = () => { const u = Object.entries(DB.users).map(([k, v]) => ({ k, n: v.n })); if (!u.find(x => x.k === 'mathieu')) u.unshift({ k: 'mathieu', n: 'Mathieu' }); if (!u.find(x => x.k === 'julia')) u.splice(1, 0, { k: 'julia', n: 'Julia' }); return u; };
const other = () => ME.key === 'julia' ? 'mathieu' : 'julia';
const photo = id => DB.photos[id] || (DB.annonces[id] && DB.annonces[id].photoUrl) || null;
function liens(a) { const L = Object.values(a.liens || {}).filter(l => l && l.url); const ps = L.filter(l => !l.inactif).map(l => l.prix).filter(Boolean); const min = ps.length ? Math.min(...ps) : null; return L.map(l => Object.assign({}, l, { best: !l.inactif && ps.length > 1 && l.prix === min && ps.some(p => p !== min) })); }
function prixActuel(a) { const L0 = liens(a), La = L0.filter(l => !l.inactif), L = (La.length ? La : L0).map(l => l.prix).filter(Boolean); return L.length ? Math.min(...L) : a.prix; }
const comName = c => (REF.communes.find(x => x.c === c) || {}).n || c || '?';
const quartName = q => (REF.quartiers.find(x => x.c === q) || {}).n || q;
function lieu(a) { const c = comName(a.commune); if (a.commune === 'NIM') return 'Nîmes' + (a.quartier ? ' · ' + quartName(a.quartier) : a.quartierTexte ? ' · ' + a.quartierTexte : ''); return c; }
const PREC = { adresse: "à l'adresse exacte", gps: 'aux coordonnées saisies', 'estimée': 'sur une position estimée (±350 m)', quartier: 'au centre du quartier (±800 m)', commune: 'au centre de la commune' };
const VCLS = { 'Favorable': 'p-good', 'À voir sur place': 'p-warn', 'Vigilance renforcée': 'p-bad', 'Non évalué': 'p-neu' };
const VCOL = { 'Favorable': '#4F7A35', 'À voir sur place': '#B07A10', 'Vigilance renforcée': '#A63D2C', 'Non évalué': '#7d8593' };
const verdictOf = a => { const x = an(a); return x.secteur ? x.secteur.verdict : 'Non localisé'; };
const scoreCls = s => s >= 65 ? 'p-good' : s >= 50 ? 'p-warn' : 'p-bad';
function logj(txt, id) { STORE.push('journal', { by: ME.name, k: ME.key, t: Date.now(), txt, id: id || null }); }

/* ================================================================ routage */
const VIEWS = { carte: vCarte, classement: vClassement, annonces: vListe, fiche: vFiche, secteurs: vSecteurs, avisiter: vAVisiter, bilan: vBilan, carnet: vCarnet, synthese: vSynthese, ajouter: vAjout, reglages: vReglages, menu: vMenu };
const SCR = (() => { try { return JSON.parse(sessionStorage.getItem('mn-scr')) || {}; } catch (e) { return {}; } })();
const saveScr = () => { try { sessionStorage.setItem('mn-scr', JSON.stringify(SCR)); } catch (e) { } };
function restoreScroll(y) { const go = () => window.scrollTo(0, y); go(); requestAnimationFrame(go); setTimeout(go, 120); setTimeout(go, 450); setTimeout(go, 900); }
try { history.scrollRestoration = 'manual'; } catch (e) { }
let CUR = '';
function route(keep) {
  if (!HASH || !ME || !STORE) return vLogin();
  $('#top').hidden = false; $('#arches').hidden = false;
  const [v, arg] = (location.hash.slice(1) || 'annonces').split('/');
  const view = VIEWS[v] ? v : 'annonces';
  $$('.nav a').forEach(a => a.setAttribute('aria-current', a.dataset.v === view || (view === 'fiche' && a.dataset.v === 'annonces') || (['synthese', 'ajouter', 'reglages'].includes(view) && a.dataset.v === 'menu') ? 'page' : 'false'));
  document.body.classList.toggle('duo', isDuo());
  $('#who').innerHTML = avatar(ME.key, ME.name) + `<span class="nm">${esc(ME.name)}</span>`;
  const y = window.scrollY, same = CUR === location.hash;
  if (keep && (view === 'ajouter' || view === 'reglages')) return;               // ne pas effacer un ajout ou une mise à jour en cours
  if (keep) { const ae = document.activeElement; if (ae && ae.closest && ae.closest('#app') && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && !/^(checkbox|radio|file|range)$/.test(ae.type)) { route.pending = true; return; } }
  if (keep && view === 'carte' && MAP.map) { mapRefresh(); return; }
  if (!keep && CUR && CUR !== location.hash) { SCR[CUR] = y; saveScr(); }
  if (view !== 'secteurs' && SECMAP.map) { SECMAP.map.remove(); SECMAP.map = null; }
  CUR = location.hash;
  VIEWS[view](decodeURIComponent(arg || ''));
  if (keep && same) window.scrollTo(0, y);
  else if (!keep) { const sy = SCR[location.hash]; if (sy && ['annonces', 'classement', 'synthese', 'secteurs', 'carnet', 'avisiter', 'bilan'].includes(view) && !arg) restoreScroll(sy); else window.scrollTo(0, 0); }
}
window.addEventListener('hashchange', () => route());
document.addEventListener('focusout', () => setTimeout(() => { const ae = document.activeElement; if (route.pending && !(ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName))) { route.pending = false; route(true); } }, 400));

/* ================================================================ connexion */
function vLogin(step) {
  $('#top').hidden = true; $('#arches').hidden = true;
  const app = $('#app');
  if (!HASH || step === 'code') {
    app.innerHTML = `<div class="login"><div class="card">
      <div><div class="eyebrow">Maisons Nîmes</div><h1>Bienvenue</h1><p class="muted" style="margin:6px 0 0">Saisis le code familial. Il est demandé une seule fois sur cet appareil.</p></div>
      <form id="f-code" class="grid"><div class="fld"><label for="code">Code familial</label><input class="inp" id="code" type="password" autocomplete="current-password" required></div>
      <div id="code-msg" class="small muted"></div>
      <button class="btn primary" type="submit">Entrer</button></form>
      <p class="small muted" style="margin:0">Première installation ? <a href="#" id="go-setup">Préparer le code familial</a> · <a href="#" id="go-demo">Essayer sans base (démo)</a></p>
    </div></div>`;
    $('#f-code').onsubmit = async e => {
      e.preventDefault(); const msg = $('#code-msg'); msg.textContent = 'Vérification…';
      const code = $('#code').value.trim(); const h = await sha(CFG.sel + code.toLowerCase());
      try { STORE = await fireStore(h); HASH = h; LS.set('mn-hash', h); msg.textContent = ''; afterStore(); }
      catch (err) { console.warn(err); msg.innerHTML = '<span style="color:var(--bad)">Code refusé, ou base pas encore configurée.</span> Vérifie le code ; à la première installation, utilise « Préparer le code familial ».'; }
    };
    $('#go-setup').onclick = e => { e.preventDefault(); vSetup(); };
    $('#go-demo').onclick = e => { e.preventDefault(); HASH = 'demo'; LS.set('mn-hash', 'demo'); STORE = localStore(); afterStore(); };
    return;
  }
  const users = Object.entries(DB.users || {}).filter(([k]) => k !== 'mathieu' && k !== 'julia');
  app.innerHTML = `<div class="login"><div class="card">
    <div><div class="eyebrow">Maisons Nîmes</div><h1>Qui es-tu ?</h1><p class="muted" style="margin:6px 0 0">Ton prénom signe tes notes, tes favoris et tes ajouts.</p></div>
    <div class="who-grid">
      <button class="who-btn" data-k="mathieu" data-n="Mathieu">${avatar('mathieu', 'M')}Mathieu</button>
      <button class="who-btn" data-k="julia" data-n="Julia">${avatar('julia', 'J')}Julia</button>
      ${users.map(([k, v]) => `<button class="who-btn" data-k="${esc(k)}" data-n="${esc(v.n)}">${avatar(k, v.n)}${esc(v.n)}</button>`).join('')}
    </div>
    <form id="f-other" class="grid"><div class="fld"><label for="oth">Autre personne : ton prénom</label><input class="inp" id="oth" maxlength="30" placeholder="Prénom"></div><button class="btn" type="submit">Continuer avec ce prénom</button></form>
  </div></div>`;
  const pick = (k, n) => { ME = { key: k, name: n }; LS.set('mn-me', ME); if (!location.hash || location.hash === '#') location.hash = '#annonces'; subscribe(); };
  $$('.who-btn').forEach(b => b.onclick = () => pick(b.dataset.k, b.dataset.n));
  $('#f-other').onsubmit = e => { e.preventDefault(); const n = $('#oth').value.trim(); if (!n) return; const nn = n[0].toUpperCase() + n.slice(1); pick(userKey(nn), nn); };
}
async function vSetup() {
  $('#app').innerHTML = `<div class="wrap" style="max-width:760px;padding-block:24px"><div class="card pad grid">
    <div class="eyebrow">Première installation</div><h1 class="h-display" style="font-size:26px">Préparer le code familial</h1>
    <p>1. Choisis un code (au moins 8 caractères), que tu donneras à Julia. 2. Copie les règles générées. 3. Dans la <a href="https://console.firebase.google.com/project/veille-maison/database/veille-maison-default-rtdb/rules" target="_blank" rel="noopener">console Firebase → Realtime Database → Règles</a>, remplace tout par ce texte et clique « Publier ». Les règles conservent celles de l'ancienne veille.</p>
    <div class="fld"><label for="newcode">Code familial choisi</label><input class="inp" id="newcode" minlength="8"></div>
    <button class="btn primary" id="gen">Générer les règles</button>
    <textarea class="inp" id="rules" rows="14" readonly style="font-family:ui-monospace,monospace;font-size:12px" hidden></textarea>
    <div class="row"><button class="btn" id="copy" hidden>Copier les règles</button><a class="btn ghost" href="#" id="back">← Retour</a></div></div></div>`;
  $('#back').onclick = e => { e.preventDefault(); vLogin('code'); };
  $('#gen').onclick = async () => {
    const c = $('#newcode').value.trim(); if (c.length < 8) { toast('Au moins 8 caractères.'); return; }
    const h = await sha(CFG.sel + c.toLowerCase()); const r = await fetch('firebase-rules.json').then(x => x.text());
    $('#rules').value = r.replace(/CODE_HACHE/g, h); $('#rules').hidden = false; $('#copy').hidden = false;
  };
  $('#copy').onclick = () => { navigator.clipboard.writeText($('#rules').value).then(() => toast('Règles copiées'), () => { $('#rules').select(); toast('Sélectionne et copie le texte'); }); };
}

/* ================================================================ filtres et tri */
function passes(a, f) {
  const x = an(a), s = x.secteur, p = prixActuel(a);
  const mk = markOf(a.id, ME.key), mo = markOf(a.id, other());
  const st = f.statut;
  if (st === 'retirees') { if (a.statut !== 'retiree') return false; } else if (a.statut === 'retiree') return false;
  if (f.zone) { const [zc, zq] = f.zone.split('-'); if (a.commune !== zc || (zq && a.quartier !== zq)) return false; }
  if (st === 'actifs' && mk === 'rej') return false;
  if (st === 'mesfav' && mk !== 'fav') return false;
  if (st === 'autrefav' && mo !== 'fav') return false;
  if (st === 'communs' && !(mk === 'fav' && mo === 'fav')) return false;
  if (st === 'desaccord' && !((mk === 'fav' && mo === 'rej') || (mk === 'rej' && mo === 'fav'))) return false;
  if (st === 'rejetes' && !(mk === 'rej' || mo === 'rej')) return false;
  if (st === 'atrier' && mk) return false;
  if (st === 'avmoi' && !avis(a.id, ME.key)) return false;
  if (st === 'avdeux' && !(avis(a.id, 'mathieu') && avis(a.id, 'julia'))) return false;
  if (st === 'avun' && !(avis(a.id, 'mathieu') || avis(a.id, 'julia'))) return false;
  if (f.q) { const q = E.norm(f.q); const hay = E.norm([a.id, a.titre, lieu(a), a.agence, a.agent, a.description, a.adresse, a.quartierTexte].join(' ')); if (!q.split(' ').every(w => hay.includes(w))) return false; }
  if (f.communes.length && !f.communes.includes(a.commune)) return false;
  if (f.verdicts.length && !f.verdicts.includes(s ? s.verdict : 'Non localisé')) return false;
  const num = (v, lim, cmp) => lim === '' || lim == null || (v != null && cmp(v, +lim));
  if (!num(p, f.prixMax, (v, l) => v <= l) || !num(p, f.prixMin, (v, l) => v >= l)) return false;
  if (!num(a.surface, f.surfMin, (v, l) => v >= l) || !num(a.terrain, f.terrMin, (v, l) => v >= l) || !num(a.chambres, f.chMin, (v, l) => v >= l)) return false;
  if (!num(a.wc, f.wcMin, (v, l) => v >= l) || !num((a.sdb || 0) + (a.sde || 0), f.sdbMin, (v, l) => v >= l) || !num(a.annee, f.anneeMin, (v, l) => v >= l)) return false;
  if (f.piscine && a.piscine !== true) return false;
  if (f.garage && a.garage !== true) return false;
  if (f.clim && !a.clim) return false;
  if (f.climRev && a.clim !== 'réversible') return false;
  if (f.cave && !a.cave) return false;
  if (f.plainpied && a.plainpied !== true) return false;
  if (f.nonMitoyen && !(a.mitoyen === false || a.mitoyen === 'par le garage')) return false;
  if (f.sansTravaux && a.travaux !== 'aucun') return false;
  if (f.logement2 && !a.logement2) return false;
  if (f.dpe.length && !f.dpe.includes(a.dpe)) return false;
  const vst = visitState(a), vis = vst.visited;
  if (f.visite === 'oui' && !vis) return false; if (f.visite === 'non' && (vis || vst.next)) return false; if (f.visite === 'prevue' && !vst.next) return false;
  if (f.auteur && a.byKey !== f.auteur) return false;
  if (f.plateformes.length && !liens(a).some(l => f.plateformes.includes(l.site))) return false;
  if (f.loc === 'precise' && !(s && (s.prec === 'adresse' || s.prec === 'gps'))) return false;
  if (f.loc === 'quartier' && !(s && s.prec === 'quartier')) return false;
  if (f.loc === 'aucune' && s) return false;
  if (f.qpvMin !== '' && !(s && s.nimes ? s.qpv && s.qpv.d >= +f.qpvMin : s && !s.nimes)) return false;
  if (f.gare && !(s && s.gare.cat.startsWith(f.gare))) return false;
  if (f.juliaMax !== '' && !(s && s.julia[0] && s.julia[0].min <= +f.juliaMax)) return false;
  if (f.rtMax !== '' && !(s && s.rt && s.rt[1] <= +f.rtMax)) return false;
  if (f.elimOk && x.elimKo.length) return false;
  if (f.scoreMin !== '' && x.score < +f.scoreMin) return false;
  return true;
}
const SORTS = { score: ['Score', a => an(a).score], prix: ['Prix', a => prixActuel(a)], m2: ['Prix au m²', a => an(a).m2], surface: ['Surface', a => a.surface], terrain: ['Terrain', a => a.terrain], chambres: ['Chambres', a => a.chambres], recent: ['Ajout', a => a.created], julia: ['Trajet Julia', a => { const s = an(a).secteur; return s && s.julia[0] ? s.julia[0].min : null; }], rt: ['Trajet Mathieu', a => { const s = an(a).secteur; return s && s.rt ? s.rt[0] : null; }], qpv: ['Distance QPV', a => { const s = an(a).secteur; return s && s.qpv ? s.qpv.d : null; }], id: ['Identifiant', a => a.id] };
function sorted(arr) { const [, fn] = SORTS[F.sort] || SORTS.score; return arr.sort((a, b) => { const x = fn(a), y = fn(b); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return (x > y ? 1 : x < y ? -1 : 0) * F.dir; }); }

/* ================================================================ composants */
function marksHtml(id) {
  return avisBadges(id) + usersList().filter(u => markOf(id, u.k)).map(u => { const s = markOf(id, u.k); return `<span class="mk ${s}" title="${esc(u.n)} : ${s === 'fav' ? 'favori' : 'rejeté'}">${avatar(u.k, u.n)}${s === 'fav' ? '★' : '✕'}</span>`; }).join('');
}
function linksHtml(a, small) {
  const L = liens(a); if (!L.length) return '<span class="small muted">Aucun lien</span>';
  return L.map(l => `<a class="lk ${l.best ? 'best' : ''} ${l.inactif ? 'off' : ''}" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.site)}${l.prix ? ` <em>${eur(l.prix)}</em>` : ''}${l.best ? ' · moins cher' : ''}${l.inactif ? ' · désactivée' : ''}</a>`).join('');
}
function chipsHtml(a) {
  const c = [];
  const yes = (t) => `<span class="chip ok">${t}</span>`, q = t => `<span class="chip q">${t}</span>`;
  if (a.piscine === true) c.push(yes('Piscine')); else if (a.piscine === 'hors-sol') c.push(q('Piscine hors-sol'));
  if (a.garage === true) c.push(yes('Garage')); else if (a.garage) c.push(q('Garage ou place'));
  if (a.places >= 2) c.push(yes(a.places + ' places'));
  if (a.clim === 'réversible') c.push(yes('Clim réversible')); else if (a.clim === 'oui') c.push(q('Clim'));
  if (a.cave) c.push(yes('Cave / sous-sol'));
  if (a.plainpied === true) c.push(yes('Plain-pied'));
  if (a.logement2) c.push(q('2 logements'));
  if (a.travaux === 'importants') c.push(`<span class="chip" style="background:var(--bad-soft);color:var(--bad)">Gros travaux</span>`); else if (a.travaux === 'à prévoir') c.push(q('Travaux à prévoir'));
  if (a.mitoyen === true) c.push(`<span class="chip" style="background:var(--bad-soft);color:var(--bad)">Mitoyenne</span>`);
  if (a.dpe) c.push(`<span class="chip">DPE ${esc(a.dpe)}</span>`);
  return c.join('');
}
function photoHtml(id, cls) { const p = photo(id); return p ? `<img src="${esc(p)}" alt="" loading="lazy" ${cls ? `class="${cls}"` : ''} referrerpolicy="no-referrer">` : `<div class="noimg ${cls || ''}">Pas de photo</div>`; }
function verdictPill(a) { const v = verdictOf(a); return `<span class="pill ${VCLS[v] || 'p-neu'}">${esc(v)}</span>`; }
function cardHtml(a) {
  const x = an(a), p = prixActuel(a), s = x.secteur, nNotes = Object.keys(DB.notes[a.id] || {}).length, vis = Object.keys(DB.visites[a.id] || {}).length;
  return `<article class="card lcard" data-id="${esc(a.id)}">
    <a class="ph" href="#fiche/${encodeURIComponent(a.id)}" aria-label="Ouvrir ${esc(a.id)}">${photoHtml(a.id)}<span class="idtag">${esc(a.id)}</span><span class="score scorebadge ${scoreCls(x.score)}" title="Score de correspondance">${x.score}</span></a>
    <label class="sel" title="Sélectionner"><input type="checkbox" data-sel="${esc(a.id)}" ${SEL.has(a.id) ? 'checked' : ''} aria-label="Sélectionner ${esc(a.id)}"></label>
    <div class="bd">
      <div class="row" style="justify-content:space-between"><div class="price">${eur(p)}${x.m2 ? ` <small>${nf.format(x.m2)} €/m²</small>` : ''}</div>${verdictPill(a)}</div>
      <h3><a href="#fiche/${encodeURIComponent(a.id)}" style="color:inherit;text-decoration:none">${esc(lieu(a))}</a></h3>
      <div class="kv"><span><b>${a.surface || '?'}</b> m²</span><span><b>${a.chambres ?? '?'}</b> ch.</span><span>terrain <b>${a.terrain ? nf.format(a.terrain) : '?'}</b> m²</span><span><b>${a.wc ?? '?'}</b> WC</span>${s && s.julia[0] && s.julia[0].min ? `<span>Julia <b>${s.julia[0].min}</b> min</span>` : ''}${s && s.rt ? `<span>503e RT <b>${s.rt[0]}–${s.rt[1]}</b> min</span>` : ''}</div>
      <div class="chips">${chipsHtml(a)}</div>
      <div class="links">${linksHtml(a, true)}</div>
    </div>
    <div class="ft"><div class="marks">${marksHtml(a.id) || '<span class="small muted">Pas encore trié</span>'}</div><span style="flex:1"></span>${visitChip(a)}${nNotes ? `<span class="chip">${nNotes} note${nNotes > 1 ? 's' : ''}</span>` : ''}${x.elimKo.length ? `<span class="chip" style="background:var(--bad-soft);color:var(--bad)" title="${esc(x.elimKo.join(', '))}">Éliminatoire</span>` : ''}</div>
  </article>`;
}

/* ================================================================ liste */
function multi(name, opts, cur) { return `<div class="checks">${opts.map(([v, l]) => `<label><input type="checkbox" data-multi="${name}" value="${esc(v)}" ${cur.includes(v) ? 'checked' : ''}>${esc(l)}</label>`).join('')}</div>`; }
function vListe() {
  const all = list(); const res = sorted(all.filter(a => passes(a, F)));
  const coms = [...new Set(all.map(a => a.commune))].map(c => [c, comName(c)]);
  const plats = [...new Set(all.flatMap(a => liens(a).map(l => l.site)))].map(p => [p, p]);
  const users = usersList();
  const nfilt = Object.keys(DEF_F).filter(k => !['sort', 'dir', 'view', 'statut', 'q'].includes(k) && JSON.stringify(F[k]) !== JSON.stringify(DEF_F[k])).length;
  const showF = LS.get('mn-showf', false);
  $('#app').innerHTML = `<div class="wrap">
  <div class="page-h"><div><div class="eyebrow">Notre sélection</div><h1>Les annonces</h1></div><a class="btn ochre" href="#ajouter">+ Ajouter une annonce</a></div>
  <div class="toolbar">
    <input class="inp search" id="q" type="search" placeholder="Rechercher : identifiant, quartier, agence, mot du texte…" value="${esc(F.q)}">
    <select class="inp" id="statut" style="width:auto">${[['actifs', 'Actives (sans mes rejets)'], ['tous', 'Toutes'], ['mesfav', 'Mes favoris'], ['autrefav', `Favoris de ${other() === 'julia' ? 'Julia' : 'Mathieu'}`], ['communs', 'Favoris communs'], ['desaccord', 'À discuter (désaccords)'], ['atrier', 'À trier'], ...(isDuo() ? [['avmoi', 'Mes biens à visiter'], ['avdeux', 'À visiter pour nous deux'], ['avun', 'À visiter (l\'un de nous)']] : []), ['rejetes', 'Rejetées'], ['retirees', 'Retirées des sites (vendues ?)']].map(([v, l]) => `<option value="${v}" ${F.statut === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <select class="inp" id="sort" style="width:auto" aria-label="Trier par">${Object.entries(SORTS).map(([k, [l]]) => `<option value="${k}" ${F.sort === k ? 'selected' : ''}>Tri : ${l}</option>`).join('')}</select>
    <button class="btn" id="dir" title="Inverser l'ordre">${F.dir < 0 ? '↓ décroissant' : '↑ croissant'}</button>
    <button class="btn ${nfilt ? 'primary' : ''}" id="tgf" aria-expanded="${showF}">Filtres${nfilt ? ' (' + nfilt + ')' : ''}</button>
    <div class="seg" role="group" aria-label="Affichage"><button data-view="cartes" aria-pressed="${F.view === 'cartes'}">Cartes</button><button data-view="tableau" aria-pressed="${F.view === 'tableau'}">Tableau</button></div>
  </div>
  <div class="card filters" id="filters" ${showF ? '' : 'hidden'}>
    <h4>Lieu et secteur</h4>
    <div class="fld" style="grid-column:1/-1"><span>Communes</span>${multi('communes', coms, F.communes)}</div>
    <div class="fld" style="grid-column:1/-1"><span>Verdict du secteur</span>${multi('verdicts', ['Favorable', 'À voir sur place', 'Vigilance renforcée', 'Non évalué', 'Non localisé'].map(v => [v, v]), F.verdicts)}</div>
    <div class="fld"><label>Localisation</label><select class="inp" data-f="loc"><option value="">Toutes</option><option value="precise" ${F.loc === 'precise' ? 'selected' : ''}>Adresse exacte connue</option><option value="quartier" ${F.loc === 'quartier' ? 'selected' : ''}>Quartier seulement</option><option value="aucune" ${F.loc === 'aucune' ? 'selected' : ''}>Non localisées</option></select></div>
    <div class="fld"><label>Quartier prioritaire à au moins (m)</label><input class="inp" type="number" min="0" step="50" data-f="qpvMin" value="${esc(F.qpvMin)}" placeholder="ex. 550"></div>
    <div class="fld"><label>Gare de Nîmes</label><select class="inp" data-f="gare"><option value="">Indifférent</option><option value="à pied" ${F.gare === 'à pied' ? 'selected' : ''}>À pied (≤ 15 min)</option><option value="court" ${F.gare === 'court' ? 'selected' : ''}>Court trajet</option></select></div>
    <div class="fld"><label>Julia : domicile → école → IFSI, max (min)</label><input class="inp" type="number" min="0" data-f="juliaMax" value="${esc(F.juliaMax)}"></div>
    <div class="fld"><label>Mathieu : 503e RT, max (min)</label><input class="inp" type="number" min="0" data-f="rtMax" value="${esc(F.rtMax)}"></div>
    <h4>Le bien</h4>
    <div class="fld"><label>Prix (€)</label><div class="range"><input class="inp" type="number" data-f="prixMin" placeholder="min" value="${esc(F.prixMin)}"><input class="inp" type="number" data-f="prixMax" placeholder="max" value="${esc(F.prixMax)}"></div></div>
    <div class="fld"><label>Surface min (m²)</label><input class="inp" type="number" data-f="surfMin" value="${esc(F.surfMin)}"></div>
    <div class="fld"><label>Terrain min (m²)</label><input class="inp" type="number" data-f="terrMin" value="${esc(F.terrMin)}"></div>
    <div class="fld"><label>Chambres min</label><input class="inp" type="number" min="0" data-f="chMin" value="${esc(F.chMin)}"></div>
    <div class="fld"><label>WC min</label><input class="inp" type="number" min="0" data-f="wcMin" value="${esc(F.wcMin)}"></div>
    <div class="fld"><label>Salles de bain + d'eau min</label><input class="inp" type="number" min="0" data-f="sdbMin" value="${esc(F.sdbMin)}"></div>
    <div class="fld"><label>Construit après</label><input class="inp" type="number" data-f="anneeMin" value="${esc(F.anneeMin)}" placeholder="ex. 1980"></div>
    <div class="fld"><label>Score min</label><input class="inp" type="number" min="0" max="100" data-f="scoreMin" value="${esc(F.scoreMin)}"></div>
    <div class="fld" style="grid-column:1/-1"><span>Équipements et état</span><div class="checks">${[['piscine', 'Piscine'], ['garage', 'Garage'], ['clim', 'Clim'], ['climRev', 'Clim réversible'], ['cave', 'Cave / sous-sol'], ['plainpied', 'Plain-pied'], ['nonMitoyen', 'Non mitoyenne'], ['sansTravaux', 'Sans travaux'], ['logement2', '2 logements'], ['elimOk', 'Masquer les éliminatoires']].map(([k, l]) => `<label><input type="checkbox" data-fb="${k}" ${F[k] ? 'checked' : ''}>${l}</label>`).join('')}</div></div>
    <div class="fld" style="grid-column:1/-1"><span>DPE</span>${multi('dpe', 'ABCDEFG'.split('').map(x => [x, x]), F.dpe)}</div>
    <h4>Suivi</h4>
    <div class="fld"><label>Visite</label><select class="inp" data-f="visite"><option value="">Indifférent</option><option value="oui" ${F.visite === 'oui' ? 'selected' : ''}>Visités</option><option value="prevue" ${F.visite === 'prevue' ? 'selected' : ''}>Visite prévue</option><option value="non" ${F.visite === 'non' ? 'selected' : ''}>Non visités</option></select></div>
    <div class="fld"><label>Ajouté par</label><select class="inp" data-f="auteur"><option value="">Tout le monde</option>${users.map(u => `<option value="${esc(u.k)}" ${F.auteur === u.k ? 'selected' : ''}>${esc(u.n)}</option>`).join('')}</select></div>
    <div class="fld" style="grid-column:1/-1"><span>Plateformes</span>${multi('plateformes', plats, F.plateformes)}</div>
    <div class="row" style="grid-column:1/-1"><button class="btn" id="reset">Effacer les filtres</button></div>
  </div>
  ${filterBarHtml()}
  <p class="count" aria-live="polite">${res.length} annonce${res.length > 1 ? 's' : ''} sur ${all.filter(a => a.statut !== 'retiree').length}${SEL.size ? ` · <b>${SEL.size} sélectionnée${SEL.size > 1 ? 's' : ''}</b>` : ''} · <a href="#" id="selall">${res.length && res.every(a => SEL.has(a.id)) ? 'Tout désélectionner' : 'Tout sélectionner'}</a></p>
  ${!all.length ? `<div class="card empty"><p><b>Aucune annonce pour l'instant.</b></p><p>Ajoute la première avec « + Ajouter une annonce », ou importe le corpus de départ dans <a href="#reglages">Réglages</a>.</p></div>` : !res.length ? `<div class="card empty">Aucune annonce ne correspond aux filtres. <a href="#" id="reset2">Effacer les filtres</a></div>` : F.view === 'tableau' ? tableHtml(res) : `<div class="cards">${res.map(cardHtml).join('')}</div>`}
  </div>${selbarHtml()}`;
  bindListe(res);
}
function tableHtml(res) {
  return `<div class="tablebox"><table class="tbl"><thead><tr><th></th><th>Id</th><th>Lieu</th><th>Prix</th><th>€/m²</th><th>Surf.</th><th>Ch.</th><th>Terrain</th><th>WC</th><th>Piscine</th><th>Garage</th><th>Clim</th><th>Secteur</th><th>Julia</th><th>503e</th><th>Score</th><th>Avis</th></tr></thead><tbody>
  ${res.map(a => { const x = an(a), s = x.secteur; return `<tr data-href="#fiche/${encodeURIComponent(a.id)}" style="cursor:pointer"><td><input type="checkbox" data-sel="${esc(a.id)}" ${SEL.has(a.id) ? 'checked' : ''} aria-label="Sélectionner"></td><td><b>${esc(a.id)}</b></td><td>${esc(lieu(a))}</td><td class="num">${eur(prixActuel(a))}</td><td class="num">${x.m2 ? nf.format(x.m2) : '—'}</td><td class="num">${a.surface ?? '—'}</td><td class="num">${a.chambres ?? '—'}</td><td class="num">${a.terrain ? nf.format(a.terrain) : '—'}</td><td class="num">${a.wc ?? '—'}</td><td>${a.piscine === true ? 'oui' : a.piscine === 'hors-sol' ? 'hors-sol' : '—'}</td><td>${a.garage === true ? 'oui' : a.garage ? 'place' : '—'}</td><td>${a.clim === 'réversible' ? 'rév.' : a.clim || '—'}</td><td>${verdictPill(a)}</td><td class="num">${s && s.julia[0] && s.julia[0].min ? s.julia[0].min + ' min' : '—'}</td><td class="num">${s && s.rt ? s.rt[0] + '–' + s.rt[1] : '—'}</td><td><span class="score ${scoreCls(x.score)}">${x.score}</span></td><td>${marksHtml(a.id)}</td></tr>`; }).join('')}
  </tbody></table></div>`;
}
function selbarHtml() {
  if (!SEL.size) return '';
  return `<div class="selbar" role="region" aria-label="Sélection"><b>${SEL.size} sélectionnée${SEL.size > 1 ? 's' : ''}</b>
    <button class="btn sm" data-pdf="synth">PDF synthétique</button><button class="btn sm" data-pdf="detail">PDF détaillé</button><a class="btn sm" href="#synthese">Comparer</a><button class="btn sm" id="selcarnet">Carnet de visites</button><button class="btn sm ghost" id="selclear" style="color:inherit;border-color:rgba(255,255,255,.3)">Vider</button></div>`;
}
function bindSelbar() {
  $$('[data-pdf]').forEach(b => b.onclick = () => printSel([...SEL], b.dataset.pdf));
  const c = $('#selclear'); if (c) c.onclick = () => { SEL.clear(); saveSel(); route(true); };
  const cn = $('#selcarnet'); if (cn) cn.onclick = () => newCarnet([...SEL]);
}
function bindListe(res) {
  let tm; $('#q').oninput = e => { clearTimeout(tm); tm = setTimeout(() => { F.q = e.target.value; saveF(); const p = e.target.selectionStart; vListe(); const q = $('#q'); q.focus(); q.setSelectionRange(p, p); }, 250); };
  $('#statut').onchange = e => { F.statut = e.target.value; saveF(); vListe(); };
  $('#sort').onchange = e => { F.sort = e.target.value; F.dir = ['prix', 'm2', 'julia', 'rt', 'id'].includes(F.sort) ? 1 : -1; saveF(); vListe(); };
  $('#dir').onclick = () => { F.dir = -F.dir; saveF(); vListe(); };
  $('#tgf').onclick = () => { LS.set('mn-showf', !LS.get('mn-showf', false)); vListe(); };
  $$('[data-view]').forEach(b => b.onclick = () => { F.view = b.dataset.view; saveF(); vListe(); });
  $$('[data-f]').forEach(i => i.onchange = () => { F[i.dataset.f] = i.value; saveF(); vListe(); });
  $$('[data-fb]').forEach(i => i.onchange = () => { F[i.dataset.fb] = i.checked; saveF(); vListe(); });
  $$('[data-multi]').forEach(i => i.onchange = () => { const k = i.dataset.multi; F[k] = $$(`[data-multi="${k}"]:checked`).map(x => x.value); saveF(); vListe(); });
  const reset = () => { const keep = { sort: F.sort, dir: F.dir, view: F.view }; F = Object.assign({}, DEF_F, keep); saveF(); vListe(); };
  if ($('#reset')) $('#reset').onclick = reset; if ($('#reset2')) $('#reset2').onclick = e => { e.preventDefault(); reset(); };
  $('#selall').onclick = e => { e.preventDefault(); const all = res.every(a => SEL.has(a.id)); res.forEach(a => all ? SEL.delete(a.id) : SEL.add(a.id)); saveSel(); vListe(); };
  $$('[data-sel]').forEach(c => { c.onclick = e => e.stopPropagation(); c.onchange = () => { c.checked ? SEL.add(c.dataset.sel) : SEL.delete(c.dataset.sel); saveSel(); const y = scrollY; vListe(); scrollTo(0, y); }; });
  $$('tr[data-href]').forEach(r => r.onclick = () => location.hash = r.dataset.href);
  bindFilterBar(vListe);
  bindSelbar();
}

/* ================================================================ carte */
const MAP = { map: null };
const IGN = (layer, fmt) => `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILECOL={x}&TILEROW={y}&FORMAT=${fmt}`;
const JOC = { 'Très bien': '#1b6b45', 'Bien': '#3f9b5a', 'Correct': '#8bb33f', 'Mitigé': '#e0a91f', 'Méfiance': '#e07a1f', 'À éviter': '#d2452f', 'Fortement déconseillé': '#7a1f1f' };
const LVC = { 'Critique': '#7d1d3f', 'Très élevé': '#c2412e', 'Élevé': '#d27b2c', 'Vigilance': '#b08f1c', 'Faible': '#3f7f4f' };
function baseLayers() {
  return { 'Plan IGN': L.tileLayer(IGN('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'image/png'), { maxZoom: 19, attribution: '© IGN Géoplateforme' }),
    'Photos aériennes': L.tileLayer(IGN('ORTHOIMAGERY.ORTHOPHOTOS', 'image/jpeg'), { maxZoom: 19, attribution: '© IGN Géoplateforme' }) };
}
function overlayZones(group, opts = {}) {
  REF.zones.forEach(z => { const c = LVC[z.lv]; const p = L.polygon(z.p, { color: c, weight: z.qpv ? 2 : 1.3, dashArray: z.qpv ? null : '5 4', fillColor: c, fillOpacity: z.qpv ? .3 : (z.lv === 'Faible' ? .04 : .15) }); p.bindTooltip(`<b>${esc(z.n)}</b><br>${esc(z.lv)} · ${String(z.ix).replace('.', ',')}${z.qpv ? ' · quartier prioritaire' : ''}`, { sticky: true }); group.addLayer(p); });
}
function overlayJo(group) {
  REF.jo.forEach(j => { const m = L.circleMarker([j.lat, j.lon], { radius: 8, color: '#fff', weight: 2, fillColor: JOC[j.av], fillOpacity: 1 }); m.bindTooltip(`<b>Jo · ${esc(j.n)}</b><br>${esc(j.av)}`); group.addLayer(m); });
  REF.mymaps.forEach(s => { const c = { 'Favorable': '#1b6b45', 'À voir sur place': '#e0a91f', 'Vigilance renforcée': '#c2412e' }[s.v]; const m = L.marker([s.lat, s.lon], { icon: L.divIcon({ className: '', html: `<div style="width:14px;height:14px;transform:rotate(45deg);background:#fff;border:3px solid ${c}"></div>`, iconSize: [14, 14] }) }); m.bindTooltip(`<b>Notre secteur · ${esc(s.n)}</b><br>${esc(s.v)}`); group.addLayer(m); });
}
function overlayPoints(group) {
  const P = REF.points, sq = (t, c) => L.divIcon({ className: '', html: `<div style="width:22px;height:22px;border-radius:5px;background:${c};color:#fff;font:800 11px Manrope,sans-serif;display:grid;place-items:center;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.3)">${t}</div>`, iconSize: [22, 22] });
  [['gare', 'G', '#333'], ['tgv', 'TGV', '#333'], ['ifsi', 'H', '#1F5FA8'], ['rt', 'RT', '#4a5d23'], ['aero', '✈', '#555'], ['LS', 'LS', '#3C5C8F'], ['ST', 'ST', '#3C5C8F'], ['SV', 'SV', '#3C5C8F']].forEach(([k, t, c]) => { const p = P[k]; group.addLayer(L.marker([p.lat, p.lon], { icon: sq(t, c) }).bindTooltip(esc(p.n))); });
}
function pinIcon(a, n) {
  const v = verdictOf(a), mk = markOf(a.id, ME.key), c = VCOL[v] || '#7d8593';
  return L.divIcon({ className: '', html: `<div class="pin ${mk}" style="background:${c}"><span>${esc(n)}</span></div>`, iconSize: [30, 30], iconAnchor: [15, 30], popupAnchor: [0, -28] });
}
function popupHtml(a) { const x = an(a); return `<div class="pop">${photo(a.id) ? `<img src="${esc(photo(a.id))}" alt="" referrerpolicy="no-referrer">` : ''}<b>${esc(a.id)} · ${eur(prixActuel(a))}</b><span class="small">${esc(lieu(a))}<br>${a.surface || '?'} m² · ${a.chambres ?? '?'} ch. · terrain ${a.terrain ? nf.format(a.terrain) : '?'} m²</span><span>${verdictPill(a)} <span class="score ${scoreCls(x.score)}" style="height:22px;min-width:34px">${x.score}</span></span>${x.secteur && x.secteur.prec !== 'adresse' && x.secteur.prec !== 'gps' ? `<span class="small muted">Position approximative (${x.secteur.prec})</span>` : ''}<a class="btn sm primary" href="#fiche/${encodeURIComponent(a.id)}">Ouvrir la fiche</a></div>`; }
function placed(arr) {        // écarte légèrement les annonces placées au même centre de quartier
  const byKey = {}; return arr.map(a => { const l = an(a).loc; if (!l) return null; const k = l.lat.toFixed(4) + ',' + l.lon.toFixed(4); const i = byKey[k] = (byKey[k] || 0) + 1; const ang = i * 2.4, r = (l.prec === 'adresse' || l.prec === 'gps') ? 0 : (i - 1) ? 0.0011 * Math.sqrt(i - 1) : 0; return { a, lat: l.lat + r * Math.sin(ang), lon: l.lon + r * Math.cos(ang) * 1.38, loc: l }; }).filter(Boolean);
}
function vCarte() {
  const lay = LS.get('mn-layers', { ann: true, qpv: true, jo: false, pts: true, ids: false });
  $('#app').innerHTML = `<div class="mapwrap"><div id="map" role="application" aria-label="Carte des annonces"></div><aside class="mapside">
    <div class="hd"><div class="row" style="justify-content:space-between"><b>Carte des annonces</b><span class="small muted" id="mcount"></span></div>
      <div class="layers">${[['ann', 'Annonces'], ['qpv', 'Zones de sécurité'], ['jo', 'Avis de Jo et nos secteurs'], ['pts', 'Écoles, gare, IFSI, 503e'], ['ids', 'Identifiants']].map(([k, l]) => `<label><input type="checkbox" data-lay="${k}" ${lay[k] ? 'checked' : ''}>${l}</label>`).join('')}</div>
      ${filterBarHtml()}<div class="small muted">Couleur : <span class="legend-dot" style="background:${VCOL['Favorable']}"></span>favorable <span class="legend-dot" style="background:${VCOL['À voir sur place']}"></span>à voir <span class="legend-dot" style="background:${VCOL['Vigilance renforcée']}"></span>vigilance · contour doré = mon favori. Filtres de la liste appliqués.</div>
    </div><div class="mlist" id="mlist"></div></aside></div>`;
  if (MAP.map) { MAP.map.remove(); MAP.map = null; }
  const map = L.map('map', { zoomControl: true, preferCanvas: false }).setView([43.836, 4.37], 12);
  const bl = baseLayers(); bl['Plan IGN'].addTo(map); L.control.layers(bl, null, { position: 'topleft' }).addTo(map); L.control.scale({ imperial: false }).addTo(map);
  MAP.map = map; MAP.g = { zones: L.layerGroup(), jo: L.layerGroup(), pts: L.layerGroup(), ann: L.layerGroup(), circ: L.layerGroup().addTo(map) };
  overlayZones(MAP.g.zones); overlayJo(MAP.g.jo); overlayPoints(MAP.g.pts);
  const apply = () => { const l = LS.get('mn-layers', lay); [['qpv', 'zones'], ['jo', 'jo'], ['pts', 'pts'], ['ann', 'ann']].forEach(([k, g]) => l[k] ? MAP.g[g].addTo(map) : map.removeLayer(MAP.g[g])); };
  $$('[data-lay]').forEach(i => i.onchange = () => { const l = LS.get('mn-layers', lay); l[i.dataset.lay] = i.checked; LS.set('mn-layers', l); apply(); if (i.dataset.lay === 'ids') mapRefresh(); });
  const mv = (() => { try { return JSON.parse(sessionStorage.getItem('mn-mapv')); } catch (e) { return null; } })();
  if (mv) map.setView([mv.lat, mv.lon], mv.z);
  map.on('moveend', () => { try { const c = map.getCenter(); sessionStorage.setItem('mn-mapv', JSON.stringify({ lat: c.lat, lon: c.lng, z: map.getZoom() })); } catch (e) { } });
  apply(); mapRefresh(!mv);
  bindFilterBar(() => { mapRefresh(true); const fb = $('.fbar'); if (fb) fb.remove(); });
  setTimeout(() => map.invalidateSize(), 80);
}
function mapRefresh(fit) {
  const map = MAP.map; if (!map) return; const g = MAP.g.ann; g.clearLayers(); MAP.g.circ.clearLayers(); MAP.mk = {};
  const ids = LS.get('mn-layers', {}).ids;
  const res = sorted(list().filter(a => passes(a, F))), pl = placed(res), none = res.filter(a => !an(a).loc);
  pl.forEach(({ a, lat, lon, loc }) => {
    const m = L.marker([lat, lon], { icon: pinIcon(a, shortId(a.id)), title: a.id, riseOnHover: true }).bindPopup(popupHtml(a));
    if (ids) m.bindTooltip(esc(a.id), { permanent: true, direction: 'right', offset: [10, -16], className: 'maplabel' });
    m.on('popupopen', () => { MAP.g.circ.clearLayers(); if (loc.r >= 300) MAP.g.circ.addLayer(L.circle([loc.lat, loc.lon], { radius: loc.r, color: '#3C5C8F', weight: 1, dashArray: '4 4', fillOpacity: .05 })); $$('.mitem').forEach(x => x.classList.toggle('on', x.dataset.id === a.id)); });
    g.addLayer(m); MAP.mk[a.id] = m;
  });
  if (fit && pl.length) { const b = L.latLngBounds(pl.map(p => [p.lat, p.lon])); map.fitBounds(b.pad(0.15), { maxZoom: 14 }); }
  $('#mcount').textContent = `${pl.length} placée${pl.length > 1 ? 's' : ''}${none.length ? ` · ${none.length} non localisée${none.length > 1 ? 's' : ''}` : ''}`;
  $('#mlist').innerHTML = res.map(a => { const x = an(a); return `<button class="mitem" data-id="${esc(a.id)}">${photo(a.id) ? `<img src="${esc(photo(a.id))}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="noimg"></span>'}<span><b>${esc(a.id)} · ${eur(prixActuel(a))}</b><small>${esc(lieu(a))} · ${a.surface || '?'} m² · ${a.chambres ?? '?'} ch.</small><small>${verdictPill(a)} ${x.loc ? (x.loc.prec === 'adresse' || x.loc.prec === 'gps' ? 'adresse exacte' : 'position ' + x.loc.prec) : '<b style="color:var(--bad)">non localisée</b>'}</small></span></button>`; }).join('') || '<p class="empty">Aucune annonce.</p>';
  $$('.mitem').forEach(b => b.onclick = () => { const m = MAP.mk[b.dataset.id]; if (m) { map.setView(m.getLatLng(), Math.max(map.getZoom(), 14)); m.openPopup(); } else location.hash = '#fiche/' + encodeURIComponent(b.dataset.id); });
}

/* ================================================================ fiche */
const FIELDS = [['prix', 'Prix (€)', 'n'], ['surface', 'Surface (m²)', 'n'], ['terrain', 'Terrain (m²)', 'n'], ['pieces', 'Pièces', 'n'], ['chambres', 'Chambres', 'n'], ['sdb', 'Salles de bain', 'n'], ['sde', "Salles d'eau", 'n'], ['wc', 'WC', 'n'], ['places', 'Places de stationnement', 'n'], ['annee', 'Année', 'n'], ['dpe', 'DPE', ['', 'A', 'B', 'C', 'D', 'E', 'F', 'G']], ['taxe', 'Taxe foncière (€)', 'n'],
  ['piscine', 'Piscine', [['', '?'], ['true', 'oui'], ['hors-sol', 'hors-sol'], ['false', 'non']]], ['garage', 'Garage', [['', '?'], ['true', 'oui'], ['garage ou place', 'garage ou place'], ['false', 'non']]], ['clim', 'Climatisation', [['', '?'], ['réversible', 'réversible'], ['oui', 'oui (type ?)'], ['non', 'non']]],
  ['cave', 'Cave / sous-sol', [['', '?'], ['true', 'oui'], ['false', 'non']]], ['plainpied', 'Plain-pied', [['', '?'], ['true', 'oui'], ['false', 'non']]], ['mitoyen', 'Mitoyenneté', [['', '?'], ['false', 'non mitoyenne'], ['par le garage', 'par le garage'], ['true', 'mitoyenne']]],
  ['travaux', 'Travaux', [['', '?'], ['aucun', 'aucun'], ['à prévoir', 'à prévoir'], ['importants', 'importants']]], ['espacePlus', 'Bureau / espace en plus', [['', '?'], ['true', 'oui'], ['false', 'non']]], ['logement2', '2e logement', [['', '?'], ['true', 'oui'], ['false', 'non']]], ['occupe', 'Vendu occupé', [['', '?'], ['true', 'oui'], ['false', 'non']]], ['viager', 'Viager', [['', 'non'], ['true', 'oui']]]];
const fromSel = v => v === '' ? null : v === 'true' ? true : v === 'false' ? false : v;
const toSel = v => v == null ? '' : String(v);
function vFiche(id) {
  const a = ann(id); if (!a) { $('#app').innerHTML = `<div class="wrap"><a class="backlink" href="#annonces">← Annonces</a><div class="card empty">Annonce introuvable.</div></div>`; return; }
  const x = an(a), s = x.secteur, notes = Object.entries(DB.notes[id] || {}).sort((p, q) => q[1].t - p[1].t), vis = Object.entries(DB.visites[id] || {}).sort((p, q) => (q[1].date || '').localeCompare(p[1].date || ''));
  const myM = markOf(id, ME.key), ph = Object.values(a.prixHist || {}).sort((p, q) => p.t - q.t);
  const fact = (v, l, k) => `<div class="fact ${a.champs && a.champs[k] === 'déduit' ? 'est' : ''}"><b>${v ?? '—'}</b><span>${l}</span></div>`;
  const ic = ok => ok === true ? '<span class="ic y">✓</span>' : ok === false ? '<span class="ic n">✕</span>' : '<span class="ic u">?</span>';
  const vcls = s ? { 'Favorable': 'good', 'À voir sur place': 'warn', 'Vigilance renforcée': 'bad' }[s.verdict] || 'neu' : 'neu';
  const SN = { LS: 'La Salle', ST: 'St-Stanislas', SV: 'St-Vincent' };
  $('#app').innerHTML = `<div class="wrap">
  <a class="backlink" href="#annonces">← Annonces</a>
  <div class="page-h"><div><div class="eyebrow">${esc(a.id)} · ajouté par ${esc(a.by || '?')} le ${dfmt(a.created)}</div><h1>${esc(lieu(a))}</h1><p class="muted" style="margin:4px 0 0">${esc(a.titre || '')}</p></div>
    <div class="row"><label class="btn sm"><input type="checkbox" id="fsel" ${SEL.has(id) ? 'checked' : ''} style="accent-color:var(--indigo-2)"> Sélectionner</label><button class="btn sm" data-pdf1="detail">PDF de cette fiche</button><a class="btn sm" href="#carte" id="tomap">Voir sur la carte</a></div></div>
  ${a.statut === 'retiree' ? `<div class="retbox"><div><b>Annonce retirée des sites</b> (constaté le ${dfmt(Date.parse(a.retireeLe) || a.retireeLe)}${a.retireeMotif ? ' : ' + esc(a.retireeMotif) : ''}). Le bien est probablement vendu ou sous compromis. Il reste consultable ici avec vos notes et favoris, mais n\'apparaît plus dans les listes, la carte et le classement.</div><button class="btn sm" id="unret">Remettre dans les annonces actives</button></div>` : ''}
  <div class="fiche"><div class="col">
    <div class="gallery">${photoHtml(id)}<span class="idtag">${esc(id)}</span></div>
    <div class="card pad"><div class="row" style="justify-content:space-between"><div class="price" style="font-size:28px">${eur(prixActuel(a))}${x.m2 ? ` <small>${nf.format(x.m2)} €/m²</small>` : ''}</div><span class="score ${scoreCls(x.score)}" title="Score de correspondance sur 100">${x.score}/100</span></div>
      <div class="links" style="margin-top:8px">${linksHtml(a)}</div>
      ${new Set(ph.map(h => h.prix)).size > 1 ? `<p class="small muted" style="margin:8px 0 0">Historique : ${ph.map(h => `${dfmt(h.t)} ${eur(h.prix)} (${esc(h.site)})`).join(' → ')}</p>` : ''}
      <details style="margin-top:10px"><summary class="small" style="cursor:pointer;font-weight:700">Ajouter un lien (doublon sur une autre plateforme) ou mettre à jour un prix</summary>
        <form id="f-link" class="row" style="margin-top:8px"><input class="inp" id="lk-url" type="url" placeholder="https://…" required style="flex:2 1 240px"><input class="inp" id="lk-prix" type="number" placeholder="Prix sur ce site (€)" style="flex:1 1 140px"><button class="btn sm primary">Enregistrer</button></form></details>
    </div>
    <div class="card pad"><div class="sec-h"><h2>Caractéristiques</h2><button class="btn sm" id="edit">Corriger</button></div>
      <div class="facts">${fact(a.surface ? a.surface + ' m²' : null, 'surface', 'surface')}${fact(a.terrain ? nf.format(a.terrain) + ' m²' : null, 'terrain', 'terrain')}${fact(a.pieces, 'pièces', 'pieces')}${fact(a.chambres, 'chambres', 'chambres')}${fact(a.sdb, 'salles de bain', 'sdb')}${fact(a.sde, "salles d'eau", 'sde')}${fact(a.wc, 'WC', 'wc')}${fact(a.places, 'places', 'places')}${fact(a.annee, 'année', 'annee')}${fact(a.dpe, 'DPE', 'dpe')}${a.taxe ? fact(eur(a.taxe), 'taxe foncière', 'taxe') : ''}</div>
      <div class="chips" style="margin-top:10px">${chipsHtml(a)}</div>
      <form id="f-edit" class="editgrid" style="margin-top:12px" hidden>${FIELDS.map(([k, l, t]) => `<div class="fld"><label for="e-${k}">${l}</label>${t === 'n' ? `<input class="inp" id="e-${k}" type="number" value="${esc(a[k] ?? '')}">` : `<select class="inp" id="e-${k}">${t.map(o => Array.isArray(o) ? o : [o, o || '?']).map(([v, lab]) => `<option value="${esc(v)}" ${toSel(a[k]) === v ? 'selected' : ''}>${esc(lab)}</option>`).join('')}</select>`}</div>`).join('')}
        <div class="fld"><label for="e-commune">Commune</label><select class="inp" id="e-commune">${REF.communes.map(c => `<option value="${c.c}" ${a.commune === c.c ? 'selected' : ''}>${esc(c.n)}</option>`).join('')}</select></div>
        <div class="fld"><label for="e-quartier">Quartier (Nîmes)</label><select class="inp" id="e-quartier"><option value="">—</option>${REF.quartiers.map(q => `<option value="${q.c}" ${a.quartier === q.c ? 'selected' : ''}>${esc(q.n)}</option>`).join('')}</select></div>
        <div class="fld" style="grid-column:1/-1"><label for="e-titre">Titre</label><input class="inp" id="e-titre" value="${esc(a.titre || '')}"></div>
        <div class="row" style="grid-column:1/-1"><button class="btn primary">Enregistrer les corrections</button><span class="small muted">Les valeurs suivies de ~ ont été déduites du texte.</span></div></form>
    </div>
    <div class="card pad"><div class="sec-h"><h2>Nos critères</h2></div><div class="crit">${x.crit.map(c => `<div>${ic(c.ok)}<span>${esc(c.label)}${c.elim ? '' : ' <span class="small muted">(souhaité)</span>'}</span><span class="small muted">${typeof c.val === 'number' ? nf.format(c.val) : c.val != null && c.val !== true && c.val !== false ? esc(c.val) : ''}</span></div>`).join('')}</div></div>
    <div class="card pad"><div class="sec-h"><h2>Avis</h2></div>
      ${x.atouts.length ? `<b class="small" style="color:var(--good)">Atouts</b><ul class="av">${x.atouts.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      ${x.vigilance.length ? `<b class="small" style="color:var(--bad);display:block;margin-top:8px">Points de vigilance</b><ul class="av">${x.vigilance.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      ${x.aSavoir.length ? `<b class="small muted" style="display:block;margin-top:8px">À savoir</b><ul class="av">${x.aSavoir.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}</div>
    ${a.description ? `<div class="card pad"><div class="sec-h"><h2>Texte de l'annonce</h2></div><details><summary class="small" style="cursor:pointer;font-weight:700">Afficher le texte lu</summary><p style="white-space:pre-wrap;font-size:13.5px">${esc(a.description)}</p></details></div>` : ''}
  </div><div class="col">
    <div class="card pad"><div class="sec-h"><h2>Notre avis</h2></div>
      <div class="statusbar"><button class="stbtn fav" data-st="fav" aria-pressed="${myM === 'fav'}">★ Favori</button><button class="stbtn rej" data-st="rej" aria-pressed="${myM === 'rej'}">✕ Rejeter</button>${isDuo() ? `<button class="stbtn vis" id="avbtn" aria-pressed="${avis(id, ME.key)}">⚑ À visiter${avis(id, ME.key) ? ' · n° ' + rankOf(id, ME.key) : ''}</button>` : ''}</div>
      ${isDuo() && DUO_K.some(k => avis(id, k)) ? `<div class="mk-row small">${DUO_K.map(k => `<span>${avatar(k, DUO_N[k])} ${DUO_N[k]} : <b>${avis(id, k) ? 'à visiter, priorité n° ' + rankOf(id, k) : 'pas à visiter'}</b></span>`).join('')} <a href="#avisiter">Voir les priorités</a></div>` : ''}
      <div class="mk-row small">${usersList().map(u => { const m = markOf(id, u.k); return `<span>${avatar(u.k, u.n)} ${esc(u.n)} : <b>${m === 'fav' ? 'favori' : m === 'rej' ? 'rejeté' : 'pas d\'avis'}</b></span>`; }).join('')}</div>
    </div>
    <div class="card pad"><div class="sec-h"><h2>Secteur et sécurité</h2></div>
      ${s ? `<div class="verdict ${vcls}"><div><b>${esc(s.verdict)}</b><div class="small">${esc(s.raisons.join(' · ') || '')}</div><div class="small muted" style="margin-top:4px">Analyse ${PREC[s.prec]}.</div></div></div>
      <div class="minimap" id="minimap" style="margin-top:10px"></div>
      ${s.nimes ? `<h3 class="small" style="margin:12px 0 4px">Zones de ta carte sécuritaire (moins de 1,5 km)</h3><div class="zl">${s.zones.filter(z => z.d <= 1500).slice(0, 7).map(z => `<div><span><span class="legend-dot" style="background:${LVC[z.lv]}"></span>${esc(z.n)}${z.qpv ? ' <span class="small muted">(QPV)</span>' : ''}</span><span class="num">${esc(z.lv.toLowerCase())} ${String(z.ix).replace('.', ',')} · ${z.d === 0 ? 'dedans' : z.d + ' m'}</span></div>`).join('') || '<div>Aucune zone.</div>'}</div>
      <h3 class="small" style="margin:12px 0 4px">Avis de Jo (secteurs proches)</h3><div class="zl">${s.jo.map(j => `<div><span><span class="legend-dot" style="background:${JOC[j.av]}"></span>${esc(j.n)}</span><span>${esc(j.av)} · ${j.d} m</span></div>`).join('')}</div>
      ${s.my ? `<p class="small" style="margin:8px 0 0">Notre secteur My Maps : <b>${esc(s.my.n)}</b> (${esc(s.my.v.toLowerCase())}, ${s.my.d} m).</p>` : ''}` : `<p class="small" style="margin:10px 0 0">${esc(s.quartier || '')} : ${E.delInfo(x.commune) ? `délinquance enregistrée ${esc(E.delInfo(x.commune).txt)}.` : 'pas de donnée de délinquance.'} ${x.commune && x.commune.gare ? `Gare de Nîmes à ~${x.commune.gare} min en voiture.` : ''}</p>`}
      ${s.bou ? `<p class="small" style="margin:8px 0 0">Boussole : domicile « ${esc(s.bou.n)} » à ${s.bou.d} m · meilleure combinaison ${esc(s.bou.best)} · score ${s.bou.score}.</p>` : ''}` : `<p class="warnbox">Bien non localisé : indique le quartier (Corriger) ou l'adresse exacte ci-dessous.</p>`}
    </div>
    <div class="card pad"><div class="sec-h"><h2>Bruit</h2><span class="small muted">données de l'État</span></div><div id="env-bruit"><p class="small muted" style="margin:0">Analyse en cours…</p></div></div>
    <div class="card pad"><div class="sec-h"><h2>Inondation</h2><span class="small muted">Géorisques</span></div><div id="env-inond"><p class="small muted" style="margin:0">Interrogation de Géorisques…</p></div></div>
    ${s ? `<div class="card pad"><div class="sec-h"><h2>Trajets estimés</h2><span class="small muted">modèle Boussole</span></div><div class="zl">
      <div><span>Gare de Nîmes</span><span>${s.gare.km} km · ${s.nimes ? '~' + s.gare.walk + ' min à pied (' + esc(s.gare.cat) + ')' : esc(s.gare.cat)}</span></div>
      ${s.ecoles.map(e => `<div><span>École ${SN[e.k]}</span><span>${e.d} km${e.car ? ' · ' + e.car[0] + '–' + e.car[1] + ' min en voiture' : ''}</span></div>`).join('')}
      ${s.julia.filter(j => j.min).map(j => `<div><span>Julia : domicile → ${SN[j.k]} → IFSI</span><span>~${j.min} min (pire ${j.pire})</span></div>`).join('')}
      ${s.ifsi ? `<div><span>IFSI direct en voiture</span><span>${s.ifsi[0]}–${s.ifsi[1]} min</span></div>` : ''}
      ${s.rt ? `<div><span>Mathieu : 503e RT en voiture</span><span>${s.rt[0]}–${s.rt[1]} min${s.rtKm ? ' · ' + String(s.rtKm).replace('.', ',') + ' km' : ''}</span></div>` : ''}
      ${s.veloRT ? `<div><span>Mathieu : 503e RT à vélo</span><span>~${s.veloRT} min</span></div>` : ''}</div>
      <p class="small muted" style="margin:6px 0 0">Heures de pointe d'un jour scolaire, d'après les relevés de la Boussole. ${s.fiab > 4 ? 'Point éloigné des relevés : estimation moins fiable.' : ''}</p></div>` : ''}
    <div class="card pad"><div class="sec-h"><h2>Adresse exacte</h2></div>
      ${a.adresseGeo ? `<p style="margin:0 0 8px"><b>${esc(a.adresseGeo.label)}</b><br><span class="small muted">saisie par ${esc(a.adresseGeo.by || '?')} le ${dfmt(a.adresseGeo.t)}${a.adresseGeo.note ? ' · ' + esc(a.adresseGeo.note) : ''}</span></p>` : `<p class="small muted" style="margin:0 0 8px">Inconnue : l'analyse se fait ${x.loc ? PREC[x.loc.prec] : 'impossible (bien non localisé)'}.</p>`}
      <div style="position:relative"><div class="row"><input class="inp" id="addr" placeholder="ex. 12 chemin des Alpins, Nîmes — ou 43.851, 4.388" autocomplete="off" style="flex:1 1 220px"><button class="btn sm" id="addr-go">Chercher</button>${a.adresseGeo ? '<button class="btn sm ghost" id="addr-del">Effacer</button>' : ''}</div><div class="sugg" id="addr-sugg" hidden role="listbox"></div></div>
      <p class="small muted" id="addr-msg" style="margin:6px 0 0">L'analyse du secteur et des trajets est recalculée dès l'enregistrement.</p></div>
    <div class="card pad"><div class="sec-h"><h2>Contact</h2><button class="btn sm" id="ct-edit">Modifier</button></div>
      <div class="zl"><div><span>Agence</span><b>${esc(a.agence || '—')}</b></div><div><span>Agent</span><b>${esc(a.agent || '—')}</b></div><div><span>Téléphone</span><b>${a.tel ? a.tel.split(' / ').map(t => `<a href="tel:${esc(t.replace(/\s/g, ''))}">${esc(t)}</a>`).join(' / ') : '—'}</b></div><div><span>E-mail</span><b>${a.email ? `<a href="mailto:${esc(a.email)}">${esc(a.email)}</a>` : '—'}</b></div><div><span>Référence</span><b>${esc(a.ref || '—')}</b></div></div>
      <form id="f-ct" class="editgrid" style="margin-top:10px" hidden>${[['agence', 'Agence'], ['agent', 'Agent'], ['tel', 'Téléphone'], ['email', 'E-mail'], ['ref', 'Référence']].map(([k, l]) => `<div class="fld"><label for="c-${k}">${l}</label><input class="inp" id="c-${k}" value="${esc(a[k] || '')}"></div>`).join('')}<div class="row" style="grid-column:1/-1"><button class="btn primary sm">Enregistrer</button></div></form></div>
    <div class="card pad"><div class="sec-h"><h2>Agences et agents</h2></div>${agencesHtml(a)}</div>
    ${bilanFicheHtml(a)}
    <div class="card pad"><div class="sec-h"><h2>Visites</h2></div>
      ${carnetVisits(a.id).length ? `<div class="zl" style="margin-bottom:8px">${carnetVisits(a.id).sort((p, q) => (q.date + q.heure).localeCompare(p.date + p.heure)).map(v => `<div><span>${v.date <= today() ? 'Visité' : 'Visite prévue'} le ${esc(vdt(v))}</span><a href="#carnet/${esc(v.cid)}">${esc(v.titre)}</a></div>`).join('')}</div>` : ''}
      <div class="notes">${vis.map(([k, v]) => `<div class="note"><div class="h">${avatar(v.k, v.by)}<b>${esc(v.by)}</b> · visite du ${dfmt(v.date)}${v.k === ME.key ? ` <button class="btn sm ghost" data-delvis="${k}" style="margin-left:auto">Supprimer</button>` : ''}</div>${v.txt ? `<p>${esc(v.txt)}</p>` : ''}</div>`).join('') || (carnetVisits(a.id).length ? '' : '<p class="small muted" style="margin:0">Pas encore visité.</p>')}</div>
      <form id="f-vis" class="grid" style="margin-top:10px"><div class="row"><input class="inp" type="date" id="v-date" required style="width:auto"><input class="inp" id="v-txt" placeholder="Impressions (facultatif)" style="flex:1 1 200px"></div><button class="btn sm">Noter une visite</button></form></div>
    <div class="card pad"><div class="sec-h"><h2>Notes</h2></div>
      <div class="notes">${notes.map(([k, n]) => `<div class="note"><div class="h">${avatar(n.k, n.by)}<b>${esc(n.by)}</b> · ${dtfmt(n.t)}${n.k === ME.key ? ` <button class="btn sm ghost" data-delnote="${k}" style="margin-left:auto">Supprimer</button>` : ''}</div><p>${esc(n.txt)}</p></div>`).join('') || '<p class="small muted" style="margin:0">Aucune note.</p>'}</div>
      <form id="f-note" class="grid" style="margin-top:10px"><textarea class="inp" id="n-txt" maxlength="3000" placeholder="Ta note (signée ${esc(ME.name)})" required></textarea><button class="btn sm primary">Ajouter la note</button></form></div>
    <div class="card pad"><div class="sec-h"><h2>Photo</h2></div><div class="row"><label class="btn sm">Choisir une image<input type="file" accept="image/*" id="ph-file" hidden></label><input class="inp" id="ph-url" placeholder="ou coller l'adresse d'une image" style="flex:1 1 200px"><button class="btn sm" id="ph-go">OK</button></div></div>
  </div></div></div>${selbarHtml()}`;
  bindFiche(a, x);
}
function bindFiche(a, x) {
  FMAP = null; setTimeout(() => fillEnv(a), 0);
  bindAgences(a);
  if ($('#unret')) $('#unret').onclick = async () => { await STORE.update('annonces/' + a.id, { statut: null, statutManuel: true, retireeLe: null, retireeMotif: null }); toast('Annonce remise dans les annonces actives'); };
  const id = a.id, s = x.secteur;
  $('#fsel').onchange = e => { e.target.checked ? SEL.add(id) : SEL.delete(id); saveSel(); route(true); };
  $('[data-pdf1]').onclick = () => printSel([id], 'detail');
  $('#tomap').onclick = () => { setTimeout(() => { const m = MAP.mk && MAP.mk[id]; if (m) { MAP.map.setView(m.getLatLng(), 15); m.openPopup(); } }, 400); };
  if ($('#avbtn')) $('#avbtn').onclick = () => toggleAvis(id);
  $$('[data-st]').forEach(b => b.onclick = async () => { const cur = markOf(id, ME.key), v = cur === b.dataset.st ? '' : b.dataset.st; await STORE.set(`marks/${id}/${ME.key}`, v ? { s: v, t: Date.now() } : null); if (v === 'rej' && isDuo() && avis(id, ME.key)) await toggleAvis(id, false); toast(v === 'fav' ? 'Ajouté à tes favoris' : v === 'rej' ? 'Rejeté (reste consultable)' : 'Avis retiré'); });
  $('#edit').onclick = () => { $('#f-edit').hidden = !$('#f-edit').hidden; };
  $('#f-edit').onsubmit = async e => {
    e.preventDefault(); const up = {}, champs = Object.assign({}, a.champs || {});
    FIELDS.forEach(([k, , t]) => { const el = $('#e-' + k); let v = t === 'n' ? (el.value === '' ? null : +el.value) : fromSel(el.value); if (k === 'viager' && v == null) v = null; if (JSON.stringify(v ?? null) !== JSON.stringify(a[k] ?? null)) { up[k] = v; champs[k] = 'saisi'; } });
    ['commune', 'quartier', 'titre'].forEach(k => { const v = $('#e-' + k).value || null; if (v !== (a[k] || null)) { up[k] = v; champs[k] = 'saisi'; } });
    if (up.prix != null) { const ph = Object.assign({}, a.prixHist || {}); ph['p' + Date.now()] = { t: Date.now(), prix: up.prix, site: 'saisie' }; up.prixHist = ph; }
    if (!Object.keys(up).length) { toast('Aucun changement'); return; }
    up.champs = champs; up.maj = { by: ME.name, t: Date.now() };
    await STORE.update('annonces/' + id, up); logj('a corrigé ' + Object.keys(up).filter(k => !['champs', 'maj', 'prixHist'].includes(k)).join(', '), id); toast('Corrections enregistrées');
  };
  $('#f-link').onsubmit = async e => {
    e.preventDefault(); const url = E.cleanUrl($('#lk-url').value), prix = +$('#lk-prix').value || null, site = E.platform(url);
    const L2 = Object.assign({}, a.liens || {}); const key = Object.keys(L2).find(k => L2[k].url === url) || 'l' + Date.now();
    const old = L2[key]; L2[key] = { site, url, prix: prix || (old && old.prix) || null, vu: Date.now(), by: ME.name };
    const up = { liens: L2 };
    if (prix && (!old || old.prix !== prix)) { const ph = Object.assign({}, a.prixHist || {}); ph['p' + Date.now()] = { t: Date.now(), prix, site }; up.prixHist = ph; }
    await STORE.update('annonces/' + id, up); logj('a ajouté un lien ' + site, id); toast('Lien enregistré');
  };
  // adresse
  const inp = $('#addr'), box = $('#addr-sugg'), msg = t => $('#addr-msg').textContent = t;
  let SUG = [];
  const show = arr => { SUG = arr; box.innerHTML = arr.map((p, i) => `<button type="button" data-i="${i}"><span>${esc(p.label)}</span><small>${esc((p.cp || '') + ' ' + (p.commune || ''))}${p.note ? ' · ' + esc(p.note) : ''}</small></button>`).join(''); box.hidden = !arr.length; $$('button', box).forEach(b => b.onclick = () => saveAddr(SUG[+b.dataset.i])); };
  const search = async () => { const q = inp.value.trim(); if (q.length < 3) { show([]); return; } try { await banReady(); } catch (e) { msg('Base d\'adresses indisponible : vérifie la connexion.'); return; } const r = E.searchAddr(q); if (!r.length) msg('Adresse introuvable dans la base (Nîmes et 16 km autour). Vérifie l\'orthographe ou saisis des coordonnées GPS.'); show(r); };
  let tm; inp.oninput = () => { clearTimeout(tm); tm = setTimeout(search, 250); };
  $('#addr-go').onclick = search;
  inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); if (SUG[0]) saveAddr(SUG[0]); else search(); } };
  async function saveAddr(p) {
    show([]); const g = { label: p.label, lat: +p.lat.toFixed(6), lon: +p.lon.toFixed(6), gps: !!p.gps, note: p.note || '', insee: p.insee || '', by: ME.name, t: Date.now() };
    const up = { adresseGeo: g, adresse: p.label };
    const com = REF.communes.find(c => c.insee === p.insee); if (com && com.c !== a.commune) up.commune = com.c;
    await STORE.update('annonces/' + id, up); logj('a saisi l\'adresse exacte', id); toast('Adresse enregistrée : analyse recalculée');
  }
  if ($('#addr-del')) $('#addr-del').onclick = async () => { await STORE.update('annonces/' + id, { adresseGeo: null, adresse: null }); toast('Adresse effacée'); };
  // contact
  $('#ct-edit').onclick = () => $('#f-ct').hidden = !$('#f-ct').hidden;
  $('#f-ct').onsubmit = async e => { e.preventDefault(); const up = {}; ['agence', 'agent', 'tel', 'email', 'ref'].forEach(k => up[k] = $('#c-' + k).value.trim() || null); const ch = Object.assign({}, a.champs || {}); Object.keys(up).forEach(k => ch[k] = 'saisi'); up.champs = ch; up.maj = { by: ME.name, t: Date.now() }; await STORE.update('annonces/' + id, up); logj('a modifié le contact', id); toast('Contact enregistré'); };
  // visites, notes
  $('#v-date').value = new Date().toISOString().slice(0, 10);
  $('#f-vis').onsubmit = async e => { e.preventDefault(); await STORE.push('visites/' + id, { by: ME.name, k: ME.key, date: $('#v-date').value, txt: $('#v-txt').value.trim(), t: Date.now() }); logj('a noté une visite', id); toast('Visite enregistrée'); };
  $$('[data-delvis]').forEach(b => b.onclick = () => STORE.remove(`visites/${id}/${b.dataset.delvis}`));
  $('#f-note').onsubmit = async e => { e.preventDefault(); const t = $('#n-txt').value.trim(); if (!t) return; await STORE.push('notes/' + id, { by: ME.name, k: ME.key, t: Date.now(), txt: t }); toast('Note ajoutée'); };
  $$('[data-delnote]').forEach(b => b.onclick = () => STORE.remove(`notes/${id}/${b.dataset.delnote}`));
  // photo
  $('#ph-file').onchange = async e => { const f = e.target.files[0]; if (!f) return; const d = await shrinkImage(URL.createObjectURL(f)); await STORE.set('photos/' + id, d); toast('Photo enregistrée'); };
  $('#ph-go').onclick = async () => { const u = $('#ph-url').value.trim(); if (!/^https?:\/\//.test(u)) return; await STORE.update('annonces/' + id, { photoUrl: u }); await STORE.set('photos/' + id, null); toast('Photo enregistrée'); };
  // mini-carte
  if (s && x.loc) {
    const mm = L.map('minimap', { zoomControl: true, scrollWheelZoom: false, attributionControl: false }).setView([x.loc.lat, x.loc.lon], x.loc.prec === 'commune' ? 13 : 15); FMAP = mm;
    baseLayers()['Plan IGN'].addTo(mm); const g = L.layerGroup().addTo(mm); overlayZones(g); overlayPoints(g);
    if (x.loc.r >= 300) L.circle([x.loc.lat, x.loc.lon], { radius: x.loc.r, color: '#3C5C8F', weight: 1.5, dashArray: '5 5', fillOpacity: .06 }).addTo(mm);
    L.marker([x.loc.lat, x.loc.lon], { icon: pinIcon(a, shortId(a.id)) }).addTo(mm);
    REF.jo.forEach(j => L.circleMarker([j.lat, j.lon], { radius: 6, color: '#fff', weight: 2, fillColor: JOC[j.av], fillOpacity: 1 }).bindTooltip(`Jo · ${esc(j.n)} : ${esc(j.av)}`).addTo(mm));
  }
  bindSelbar();
}
let BANP = null;
function banReady() { if (!BANP) BANP = fetch('data/adresses.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(d => E.loadBan(d)).catch(e => { BANP = null; throw e; }); return BANP; }
function shrinkImage(src, max = 900) {
  return new Promise((ok, ko) => { const img = new Image(); img.crossOrigin = 'anonymous'; img.onload = () => { const k = Math.min(1, max / img.width); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); try { ok(c.toDataURL('image/jpeg', .74)); } catch (e) { ko(e); } }; img.onerror = ko; img.src = src; });
}

/* ================================================================ classement */
const CELL = v => v == null ? 'c-u' : v >= .75 ? 'c-g' : v >= .4 ? 'c-w' : 'c-b';
function vClassement() {
  const all = list(), res = all.filter(a => passes(a, Object.assign({}, F, { sort: 'score' })));
  const sc = a => an(a).score; res.sort((p, q) => sc(q) - sc(p));
  const ok = res.filter(a => !an(a).elimKo.length), ko = res.filter(a => an(a).elimKo.length);
  const P0 = (an(res[0] || all[0] || { id: '_' }) || {}).parts || [];
  const W = poids(), wv = p => W[p.k] != null ? +W[p.k] : p.w, tot = P0.reduce((t, p) => t + wv(p), 0) || 1;
  const SN = { LS: 'La Salle', ST: 'St-Stan.', SV: 'St-Vinc.' };
  const part = (a, k) => (an(a).parts || []).find(p => p.k === k) || {};
  const td = (a, k, txt, title, unk) => { const p = part(a, k); return `<td class="cc ${unk ? 'c-u' : CELL(p.v)}" title="${esc(title || p.label || '')}">${txt}</td>`; };
  const row = (a, i) => { const x = an(a), s = x.secteur; const v = s ? s.verdict : 'Non localisé';
    const elimTxt = x.elimKo.length ? '✕ ' + x.elimKo.join(', ') : x.elimInconnu.length ? '? ' + x.elimInconnu.length + ' à vérifier' : '✓';
    return `<tr data-href="#fiche/${encodeURIComponent(a.id)}">
      <td class="rk">${i + 1}</td>
      <td class="th">${photo(a.id) ? `<img src="${esc(photo(a.id))}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}</td>
      <td class="nm"><b>${esc(a.id)}</b><small>${esc(lieu(a))}</small></td>
      <td class="sc"><span class="score ${scoreCls(x.score)}">${x.score}</span><i class="sbar"><em style="width:${x.score}%"></em></i></td>
      <td class="cc ${x.elimKo.length ? 'c-b' : x.elimInconnu.length ? 'c-w' : 'c-g'}" title="${esc([...x.elimKo.map(t => 'Non : ' + t), ...x.elimInconnu.map(t => 'À vérifier : ' + t)].join(' · ') || 'Tous remplis')}">${esc(elimTxt)}</td>
      ${td(a, 'secteur', `<span class="dot" style="background:${VCOL[v] || '#999'}"></span>${esc(v === 'Vigilance renforcée' ? 'Vigilance' : v === 'À voir sur place' ? 'À voir' : v)}`, s ? s.raisons.join(' · ') : '')}
      ${td(a, 'julia', s && s.julia[0] && s.julia[0].min ? `~${s.julia[0].min} min<small>${SN[s.julia[0].k]}</small>` : '—')}
      ${td(a, 'rt', s && s.rt ? `${s.rt[0]}–${s.rt[1]} min` : '—')}
      ${td(a, 'prix', `${nf.format(Math.round(prixActuel(a) / 1000))} k€${liens(a).length > 1 ? `<small>${liens(a).length} liens</small>` : ''}`)}
      ${td(a, 'chambres', `${a.chambres ?? '?'}${a.espacePlus ? '+1' : ''}`)}
      <td class="cc ${a.wc >= 2 ? 'c-g' : a.wc == null ? 'c-u' : 'c-b'}">${a.wc ?? '?'}</td>
      ${td(a, 'piscine', a.piscine === true ? 'oui' : a.piscine === 'hors-sol' ? 'hors-sol' : a.piscine === false ? 'non' : '?', '', a.piscine == null)}
      ${td(a, 'clim', a.clim === 'réversible' ? 'rév.' : a.clim === 'oui' ? 'oui' : a.clim === 'non' ? 'non' : '?', '', a.clim == null)}
      ${td(a, 'parking', [a.garage === true ? 'garage' : '', a.places ? a.places + ' pl.' : ''].filter(Boolean).join(' + ') || '?', '', a.garage == null && !a.places)}
      ${td(a, 'terrain', a.terrain ? nf.format(a.terrain) + ' m²' : '?', '', !a.terrain)}
      <td class="cc">${a.surface ? a.surface + ' m²' : '?'}</td>
      <td class="av">${marksHtml(a.id) || ''}</td></tr>`; };
  const head = `<thead><tr><th>#</th><th></th><th>Annonce</th><th>Score</th><th>Éliminatoires</th><th>Secteur</th><th>Julia</th><th>503e RT</th><th>Prix</th><th>Ch.</th><th>WC</th><th>Piscine</th><th>Clim</th><th>Stationnement</th><th>Terrain</th><th>Surface</th><th>Avis</th></tr></thead>`;
  $('#app').innerHTML = `<div class="wrap">
  <div class="page-h"><div><div class="eyebrow">Selon nos critères</div><h1>Classement</h1></div><div class="row"><button class="btn" id="cl-pdf">PDF du classement</button><button class="btn" id="cl-w" aria-expanded="false">Pondération</button></div></div>
  <p class="muted" style="margin-top:0">Score sur 100 calculé à partir des critères du brief, de la sécurité du secteur et des trajets estimés par le modèle de la Boussole. Chaque case est colorée selon la note du critère : <span class="cc c-g lg">bon</span> <span class="cc c-w lg">moyen</span> <span class="cc c-b lg">faible</span> <span class="cc c-u lg">inconnu</span>. Les filtres de l'onglet Annonces s'appliquent (${res.length} annonce${res.length > 1 ? 's' : ''}).</p>
  ${filterBarHtml()}
  <div class="card pad weights" id="weights" hidden>
    <div class="sec-h"><h2>Pondération de ${esc(ME.name)}</h2><button class="btn sm ghost" id="w-reset">Revenir aux poids d'origine</button></div>
    <p class="small muted" style="margin-top:0">Chaque personne a ses propres poids, enregistrés dans la base. Le total est ramené à 100.</p>
    <div class="wgrid">${P0.map(p => `<label class="wrow"><span>${esc(p.label)}</span><input type="range" min="0" max="40" step="1" value="${wv(p)}" data-w="${p.k}" aria-label="Poids : ${esc(p.label)}"><b>${Math.round(100 * wv(p) / tot)} %</b></label>`).join('')}</div>
  </div>
  ${!res.length ? '<div class="card empty">Aucune annonce.</div>' : `
  <h2 class="h-sec">Respectent les critères éliminatoires <span class="muted">(${ok.length})</span></h2>
  <div class="tablebox"><table class="tbl rank">${head}<tbody>${ok.map(row).join('')}</tbody></table></div>
  ${ko.length ? `<h2 class="h-sec">Un critère éliminatoire en défaut <span class="muted">(${ko.length})</span></h2>
  <div class="tablebox"><table class="tbl rank ko">${head}<tbody>${ko.map((a, i) => row(a, ok.length + i)).join('')}</tbody></table></div>` : ''}`}
  <div class="card pad" style="margin-top:16px"><div class="sec-h"><h2>Comment le score est calculé</h2></div>
    <div class="zl">${P0.map(p => `<div><span>${esc(p.label)}</span><span>${Math.round(100 * wv(p) / tot)} %</span></div>`).join('')}</div>
    <p class="small muted">Éliminatoires : tous remplis = 100 % du poids, un critère inconnu = 60 %, un critère non rempli = 0 % (et l'annonce passe dans le second tableau). Secteur : favorable 100 %, à voir 60 %, vigilance renforcée 15 %. Julia : 100 % à 20 min, 0 % à 45 min. Mathieu : 100 % à 15 min, 0 % à 40 min. Prix : 100 % à 280 000 €, 0 % à 420 000 €. Terrain : 100 % à partir de 800 m².</p></div>
  </div>`;
  $$('tr[data-href]').forEach(r => r.onclick = () => location.hash = r.dataset.href);
  $('#cl-w').onclick = () => { const w = $('#weights'); w.hidden = !w.hidden; $('#cl-w').setAttribute('aria-expanded', !w.hidden); };
  let tm; $$('[data-w]').forEach(i => i.oninput = () => { i.nextElementSibling.textContent = i.value; clearTimeout(tm); tm = setTimeout(async () => { const Wn = Object.assign({}, poids()); $$('[data-w]').forEach(j => Wn[j.dataset.w] = +j.value); await STORE.update('users/' + ME.key, { poids: Wn }); for (const id in AN) delete AN[id]; vClassement(); $('#weights').hidden = false; }, 500); });
  $('#w-reset').onclick = async () => { await STORE.set('users/' + ME.key + '/poids', null); for (const id in AN) delete AN[id]; vClassement(); };
  $('#cl-pdf').onclick = () => printRank([...ok, ...ko]);
  bindFilterBar(vClassement);
}
function printRank(arr) {
  const today = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const W = poids();
  $('#print-root').innerHTML = `<div class="pr-page"><div class="pr-band"><b>MAISONS NÎMES</b><span>Classement · pondération de ${esc(ME.name)} · ${today}</span></div>
  <table style="margin-top:8px"><thead><tr><th>#</th><th>Annonce</th><th>Score</th><th>Prix</th><th>Secteur</th><th>Julia</th><th>503e</th><th>Ch. · WC</th><th>Piscine · clim</th><th>Stationnement</th><th>Terrain</th><th>Éliminatoires</th></tr></thead><tbody>
  ${arr.map((a, i) => { const x = an(a), s = x.secteur; return `<tr${x.elimKo.length ? ' style="color:#888"' : ''}><td>${i + 1}</td><td><b>${esc(a.id)}</b><br>${esc(lieu(a))}</td><td><b>${x.score}</b></td><td>${eur(prixActuel(a))}</td><td>${esc(s ? s.verdict : 'Non localisé')}</td><td>${s && s.julia[0] && s.julia[0].min ? '~' + s.julia[0].min + ' min' : '—'}</td><td>${s && s.rt ? s.rt.join('–') + ' min' : '—'}</td><td>${a.chambres ?? '?'}${a.espacePlus ? '+1' : ''} · ${a.wc ?? '?'}</td><td>${a.piscine === true ? 'oui' : a.piscine || '?'} · ${a.clim || '?'}</td><td>${[a.garage === true ? 'garage' : '', a.places ? a.places + ' pl.' : ''].filter(Boolean).join(' + ') || '?'}</td><td>${a.terrain ? nf.format(a.terrain) + ' m²' : '?'}</td><td>${x.elimKo.length ? '✕ ' + esc(x.elimKo.join(', ')) : x.elimInconnu.length ? '? ' + esc(x.elimInconnu.join(', ')) : '✓'}</td></tr>`; }).join('')}
  </tbody></table><p class="pr-foot">Poids : ${(an(arr[0]).parts || []).map(p => esc(p.label) + ' ' + (W[p.k] != null ? W[p.k] : p.w)).join(' · ')}.</p></div>`;
  openPreview(arr.length);
}

/* ================================================================ synthèse */
function vSynthese() {
  const all = list().filter(a => a.statut !== 'retiree'), act = all.filter(a => markOf(a.id, 'mathieu') !== 'rej' || markOf(a.id, 'julia') !== 'rej');
  const favM = all.filter(a => markOf(a.id, 'mathieu') === 'fav'), favJ = all.filter(a => markOf(a.id, 'julia') === 'fav');
  const com = all.filter(a => markOf(a.id, 'mathieu') === 'fav' && markOf(a.id, 'julia') === 'fav');
  const dis = all.filter(a => { const m = markOf(a.id, 'mathieu'), j = markOf(a.id, 'julia'); return (m === 'fav' && j === 'rej') || (m === 'rej' && j === 'fav'); });
  const vis = all.filter(a => Object.keys(DB.visites[a.id] || {}).length);
  const prec = all.filter(a => { const l = an(a).loc; return l && (l.prec === 'adresse' || l.prec === 'gps'); });
  const nonloc = all.filter(a => !an(a).loc);
  const bars = (rows, max) => `<div class="bars">${rows.map(([l, n, t]) => `<div class="bar"><span>${esc(l)}</span><i><em style="width:${max ? Math.round(100 * n / max) : 0}%"></em></i><span class="num">${t ?? n}</span></div>`).join('')}</div>`;
  const byCom = {}; all.forEach(a => { const c = comName(a.commune); byCom[c] = byCom[c] || []; byCom[c].push(a); });
  const comRows = Object.entries(byCom).sort((p, q) => q[1].length - p[1].length).map(([c, arr]) => [c, arr.length, `${arr.length} · ${eur(median(arr.map(prixActuel)))}`]);
  const vc = {}; all.forEach(a => { const v = verdictOf(a); vc[v] = (vc[v] || 0) + 1; });
  const pct = f => all.length ? Math.round(100 * all.filter(f).length / all.length) : 0;
  const crit = [['Prix ≤ 400 000 €', a => prixActuel(a) <= 400000], ['4 chambres ou plus', a => a.chambres >= 4], ['2 WC ou plus', a => a.wc >= 2], ['Piscine', a => a.piscine === true], ['Garage', a => a.garage === true], ['2 places ou plus', a => a.places >= 2], ['Clim réversible', a => a.clim === 'réversible'], ['Cave / sous-sol', a => !!a.cave], ['Plain-pied', a => a.plainpied === true], ['Sans travaux', a => a.travaux === 'aucun'], ['Aucun critère éliminatoire en défaut', a => !an(a).elimKo.length]];
  const top = sorted(all.slice()).slice(0, 0); const best = all.slice().sort((p, q) => an(q).score - an(p).score).slice(0, 10);
  const selA = [...SEL].map(ann).filter(Boolean);
  const mini = arr => arr.length ? arr.map(a => `<a class="lk" href="#fiche/${encodeURIComponent(a.id)}">${esc(a.id)} <em>${eur(prixActuel(a))}</em></a>`).join('') : '<span class="small muted">Aucune</span>';
  $('#app').innerHTML = `<div class="wrap"><div class="page-h"><div><div class="eyebrow">Vue d'ensemble</div><h1>Synthèse</h1></div><div class="row"><button class="btn" id="pdf-all-s">PDF synthétique (tout)</button></div></div>
  <div class="kpis">
    <div class="kpi"><b>${all.length}</b><span>annonces dans le corpus</span></div>
    <div class="kpi"><b>${favM.length} · ${favJ.length}</b><span>favoris Mathieu · Julia</span></div>
    <div class="kpi"><b>${com.length}</b><span>favoris communs</span></div>
    <div class="kpi"><b>${dis.length}</b><span>à discuter (désaccords)</span></div>
    <div class="kpi"><b>${vis.length}</b><span>biens visités</span></div>
    <div class="kpi"><b>${eur(median(all.map(prixActuel)))}</b><span>prix médian</span></div>
    <div class="kpi"><b>${nf.format(Math.round(median(all.map(a => an(a).m2)) || 0))} €</b><span>prix médian au m²</span></div>
    <div class="kpi"><b>${prec.length} / ${all.length}</b><span>adresses exactes connues</span></div>
  </div>
  ${selA.length ? `<div class="card pad" style="margin-top:16px"><div class="sec-h"><h2>Comparatif de la sélection (${selA.length})</h2><div class="row"><button class="btn sm" data-pdf="synth">PDF synthétique</button><button class="btn sm" data-pdf="detail">PDF détaillé</button></div></div>${compareHtml(selA)}</div>` : `<p class="small muted" style="margin-top:12px">Astuce : sélectionne des annonces dans la liste pour obtenir ici un comparatif côte à côte.</p>`}
  <div class="two" style="margin-top:16px">
    <div class="card pad"><div class="sec-h"><h2>Favoris communs</h2></div><div class="links">${mini(com)}</div><div class="sec-h" style="margin-top:14px"><h2>À discuter</h2></div><div class="links">${mini(dis)}</div>
      <div class="sec-h" style="margin-top:14px"><h2>Favoris de ${ME.key === 'julia' ? 'Mathieu' : 'Julia'} que je n'ai pas triés</h2></div><div class="links">${mini(all.filter(a => markOf(a.id, other()) === 'fav' && !markOf(a.id, ME.key)))}</div></div>
    <div class="card pad"><div class="sec-h"><h2>Par commune (nombre · prix médian)</h2></div>${bars(comRows, Math.max(...comRows.map(r => r[1]), 1))}
      <div class="sec-h" style="margin-top:14px"><h2>Verdict du secteur</h2></div>${bars(Object.entries(vc).map(([v, n]) => [v, n]), all.length)}</div>
    <div class="card pad"><div class="sec-h"><h2>Nos critères dans le corpus</h2></div>${bars(crit.map(([l, f]) => [l, pct(f), pct(f) + ' %']), 100)}</div>
    <div class="card pad"><div class="sec-h"><h2>Meilleurs scores</h2></div><div class="zl">${best.map(a => `<div><a href="#fiche/${encodeURIComponent(a.id)}"><b>${esc(a.id)}</b> · ${esc(lieu(a))}</a><span><span class="score ${scoreCls(an(a).score)}" style="height:24px">${an(a).score}</span></span></div>`).join('')}</div>
      <p class="small muted">Score sur 100 : critères éliminatoires (25), secteur (20), piscine (10), trajet de Julia (10), prix (10), chambres (8), clim (6), stationnement (6), terrain (5).</p></div>
  </div>
  <div class="card pad" style="margin-top:16px"><div class="sec-h"><h2>Points à compléter</h2></div><div class="zl">
    <div><span>Non localisées (quartier ou adresse à saisir)</span><span class="links">${mini(nonloc)}</span></div>
    <div><span>Sans photo</span><span class="links">${mini(all.filter(a => !photo(a.id)))}</span></div>
    <div><span>Nombre de WC inconnu</span><span class="links">${mini(all.filter(a => a.wc == null))}</span></div>
    <div><span>Clim : type inconnu</span><span class="links">${mini(all.filter(a => a.clim === 'oui'))}</span></div>
    <div><span>Critère éliminatoire en défaut</span><span class="links">${mini(all.filter(a => an(a).elimKo.length))}</span></div></div></div>
  </div>${selbarHtml()}`;
  $('#pdf-all-s').onclick = () => printSel(sorted(all.filter(a => passes(a, F))).map(a => a.id), 'synth');
  bindSelbar();
}
function compareHtml(arr) {
  const rows = [['Lieu', a => esc(lieu(a))], ['Prix', a => eur(prixActuel(a))], ['€/m²', a => an(a).m2 ? nf.format(an(a).m2) : '—'], ['Surface', a => m2(a.surface)], ['Terrain', a => m2(a.terrain)], ['Chambres', a => a.chambres ?? '—'], ['SdB + SdE', a => (a.sdb ?? '?') + ' + ' + (a.sde ?? '?')], ['WC', a => a.wc ?? '—'], ['Piscine', a => a.piscine === true ? 'oui' : a.piscine || '—'], ['Garage / places', a => (a.garage === true ? 'garage' : a.garage || '—') + (a.places ? ' · ' + a.places + ' pl.' : '')], ['Clim', a => a.clim || '—'], ['DPE', a => a.dpe || '—'], ['Secteur', a => verdictPill(a)], ['QPV le plus proche', a => { const s = an(a).secteur; return s && s.qpv ? s.qpv.d + ' m' : '—'; }], ['Julia (min)', a => { const s = an(a).secteur; return s && s.julia[0] && s.julia[0].min ? '~' + s.julia[0].min : '—'; }], ['503e RT (min)', a => { const s = an(a).secteur; return s && s.rt ? s.rt.join('–') : '—'; }], ['Score', a => `<span class="score ${scoreCls(an(a).score)}">${an(a).score}</span>`], ['Avis', a => marksHtml(a.id) || '—']];
  return `<div class="tablebox"><table class="tbl"><thead><tr><th></th>${arr.map(a => `<th><a href="#fiche/${encodeURIComponent(a.id)}">${esc(a.id)}</a></th>`).join('')}</tr></thead><tbody>${rows.map(([l, f]) => `<tr><td><b>${l}</b></td>${arr.map(a => `<td>${f(a)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

/* ================================================================ ajout */
let ADD = null;
function vAjout() {
  ADD = { url: '', text: '', parsed: null, photo: null, dup: null, src: '' };
  $('#app').innerHTML = `<div class="wrap"><div class="page-h"><div><div class="eyebrow">Enrichir le corpus</div><h1>Ajouter une annonce</h1></div></div>
  <div class="steps">
    <div class="card step"><h2><span class="n">1</span>Le lien de l'annonce</h2>
      <input class="inp" id="a-url" type="url" placeholder="https://www.leboncoin.fr/ad/ventes_immobilieres/…" autocomplete="off">
      <div id="a-urlmsg" class="small muted">Leboncoin, SeLoger, Bien'ici ou tout autre site.</div></div>
    <div class="card step"><h2><span class="n">2</span>Le contenu de l'annonce</h2>
      <div class="help">Les sites d'annonces bloquent la lecture automatique : l'app lit donc <b>une capture PDF de la page</b>, directement sur ton appareil (rien n'est envoyé ailleurs).
        <ul><li><b>Ordinateur</b> : ouvre l'annonce, déplie « Voir plus » (description, critères), puis <i>Imprimer → Enregistrer au format PDF</i>.</li>
        <li><b>iPhone</b> : <i>Partager → Imprimer</i>, écarte deux doigts sur l'aperçu, puis <i>Partager → Enregistrer dans Fichiers</i>.</li>
        <li><b>Android</b> : menu ⋮ → <i>Partager → Imprimer → Enregistrer en PDF</i>.</li>
        <li>Sinon : sélectionne tout le texte de la page, copie-le et colle-le ci-dessous.</li></ul></div>
      <label class="drop" id="drop" tabindex="0"><input type="file" id="a-pdf" accept="application/pdf,.pdf" hidden><b>Déposer le PDF ici</b><br><span class="small muted">ou cliquer pour le choisir</span></label>
      <details><summary class="small" style="cursor:pointer;font-weight:700">Coller le texte de l'annonce à la place</summary><textarea class="inp" id="a-text" rows="8" placeholder="Colle ici tout le texte de la page de l'annonce" style="margin-top:8px"></textarea><button class="btn sm" id="a-textgo" style="margin-top:6px">Analyser le texte</button></details>
      <div id="a-read" class="small"></div></div>
    <div class="card step" id="step3" hidden><h2><span class="n">3</span>Vérifier et enregistrer</h2><div id="a-review"></div></div>
  </div></div>`;
  const urlIn = $('#a-url');
  urlIn.oninput = () => {
    const u = E.cleanUrl(urlIn.value); ADD.url = u; const m = $('#a-urlmsg');
    if (!/^https?:\/\//.test(u)) { m.textContent = "Leboncoin, SeLoger, Bien'ici ou tout autre site."; return; }
    const found = list().find(a => liens(a).some(l => l.url === u));
    m.innerHTML = found ? `<span style="color:var(--bad)">Ce lien est déjà dans le corpus :</span> <a href="#fiche/${encodeURIComponent(found.id)}">${esc(found.id)}</a>` : `Plateforme : <b>${esc(E.platform(u))}</b>`;
    if (ADD.parsed) review();
  };
  const drop = $('#drop'), fi = $('#a-pdf');
  drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fi.click(); } };
  ['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('on'); }));
  ['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('on'); }));
  drop.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) readPdf(f); });
  fi.onchange = () => { if (fi.files[0]) readPdf(fi.files[0]); };
  $('#a-textgo').onclick = () => { const t = $('#a-text').value; if (t.trim().length < 50) { toast('Texte trop court'); return; } ADD.text = t; ADD.src = 'texte'; afterRead(); };
}
async function pdfLib() {
  if (!window.pdfjsLib) { await loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js'); window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'; }
  return window.pdfjsLib;
}
async function pdfToText(buf, withImage) {
  const lib = await pdfLib(); const doc = await lib.getDocument({ data: buf }).promise; let text = '', best = null;
  for (let p = 1; p <= Math.min(doc.numPages, 12); p++) {
    const page = await doc.getPage(p); const tc = await page.getTextContent(); let lastY = null, line = '';
    for (const it of tc.items) { const y = Math.round(it.transform[5]); if (lastY !== null && Math.abs(y - lastY) > 2) { text += line + '\n'; line = ''; } line += (line && !line.endsWith(' ') && !it.str.startsWith(' ') ? ' ' : '') + it.str; lastY = y; }
    text += line + '\n';
    if (withImage && p <= 3) { try { const im = await largestImage(lib, page); if (im && (!best || im.area > best.area)) best = im; } catch (e) { console.warn('image', e); } }
  }
  return { text, image: best && best.url };
}
async function largestImage(lib, page) {
  const ops = await page.getOperatorList(); let best = null;
  for (let i = 0; i < ops.fnArray.length; i++) {
    if (ops.fnArray[i] !== lib.OPS.paintImageXObject) continue;
    const name = ops.argsArray[i][0];
    const img = await new Promise(r => { const t = setTimeout(() => r(null), 1500); try { (name.startsWith('g_') ? page.commonObjs : page.objs).get(name, o => { clearTimeout(t); r(o); }); } catch (e) { clearTimeout(t); r(null); } });
    if (!img || !img.width || img.width < 220 || img.height < 150) continue;
    const ratio = img.width / img.height; if (ratio > 3.2 || ratio < .45) continue;
    const area = img.width * img.height; if (best && best.area >= area) continue;
    best = { area, img };
  }
  if (!best) return null;
  const { img } = best, c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const ctx = c.getContext('2d');
  if (img.bitmap) ctx.drawImage(img.bitmap, 0, 0);
  else if (img.data) { const id = ctx.createImageData(img.width, img.height); const d = img.data, n = img.width * img.height; if (d.length === n * 4) id.data.set(d); else if (d.length === n * 3) { for (let j = 0, k = 0; j < n; j++) { id.data[k++] = d[j * 3]; id.data[k++] = d[j * 3 + 1]; id.data[k++] = d[j * 3 + 2]; id.data[k++] = 255; } } else return null; ctx.putImageData(id, 0, 0); }
  else return null;
  const k = Math.min(1, 900 / c.width), o = document.createElement('canvas'); o.width = Math.round(c.width * k); o.height = Math.round(c.height * k); o.getContext('2d').drawImage(c, 0, 0, o.width, o.height);
  return { area: best.area, url: o.toDataURL('image/jpeg', .74) };
}
async function readPdf(file) {
  const st = $('#a-read'); st.innerHTML = 'Lecture du PDF…';
  try { const buf = await file.arrayBuffer(); const r = await pdfToText(buf, true); if (r.text.replace(/\s/g, '').length < 80) { st.innerHTML = '<div class="errbox">Ce PDF ne contient pas de texte lisible (image scannée ?). Utilise l\'impression « Enregistrer au format PDF » du navigateur, ou colle le texte.</div>'; return; } ADD.text = r.text; ADD.photo = r.image || null; ADD.src = 'pdf'; afterRead(); }
  catch (e) { console.warn(e); st.innerHTML = '<div class="errbox">Impossible de lire ce PDF. Essaie de le réenregistrer, ou colle le texte de l\'annonce.</div>'; }
}
function afterRead() {
  if (!ADD.url) { const m = ADD.text.match(/https?:\/\/(?:www\.)?(?:leboncoin\.fr|seloger\.com|bienici\.com)[^\s"<>]+/); if (m) { ADD.url = E.cleanUrl(m[0]); $('#a-url').value = ADD.url; } }
  ADD.parsed = E.parse(ADD.text, ADD.url, REF);
  $('#a-read').innerHTML = `<span style="color:var(--good)">✓ Texte lu (${nf.format(ADD.text.length)} caractères)${ADD.photo ? ', photo trouvée' : ''}.</span>`;
  review();
}
function review() {
  const p = ADD.parsed; if (!p) return;
  const tmp = Object.assign({ id: 'TMP' }, p); const dup = list().filter(a => E.similar(tmp, a));
  ADD.dup = dup[0] || null;
  const fv = (k) => p[k] == null ? '' : p[k];
  $('#step3').hidden = false;
  $('#a-review').innerHTML = `
    ${p.alertes.length ? `<div class="warnbox">${p.alertes.map(esc).join('<br>')}</div>` : ''}
    ${dup.length ? `<div class="warnbox"><b>Doublon probable</b> : ${dup.map(a => `<a href="#fiche/${encodeURIComponent(a.id)}">${esc(a.id)}</a> (${eur(prixActuel(a))}, ${a.surface || '?'} m², ${esc(lieu(a))})`).join(', ')}.<br>Tu peux rattacher ce lien à l'annonce existante (les prix des deux plateformes seront comparés), ou créer quand même une nouvelle annonce.</div>` : ''}
    <div class="row" style="align-items:flex-start">${ADD.photo ? `<img src="${ADD.photo}" alt="Photo trouvée dans le PDF" style="width:180px;border-radius:10px">` : '<div class="small muted">Aucune photo trouvée : tu pourras en ajouter une depuis la fiche.</div>'}
      <div class="grid" style="flex:1 1 280px"><div class="fld"><label for="r-titre">Titre</label><input class="inp" id="r-titre" value="${esc(p.titre || '')}"></div>
      <div class="row"><div class="fld" style="flex:1"><label for="r-commune">Commune</label><select class="inp" id="r-commune"><option value="">?</option>${REF.communes.map(c => `<option value="${c.c}" ${p.commune === c.c ? 'selected' : ''}>${esc(c.n)}</option>`).join('')}</select></div>
      <div class="fld" style="flex:1"><label for="r-quartier">Quartier (Nîmes)</label><select class="inp" id="r-quartier"><option value="">—</option>${REF.quartiers.map(q => `<option value="${q.c}" ${p.quartier === q.c ? 'selected' : ''}>${esc(q.n)}</option>`).join('')}</select></div></div>
      ${p.quartierTexte ? `<span class="small muted">Lu dans l'annonce : « ${esc(p.quartierTexte)} »</span>` : ''}</div></div>
    <div class="editgrid">${FIELDS.map(([k, l, t]) => `<div class="fld"><label for="r-${k}">${l}${p.champs[k] === 'déduit' ? ' ~' : ''}</label>${t === 'n' ? `<input class="inp" id="r-${k}" type="number" value="${esc(fv(k))}">` : `<select class="inp" id="r-${k}">${t.map(o => Array.isArray(o) ? o : [o, o || '?']).map(([v, lab]) => `<option value="${esc(v)}" ${toSel(p[k]) === v ? 'selected' : ''}>${esc(lab)}</option>`).join('')}</select>`}</div>`).join('')}
      ${[['agence', 'Agence'], ['agent', 'Agent'], ['tel', 'Téléphone'], ['ref', 'Référence']].map(([k, l]) => `<div class="fld"><label for="r-${k}">${l}</label><input class="inp" id="r-${k}" value="${esc(p[k] || '')}"></div>`).join('')}</div>
    <p class="small muted">Vérifie les valeurs lues (~ = déduit du texte). Les points d'interrogation pourront être complétés plus tard depuis la fiche.</p>
    <div class="row">${ADD.dup ? `<button class="btn primary" id="r-merge">Rattacher à ${esc(ADD.dup.id)}</button><button class="btn" id="r-save">Créer une nouvelle annonce</button>` : `<button class="btn primary" id="r-save">Enregistrer l'annonce</button>`}</div>`;
  $('#r-save').onclick = () => saveNew();
  if ($('#r-merge')) $('#r-merge').onclick = () => mergeInto(ADD.dup.id);
}
function readReview() {
  const p = Object.assign({}, ADD.parsed);
  FIELDS.forEach(([k, , t]) => { const el = $('#r-' + k); if (!el) return; const v = t === 'n' ? (el.value === '' ? null : +el.value) : fromSel(el.value); if (JSON.stringify(v ?? null) !== JSON.stringify(p[k] ?? null)) { p[k] = v; p.champs[k] = 'saisi'; } });
  ['titre', 'commune', 'quartier', 'agence', 'agent', 'tel', 'ref'].forEach(k => { const el = $('#r-' + k); if (el) p[k] = el.value.trim() || null; });
  return p;
}
async function saveNew() {
  if (!/^https?:\/\//.test(ADD.url)) { toast('Indique le lien de l\'annonce (étape 1).'); $('#a-url').focus(); return; }
  const p = readReview(); if (!p.commune) { toast('Indique la commune.'); return; }
  const id = E.makeId(p, Object.keys(DB.annonces), REF), now = Date.now(), site = E.platform(ADD.url);
  const rec = Object.assign({}, p, { by: ME.name, byKey: ME.key, created: now, source: ADD.src, liens: { l1: { site, url: ADD.url, prix: p.prix || null, vu: now, by: ME.name } }, prixHist: p.prix ? { p1: { t: now, prix: p.prix, site } } : null });
  delete rec.alertes; delete rec.plateforme;
  await STORE.set('annonces/' + id, rec); if (ADD.photo) await STORE.set('photos/' + id, ADD.photo);
  logj('a ajouté l\'annonce', id); toast(`Annonce ${id} ajoutée`); ADD = null; location.hash = '#fiche/' + encodeURIComponent(id);
}
async function mergeInto(id) {
  const a = ann(id), p = readReview(), site = E.platform(ADD.url), now = Date.now();
  const L2 = Object.assign({}, a.liens || {}); L2['l' + now] = { site, url: ADD.url, prix: p.prix || null, vu: now, by: ME.name };
  const ph = Object.assign({}, a.prixHist || {}); if (p.prix) ph['p' + now] = { t: now, prix: p.prix, site };
  const up = { liens: L2, prixHist: ph };
  ['agence', 'agent', 'tel', 'ref', 'wc', 'sdb', 'sde', 'clim', 'annee', 'dpe', 'places', 'cave', 'taxe'].forEach(k => { if (a[k] == null && p[k] != null) up[k] = p[k]; });  // complète sans écraser
  await STORE.update('annonces/' + id, up); if (ADD.photo && !photo(id)) await STORE.set('photos/' + id, ADD.photo);
  logj('a rattaché un lien ' + site, id); toast(`Lien rattaché à ${id}`); ADD = null; location.hash = '#fiche/' + encodeURIComponent(id);
}

/* ================================================================ réglages */
function vReglages() {
  $('#app').innerHTML = `<div class="wrap" style="max-width:860px"><div class="page-h"><div><div class="eyebrow">Profil et données</div><h1>Réglages</h1></div></div>
  <div class="grid">
    <div class="card pad grid"><div class="sec-h"><h2>Profil</h2></div><div class="row">${avatar(ME.key, ME.name)}<b>${esc(ME.name)}</b><button class="btn sm" id="chg">Changer de personne</button></div>
      <div class="row"><span class="small">Thème :</span><div class="seg" role="group">${[['', 'Auto'], ['light', 'Clair'], ['dark', 'Sombre']].map(([v, l]) => `<button data-th="${v}" aria-pressed="${(LS.get('mn-theme', '') === v)}">${l}</button>`).join('')}</div></div></div>
    <div class="card pad grid"><div class="sec-h"><h2>Mise à jour des annonces</h2></div>
      <p class="small" style="margin:0">Pour appliquer un fichier de mise à jour fourni par Claude (annonces retirées des sites, nouveaux prix, agences et agents). Seuls ces éléments sont modifiés : favoris, rejets, notes, visites, carnets, adresses saisies et annonces ajoutées par vous restent intacts.</p>
      <div class="row"><label class="btn primary">Choisir le fichier de mise à jour<input type="file" id="maj" accept=".json,application/json" hidden></label></div>
      <div id="maj-out" class="small"></div>
      ${Object.keys(DB.majs || {}).length ? `<p class="small muted" style="margin:0">Mises à jour déjà appliquées : ${Object.entries(DB.majs).map(([k, v]) => esc(k) + ' (' + esc(v.by) + ', ' + dfmt(v.t) + ')').join(' · ')}</p>` : ''}</div>
    <div class="card pad grid"><div class="sec-h"><h2>Base partagée</h2></div>
      <p class="small" style="margin:0">${STORE.demo ? '<b>Mode démonstration</b> : les données restent dans ce navigateur.' : 'Connecté à la base familiale (Firebase).'} ${Object.keys(DB.annonces).length} annonces.</p>
      <div class="row"><button class="btn" id="exp">Exporter une sauvegarde (JSON)</button><label class="btn">Importer un fichier JSON<input type="file" id="imp" accept=".json,application/json" hidden></label></div>
      <p class="small muted" style="margin:0">L'import ajoute les annonces absentes et complète les existantes ; il n'efface rien. C'est aussi ainsi que se charge le corpus de départ.</p>
      <div class="row"><button class="btn ghost" id="logout">Oublier le code sur cet appareil</button></div></div>
    <div class="card pad"><div class="sec-h"><h2>Méthode</h2></div>
      <details class="small"><summary style="cursor:pointer;font-weight:700">Comment le secteur est évalué</summary><ul class="av">
        <li><b>Ta cartographie sécuritaire</b> : 23 zones notées. Les 6 quartiers prioritaires suivent leurs contours officiels ; Castanet, Camplanier et Courbessac sont replacés sur leur lieu-dit IGN.</li>
        <li><b>Règle de la synthèse de Jo</b> : à moins de 550 m d'un quartier prioritaire, le secteur passe en « vigilance renforcée ». De même pour une zone notée 5 ou plus à moins de 800 m (règle de la Boussole), ou un secteur que Jo juge en « méfiance » ou pire à moins de 600 m.</li>
        <li><b>Favorable</b> : secteur cité positivement par Jo (bien ou très bien) à moins de 900 m, sans zone notée 3 ou plus à moins de 800 m.</li>
        <li><b>Communes</b> : délinquance enregistrée 2025 (document « Secteurs logement ») comparée à la moyenne française (48,4 faits pour 1 000 habitants).</li>
        <li><b>Trajets</b> : modèle d'estimation de la Boussole (relevés Google Maps d'un mardi scolaire, interpolés). Erreur moyenne 1,5 à 2,5 min en voiture.</li>
        <li>Sans adresse exacte, l'analyse se fait au centre du quartier (±800 m) ou de la commune.</li></ul></details>
      <details class="small"><summary style="cursor:pointer;font-weight:700">Score sur 100</summary><p>Critères éliminatoires (25), secteur (20), piscine (10), trajet de Julia (10), prix (10), chambres (8), clim (6), stationnement (6), terrain (5). C'est une aide au tri, pas un verdict.</p></details></div>
  </div></div>`;
  $('#chg').onclick = () => { LS.del('mn-me'); ME = null; vLogin('who'); };
  $('#maj').onchange = async e => {
    const f = e.target.files[0]; if (!f) return; const out = $('#maj-out'); let d;
    try { d = JSON.parse(await f.text()); if (d.type !== 'maj' || !d.annonces) throw new Error('ce fichier n\'est pas une mise à jour'); } catch (er) { out.innerHTML = '<span style="color:var(--bad)">Fichier refusé : ' + esc(er.message) + '</span>'; return; }
    const r = majPreview(d);
    out.innerHTML = `<div class="card pad" style="background:var(--surface-2,var(--bg))"><b>Mise à jour « ${esc(d.id || '')} » (vérification du ${esc(d.date || '')})</b><ul class="av">
      <li>${r.retirer.length} annonce(s) à retirer : ${r.retirer.map(esc).join(', ') || '—'}</li>
      ${r.reactiver.length ? `<li>${r.reactiver.length} annonce(s) de nouveau en ligne : ${r.reactiver.map(esc).join(', ')}</li>` : ''}
      <li>${r.liensOff.length} lien(s) désactivé(s) sur un site${r.liensOff.length ? ' : ' + [...new Set(r.liensOff)].map(esc).join(', ') : ''}</li>
      <li>${r.prix.length} prix modifié(s)${r.prix.length ? ' : ' + r.prix.map(esc).join(' · ') : ''}</li>
      <li>${r.contacts} lien(s) complété(s) avec l'agence ou l'agent</li>
      ${r.absentes.length ? `<li class="muted">${r.absentes.length} annonce(s) du fichier absentes de votre base (ignorées) : ${r.absentes.map(esc).join(', ')}</li>` : ''}
      ${r.nonVerif.length ? `<li class="muted">Non vérifiées par ce fichier (ajoutées depuis, à me signaler) : ${r.nonVerif.map(esc).join(', ')}</li>` : ''}</ul>
      <button class="btn primary" id="maj-go">Appliquer la mise à jour</button></div>`;
    $('#maj-go').onclick = async () => { $('#maj-go').disabled = true; $('#maj-go').textContent = 'Application…'; const n = await majApply(d); toast('Mise à jour appliquée'); out.innerHTML = `<span style="color:var(--good)">✓ Mise à jour appliquée (${n} modification${n > 1 ? 's' : ''}).</span>`; };
  };
  $$('[data-th]').forEach(b => b.onclick = () => { LS.set('mn-theme', b.dataset.th); applyTheme(); vReglages(); });
  $('#logout').onclick = () => { if (!confirm('Oublier le code familial sur cet appareil ?')) return; LS.del('mn-hash'); LS.del('mn-me'); location.reload(); };
  $('#exp').onclick = () => { const data = { app: 'maisons-nimes', exporte: new Date().toISOString(), par: ME.name, annonces: DB.annonces, photos: DB.photos, marks: DB.marks, notes: DB.notes, visites: DB.visites, avisiter: DB.avisiter, prio: DB.prio, bilans: DB.bilans, prioVis: DB.prioVis }; const b = new Blob([JSON.stringify(data)], { type: 'application/json' }); const u = URL.createObjectURL(b); const l = document.createElement('a'); l.href = u; l.download = 'maisons-nimes-' + new Date().toISOString().slice(0, 10) + '.json'; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000); };
  $('#imp').onchange = async e => {
    const f = e.target.files[0]; if (!f) return; let d; try { d = JSON.parse(await f.text()); } catch (er) { toast('Fichier illisible'); return; }
    const A = d.annonces || {}; let n = 0, m = 0;
    for (const [id, a] of Object.entries(A)) { if (!DB.annonces[id]) { await STORE.set('annonces/' + id, a); n++; } else { const up = {}; for (const k in a) if (DB.annonces[id][k] == null && a[k] != null) up[k] = a[k]; if (Object.keys(up).length) { await STORE.update('annonces/' + id, up); m++; } } }
    for (const [id, p] of Object.entries(d.photos || {})) if (!DB.photos[id]) await STORE.set('photos/' + id, p);
    for (const pk of ['prio', 'prioVis']) for (const [k2, v2] of Object.entries(d[pk] || {})) if (!(DB[pk] || {})[k2]) await STORE.set(pk + '/' + k2, v2);
    for (const k of ['marks', 'notes', 'visites', 'avisiter', 'bilans']) for (const [id, v] of Object.entries(d[k] || {})) for (const [s, x] of Object.entries(v || {})) if (!((DB[k][id] || {})[s])) await STORE.set(`${k}/${id}/${s}`, x);
    logj(`a importé ${n} annonces`); toast(`${n} annonces ajoutées, ${m} complétées`);
  };
}
function applyTheme() { const t = LS.get('mn-theme', ''); if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; }

/* ================================================================ PDF (impression) */
function printSel(ids, mode) {
  const arr = ids.map(ann).filter(Boolean); if (!arr.length) { toast('Aucune annonce sélectionnée'); return; }
  const today = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const band = t => `<div class="pr-band"><b>MAISONS NÎMES</b><span>${esc(t)} · ${today}</span></div>`;
  const vp = a => { const v = verdictOf(a); return `<span class="pill ${VCLS[v] || 'p-neu'}">${esc(v)}</span>`; };
  const eqp = a => [a.piscine === true ? 'piscine' : a.piscine === 'hors-sol' ? 'piscine hors-sol' : '', a.garage === true ? 'garage' : a.garage ? 'garage ou place' : '', a.places ? a.places + ' pl.' : '', a.clim ? 'clim ' + (a.clim === 'réversible' ? 'rév.' : a.clim) : '', a.cave ? 'cave' : '', a.plainpied === true ? 'plain-pied' : ''].filter(Boolean).join(', ') || '—';
  const avisTxt = a => usersList().filter(u => markOf(a.id, u.k)).map(u => `${u.n} : ${markOf(a.id, u.k) === 'fav' ? '★' : '✕'}`).join(' · ') || '—';
  const linkTxt = a => liens(a).map(l => `<a href="${esc(l.url)}">${esc(l.site)}</a> ${l.prix ? eur(l.prix) : ''}${l.best ? ' (moins cher)' : ''}`).join(' · ');
  let html = '';
  if (mode === 'synth') {
    html = `<div class="pr-page">${band('Synthèse de ' + arr.length + ' annonce' + (arr.length > 1 ? 's' : ''))}
      <table style="margin-top:8px"><thead><tr><th></th><th>Annonce</th><th>Prix</th><th>Surface · ch. · terrain</th><th>WC · SdB/SdE</th><th>Équipements</th><th>Secteur</th><th>Trajets</th><th>Score</th><th>Avis</th></tr></thead><tbody>
      ${arr.map(a => { const x = an(a), s = x.secteur; return `<tr><td>${photo(a.id) ? `<img class="pr-thumb" src="${esc(photo(a.id))}" referrerpolicy="no-referrer">` : ''}</td><td><b>${esc(a.id)}</b><br>${esc(lieu(a))}<br><span style="font-size:7.5pt">${linkTxt(a)}</span></td><td><b>${eur(prixActuel(a))}</b>${x.m2 ? '<br>' + nf.format(x.m2) + ' €/m²' : ''}</td><td>${a.surface || '?'} m² · ${a.chambres ?? '?'} ch.<br>terrain ${a.terrain ? nf.format(a.terrain) + ' m²' : '?'}</td><td>${a.wc ?? '?'} WC<br>${a.sdb ?? '?'} SdB · ${a.sde ?? '?'} SdE</td><td>${esc(eqp(a))}${a.dpe ? '<br>DPE ' + a.dpe : ''}</td><td>${vp(a)}${s && s.qpv && s.nimes ? '<br>QPV ' + s.qpv.d + ' m' : ''}</td><td>${s && s.julia[0] && s.julia[0].min ? 'Julia ~' + s.julia[0].min + ' min' : ''}${s && s.rt ? '<br>503e ' + s.rt.join('–') + ' min' : ''}</td><td><b>${x.score}</b></td><td>${esc(avisTxt(a))}</td></tr>`; }).join('')}</tbody></table>
      <p class="pr-foot">Secteur : favorable / à voir sur place / vigilance renforcée (quartier prioritaire à moins de 550 m, zone notée 5+ à moins de 800 m ou avis négatif de Jo). Trajets estimés par le modèle de la Boussole. Score de correspondance sur 100.</p></div>`;
  } else {
    html = arr.map(a => { const x = an(a), s = x.secteur, notes = Object.values(DB.notes[a.id] || {}).sort((p, q) => p.t - q.t), vis = Object.values(DB.visites[a.id] || {});
      const SN = { LS: 'La Salle', ST: 'St-Stanislas', SV: 'St-Vincent' };
      return `<div class="pr-page">${band('Fiche ' + a.id)}
      <h2>${esc(a.id)} · ${esc(lieu(a))}</h2><p style="margin:0 0 6px">${esc(a.titre || '')}</p>
      <div class="pr-two"><div>${photo(a.id) ? `<img class="pr-photo" src="${esc(photo(a.id))}" referrerpolicy="no-referrer">` : ''}
        <h3>Prix et liens</h3><p style="margin:0"><b style="font-size:14pt">${eur(prixActuel(a))}</b>${x.m2 ? ' · ' + nf.format(x.m2) + ' €/m²' : ''} · score ${x.score}/100</p><p style="margin:2px 0">${linkTxt(a)}</p>
        <h3>Contact</h3><p style="margin:0">${esc([a.agence, a.agent, a.tel, a.email].filter(Boolean).join(' · ') || '—')}${a.ref ? ' · réf. ' + esc(a.ref) : ''}</p>
        ${a.adresseGeo ? `<h3>Adresse</h3><p style="margin:0">${esc(a.adresseGeo.label)}</p>` : ''}</div>
      <div><h3>Caractéristiques</h3><table><tbody>${[['Surface', m2(a.surface)], ['Terrain', m2(a.terrain)], ['Pièces · chambres', (a.pieces ?? '?') + ' · ' + (a.chambres ?? '?')], ['SdB · SdE · WC', (a.sdb ?? '?') + ' · ' + (a.sde ?? '?') + ' · ' + (a.wc ?? '?')], ['Équipements', eqp(a)], ['Année · DPE', (a.annee || '?') + ' · ' + (a.dpe || '?')], ['Mitoyenneté', a.mitoyen === false ? 'non mitoyenne' : a.mitoyen === true ? 'mitoyenne' : a.mitoyen || '?'], ['Travaux', a.travaux || '?']].map(([l, v]) => `<tr><td>${l}</td><td><b>${esc(v)}</b></td></tr>`).join('')}</tbody></table>
        <h3>Critères</h3><p style="margin:0">${x.crit.map(c => `${c.ok === true ? '✓' : c.ok === false ? '✕' : '?'} ${esc(c.label)}`).join(' · ')}</p></div></div>
      <div class="pr-two"><div><h3>Secteur et sécurité</h3>${s ? `<p style="margin:0">${vp(a)} ${esc(s.raisons.join(' ; '))}</p><p style="margin:2px 0;font-size:8pt">Analyse ${PREC[s.prec]}.</p>
        ${s.nimes ? `<table><tbody>${s.zones.slice(0, 5).map(z => `<tr><td>${esc(z.n)}${z.qpv ? ' (QPV)' : ''}</td><td>${esc(z.lv)} ${String(z.ix).replace('.', ',')}</td><td>${z.d} m</td></tr>`).join('')}${s.jo.slice(0, 2).map(j => `<tr><td>Jo · ${esc(j.n)}</td><td>${esc(j.av)}</td><td>${j.d} m</td></tr>`).join('')}</tbody></table>` : ''}` : '<p>Non localisé.</p>'}</div>
      <div><h3>Trajets estimés</h3>${s ? `<table><tbody><tr><td>Gare de Nîmes</td><td>${s.gare.km} km${s.nimes ? ' · ~' + s.gare.walk + ' min à pied' : ''}</td></tr>${s.julia.filter(j => j.min).map(j => `<tr><td>Julia via ${SN[j.k]}</td><td>~${j.min} min (pire ${j.pire})</td></tr>`).join('')}${s.rt ? `<tr><td>Mathieu · 503e RT</td><td>${s.rt.join('–')} min</td></tr>` : ''}</tbody></table>` : '—'}</div></div>
      <div class="pr-two"><div><h3>Avis</h3><ul>${x.atouts.map(t => `<li>✓ ${esc(t)}</li>`).join('')}${x.vigilance.map(t => `<li>⚠ ${esc(t)}</li>`).join('')}${x.aSavoir.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>
      <div><h3>Notre suivi</h3><p style="margin:0">${esc(avisTxt(a))}</p>${vis.map(v => `<p style="margin:2px 0">Visite du ${dfmt(v.date)} (${esc(v.by)})${v.txt ? ' : ' + esc(v.txt) : ''}</p>`).join('')}${notes.map(n => `<p style="margin:2px 0"><b>${esc(n.by)}</b> : ${esc(n.txt)}</p>`).join('')}</div></div>
      <p class="pr-foot">Ajouté par ${esc(a.by || '?')} le ${dfmt(a.created)}. Données lues dans l'annonce, à vérifier en visite.</p></div>`; }).join('');
  }
  $('#print-root').innerHTML = html;
  openPreview(arr.length);
}
function openPreview(n) {
  const ov = document.createElement('div'); ov.className = 'preview'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Aperçu du PDF');
  ov.appendChild($('#print-root')); document.body.appendChild(ov); document.body.classList.add('printing');
  const bar = document.createElement('div'); bar.className = 'printbar'; bar.innerHTML = `<b>Aperçu (${n} annonce${n > 1 ? 's' : ''})</b><button class="btn primary" id="do-print">Enregistrer en PDF / imprimer</button><button class="btn" id="close-print">Fermer</button><span class="small" style="opacity:.8">Dans la fenêtre d'impression, choisis « Enregistrer au format PDF ».</span>`;
  document.body.appendChild(bar);
  const close = () => { document.body.appendChild($('#print-root')); $('#print-root').innerHTML = ''; ov.remove(); bar.remove(); document.body.classList.remove('printing'); };
  $('#do-print').onclick = () => window.print();
  $('#close-print').onclick = close;
}

/* ================================================================ barre de filtres (réinitialiser) */
const FILT_LBL = { q: 'Recherche', statut: 'Statut', communes: 'Communes', verdicts: 'Secteur', prixMax: 'Prix max', prixMin: 'Prix min', surfMin: 'Surface', terrMin: 'Terrain', chMin: 'Chambres', wcMin: 'WC', sdbMin: 'Salles d\'eau', piscine: 'Piscine', garage: 'Garage', clim: 'Clim', climRev: 'Clim réversible', cave: 'Cave', plainpied: 'Plain-pied', nonMitoyen: 'Non mitoyenne', sansTravaux: 'Sans travaux', logement2: '2 logements', dpe: 'DPE', anneeMin: 'Année', visite: 'Visite', auteur: 'Auteur', plateformes: 'Plateformes', loc: 'Localisation', qpvMin: 'Distance QPV', gare: 'Gare', juliaMax: 'Trajet Julia', rtMax: 'Trajet Mathieu', elimOk: 'Éliminatoires', scoreMin: 'Score', zone: 'Secteur' };
function activeFilters() { return Object.keys(DEF_F).filter(k => !['sort', 'dir', 'view'].includes(k) && JSON.stringify(F[k]) !== JSON.stringify(DEF_F[k])); }
function resetFilters() { F = Object.assign({}, DEF_F, { view: F.view }); saveF(); }
function filterBarHtml() {
  const act = activeFilters(); if (!act.length) return '';
  const zoneName = F.zone ? zoneLabel(F.zone) : '';
  return `<div class="fbar" role="status"><span><b>${act.length} filtre${act.length > 1 ? 's' : ''} actif${act.length > 1 ? 's' : ''}</b> : ${act.map(k => k === 'zone' ? 'secteur « ' + esc(zoneName) + ' »' : esc(FILT_LBL[k] || k)).join(', ')}</span><button class="btn sm" data-freset>Réinitialiser les filtres</button></div>`;
}
function bindFilterBar(after) { $$('[data-freset]').forEach(b => b.onclick = () => { resetFilters(); toast('Filtres réinitialisés'); after ? after() : route(true); }); }
function zoneLabel(z) { const [c, q] = z.split('-'); return c === 'NIM' ? 'Nîmes · ' + (q ? quartName(q) : '') : comName(c); }

/* ================================================================ agences et agents */
function agencesHtml(a) {
  const L = Object.entries(a.liens || {}).filter(([, l]) => l && l.url);
  if (!L.length) return '<p class="small muted" style="margin:0">Aucun lien enregistré.</p>';
  const noms = [...new Set(L.map(([, l]) => (l.agence || l.label || '').replace(/^(Bien'ici|SeLoger|Leboncoin)( – )?/, '').trim()).filter(Boolean))];
  return `${noms.length ? `<p class="small" style="margin:0 0 8px">Proposée par <b>${noms.length}</b> annonceur${noms.length > 1 ? 's' : ''} : ${noms.map(esc).join(', ')}.</p>` : ''}
  <div class="ags">${L.map(([k, l]) => { const ag = l.agence || (l.label && !/^(Bien'ici|SeLoger|Leboncoin)$/.test(l.label) ? l.label : '');
    return `<div class="ag ${l.inactif ? 'off' : ''}"><div class="ag-h"><span class="site">${esc(l.site)}</span><b>${esc(ag || 'Annonceur non précisé')}</b>${l.inactif ? '<span class="pill p-bad">annonce désactivée</span>' : ''}<span class="num" style="margin-left:auto">${l.prix ? eur(l.prix) : ''}</span></div>
    <div class="ag-b small">${[l.agent ? 'Agent : ' + esc(l.agent) : '', l.tel ? `Tél. <a href="tel:${esc(l.tel.replace(/\s/g, ''))}">${esc(l.tel)}</a>` : '', l.email ? `<a href="mailto:${esc(l.email)}">${esc(l.email)}</a>` : '', l.adresse ? esc(l.adresse) : '', l.ref ? 'réf. ' + esc(l.ref) : ''].filter(Boolean).join(' · ') || '<span class="muted">Coordonnées non relevées</span>'}${l.verifie ? `<span class="muted"> · vérifiée le ${dfmt(l.verifie)}</span>` : ''}</div>
    <div class="row" style="margin-top:4px"><a class="btn sm" href="${esc(l.url)}" target="_blank" rel="noopener">Voir l'annonce</a><button class="btn sm ghost" data-agedit="${esc(k)}">Modifier</button></div>
    <form class="editgrid" data-agform="${esc(k)}" hidden style="margin-top:8px">${[['agence', 'Agence'], ['agent', 'Agent'], ['tel', 'Téléphone'], ['email', 'E-mail'], ['adresse', 'Adresse de l\'agence'], ['ref', 'Référence']].map(([f, lb]) => `<div class="fld"><label>${lb}</label><input class="inp" name="${f}" value="${esc(f === 'agence' ? ag : l[f] || '')}"></div>`).join('')}
      <div class="row" style="grid-column:1/-1"><button class="btn sm primary">Enregistrer</button><label class="small"><input type="checkbox" name="inactif" ${l.inactif ? 'checked' : ''}> annonce désactivée sur ce site</label></div></form></div>`; }).join('')}</div>`;
}
function bindAgences(a) {
  $$('[data-agedit]').forEach(b => b.onclick = () => { const f = $(`[data-agform="${b.dataset.agedit}"]`); f.hidden = !f.hidden; });
  $$('[data-agform]').forEach(f => f.onsubmit = async e => {
    e.preventDefault(); const k = f.dataset.agform, up = {};
    ['agence', 'agent', 'tel', 'email', 'adresse', 'ref'].forEach(n => up[n] = f.elements[n].value.trim() || null);
    up.inactif = f.elements.inactif.checked || null;
    await STORE.update(`annonces/${a.id}/liens/${k}`, up); logj('a modifié l\'annonceur d\'un lien', a.id); toast('Annonceur enregistré');
  });
}

/* ================================================================ secteurs */
let ZD = null;
function zonesData() {
  if (ZD) return ZD;
  const out = [];
  REF.quartiers.forEach(q => { const a = { id: 'Z-NIM-' + q.c, commune: 'NIM', quartier: q.c }; const x = E.analyse(a, REF); if (x.loc) out.push({ key: 'NIM-' + q.c, type: 'q', n: q.n, lat: x.loc.lat, lon: x.loc.lon, x, s: x.secteur }); });
  REF.communes.filter(c => c.c !== 'NIM' && c.lat).forEach(c => { const a = { id: 'Z-' + c.c, commune: c.c }; const x = E.analyse(a, REF); if (x.loc) out.push({ key: c.c, type: 'c', n: c.n, lat: c.lat, lon: c.lon, x, s: x.secteur, del: c.del, com: c }); });
  return (ZD = out);
}
const VRANK = { 'Favorable': 0, 'À voir sur place': 1, 'Non évalué': 1.5, 'Vigilance renforcée': 2 };
const DEF_SF = { q: '', type: '', verdicts: [], avec: false, sort: 'verdict' };
let SF = Object.assign({}, DEF_SF, LS.get('mn-sf', {}));
const SECMAP = { map: null, mk: {} };
function zoneAnnonces(z) { return list().filter(a => a.statut !== 'retiree' && (z.type === 'q' ? a.commune === 'NIM' && a.quartier === z.key.slice(4) : a.commune === z.key)); }
function vSecteurs() {
  const all = zonesData();
  const res = all.filter(z => {
    if (SF.type && z.type !== SF.type) return false;
    if (SF.verdicts.length && !SF.verdicts.includes(z.s.verdict)) return false;
    if (SF.q && !E.norm(z.n + ' ' + (z.type === 'q' ? 'nimes' : '')).includes(E.norm(SF.q))) return false;
    if (SF.avec && !zoneAnnonces(z).length) return false;
    return true;
  });
  const jm = z => z.s.julia[0] && z.s.julia[0].min || 999;
  const SRT = { verdict: (p, q) => (VRANK[p.s.verdict] - VRANK[q.s.verdict]) || p.n.localeCompare(q.n), nom: (p, q) => p.n.localeCompare(q.n), julia: (p, q) => jm(p) - jm(q), qpv: (p, q) => ((q.s.qpv && q.s.qpv.d) || 99999) - ((p.s.qpv && p.s.qpv.d) || 99999), annonces: (p, q) => zoneAnnonces(q).length - zoneAnnonces(p).length };
  res.sort(SRT[SF.sort] || SRT.verdict);
  const cnt = v => all.filter(z => z.s.verdict === v).length;
  const nact = Object.keys(DEF_SF).filter(k => k !== 'sort' && JSON.stringify(SF[k]) !== JSON.stringify(DEF_SF[k])).length;
  $('#app').innerHTML = `<div class="wrap">
  <div class="page-h"><div><div class="eyebrow">Quartiers de Nîmes et communes</div><h1>Secteurs</h1></div></div>
  <p class="muted" style="margin-top:0">Chaque secteur est évalué avec les mêmes règles que les annonces, au centre du quartier ou de la commune : ta cartographie sécuritaire, les quartiers prioritaires, les avis de Jo, nos secteurs My Maps, la délinquance des communes et les trajets de la Boussole.</p>
  <div class="vsum">${['Favorable', 'À voir sur place', 'Vigilance renforcée', 'Non évalué'].map(v => `<button class="vchip ${SF.verdicts.includes(v) ? 'on' : ''}" data-sv="${v}"><span class="legend-dot" style="background:${VCOL[v]}"></span>${v}<b>${cnt(v)}</b></button>`).join('')}</div>
  <div class="toolbar">
    <input class="inp search" id="sq" type="search" placeholder="Rechercher un quartier ou une commune" value="${esc(SF.q)}">
    <select class="inp" id="stype" style="width:auto"><option value="">Nîmes et communes</option><option value="q" ${SF.type === 'q' ? 'selected' : ''}>Quartiers de Nîmes</option><option value="c" ${SF.type === 'c' ? 'selected' : ''}>Communes</option></select>
    <select class="inp" id="ssort" style="width:auto">${[['verdict', 'Tri : sécurité'], ['nom', 'Tri : nom'], ['julia', 'Tri : trajet de Julia'], ['qpv', 'Tri : éloignement des QPV'], ['annonces', 'Tri : nombre d\'annonces']].map(([v, l]) => `<option value="${v}" ${SF.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <label class="btn"><input type="checkbox" id="savec" ${SF.avec ? 'checked' : ''}> Avec annonces</label>
    ${nact ? '<button class="btn primary" id="sreset">Réinitialiser les filtres</button>' : ''}
  </div>
  <div class="secwrap"><div class="secmap"><div id="smap" aria-label="Carte des secteurs"></div></div>
  <div class="seclist">${res.map(secCard).join('') || '<div class="card empty">Aucun secteur.</div>'}</div></div>
  <details class="card pad" style="margin-top:16px"><summary class="sum-h">Comment lire cette page</summary>
    <ul class="av small"><li><b>Vigilance renforcée</b> : quartier prioritaire (QPV) à moins de 550 m, zone de ta carte notée 5 ou plus à moins de 800 m, ou secteur que Jo juge « méfiance » ou pire à moins de 600 m.</li>
    <li><b>Favorable</b> : secteur cité positivement par Jo (bien, très bien) à moins de 900 m, sans zone notée 3 ou plus à moins de 800 m.</li>
    <li><b>À voir sur place</b> : ni l'un ni l'autre. Pour les communes, la délinquance enregistrée est comparée à la moyenne française (48,4 faits pour 1 000 habitants).</li>
    <li>L'évaluation est faite au centre du secteur : pour un bien précis, l'adresse exacte saisie dans sa fiche donne l'analyse la plus juste.</li></ul></details>
  <div class="two" style="margin-top:16px">
    <details class="card pad"><summary class="sum-h">Les ${REF.zones.length} zones de la carte sécuritaire</summary><div class="zl" style="margin-top:8px">${REF.zones.slice().sort((p, q) => q.ix - p.ix).map(z => `<div><span><span class="legend-dot" style="background:${LVC[z.lv]}"></span>${esc(z.n)}${z.qpv ? ' <span class="small muted">(QPV)</span>' : ''}</span><span>${esc(z.lv)} · ${String(z.ix).replace('.', ',')}</span></div>`).join('')}</div></details>
    <details class="card pad"><summary class="sum-h">Les ${REF.jo.length} avis de Jo</summary><div class="zl" style="margin-top:8px">${REF.jo.slice().sort((p, q) => (E.AVIS_RANK[q.av] || 0) - (E.AVIS_RANK[p.av] || 0)).map(j => `<div><span><span class="legend-dot" style="background:${JOC[j.av]}"></span>${esc(j.n)}</span><span>${esc(j.av)}</span></div>`).join('')}</div></details>
  </div></div>`;
  // carte
  if (SECMAP.map) { SECMAP.map.remove(); SECMAP.map = null; }
  const map = L.map('smap', { zoomControl: true });
  const sv = (() => { try { return JSON.parse(sessionStorage.getItem('mn-secv')); } catch (e) { return null; } })();
  if (sv) map.setView([sv.lat, sv.lon], sv.z); else map.setView([43.835, 4.37], 12);
  const bl = baseLayers(); bl['Plan IGN'].addTo(map); L.control.layers(bl, null, { position: 'topleft' }).addTo(map);
  const gz = L.layerGroup().addTo(map); overlayZones(gz);
  SECMAP.map = map; SECMAP.mk = {};
  map.on('moveend', () => { try { const c = map.getCenter(); sessionStorage.setItem('mn-secv', JSON.stringify({ lat: c.lat, lon: c.lng, z: map.getZoom() })); } catch (e) { } });
  res.forEach(z => {
    const m = L.circleMarker([z.lat, z.lon], { radius: z.type === 'c' ? 11 : 8, color: '#fff', weight: 2, fillColor: VCOL[z.s.verdict] || '#888', fillOpacity: .95 }).addTo(map);
    m.bindTooltip(esc(z.n), { permanent: map.getZoom() >= 13 || z.type === 'c', direction: 'top', offset: [0, -8], className: 'maplabel' });
    m.bindPopup(`<div class="pop"><b>${esc(z.n)}</b><span class="pill ${VCLS[z.s.verdict] || 'p-neu'}">${esc(z.s.verdict)}</span><span class="small">${esc(z.s.raisons.join(' · '))}</span><a class="btn sm" href="#" data-goz="${esc(z.key)}">Voir la fiche du secteur</a></div>`);
    m.on('click', () => { $$('.scard').forEach(c => c.classList.toggle('on', c.dataset.z === z.key)); });
    SECMAP.mk[z.key] = m;
  });
  map.on('popupopen', e => { const b = e.popup.getElement().querySelector('[data-goz]'); if (b) b.onclick = ev => { ev.preventDefault(); const c = $(`.scard[data-z="${b.dataset.goz}"]`); if (c) { c.scrollIntoView({ behavior: 'smooth', block: 'center' }); c.classList.add('on'); } }; });
  setTimeout(() => map.invalidateSize(), 80);
  // filtres
  const save = () => { LS.set('mn-sf', SF); vSecteurs(); };
  let tm; $('#sq').oninput = e => { clearTimeout(tm); tm = setTimeout(() => { SF.q = e.target.value; const p = e.target.selectionStart; save(); const q = $('#sq'); q.focus(); q.setSelectionRange(p, p); }, 300); };
  $('#stype').onchange = e => { SF.type = e.target.value; save(); };
  $('#ssort').onchange = e => { SF.sort = e.target.value; save(); };
  $('#savec').onchange = e => { SF.avec = e.target.checked; save(); };
  $$('[data-sv]').forEach(b => b.onclick = () => { const v = b.dataset.sv; SF.verdicts = SF.verdicts.includes(v) ? SF.verdicts.filter(x => x !== v) : [...SF.verdicts, v]; save(); });
  if ($('#sreset')) $('#sreset').onclick = () => { SF = Object.assign({}, DEF_SF); save(); };
  $$('.scard').forEach(c => c.onclick = e => { if (e.target.closest('a,button')) return; const m = SECMAP.mk[c.dataset.z]; if (m) { map.setView(m.getLatLng(), Math.max(map.getZoom(), 13)); m.openPopup(); if (window.innerWidth < 820) $('#smap').scrollIntoView({ behavior: 'smooth' }); } });
  $$('[data-zann]').forEach(b => b.onclick = () => { resetFilters(); F.zone = b.dataset.zann; saveF(); location.hash = '#annonces'; });
}
function secCard(z) {
  const s = z.s, A = zoneAnnonces(z), med = median(A.map(prixActuel));
  const sev = s.near800 && s.near800[0];
  const jo = s.jo && s.jo[0];
  const fact = (lab, val, cls) => `<div class="sf ${cls || ''}"><span>${lab}</span><b>${val}</b></div>`;
  const km = d => d >= 1000 ? String(Math.round(d / 100) / 10).replace('.', ',') + ' km' : d + ' m';
  const qpvCls = s.qpv ? (s.qpv.d <= 550 ? 'bad' : s.qpv.d <= 1200 ? 'warn' : 'good') : '';
  return `<article class="card scard" data-z="${esc(z.key)}" style="--vc:${VCOL[s.verdict] || '#888'}">
    <div class="sc-h"><div><b>${esc(z.n)}</b><small>${z.type === 'q' ? 'Quartier de Nîmes' : 'Commune'}</small></div><span class="pill ${VCLS[s.verdict] || 'p-neu'}">${esc(s.verdict)}</span></div>
    ${s.raisons.length ? `<p class="small" style="margin:6px 0 8px">${esc(s.raisons.join(' · '))}</p>` : ''}
    <div class="sfacts">
      ${s.nimes ? fact('Quartier prioritaire le plus proche', s.qpv ? (s.qpv.d === 0 ? 'dedans : ' : km(s.qpv.d) + ' · ') + esc(s.qpv.n) : '—', qpvCls) : fact('Délinquance (faits / 1 000 hab.)', E.delInfo(z.com) ? E.delInfo(z.com).court : 'non connue', E.delInfo(z.com) ? E.delInfo(z.com).cls : '')}
      ${s.nimes ? fact('Zone la plus sévère à moins de 800 m', sev ? esc(sev.n) + ' · ' + esc(sev.lv.toLowerCase()) + ' ' + String(sev.ix).replace('.', ',') : 'aucune', sev ? (sev.ix >= 5 ? 'bad' : sev.ix >= 3 ? 'warn' : 'good') : 'good') : ''}
      ${jo && s.nimes ? fact('Avis de Jo le plus proche', esc(jo.av) + ' · ' + esc(jo.n) + ' <small>(' + km(jo.d) + ')</small>', (E.AVIS_RANK[jo.av] || 0) >= 2 ? 'good' : (E.AVIS_RANK[jo.av] || 0) <= -1 ? 'bad' : 'warn') : ''}
      ${s.my ? fact('Notre secteur My Maps', esc(s.my.n) + ' · ' + esc(s.my.v.toLowerCase()), s.my.v === 'Favorable' ? 'good' : s.my.v === 'Vigilance renforcée' ? 'bad' : 'warn') : ''}
      ${fact('Julia : école puis IFSI', s.julia[0] && s.julia[0].min ? '~' + s.julia[0].min + ' min' : '—')}
      ${fact('Mathieu : 503e RT', s.rt ? s.rt[0] + '–' + s.rt[1] + ' min' : '—')}
      ${fact('Gare de Nîmes', String(s.gare.km).replace('.', ',') + ' km' + (s.nimes && s.gare.walk ? ' <small>(~' + s.gare.walk + ' min à pied)</small>' : ''))}
      ${fact('Annonces dans le corpus', A.length ? A.length + (med ? ' · médiane ' + eur(med) : '') : 'aucune')}
    </div>
    ${A.length ? `<div class="row" style="margin-top:8px"><button class="btn sm" data-zann="${esc(z.key)}">Voir ${A.length > 1 ? 'les ' + A.length + ' annonces' : 'l\'annonce'}</button></div>` : ''}
  </article>`;
}

/* ================================================================ carnet de visites */
function vCarnet(cid) { if (cid) return vCarnetEdit(cid); vCarnets(); }
function carnetsList() { return Object.entries(DB.carnets || {}).map(([k, c]) => Object.assign({ cid: k }, c)).sort((p, q) => (q.date || '').localeCompare(p.date || '') || (q.t || 0) - (p.t || 0)); }
const items = c => (Array.isArray(c.items) ? c.items : Object.values(c.items || {})).filter(Boolean);
async function newCarnet(ids) {
  const date = today();
  const c = { titre: 'Visites du ' + new Date(date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }), date, by: ME.name, byKey: ME.key, t: Date.now(), items: (ids || []).map((id, i) => ({ id, heure: '', adresse: defAdr(id), note: '' })) };
  const cid = await STORE.push('carnets', c); logj('a créé un carnet de visites'); location.hash = '#carnet/' + cid;
}
function defAdr(id) { const a = DB.annonces[id]; if (!a) return ''; return (a.adresseGeo && a.adresseGeo.label) || a.adresse || ''; }
const WARM = new Set();
let CNSAVE = null, LASTPDF = null;
function carnetArchive(c) { return !!c.archive || (c.date && c.date < today()); }
function vCarnets() {
  const C = carnetsList(), up = C.filter(c => !carnetArchive(c)), ar = C.filter(carnetArchive);
  const card = c => { const it = items(c); return `<a class="card pad cncard ${carnetArchive(c) ? 'arch' : ''}" href="#carnet/${esc(c.cid)}"><div class="eyebrow">${c.date ? esc(new Date(c.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })) : 'sans date'}${carnetArchive(c) ? ' · archivé' : ''}</div><h3 style="margin:4px 0">${esc(c.titre || 'Carnet')}</h3><p class="small muted" style="margin:0">${it.length} visite${it.length > 1 ? 's' : ''} · créé par ${esc(c.by || '?')}</p><p class="small" style="margin:6px 0 0">${it.slice().sort((p, q) => (p.heure || '99').localeCompare(q.heure || '99')).map(i => (i.heure ? esc(i.heure.replace(':', 'h')) + ' ' : '') + esc(i.id)).join(' · ')}</p></a>`; };
  $('#app').innerHTML = `<div class="wrap">
  <div class="page-h"><div><div class="eyebrow">Préparer une tournée</div><h1>Carnets de visites</h1></div><div class="row"><button class="btn ochre" id="cn-new">+ Nouveau carnet</button>${SEL.size ? `<button class="btn" id="cn-sel">Créer avec la sélection (${SEL.size})</button>` : ''}</div></div>
  <p class="muted" style="margin-top:0">Choisis les biens, l'ordre, l'heure et l'adresse de chaque visite, les questions à poser, puis génère un PDF à partager (WhatsApp, e-mail…) ou à imprimer. Les biens d'un carnet sont marqués « visité » dans les annonces à la date prévue. Les carnets passés sont archivés ici et restent consultables.</p>
  <h2 class="h-sec">À venir <span class="muted">(${up.length})</span></h2>
  ${up.length ? `<div class="cards">${up.map(card).join('')}</div>` : '<div class="card empty"><p>Aucun carnet à venir. Crée un carnet vide, ou sélectionne des biens dans la liste puis « Carnet de visites ».</p></div>'}
  <h2 class="h-sec">Archives <span class="muted">(${ar.length})</span></h2>
  ${ar.length ? `<div class="cards">${ar.map(card).join('')}</div>` : '<p class="small muted">Les carnets dont la date est passée, ou que tu archives, apparaîtront ici.</p>'}
  </div>`;
  $('#cn-new').onclick = () => newCarnet([]);
  if ($('#cn-sel')) $('#cn-sel').onclick = () => newCarnet([...SEL]);
}
function suggQ(a) { const e = { bruit: bruitOf(a), inond: inondCached(a) }; return ENV.questions(a, an(a), e); }
function qsel(it, sugg) { const q = it.questions; return Array.isArray(q) ? q : q && typeof q === 'object' ? Object.values(q) : it.qnone ? [] : sugg.slice(0, 5); }
const setQ = (it, arr) => { it.questions = arr; it.qnone = arr.length ? null : true; };
function vCarnetEdit(cid) {
  const c0 = (DB.carnets || {})[cid]; if (!c0) { $('#app').innerHTML = `<div class="wrap"><a class="backlink" href="#carnet">← Carnets</a><div class="card empty">Carnet introuvable.</div></div>`; return; }
  const c = JSON.parse(JSON.stringify(c0)); c.items = items(c);
  const save = (now) => { clearTimeout(CNSAVE); const go = () => STORE.set('carnets/' + cid, Object.assign({}, c, { maj: Date.now(), majBy: ME.name })); if (now) return go(); CNSAVE = setTimeout(go, 700); };
  const avail = list().filter(a => a.statut !== 'retiree' && !c.items.some(i => i.id === a.id)).sort((p, q) => p.id.localeCompare(q.id));
  const gmaps = (() => { const ad = c.items.map(i => i.adresse).filter(Boolean); if (!ad.length) return ''; const enc = s => encodeURIComponent(s); return 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + enc(ad[ad.length - 1]) + (ad.length > 1 ? '&waypoints=' + ad.slice(0, -1).map(enc).join('%7C') : ''); })();
  const arch = carnetArchive(c);
  $('#app').innerHTML = `<div class="wrap" style="max-width:1000px">
  <a class="backlink" href="#carnet">← Carnets</a>
  ${arch ? `<div class="warnbox" style="margin-bottom:10px">Carnet archivé${c.archive ? '' : ' (date passée)'} : il reste consultable et modifiable.</div>` : ''}
  <div class="card pad grid">
    <div class="editgrid"><div class="fld" style="grid-column:span 2"><label for="cn-t">Titre</label><input class="inp" id="cn-t" value="${esc(c.titre || '')}"></div><div class="fld"><label for="cn-d">Date des visites</label><input class="inp" type="date" id="cn-d" value="${esc(c.date || '')}"></div></div>
    <p class="small muted" style="margin:0">Créé par ${esc(c.by || '?')}${c.majBy ? ` · modifié par ${esc(c.majBy)} le ${dtfmt(c.maj)}` : ''}. Les modifications sont enregistrées automatiquement.</p>
  </div>
  <div class="cvlist">${c.items.map((it, i) => { const a = ann(it.id); const ct = a ? contactOf(a) : {}; const sg = a ? suggQ(a) : []; const sel = qsel(it, sg); const perso = sel.filter(q => !sg.includes(q)); return `<div class="card cv" data-i="${i}">
    <div class="cv-n"><b>${i + 1}</b><button class="btn sm ghost" data-up="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Monter">▲</button><button class="btn sm ghost" data-down="${i}" ${i === c.items.length - 1 ? 'disabled' : ''} aria-label="Descendre">▼</button></div>
    <div class="cv-b">
      <div class="cv-top">${a ? `<a href="#fiche/${encodeURIComponent(a.id)}" class="cv-ph">${photoHtml(a.id)}</a>` : ''}<div><b>${esc(it.id)}</b>${a ? ` · ${esc(lieu(a))}<div class="small muted">${eur(prixActuel(a))} · ${a.surface || '?'} m² · ${a.chambres ?? '?'} ch. · terrain ${a.terrain ? nf.format(a.terrain) + ' m²' : '?'} · ${verdictPill(a)}</div><div class="small">${esc([ct.agence, ct.agent].filter(Boolean).join(' · ') || 'Contact non renseigné')}${ct.tel ? ` · <a href="tel:${esc(ct.tel.replace(/\s/g, ''))}">${esc(ct.tel)}</a>` : ''}</div>` : '<div class="small" style="color:var(--bad)">Annonce supprimée de la base</div>'}${a && a.statut === 'retiree' ? '<div class="small" style="color:var(--bad)">Annonce retirée des sites</div>' : ''}</div></div>
      <div class="cv-f"><div class="fld"><label>Heure</label><input class="inp" type="time" data-f="heure" value="${esc(it.heure || '')}"></div>
      <div class="fld" style="flex:3 1 280px"><label>Adresse du rendez-vous</label><input class="inp" data-f="adresse" value="${esc(it.adresse || '')}" placeholder="Adresse donnée par l'agence">${!it.adresse && defAdr(it.id) ? `<button class="linkbtn" data-useadr="${i}">Utiliser l'adresse de la fiche : ${esc(defAdr(it.id))}</button>` : ''}</div></div>
      <div class="fld" style="margin-top:8px"><label>Notes pour cette visite</label><textarea class="inp cv-note" data-f="note" rows="5" placeholder="Code portail, rendez-vous, points à vérifier… (Entrée pour passer à la ligne)">${esc(it.note || '')}</textarea></div>
      ${a ? `<details class="cv-q" ${sel.length ? 'open' : ''}><summary><b>Questions à poser</b> <span class="muted small">(${sel.length} retenue${sel.length > 1 ? 's' : ''} · suggestions tirées de l'analyse du bien)</span></summary>
        <div class="qlist">${sg.map(q => `<label class="qitem"><input type="checkbox" data-q="${i}" value="${esc(q)}" ${sel.includes(q) ? 'checked' : ''}><span>${esc(q)}</span></label>`).join('')}
        ${perso.map(q => `<div class="qitem perso"><span>✎ ${esc(q)}</span><button class="linkbtn" data-qdel="${i}" data-qv="${esc(q)}">retirer</button></div>`).join('')}</div>
        <div class="row" style="margin-top:6px"><input class="inp" data-qadd="${i}" placeholder="Ajouter ta propre question" style="flex:1 1 260px"><button class="btn sm" data-qaddb="${i}">Ajouter</button></div></details>` : ''}
    </div>
    <button class="btn sm ghost cv-x" data-del="${i}" aria-label="Retirer ${esc(it.id)} du carnet">✕</button></div>`; }).join('') || '<div class="card empty">Aucun bien dans ce carnet. Ajoute-les ci-dessous.</div>'}</div>
  <div class="card pad row" style="margin-top:10px"><select class="inp" id="cn-add" style="flex:1 1 260px"><option value="">Ajouter un bien…</option>${avail.map(a => `<option value="${esc(a.id)}">${esc(a.id)} · ${esc(lieu(a))} · ${eur(prixActuel(a))}${markOf(a.id, ME.key) === 'fav' ? ' ★' : ''}</option>`).join('')}</select><button class="btn" id="cn-addb">Ajouter</button><button class="btn ghost" id="cn-sort">Trier par heure</button></div>
  <div class="card pad grid" style="margin-top:10px">
    <div class="row"><button class="btn primary" id="cn-pdf" ${c.items.length ? '' : 'disabled'}>Générer le PDF du carnet</button>${gmaps ? `<a class="btn" href="${esc(gmaps)}" target="_blank" rel="noopener">Itinéraire Google Maps</a>` : ''}<button class="btn ghost" id="cn-arch">${c.archive ? 'Désarchiver' : 'Archiver'}</button><button class="btn ghost" id="cn-delc" style="margin-left:auto">Supprimer ce carnet</button></div>
    <div id="cn-out" class="small muted">Le PDF contient une page récapitulative (heures, biens, adresses, contacts) puis une page A4 par visite : photo, lien de l'annonce, contact, caractéristiques, secteur, bruit, inondation, questions à poser, points de vigilance et vos notes.</div>
  </div></div>`;
  $('#cn-t').oninput = e => { c.titre = e.target.value; save(); };
  $('#cn-d').onchange = e => { c.date = e.target.value; save(true); };
  $$('.cv').forEach(el => { const i = +el.dataset.i; $$('[data-f]', el).forEach(inp => { inp.oninput = () => { c.items[i][inp.dataset.f] = inp.value; save(); }; inp.onchange = () => save(true); }); });
  const qs = i => { const a = ann(c.items[i].id); return a ? qsel(c.items[i], suggQ(a)) : []; };
  $$('[data-q]').forEach(cb => cb.onchange = () => { const i = +cb.dataset.q; const cur = qs(i).slice(); const v = cb.value; setQ(c.items[i], cb.checked ? [...new Set([...cur, v])] : cur.filter(q => q !== v)); save(true); });
  $$('[data-qdel]').forEach(b => b.onclick = () => { const i = +b.dataset.qdel; setQ(c.items[i], qs(i).filter(q => q !== b.dataset.qv)); save(true); });
  $$('[data-qaddb]').forEach(b => b.onclick = () => { const i = +b.dataset.qaddb; const inp = $(`[data-qadd="${i}"]`); const v = inp.value.trim(); if (!v) return; setQ(c.items[i], [...qs(i), v]); inp.value = ''; save(true); });
  $$('[data-qadd]').forEach(inp => inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $(`[data-qaddb="${inp.dataset.qadd}"]`).click(); } });
  $$('[data-useadr]').forEach(b => b.onclick = () => { const i = +b.dataset.useadr; c.items[i].adresse = defAdr(c.items[i].id); save(true); });
  $$('[data-up]').forEach(b => b.onclick = () => { const i = +b.dataset.up; [c.items[i - 1], c.items[i]] = [c.items[i], c.items[i - 1]]; save(true); });
  $$('[data-down]').forEach(b => b.onclick = () => { const i = +b.dataset.down; [c.items[i + 1], c.items[i]] = [c.items[i], c.items[i + 1]]; save(true); });
  $$('[data-del]').forEach(b => b.onclick = () => { c.items.splice(+b.dataset.del, 1); save(true); });
  $('#cn-addb').onclick = () => { const id = $('#cn-add').value; if (!id) return; c.items.push({ id, heure: '', adresse: defAdr(id), note: '' }); save(true); };
  $('#cn-sort').onclick = () => { c.items.sort((p, q) => (p.heure || '99:99').localeCompare(q.heure || '99:99')); save(true); };
  $('#cn-arch').onclick = () => { c.archive = !c.archive || null; save(true); toast(c.archive ? 'Carnet archivé' : 'Carnet désarchivé'); };
  $('#cn-delc').onclick = async () => { if (!confirm('Supprimer définitivement ce carnet de visites ? Les annonces ne sont pas touchées.')) return; await STORE.remove('carnets/' + cid); location.hash = '#carnet'; };
  $('#cn-pdf').onclick = async () => { save(true); LASTPDF = { cid, busy: true }; $('#cn-out').innerHTML = '<b>Préparation du PDF (analyse bruit et inondation de chaque bien)…</b>'; $('#cn-out').scrollIntoView({ block: 'center', behavior: 'smooth' }); try { const r = await carnetPdf(c); LASTPDF = { cid, r }; const o = $('#cn-out'); showPdfOut(o, r); setTimeout(() => o.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50); } catch (e) { console.warn(e); LASTPDF = null; const o = $('#cn-out'); o.innerHTML = '<div class="warnbox" style="color:var(--bad)">Le PDF n\'a pas pu être créé : ' + esc(e.message) + '. Fais une capture de ce message pour Claude.</div>'; o.scrollIntoView({ block: 'center', behavior: 'smooth' }); } };
  if (LASTPDF && LASTPDF.cid === cid) { if (LASTPDF.busy) $('#cn-out').textContent = 'Préparation du PDF…'; else showPdfOut($('#cn-out'), LASTPDF.r); }
  // analyses d'environnement en arrière-plan, pour affiner les questions suggérées
  const todo = c.items.map(it => ann(it.id)).filter(a => a && !WARM.has(a.id));
  if (todo.length || !WARM.has('_env')) { WARM.add('_env'); todo.forEach(a => WARM.add(a.id)); ENV.load().then(() => Promise.all(todo.map(a => inondOf(a).catch(() => null)))).then(() => { if (location.hash === '#carnet/' + cid && !(document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName))) vCarnetEdit(cid); }).catch(() => { }); }
}

function contactOf(a) {
  const L = Object.values(a.liens || {}).filter(l => l && !l.inactif);
  const l = L.find(x => x.tel) || L.find(x => x.agent) || L[0] || {};
  return { agence: a.agence || l.agence || (l.label && !/^(Bien'ici|SeLoger|Leboncoin)$/.test(l.label) ? l.label : ''), agent: a.agent || l.agent || '', tel: a.tel || l.tel || '', email: a.email || l.email || '', adresse: l.adresse || '' };
}
function showPdfOut(out, r) {
  let can = false; try { can = !!(navigator.canShare && navigator.canShare({ files: [r.file] })); } catch (e) { }
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const pwa = window.navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  out.innerHTML = `<div class="pdfout"><b style="color:var(--good)">✓ PDF prêt (${r.pages} pages)</b>
    <div class="row">${can ? '<button class="btn primary" id="pdf-share">Partager (WhatsApp, Fichiers…)</button>' : ''}<a class="btn ${can ? '' : 'primary'}" id="pdf-open" href="${r.url}" target="_blank" rel="noopener">Ouvrir le PDF</a><a class="btn" href="${r.url}" download="${esc(r.file.name)}">Télécharger</a><button class="btn" id="pdf-print">Imprimer</button></div>
    <p class="small muted" style="margin:6px 0 0">${ios ? (pwa && can ? 'Sur iPhone, depuis l\'app installée sur l\'écran d\'accueil, utilise « Partager » : WhatsApp, ou « Enregistrer dans Fichiers ».' : 'Sur iPhone : « Ouvrir le PDF » l\'affiche dans un nouvel onglet ; « Télécharger » le range dans l\'app Fichiers, dossier Téléchargements.' + (can ? ' « Partager » envoie directement vers WhatsApp.' : ''))
      : can ? '« Partager » envoie directement le fichier vers WhatsApp ou une autre app.' : 'Sur ordinateur : télécharge le PDF puis glisse-le dans WhatsApp Web ou WhatsApp Desktop.'}</p></div>`;
  if (can) $('#pdf-share').onclick = () => navigator.share({ files: [r.file], title: r.title }).catch(e => { if (e && e.name !== 'AbortError') toast('Partage impossible : utilise « Ouvrir le PDF » ou « Télécharger ».'); });
  $('#pdf-print').onclick = () => { const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; f.src = r.url; document.body.appendChild(f); f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { window.open(r.url, '_blank'); } }; setTimeout(() => f.remove(), 60000); };
}
async function jspdf() { if (!window.jspdf) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'); return window.jspdf.jsPDF; }
const PT = s => String(s == null ? '' : s).replace(/\u00b2/g, '2').replace(/[\u2192\u2794]/g, '->').replace(/[\u2713\u2714]/g, 'oui').replace(/[\u2715\u2717]/g, 'non').replace(/\u2605/g, '*').replace(/[\u2264]/g, '<=').replace(/[\u2265]/g, '>=').replace(/\u202f|\u00a0/g, ' ').replace(/[^\x20-\x7E\xA0-\xFF\u2018\u2019\u201C\u201D\u2013\u2014\u2026\u20AC\u0152\u0153\u2022\n]/g, '');
const peur = v => v == null ? '—' : nf.format(Math.round(v)).replace(/\u202f|\u00a0/g, ' ') + ' €';
function imgData(src) {
  return new Promise(ok => { if (!src) return ok(null); const img = new Image(); img.crossOrigin = 'anonymous'; img.referrerPolicy = 'no-referrer'; const t = setTimeout(() => ok(null), 6000);
    img.onload = () => { clearTimeout(t); try { const k = Math.min(1, 900 / img.width); const cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); ok({ d: cv.toDataURL('image/jpeg', .8), w: cv.width, h: cv.height }); } catch (e) { ok(null); } };
    img.onerror = () => { clearTimeout(t); ok(null); }; img.src = src; });
}
async function carnetPdf(c) {
  const J = await jspdf(); const doc = new J({ unit: 'mm', format: 'a4' });
  const W = 210, H = 297, M = 12, IND = [34, 56, 92], OCH = [185, 122, 30], GR = [105, 110, 120], INK = [30, 34, 42], RED = [166, 61, 44], GRN = [69, 112, 46];
  const dateL = c.date ? new Date(c.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const its = c.items.filter(i => DB.annonces[i.id]);
  const txt = (s, x, y, o) => doc.text(PT(s), x, y, o);
  const wrap = (s, w) => doc.splitTextToSize(PT(s), w);
  const band = (t1, t2) => { doc.setFillColor(...IND); doc.rect(0, 0, W, 18, 'F'); doc.setFillColor(...OCH); doc.rect(0, 18, W, 1.1, 'F'); doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(8); txt('MAISONS NÎMES · CARNET DE VISITES', M, 6.5); doc.setFontSize(13); txt(t1, M, 13.8); doc.setFont('helvetica', 'normal'); doc.setFontSize(9); txt(t2, W - M, 13.8, { align: 'right' }); doc.setTextColor(...INK); };
  const envs = await Promise.all(its.map(it => envFor(ann(it.id)).catch(() => ({}))));
  // ---- page récapitulative (inchangée dans son principe)
  band(c.titre || 'Carnet de visites', dateL);
  let y = 28; doc.setFontSize(10); doc.setTextColor(...GR); txt(`${its.length} visite${its.length > 1 ? 's' : ''} · préparé par ${ME.name} le ${new Date().toLocaleDateString('fr-FR')}`, M, y); y += 8;
  const cols = [[M, 16, 'Heure'], [M + 16, 54, 'Bien'], [M + 70, 64, 'Adresse'], [M + 134, 52, 'Contact']];
  doc.setFillColor(238, 234, 225); doc.rect(M, y - 5, W - 2 * M, 7, 'F'); doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...INK); cols.forEach(([x, , l]) => txt(l, x + 1.5, y)); y += 6;
  doc.setFont('helvetica', 'normal');
  its.forEach((it, i) => { const a = ann(it.id), ct = contactOf(a), e = envs[i] || {};
    const flags = [e.bruit && e.bruit.niv >= 1 ? 'bruit : ' + e.bruit.verdict.toLowerCase() : '', e.inond && e.inond.niv === 2 ? 'zone inondable' : ''].filter(Boolean).join(' · ');
    const c1 = wrap(it.heure ? it.heure.replace(':', 'h') : '—', 14), c2 = wrap(`${i + 1}. ${it.id}\n${lieu(a)}\n${peur(prixActuel(a))} · ${String(a.surface || '?').replace('.', ',')} m² · ${a.chambres ?? '?'} ch.${flags ? '\n' + flags : ''}`, 52), c3 = wrap(it.adresse || 'adresse à confirmer', 62), c4 = wrap([ct.agence, ct.agent, ct.tel].filter(Boolean).join('\n') || '—', 50);
    const h = Math.max(c1.length, c2.length, c3.length, c4.length) * 4.3 + 3; if (y + h > H - 16) { doc.addPage(); band(c.titre || 'Carnet de visites', dateL); y = 30; }
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...OCH); doc.text(c1, cols[0][0] + 1.5, y); doc.setTextColor(...INK); doc.text(c2.slice(0, 1), cols[1][0] + 1.5, y); doc.setFont('helvetica', 'normal'); doc.text(c2.slice(1), cols[1][0] + 1.5, y + 4.3); doc.text(c3, cols[2][0] + 1.5, y); doc.text(c4, cols[3][0] + 1.5, y);
    y += h; doc.setDrawColor(220, 214, 200); doc.line(M, y - 2.5, W - M, y - 2.5); });
  const ad = its.map(i => i.adresse).filter(Boolean);
  if (ad.length) { y += 4; doc.setFontSize(9); doc.setTextColor(...IND); const u = 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + encodeURIComponent(ad[ad.length - 1]) + (ad.length > 1 ? '&waypoints=' + ad.slice(0, -1).map(encodeURIComponent).join('%7C') : ''); doc.textWithLink(PT('Ouvrir l\'itinéraire dans Google Maps'), M, y, { url: u }); doc.setTextColor(...INK); }
  // ---- une page A4 par visite, mise en page ajustée pour tenir sur une page
  for (let i = 0; i < its.length; i++) {
    const it = its[i], a = ann(it.id), x = an(a), s = x.secteur, ct = contactOf(a), e = envs[i] || {}, b = e.bruit, f = e.inond;
    const im = await imgData(photo(a.id));
    const yes = v => v === true ? 'oui' : v === false ? 'non' : v || '?';
    const lk = liens(a).filter(l => !l.inactif);
    const sg = ENV.questions(a, x, e), qs = qsel(it, sg);
    const notes = Object.values(DB.notes[a.id] || {}).sort((p, q) => p.t - q.t).slice(-3).map(n => `${n.by} : ${n.txt}`);
    const leftS = [
      s && { t: 'Secteur et sécurité : ' + s.verdict, c: s.verdict === 'Vigilance renforcée' ? RED : s.verdict === 'Favorable' ? GRN : IND, l: [s.raisons.join(' ; '), s.nimes && s.qpv ? `QPV le plus proche : ${s.qpv.n} à ${s.qpv.d} m` : '', s.nimes && s.jo && s.jo[0] ? `Avis de Jo : ${s.jo[0].av} (${s.jo[0].n}, ${s.jo[0].d} m)` : '', `Analyse ${PREC[s.prec] || ''}.`] },
      b && { t: 'Bruit : ' + b.verdict + (b.approx && !b.incertain ? ' (indicatif)' : ''), c: b.niv === 2 ? RED : (b.niv === 1 || b.incertain) ? OCH : GRN, l: [b.pourquoi.join(' ; '), ['autoroute', 'nationale', 'fer'].filter(k => b.majeures[k]).map(k => `${b.majeures[k].nom} ${b.majeures[k].d < 1000 ? b.majeures[k].d + ' m' : String(Math.round(b.majeures[k].d / 100) / 10).replace('.', ',') + ' km'}`).join(' · '), b.lden != null ? `Carte de bruit de l'État : Lden ${b.lden}${b.lden >= 75 ? '+' : '-' + (b.lden + 5)} dB(A)` : ''] },
      f && { t: 'Inondation : ' + (f.niv === 2 ? 'zone à risque à cet endroit' : f.niv === 1 ? 'pas de zone identifiée ici' : 'pas de risque identifié') + (f.approx ? ' (indicatif)' : ''), c: f.niv === 2 ? RED : GRN, l: [f.catnat10.length ? `${f.catnat10.length} arrêté(s) CatNat inondation dans la commune depuis 10 ans (dernier : ${f.catnat10[0].deb})` : 'Aucun arrêté CatNat inondation depuis 10 ans dans la commune', f.ppr.length ? 'PPRi : ' + f.ppr.map(p => p.nom + (p.revision ? ' (en révision)' : '')).join(', ') : '', f.nappe && /existant/i.test(f.nappe.adresse || '') ? 'Remontée de nappe : ' + f.nappe.adresse.toLowerCase() : '', f.argile && f.argile.adresse ? 'Argiles : ' + f.argile.adresse.toLowerCase() : ''] },
      s && { t: 'Trajets estimés (heure de pointe)', c: IND, l: [s.julia[0] && s.julia[0].min ? `Julia : école ${{ LS: 'La Salle', ST: 'St-Stanislas', SV: 'St-Vincent' }[s.julia[0].k]} puis IFSI ~${s.julia[0].min} min` : '', s.rt ? `Mathieu : 503e RT ${s.rt[0]}-${s.rt[1]} min` : '', `Gare de Nîmes : ${String(s.gare.km).replace('.', ',')} km`] },
      { t: 'Atouts', c: GRN, l: x.atouts.slice(0, 5) },
    ].filter(Boolean);
    const rightS = [
      { t: 'Questions à poser', c: OCH, l: qs, box: true },
      { t: 'Points de vigilance', c: RED, l: x.vigilance.slice(0, 5) },
      { t: 'À vérifier sur place', c: IND, l: [...x.elimInconnu.map(t => 'Critère à confirmer : ' + t), a.wc == null ? 'Nombre de WC' : '', a.mitoyen == null ? 'Mitoyenneté' : ''].filter(Boolean).slice(0, 4) },
      { t: 'Nos notes', c: IND, l: [it.note ? 'Pour cette visite : ' + it.note : '', ...notes] },
    ];
    // rendu d'une colonne ; draw=false pour mesurer
    const column = (secs, x0, y0, w, k, draw) => {
      let yy = y0; const fs = 8.4 * k, lh = 3.55 * k;
      secs.forEach(S => { const L = S.l.filter(Boolean); if (!L.length) return;
        doc.setFont('helvetica', 'bold'); doc.setFontSize(9.2 * k); const tl = wrap(S.t, w); if (draw) { doc.setTextColor(...S.c); doc.text(tl, x0, yy); } yy += tl.length * 3.9 * k + .6;
        doc.setFont('helvetica', 'normal'); doc.setFontSize(fs); doc.setTextColor(...INK);
        L.forEach(t => { const ww = wrap(t, w - 4); if (draw) { if (S.box) { doc.setDrawColor(...GR); doc.rect(x0 + .2, yy - 2.5 * k, 2.4 * k, 2.4 * k); } else doc.text('•', x0 + .6, yy); doc.text(ww, x0 + 3.6, yy); } yy += ww.length * lh + .7 * k; });
        yy += 2.2 * k; });
      return yy;
    };
    const draw = () => {
      doc.addPage(); band(`${it.heure ? it.heure.replace(':', 'h') + ' · ' : ''}Visite ${i + 1} · ${it.id}`, lieu(a));
      let yy = 25; doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(...INK); txt((wrap(a.titre || lieu(a), W - 2 * M)[0] || ''), M, yy); yy += 3;
      const top = yy; let rx = M, ph = 0;
      if (im) { const bw = 66, bh = Math.min(46, bw * im.h / im.w); doc.addImage(im.d, 'JPEG', M, yy, bw, bh); rx = M + bw + 5; ph = bh; }
      let ry = top + 5; const rw = W - M - rx;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(...IND); txt(peur(prixActuel(a)), rx, ry);
      doc.setFontSize(8.5); doc.setFont('helvetica', 'normal'); doc.setTextColor(...GR); txt(`score ${x.score}/100 · ${x.m2 ? nf.format(x.m2).replace(/\u202f/g, ' ') + ' €/m²' : ''}`, rx + 42, ry);
      ry += 5;
      if (lk[0]) { doc.setTextColor(...IND); doc.setFontSize(8.5); lk.slice(0, 3).forEach((l, j) => { doc.textWithLink(PT(`> Voir l'annonce ${l.site}${l.agence ? ' (' + l.agence + ')' : ''} · ${peur(l.prix)}`), rx, ry, { url: l.url }); ry += 3.9; }); ry += .8; }
      const kv = (kk, v) => { doc.setFont('helvetica', 'normal'); doc.setFontSize(7.6); doc.setTextColor(...GR); txt(kk, rx, ry); doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.8); const l = wrap(v, rw).slice(0, 2); doc.text(l, rx, ry + 3.6); ry += 3.6 + l.length * 3.7 + 1; };
      kv('Adresse du rendez-vous', it.adresse || 'à confirmer avec l\'agence');
      kv('Contact', [ct.agence, ct.agent, ct.tel, ct.email].filter(Boolean).join(' · ') || 'non renseigné');
      yy = Math.max(ry, top + ph) + 3;
      const grid = [['Surface', a.surface ? String(a.surface).replace('.', ',') + ' m²' : '?'], ['Terrain', a.terrain ? nf.format(a.terrain).replace(/\u202f/g, ' ') + ' m²' : '?'], ['Pièces / ch.', `${a.pieces ?? '?'} / ${a.chambres ?? '?'}${a.espacePlus ? ' +1' : ''}`], ['SdB / SdE / WC', `${a.sdb ?? '?'} / ${a.sde ?? '?'} / ${a.wc ?? '?'}`], ['Piscine', yes(a.piscine)], ['Clim', yes(a.clim)],
        ['Garage / places', `${yes(a.garage)} / ${a.places ?? '?'}`], ['DPE · année', `${a.dpe || '?'} · ${a.annee || '?'}`], ['Plain-pied', yes(a.plainpied)], ['Mitoyenneté', a.mitoyen === false ? 'non' : a.mitoyen === true ? 'oui' : a.mitoyen || '?'], ['Travaux', a.travaux || '?'], ['Taxe foncière', a.taxe ? peur(a.taxe) : '?']];
      const cw = (W - 2 * M) / 6;
      grid.forEach(([kk, v], j) => { const cx = M + (j % 6) * cw, cy = yy + Math.floor(j / 6) * 9.5; doc.setFillColor(247, 245, 240); doc.roundedRect(cx + .4, cy, cw - .8, 8.8, 1.2, 1.2, 'F'); doc.setFont('helvetica', 'normal'); doc.setFontSize(6.6); doc.setTextColor(...GR); txt(kk, cx + 2, cy + 3.3); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.4); doc.setTextColor(...INK); txt(wrap(v, cw - 3)[0], cx + 2, cy + 7.2); });
      yy += 2 * 9.5 + 4;
      const colW = (W - 2 * M - 6) / 2;
      const pick = cc => [cc ? leftS.map(S => Object.assign({}, S, { l: S.l.filter(Boolean).slice(0, cc) })) : leftS, cc ? rightS.map(S => Object.assign({}, S, { l: S.l.filter(Boolean).slice(0, S.box ? cc + 2 : cc) })) : rightS];
      const fits = (kk, cc) => { const [Ls, Rs] = pick(cc); return Math.max(column(Ls, M, yy, colW, kk, false), column(Rs, M + colW + 6, yy, colW, kk, false)) <= H - 12; };
      let k = 1, cut = 0, ok = false;
      for (const kk of [1, .94, .88, .82, .77, .72, .68]) { if (fits(kk, 0)) { k = kk; ok = true; break; } }
      if (!ok) { k = .68; for (const cc of [6, 5, 4, 3, 2]) { if (fits(k, cc)) { cut = cc; ok = true; break; } } if (!ok) cut = 2; }
      const [Ls, Rs] = pick(cut);
      column(Ls, M, yy, colW, k, true); column(Rs, M + colW + 6, yy, colW, k, true);
    };
    draw();
  }
  const n = doc.getNumberOfPages();
  for (let p = 1; p <= n; p++) { doc.setPage(p); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...GR); txt(`${c.titre || 'Carnet de visites'} · page ${p}/${n}`, W / 2, H - 5.5, { align: 'center' }); if (p > 1) txt('Bruit : classement sonore et cartes de bruit de l\'État (DDTM 30), PEB Nîmes-Garons · Inondation : Géorisques (BRGM / État)', W / 2, H - 2.5, { align: 'center' }); }
  const name = ('Carnet de visites ' + (c.date || '')).trim().replace(/[^A-Za-z0-9À-ÿ _.-]/g, '') + '.pdf';
  const blob = doc.output('blob'); const file = new File([blob], name, { type: 'application/pdf' });
  return { file, url: URL.createObjectURL(blob), pages: n, title: c.titre || 'Carnet de visites' };
}

/* ================================================================ menu (mobile) */
function vMenu() {
  $('#app').innerHTML = `<div class="wrap" style="max-width:560px"><div class="page-h"><div><div class="eyebrow">Maisons Nîmes</div><h1>Plus</h1></div></div>
  <div class="grid">${[['#secteurs', 'Secteurs', 'Communes et quartiers : sécurité, trajets, gare'], ['#synthese', 'Synthèse', 'Favoris communs, désaccords, comparatif de la sélection'], ['#ajouter', 'Ajouter une annonce', 'Lien + capture PDF ou texte'], ['#reglages', 'Réglages', 'Profil, sauvegarde, mise à jour des annonces']].map(([h, t, d]) => `<a class="card pad menuitem" href="${h}"><b>${t}</b><span class="small muted">${d}</span></a>`).join('')}</div></div>`;
}

/* ================================================================ mise à jour (fichier fourni) */
const normUrl = u => String(u || '').split('#')[0].split('?')[0].replace(/\/$/, '');
function majPreview(d) {
  const res = { retirer: [], reactiver: [], liensOff: [], prix: [], contacts: 0, absentes: [], nonVerif: [] };
  for (const [id, u] of Object.entries(d.annonces || {})) {
    const a = DB.annonces[id]; if (!a) { res.absentes.push(id); continue; }
    if (u.statut === 'retiree' && a.statut !== 'retiree' && !a.statutManuel) res.retirer.push(id);
    if (u.statut === 'active' && a.statut === 'retiree' && !a.statutManuel) res.reactiver.push(id);
    for (const l of u.liens || []) { const k = Object.keys(a.liens || {}).find(k => normUrl(a.liens[k].url) === normUrl(l.url)); if (!k) continue; const cur = a.liens[k];
      if (l.inactif && !cur.inactif) res.liensOff.push(id); if (l.prix && cur.prix && l.prix !== cur.prix) res.prix.push(`${id} : ${eur(cur.prix)} → ${eur(l.prix)}`);
      if (['agence', 'agent', 'adresse', 'tel', 'email'].some(f => l[f] && !cur[f])) res.contacts++; }
  }
  res.nonVerif = Object.keys(DB.annonces).filter(id => !(d.annonces || {})[id]);
  return res;
}
async function majApply(d) {
  let n = 0;
  for (const [id, u] of Object.entries(d.annonces || {})) {
    const a = DB.annonces[id]; if (!a) continue; const up = {};
    if (u.statut === 'retiree' && a.statut !== 'retiree' && !a.statutManuel) Object.assign(up, { statut: 'retiree', retireeLe: d.date, retireeMotif: u.motif || 'annonce désactivée' });
    if (u.statut === 'active' && a.statut === 'retiree' && !a.statutManuel) Object.assign(up, { statut: null, retireeLe: null, retireeMotif: null });
    if (Object.keys(up).length) { await STORE.update('annonces/' + id, up); n++; }
    for (const l of u.liens || []) {
      const k = Object.keys(a.liens || {}).find(k => normUrl(a.liens[k].url) === normUrl(l.url)); if (!k) continue; const cur = a.liens[k], lu = { verifie: Date.parse(d.date) || Date.now(), inactif: l.inactif ? true : null };
      ['agence', 'agent', 'adresse', 'tel', 'email'].forEach(f => { if (l[f] && !cur[f]) lu[f] = l[f]; });
      if (l.prix && l.prix !== cur.prix) { lu.prix = l.prix; await STORE.set(`annonces/${id}/prixHist/m${Date.now()}${k}`, { t: Date.parse(d.date) || Date.now(), prix: l.prix, site: cur.site }); }
      await STORE.update(`annonces/${id}/liens/${k}`, lu); n++;
    }
  }
  await STORE.set('majs/' + (d.id || 'maj'), { by: ME.name, t: Date.now() });
  logj('a appliqué la mise à jour ' + (d.id || ''));
  return n;
}

/* ================================================================ environnement : bruit et inondation */
let FMAP = null;
const envKey = l => l ? l.lat.toFixed(4) + ',' + l.lon.toFixed(4) : '';
function inseeOf(a) { const c = REF.communes.find(c => c.c === a.commune); return c && c.insee || null; }
function bruitOf(a) { const l = an(a).loc; if (!l || !window.ENV) return null; try { return ENV.bruit(l.lat, l.lon, l.prec, l.r); } catch (e) { return null; } }
// la base Firebase ne garde pas les listes vides : on les remet à la lecture
function normInond(r) {
  if (!r) return r; const o = Object.assign({}, r);
  for (const k of ['catnat10', 'ppr', 'azi', 'src']) o[k] = Array.isArray(o[k]) ? o[k] : o[k] && typeof o[k] === 'object' ? Object.values(o[k]) : [];
  o.ppr = o.ppr.map(p => Object.assign({ zones: [] }, p, { zones: Array.isArray(p && p.zones) ? p.zones : Object.values((p && p.zones) || {}) }));
  o.inondation = o.inondation || {}; return o;
}
function inondCached(a) { const l = an(a).loc, e = (DB.envs || {})[a.id]; return l && e && e.key === envKey(l) && e.inond && (Date.now() - (e.t || 0) < 30 * 864e5) ? normInond(e.inond) : null; }
async function inondOf(a) {
  const c = inondCached(a); if (c) return c; const l = an(a).loc; if (!l) return null;
  const r = normInond(await ENV.inondation(l.lat, l.lon, inseeOf(a), l.prec));
  try { await STORE.set('envs/' + a.id, { key: envKey(l), t: Date.now(), inond: r }); } catch (e) { }
  return r;
}
async function envFor(a) { try { await ENV.load(); } catch (e) { } const b = bruitOf(a); let f = null; try { f = await Promise.race([inondOf(a), new Promise((_, ko) => setTimeout(() => ko(new Error('délai')), 12000))]); } catch (e) { f = inondCached(a); } return { bruit: b, inond: f }; }
const srcHtml = L => `<p class="src">Sources : ${L.map(s => `<a href="${esc(s.u)}" target="_blank" rel="noopener">${esc(s.t)}</a>`).join(' · ')}</p>`;
function bruitHtml(b, a) {
  if (!b) return '<p class="small muted" style="margin:0">Bien non localisé : indique le quartier ou l\'adresse exacte.</p>';
  const cls = b.incertain ? 'warn' : ['good', 'warn', 'bad'][b.niv];
  const precTxt = b.approx ? `<p class="warnbox small" style="margin:8px 0">Position approximative (${PREC[b.prec] || b.prec}) : l'analyse est indicative. Saisis l'adresse exacte pour une conclusion fiable.</p>` : '';
  return `<div class="verdict ${cls}"><div><b>${esc(b.verdict)}</b><div class="small">${esc(b.pourquoi.join(' · ') || 'Aucune infrastructure classée bruyante à proximité immédiate.')}</div></div></div>${precTxt}
  <div class="zl" style="margin-top:8px">
    <div><span>Carte de bruit de l'État (Lden, jour-soir-nuit)</span><b>${b.lden != null ? b.lden + (b.lden >= 75 ? '+' : '–' + (b.lden + 5)) + ' dB(A)' : 'moins de 55 dB(A) ou hors carte'}</b></div>
    <div><span>Carte de bruit (Ln, nuit)</span><b>${b.ln != null ? b.ln + (b.ln >= 70 ? '+' : '–' + (b.ln + 5)) + ' dB(A)' : 'moins de 50 dB(A) ou hors carte'}</b></div>
    <div><span>Plan d'exposition au bruit (aérodrome Nîmes-Garons)</span><b>${b.peb ? 'zone ' + b.peb : 'hors zone'}</b></div>
    ${['autoroute', 'nationale', 'fer'].map(k => `<div><span>${ENV.FAM_L[k]} la plus proche</span><b>${b.majeures[k] ? esc(b.majeures[k].nom) + ' · ' + km(b.majeures[k].d) : 'à plus de 1,5 km'}</b></div>`).join('')}
  </div>
  ${b.voies.length ? `<h3 class="small" style="margin:12px 0 4px">Voies classées bruyantes à proximité</h3><div class="tablebox"><table class="tbl small"><thead><tr><th>Voie</th><th>Type</th><th>Catégorie</th><th>Distance</th><th>Secteur affecté</th></tr></thead><tbody>${b.voies.map(v => `<tr><td>${esc(v.nom)}</td><td>${esc(ENV.FAM_L[v.fam])}</td><td class="num">${v.cat && v.cat <= 5 ? v.cat : '—'}</td><td class="num">${km(v.d)}</td><td>${v.cat && v.cat <= 5 ? (v.d <= v.larg ? '<b style="color:var(--bad)">dedans</b>' : 'non') + ` <span class="muted">(${v.larg} m)</span>` : '—'}</td></tr>`).join('')}</tbody></table></div>` : ''}
  <p class="small muted" style="margin:8px 0 0">Catégories du classement sonore : 1 (la plus bruyante, secteur de 300 m de part et d'autre) à 5 (10 m). Dans un secteur affecté, une isolation acoustique renforcée est exigée pour les constructions neuves.</p>
  ${srcHtml(b.src)}`;
}
function inondHtml(f) {
  if (!f) return '<p class="small muted" style="margin:0">Chargement des données Géorisques…</p>';
  const cls = ['good', 'warn', 'bad'][f.niv];
  return `<div class="verdict ${cls}"><div><b>${esc(f.verdict)}</b><div class="small">${f.catnat10.length ? `${f.catnat10.length} arrêté(s) de catastrophe naturelle « inondations » dans la commune depuis 10 ans` : 'Aucun arrêté de catastrophe naturelle « inondations » dans la commune depuis 10 ans'} · ${f.catnatTot} depuis 1982.</div></div></div>
  ${f.approx ? `<p class="warnbox small" style="margin:8px 0">Position approximative : le statut « à cet endroit » est indicatif. Saisis l'adresse exacte pour une conclusion fiable.</p>` : ''}
  <div class="zl" style="margin-top:8px">
    <div><span>Inondation à cet endroit</span><b>${esc((f.inondation && f.inondation.adresse) || 'inconnu')}</b></div>
    <div><span>Inondation dans la commune</span><b>${esc((f.inondation && f.inondation.commune) || 'inconnu')}</b></div>
    <div><span>Remontée de nappe à cet endroit</span><b>${esc((f.nappe && f.nappe.adresse) || 'inconnu')}</b></div>
    <div><span>Retrait-gonflement des argiles</span><b>${esc((f.argile && f.argile.adresse) || 'inconnu')}</b></div>
    <div><span>Plan de prévention (PPRi)</span><b>${f.ppr.length ? f.ppr.map(p => esc(p.nom) + (p.revision ? ' (en révision)' : '')).join(', ') : 'aucun'}</b></div>
    <div><span>Atlas des zones inondables</span><b>${f.azi.length ? f.azi.map(esc).join(', ') : 'aucun'}</b></div>
  </div>
  ${f.catnat10.length ? `<h3 class="small" style="margin:12px 0 4px">Inondations reconnues (CatNat) depuis 10 ans dans la commune</h3><div class="zl">${f.catnat10.map(e => `<div><span>${esc(e.lib)}</span><b>${esc(e.deb)}${e.fin && e.fin !== e.deb ? ' → ' + esc(e.fin) : ''}</b></div>`).join('')}</div>` : ''}
  ${f.secheresse10 ? `<p class="small" style="margin:8px 0 0">Également ${f.secheresse10} arrêté(s) « sécheresse » (retrait-gonflement des argiles) depuis 10 ans.</p>` : ''}
  <p class="small muted" style="margin:8px 0 0">Les arrêtés CatNat portent sur la commune entière : ils montrent les épisodes reconnus, pas forcément la rue. Le zonage précis du PPRi figure dans l'état des risques (ERP) que le vendeur doit fournir.</p>
  ${f.url ? `<p class="small" style="margin:6px 0 0"><a href="${esc(f.url)}" target="_blank" rel="noopener">Ouvrir le rapport Géorisques à cet endroit</a> (vérifié le ${dfmt(f.t)})</p>` : ''}
  ${srcHtml(f.src)}`;
}
const km = d => d >= 1000 ? String(Math.round(d / 100) / 10).replace('.', ',') + ' km' : d + ' m';
function fillEnv(a) {
  const x = an(a), l = x.loc, bx = $('#env-bruit'), fx = $('#env-inond'); if (!bx) return;
  if (!l) { bx.innerHTML = fx.innerHTML = '<p class="small muted" style="margin:0">Bien non localisé : indique le quartier ou l\'adresse exacte.</p>'; return; }
  ENV.load().then(() => { const b = bruitOf(a); const el = $('#env-bruit'); if (el) el.innerHTML = bruitHtml(b, a); drawNoise(l); }).catch(() => { const el = $('#env-bruit'); if (el) el.innerHTML = '<p class="errbox">Données de bruit indisponibles. Recharge la page.</p>'; });
  const c = inondCached(a); if (c) fx.innerHTML = inondHtml(c);
  else inondOf(a).then(f => { const el = $('#env-inond'); if (el) el.innerHTML = inondHtml(f); }).catch(() => { const el = $('#env-inond'); if (el) el.innerHTML = '<p class="errbox">Géorisques ne répond pas pour le moment. Réessaie plus tard.</p>'; });
}
const CATC = { 1: '#8E1B1B', 2: '#C2412E', 3: '#E07A1F', 4: '#D9B526', 5: '#9AA0A6' };
function drawNoise(l) {
  if (!FMAP || !ENV.load) return;
  ENV.load().then(d => { if (!FMAP) return; const g = L.layerGroup();
    d.features.forEach(f => { const p = f.properties, b = f.bb; if (p.k !== 'cs' || !p.cat || p.cat > 5) return; if (b[2] < l.lon - .03 || b[0] > l.lon + .03 || b[3] < l.lat - .02 || b[1] > l.lat + .02) return;
      const lines = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
      lines.forEach(li => g.addLayer(L.polyline(li.map(c => [c[1], c[0]]), { color: CATC[p.cat], weight: p.cat <= 2 ? 5 : 3, opacity: .85 }).bindTooltip(`${esc(p.nom || 'voie ferrée')} · catégorie ${p.cat}`))); });
    g.addTo(FMAP); });
}
/* visites issues des carnets */
function carnetVisits(id) {
  return carnetsList().flatMap(c => items(c).filter(i => i.id === id).map(i => ({ date: c.date || '', heure: i.heure || '', cid: c.cid, titre: c.titre || 'Carnet' })));
}
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
function visitState(a) {
  const man = Object.values(DB.visites[a.id] || {}).map(v => ({ date: v.date || '', heure: '', man: true }));
  const cv = carnetVisits(a.id), all = [...man, ...cv].filter(v => v.date);
  const past = all.filter(v => v.date <= today()).sort((p, q) => (q.date + q.heure).localeCompare(p.date + p.heure));
  const fut = all.filter(v => v.date > today()).sort((p, q) => (p.date + p.heure).localeCompare(q.date + q.heure));
  return { visited: past.length > 0, last: past[0] || null, next: fut[0] || null, all };
}
const vdt = v => new Date(v.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + (v.heure ? ' à ' + v.heure.replace(':', 'h') : '');
function visitChip(a) { const s = visitState(a); if (s.last) return `<span class="chip ok" title="Visité">Visité le ${esc(vdt(s.last))}</span>`; if (s.next) return `<span class="chip q" title="Visite prévue">Visite le ${esc(vdt(s.next))}</span>`; return ''; }

/* ================================================================ classements personnels : « à visiter » (Mathieu et Julia) et « visités » (tous) */
const DUO_K = ['mathieu', 'julia'], DUO_N = { mathieu: 'Mathieu', julia: 'Julia' };
const isDuo = () => !!ME && DUO_K.includes(ME.key);
const uName = k => DUO_N[k] || ((DB.users || {})[k] || {}).n || k;
const avis = (id, k) => !!((DB.avisiter || {})[id] || {})[k];
function avisList(k) { return Object.keys(DB.avisiter || {}).filter(id => avis(id, k) && DB.annonces[id]); }
// bilans de visite : bilans/<id>/<utilisateur> = { avis: 'coeur' | 'ecarte', impr, forts, faibles, t }
const bil = (id, k) => ((DB.bilans || {})[id] || {})[k] || {};
const bAvis = (id, k) => bil(id, k).avis || '';
const bRempli = b => !!(b.avis || b.impr || b.forts || b.faibles);
function visitedList() {
  return list().filter(a => visitState(a).visited || Object.keys((DB.bilans || {})[a.id] || {}).length)
    .sort((p, q) => { const lp = visitState(p).last, lq = visitState(q).last; return ((lq && lq.date + lq.heure) || '').localeCompare((lp && lp.date + lp.heure) || ''); });
}
const lastVisitKey = id => { const l = visitState(ann(id)).last; return l ? l.date + l.heure : ''; };
// deux sortes de classement, même mécanique
const PK = {
  av: { db: 'prio', label: 'à visiter',
    base: k => avisList(k).sort((p, q) => (DB.avisiter[p][k].t || 0) - (DB.avisiter[q][k].t || 0)),
    remove: id => toggleAvis(id, false) },
  vis: { db: 'prioVis', label: 'visités',
    base: k => { const v = visitedList().map(a => a.id).filter(id => bAvis(id, k) !== 'ecarte');
      return v.sort((p, q) => (bAvis(q, k) === 'coeur') - (bAvis(p, k) === 'coeur') || lastVisitKey(p).localeCompare(lastVisitKey(q))); },
    remove: id => setBilan(id, 'avis', 'ecarte') }
};
// ordre de priorité : ordre enregistré, puis les biens ajoutés depuis
function prioOf(k, kind = 'av') {
  const base = PK[kind].base(k), saved = (((DB[PK[kind].db] || {})[k] || {}).ids || []).filter(id => base.includes(id));
  return saved.concat(base.filter(id => !saved.includes(id)));
}
const rankOf = (id, k, kind = 'av') => { const i = prioOf(k, kind).indexOf(id); return i < 0 ? null : i + 1; };
const hasPrio = (k, kind) => !!((DB[PK[kind].db] || {})[k]);
async function savePrio(ids, kind = 'av') { await STORE.set(PK[kind].db + '/' + ME.key, { ids, t: Date.now() }); }
async function toggleAvis(id, on) {
  if (!isDuo()) return;
  const v = on == null ? !avis(id, ME.key) : on;
  await STORE.set(`avisiter/${id}/${ME.key}`, v ? { t: Date.now() } : null);
  if (v) { const o = prioOf(ME.key); if (!o.includes(id)) o.push(id); await savePrio(o); }
  else await savePrio(prioOf(ME.key).filter(x => x !== id));
  toast(v ? `Ajouté à tes biens à visiter (n° ${rankOf(id, ME.key) || prioOf(ME.key).length})` : 'Retiré de tes biens à visiter');
}
async function setBilan(id, f, v) {
  await STORE.set(`bilans/${id}/${ME.key}/${f}`, v || null);
  await STORE.set(`bilans/${id}/${ME.key}/t`, Date.now());
  if (f === 'avis') {
    const o = prioOf(ME.key, 'vis').filter(x => x !== id);
    if (v === 'coeur') { const i = o.findIndex(x => bAvis(x, ME.key) !== 'coeur'); o.splice(i < 0 ? o.length : i, 0, id); }
    else if (v !== 'ecarte') o.push(id);
    await savePrio(o, 'vis');
    toast(v === 'coeur' ? 'Coup de cœur enregistré' : v === 'ecarte' ? 'Bien écarté de ton classement' : 'Avis retiré');
  }
}
function avisBadges(id) {
  let h = '';
  if (isDuo()) h += DUO_K.filter(k => avis(id, k)).map(k => `<span class="mk vis" title="${DUO_N[k]} : à visiter, priorité n° ${rankOf(id, k)}">${avatar(k, DUO_N[k])}n°${rankOf(id, k)}</span>`).join('');
  h += usersList().filter(u => bAvis(id, u.k)).map(u => { const c = bAvis(id, u.k) === 'coeur'; return `<span class="mk ${c ? 'coeur' : 'ecarte'}" title="${esc(u.n)} : ${c ? 'coup de cœur' : 'à écarter'} après visite">${avatar(u.k, u.n)}${c ? '♥' : '⊘'}</span>`; }).join('');
  return h;
}
const thumb = (id, cls = 'pth') => `<a class="pth-a" href="#fiche/${encodeURIComponent(id)}" tabindex="-1">${photoHtml(id, cls)}</a>`;

/* ---------- liste ordonnable (commune aux deux pages) */
function prow(id, i, n, kind, cmpK) {
  const a = ann(id), x = an(a), r = cmpK ? rankOf(id, cmpK, kind) : null, ba = bAvis(id, ME.key);
  const otherLine = cmpK ? `<div class="small ${r ? '' : 'muted'}">${avatar(cmpK, uName(cmpK))} ${esc(uName(cmpK))} : ${r ? `n° ${r}${r === i + 1 ? ' · même rang' : ''}` : kind === 'vis' && bAvis(id, cmpK) === 'ecarte' ? 'écarté' : kind === 'vis' ? 'pas encore classé' : 'pas dans sa liste'}</div>` : '';
  const vs = kind === 'vis' ? visitState(a).last : null;
  return `<li class="prow card" data-id="${esc(id)}"><span class="handle" title="Glisser pour changer la priorité" aria-hidden="true">⠿</span><b class="rk">${i + 1}</b>
    ${thumb(id)}
    <div class="pinfo"><a href="#fiche/${encodeURIComponent(id)}" style="color:inherit;text-decoration:none"><b>${esc(id)}</b>${ba === 'coeur' ? ' <span class="heart" title="Coup de cœur">♥</span>' : ''} · ${esc(lieu(a))}</a>
      <div class="small"><b>${eur(prixActuel(a))}</b> · ${a.surface || '?'} m² · ${a.chambres ?? '?'} ch. <span class="score ${scoreCls(x.score)}">${x.score}</span>${kind === 'av' ? ' ' + verdictPill(a) : ''}${markOf(id, ME.key) === 'fav' ? ' <span title="Favori">★</span>' : ''}${vs ? ` <span class="muted vdate">· visité le ${esc(vdt(vs))}</span>` : ''}</div>
      ${otherLine}</div>
    <div class="pbtn"><button class="btn sm ghost" data-up="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Monter">↑</button><button class="btn sm ghost" data-down="${i}" ${i === n - 1 ? 'disabled' : ''} aria-label="Descendre">↓</button><button class="btn sm ghost" data-prdel="${esc(id)}" aria-label="${kind === 'vis' ? 'Écarter' : 'Retirer de ma liste'}" title="${kind === 'vis' ? 'Écarter ce bien' : 'Retirer de ma liste'}">✕</button></div></li>`;
}
function bindPrio(mine, kind) {
  const mv = async (i, j) => { const o = mine.slice(); const [x] = o.splice(i, 1); o.splice(j, 0, x); await savePrio(o, kind); };
  $$('[data-up]').forEach(b => b.onclick = () => mv(+b.dataset.up, +b.dataset.up - 1));
  $$('[data-down]').forEach(b => b.onclick = () => mv(+b.dataset.down, +b.dataset.down + 1));
  $$('[data-prdel]').forEach(b => b.onclick = () => PK[kind].remove(b.dataset.prdel));
  const ol = $('#plist'); if (!ol) return;
  let drag = null;
  ol.addEventListener('pointerdown', e => {
    const h = e.target.closest('.handle'); if (!h) return; e.preventDefault();
    drag = h.closest('.prow'); drag.classList.add('drag');
    const move = ev => {
      if (!drag) return; ev.preventDefault();
      const el = document.elementFromPoint(ev.clientX, ev.clientY), over = el && el.closest('.prow');
      if (over && over !== drag && over.parentNode === ol) { const r = over.getBoundingClientRect(); ol.insertBefore(drag, ev.clientY < r.top + r.height / 2 ? over : over.nextSibling); }
      if (ev.clientY < 70) window.scrollBy(0, -12); else if (ev.clientY > innerHeight - 90) window.scrollBy(0, 12);
    };
    const up = async () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      if (!drag) return; drag.classList.remove('drag'); drag = null;
      $$('#plist .prow .rk').forEach((b, i) => b.textContent = i + 1);
      const o = $$('#plist .prow').map(li => li.dataset.id);
      if (JSON.stringify(o) !== JSON.stringify(mine)) { await savePrio(o, kind); toast('Ordre enregistré'); }
    };
    window.addEventListener('pointermove', move, { passive: false }); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  });
}
// graphique « deux ordres côte à côte » entre deux personnes
function slopeSvg(A, B, nA, nB, etat) {
  const ids = [...new Set(A.concat(B))], n = Math.max(A.length, B.length, 1), H = 34 * n + 30, W = 400, xl = 118, xr = W - 118, y = r => 26 + (r - 1) * 34;
  const col = { ok: 'var(--good)', mid: 'var(--warn)', ko: 'var(--bad)', seul: 'var(--muted)' };
  let g = '';
  ids.forEach(id => {
    const a = ann(id); if (!a) return;
    const m = A.indexOf(id) + 1, j = B.indexOf(id) + 1, e = etat(m, j), c = col[e];
    g += `<g class="sl" data-slope="${esc(id)}" tabindex="0"><title>${esc(`${id} (${lieu(a)}, ${eur(prixActuel(a))}) · ${nA} ${m ? 'n° ' + m : '—'} · ${nB} ${j ? 'n° ' + j : '—'}`)}</title>`;
    if (m && j) g += `<line x1="${xl}" y1="${y(m)}" x2="${xr}" y2="${y(j)}" stroke="${c}" stroke-width="${e === 'ok' ? 3 : 2.2}" stroke-linecap="round" opacity=".85"/>`;
    if (m) g += `<circle cx="${xl}" cy="${y(m)}" r="6" fill="${c}"/><text x="${xl - 12}" y="${y(m) + 4}" text-anchor="end">${m}. ${esc(id)}</text>`;
    if (j) g += `<circle cx="${xr}" cy="${y(j)}" r="6" fill="${c}"/><text x="${xr + 12}" y="${y(j) + 4}">${j}. ${esc(id)}</text>`;
    g += '</g>';
  });
  return `<svg class="slope" viewBox="0 0 ${W} ${H}" role="img" aria-label="Comparaison des ordres de priorité"><text x="${xl}" y="12" text-anchor="middle" class="hd">${esc(nA)}</text><text x="${xr}" y="12" text-anchor="middle" class="hd">${esc(nB)}</text>${g}</svg>`;
}
const etat2 = (m, j) => m && j ? (Math.abs(m - j) <= 1 ? 'ok' : Math.abs(m - j) >= 3 ? 'ko' : 'mid') : 'seul';
function spearman(both) {
  const byM = both.slice().sort((p, q) => p.m - q.m), byJ = both.slice().sort((p, q) => p.j - q.j), n = both.length;
  let d2 = 0; both.forEach(r => { const d = byM.indexOf(r) - byJ.indexOf(r); d2 += d * d; });
  return 1 - 6 * d2 / (n * (n * n - 1));
}
function bindSlope() {
  $$('tr[data-href]').forEach(tr => tr.onclick = e => { if (!e.target.closest('a,button')) location.hash = tr.dataset.href; });
  $$('[data-slope]').forEach(g => { g.onclick = () => { location.hash = '#fiche/' + encodeURIComponent(g.dataset.slope); }; g.onkeydown = e => { if (e.key === 'Enter') g.onclick(); }; });
}
const segm = (cur, opts, attr) => `<div class="segm" role="tablist">${opts.map(([k, l]) => `<button role="tab" aria-selected="${cur === k}" data-${attr}="${k}">${l}</button>`).join('')}</div>`;

/* ---------- page « À visiter » (Mathieu et Julia) */
function duoCompare() {
  const M = prioOf('mathieu'), J = prioOf('julia'), ids = [...new Set(M.concat(J))];
  const rows = ids.map(id => {
    const m = M.indexOf(id) + 1 || null, j = J.indexOf(id) + 1 || null;
    const mm = m || M.length + 1, jj = j || J.length + 1;
    return { id, a: ann(id), m, j, moy: (mm + jj) / 2, ecart: m && j ? Math.abs(m - j) : null, best: Math.min(mm, jj) };
  }).filter(r => r.a);
  rows.sort((p, q) => p.moy - q.moy || p.best - q.best || an(q.a).score - an(p.a).score);
  rows.forEach((r, i) => { r.rc = i + 1; r.etat = etat2(r.m, r.j); });
  return { M, J, rows };
}
const ETAT = { ok: ['Accord', 'good'], mid: ['Proche', 'warn'], ko: ['À discuter', 'bad'], seul: ['Une seule liste', 'neu'] };
let AVT = LS.get('mn-avt', 'moi');
function vAVisiter() {
  if (!isDuo()) { $('#app').innerHTML = `<div class="wrap" style="max-width:640px"><div class="page-h"><div><div class="eyebrow">Priorités</div><h1>À visiter</h1></div></div><div class="card pad empty">Cette page sert à Mathieu et Julia pour classer les biens qu'ils veulent visiter. Les autres utilisateurs n'y ont pas accès.</div></div>`; return; }
  const me = ME.key, ot = other(), mine = prioOf(me), cmp = duoCompare();
  let body = '';
  if (AVT === 'moi') {
    const sugg = prioOf(ot).filter(id => !mine.includes(id));
    const avail = list().filter(a => a.statut !== 'retiree' && !mine.includes(a.id) && markOf(a.id, me) !== 'rej').sort((p, q) => (markOf(q.id, me) === 'fav') - (markOf(p.id, me) === 'fav') || an(q).score - an(p).score);
    body = `<p class="muted" style="margin-top:0">Glisse les biens par la poignée <b>⠿</b> (ou utilise les flèches) : le n° 1 est celui que tu veux visiter en premier. ${DUO_N[ot]} classe les siens de son côté ; l'onglet « Comparer » confronte les deux ordres.</p>
    <ol class="plist" id="plist">${mine.map((id, i) => prow(id, i, mine.length, 'av', ot)).join('') || '<li class="card pad empty" style="list-style:none">Aucun bien à visiter pour l\'instant. Ajoute-en depuis une fiche (bouton « À visiter ») ou ci-dessous.</li>'}</ol>
    <div class="card pad row" style="margin-top:12px"><select class="inp" id="av-add" style="flex:1 1 260px"><option value="">Ajouter un bien à ma liste…</option>${avail.map(a => `<option value="${esc(a.id)}">${markOf(a.id, me) === 'fav' ? '★ ' : ''}${esc(a.id)} · ${esc(lieu(a))} · ${eur(prixActuel(a))} · score ${an(a).score}</option>`).join('')}</select><button class="btn primary" id="av-addb">Ajouter</button></div>
    ${sugg.length ? `<div class="card pad" style="margin-top:12px"><div class="sec-h"><h2>À visiter pour ${DUO_N[ot]}, pas encore dans ta liste</h2></div><div class="avsugg">${sugg.map(id => { const a = ann(id); return `<div class="srow">${thumb(id)}<div style="flex:1;min-width:0"><a href="#fiche/${encodeURIComponent(id)}"><b>${esc(id)}</b></a> <span class="small muted">${esc(lieu(a))} · ${eur(prixActuel(a))}</span><div class="small">${DUO_N[ot]} : n° ${rankOf(id, ot)}</div></div><button class="btn sm" data-avadd="${esc(id)}">Ajouter à ma liste</button></div>`; }).join('')}</div></div>` : ''}`;
  } else {
    const { M, J, rows } = cmp, both = rows.filter(r => r.m && r.j);
    const n = k => rows.filter(r => r.etat === k).length;
    const rho = both.length >= 3 ? spearman(both) : null;
    body = !rows.length ? '<div class="card pad empty">Aucun bien à visiter pour l\'instant.</div>' : `
    <div class="kpis small-k">
      <div class="kpi"><b>${M.length} · ${J.length}</b><span>biens à visiter Mathieu · Julia</span></div>
      <div class="kpi"><b>${both.length}</b><span>dans les deux listes</span></div>
      <div class="kpi"><b style="color:var(--good)">${n('ok')}</b><span>en accord (écart ≤ 1 rang)</span></div>
      <div class="kpi"><b style="color:var(--bad)">${n('ko') + n('seul')}</b><span>à discuter (écart ≥ 3 ou une seule liste)</span></div>
      ${rho != null ? `<div class="kpi"><b>${Math.round((rho + 1) * 50)} %</b><span>concordance des ordres communs</span></div>` : ''}
    </div>
    <div class="two cmpw">
      <div class="card pad"><div class="sec-h"><h2>Les deux ordres côte à côte</h2></div>${slopeSvg(M, J, 'Mathieu', 'Julia', etat2)}<p class="small muted" style="margin:6px 0 0">Chaque ligne relie le rang d'un bien chez Mathieu (à gauche) et chez Julia (à droite). Ligne plate : même priorité. Ligne très inclinée : à discuter. Touche un bien pour ouvrir sa fiche.</p></div>
      <div class="card pad"><div class="sec-h"><h2>Ordre commun proposé</h2></div>
        <div class="tblw"><table class="tbl cmp"><thead><tr><th>#</th><th>Bien</th><th class="num">Mathieu</th><th class="num">Julia</th><th>Lecture</th></tr></thead><tbody>
        ${rows.map(r => `<tr data-href="#fiche/${encodeURIComponent(r.id)}"><td class="num"><b>${r.rc}</b></td><td><div class="bcell">${photoHtml(r.id, 'tth')}<div><b>${esc(r.id)}</b><div class="small muted">${esc(lieu(r.a))}<span class="mprix"> · ${eur(prixActuel(r.a))}</span></div></div></div></td><td class="num">${r.m ? 'n° ' + r.m : '<span class="muted">—</span>'}</td><td class="num">${r.j ? 'n° ' + r.j : '<span class="muted">—</span>'}</td><td><span class="pill p-${ETAT[r.etat][1]}">${ETAT[r.etat][0]}${r.ecart != null && r.ecart > 0 ? ' · écart ' + r.ecart : ''}</span>${!r.m || !r.j ? `<div class="small muted abs">absent chez ${!r.m ? 'Mathieu' : 'Julia'}</div>` : ''}</td></tr>`).join('')}
        </tbody></table></div>
        <p class="small muted" style="margin:8px 0">Ordre commun = moyenne des deux rangs. Un bien absent d'une liste y compte comme placé juste après le dernier.</p>
        <div class="row"><label class="small">Préparer un carnet avec les</label><select class="inp" id="cmp-n" style="width:auto">${[...new Set([3, 4, 5, 6, 8].map(k => Math.min(k, rows.length)))].map(k => `<option ${k === Math.min(4, rows.length) ? 'selected' : ''}>${k}</option>`).join('')}</select><label class="small">premiers</label><button class="btn primary" id="cmp-carnet">Créer le carnet</button></div>
      </div>
    </div>`;
  }
  $('#app').innerHTML = `<div class="wrap"><div class="page-h"><div><div class="eyebrow">Biens à visiter · ${esc(ME.name)}</div><h1>Priorités</h1></div></div>${segm(AVT, [['moi', 'Mon ordre de priorité'], ['comp', `Comparer avec ${DUO_N[ot]}`]], 'avt')}${body}</div>`;
  $$('[data-avt]').forEach(b => b.onclick = () => { AVT = b.dataset.avt; LS.set('mn-avt', AVT); vAVisiter(); });
  bindSlope();
  if (AVT === 'moi') {
    bindPrio(mine, 'av');
    $$('[data-avadd]').forEach(b => b.onclick = () => toggleAvis(b.dataset.avadd, true));
    const ab = $('#av-addb'); if (ab) ab.onclick = () => { const v = $('#av-add').value; if (v) toggleAvis(v, true); };
  } else { const b = $('#cmp-carnet'); if (b) b.onclick = () => newCarnet(cmp.rows.slice(0, +$('#cmp-n').value).map(r => r.id)); }
}

/* ---------- page « Bilan des visites » (tous les utilisateurs) */
let BLT = LS.get('mn-blt', 'bilans'), BLF = LS.get('mn-blf', 'tous'), BLVS = LS.get('mn-blvs', null);
const BOPEN = new Set();
function bilanRow(u, id, mine) {
  const b = bil(id, u.k), r = rankOf(id, u.k, 'vis'), av = b.avis;
  const tag = av === 'coeur' ? '<span class="pill p-good">♥ Coup de cœur</span>' : av === 'ecarte' ? '<span class="pill p-bad">⊘ À écarter</span>' : '';
  const rk = hasPrio(u.k, 'vis') && r ? `<span class="pill p-neu">n° ${r}</span>` : '';
  const txt = [b.impr && `<p class="bl-impr">${esc(b.impr)}</p>`, b.forts && `<p class="bl-f"><b>+</b> ${esc(b.forts)}</p>`, b.faibles && `<p class="bl-w"><b>−</b> ${esc(b.faibles)}</p>`].filter(Boolean).join('');
  return `<div class="bl-u${mine ? ' me' : ''}"><div class="bl-uh">${avatar(u.k, u.n)}<b>${esc(u.n)}</b> ${tag} ${rk}${b.t ? `<span class="small muted">· ${dfmt(b.t)}</span>` : ''}</div>${txt || (av || rk ? '' : '<p class="small muted" style="margin:2px 0 0">Pas encore de bilan.</p>')}</div>`;
}
function bilanCard(a) {
  const id = a.id, me = ME.key, b = bil(id, me), vs = visitState(a), x = an(a), users = usersList();
  const others = users.filter(u => u.k !== me && bRempli(bil(id, u.k)));
  const cv = vs.all.filter(v => v.date <= today()).sort((p, q) => (q.date + q.heure).localeCompare(p.date + p.heure));
  const notesCarnet = carnetsList().flatMap(c => items(c).filter(i => i.id === id && i.note).map(i => i.note));
  const open = BOPEN.has(id) || (!bRempli(b) && BOPEN.size === 0 && false);
  return `<article class="card bl-card" id="bl-${esc(id)}" data-id="${esc(id)}">
    <div class="bl-head">${thumb(id, 'bth')}
      <div class="bl-ti"><a href="#fiche/${encodeURIComponent(id)}" style="color:inherit;text-decoration:none"><b>${esc(id)}</b> · ${esc(lieu(a))}</a>
        <div class="small"><b>${eur(prixActuel(a))}</b> · ${a.surface || '?'} m² · ${a.chambres ?? '?'} ch. <span class="score ${scoreCls(x.score)}">${x.score}</span></div>
        <div class="small muted">${cv.length ? 'Visité le ' + cv.map(v => esc(vdt(v)) + (v.cid ? ` (<a href="#carnet/${encodeURIComponent(v.cid)}">carnet</a>)` : '')).join(', ') : 'Bilan saisi sans visite enregistrée'}</div></div>
      <div class="bl-avis" role="group" aria-label="Mon avis">
        <button class="stbtn coeur" data-bav="coeur" aria-pressed="${b.avis === 'coeur'}">♥ Coup de cœur</button>
        <button class="stbtn ecarte" data-bav="ecarte" aria-pressed="${b.avis === 'ecarte'}">⊘ À écarter</button></div>
    </div>
    <div class="bl-who">${users.filter(u => bRempli(bil(id, u.k)) || rankOf(id, u.k, 'vis')).map(u => { const av = bAvis(id, u.k), r = hasPrio(u.k, 'vis') ? rankOf(id, u.k, 'vis') : null; return `<span class="bl-chip ${av}" title="${esc(u.n)}">${avatar(u.k, u.n)}${av === 'coeur' ? '♥' : av === 'ecarte' ? '⊘' : '·'}${r ? ' n°' + r : ''}</span>`; }).join('')}</div>
    <details class="bl-ed" ${open ? 'open' : ''}><summary>${bRempli(b) && (b.impr || b.forts || b.faibles) ? 'Mon bilan' : 'Écrire mon bilan'}</summary>
      <div class="bl-grid">
        <div class="fld bl-full"><label>Impressions, éléments importants</label><textarea class="inp bl-ta" data-bf="impr" rows="3" placeholder="Ambiance, état réel, voisinage, ce qui a surpris…">${esc(b.impr || '')}</textarea></div>
        <div class="fld"><label>Points forts</label><textarea class="inp bl-ta" data-bf="forts" rows="3" placeholder="Un point par ligne">${esc(b.forts || '')}</textarea></div>
        <div class="fld"><label>Points faibles</label><textarea class="inp bl-ta" data-bf="faibles" rows="3" placeholder="Un point par ligne">${esc(b.faibles || '')}</textarea></div>
      </div>
      ${notesCarnet.length ? `<p class="small muted" style="margin:6px 0 0">Notes du carnet : ${notesCarnet.map(esc).join(' · ')}</p>` : ''}
      <p class="small muted bl-saved" style="margin:6px 0 0">Enregistré automatiquement.</p>
    </details>
    ${others.length ? `<div class="bl-others"><div class="eyebrow" style="margin:0 0 4px">Ce qu'en pensent les autres</div>${others.map(u => bilanRow(u, id)).join('')}</div>` : ''}
  </article>`;
}
function bilanCompare(vis) {
  const users = usersList().filter(u => hasPrio(u.k, 'vis') || vis.some(a => bRempli(bil(a.id, u.k))));
  const P = Object.fromEntries(users.map(u => [u.k, prioOf(u.k, 'vis')]));
  const rows = vis.map(a => {
    const per = users.map(u => ({ k: u.k, r: P[u.k].indexOf(a.id) + 1 || null, av: bAvis(a.id, u.k) }));
    const pos = per.map(p => p.av === 'ecarte' ? P[p.k].length + 2 : p.r || P[p.k].length + 1);
    const moy = pos.length ? pos.reduce((s, v) => s + v, 0) / pos.length : 99;
    const nc = per.filter(p => p.av === 'coeur').length, ne = per.filter(p => p.av === 'ecarte').length;
    const rs = per.filter(p => p.r).map(p => p.r), ec = rs.length >= 2 ? Math.max(...rs) - Math.min(...rs) : null;
    const etat = nc && ne ? 'conflit' : ne && ne === per.length ? 'ecarte' : nc >= 2 && !ne ? 'coeur' : ne ? 'ecarte1' : ec != null && ec >= 3 ? 'ecart' : nc ? 'coeur1' : 'neutre';
    return { id: a.id, a, per, moy, nc, ne, ec, etat };
  });
  rows.sort((p, q) => p.moy - q.moy || q.nc - p.nc || an(q.a).score - an(p.a).score);
  rows.forEach((r, i) => r.rc = i + 1);
  return { users, P, rows };
}
const BETAT = { coeur: ['Coup de cœur commun', 'good'], coeur1: ['Un coup de cœur', 'good'], conflit: ['Désaccord : cœur et écarté', 'bad'], ecarte: ['Écarté par tous', 'neu'], ecarte1: ['Écarté par un de vous', 'warn'], ecart: ['Rangs très différents', 'warn'], neutre: ['Sans avis tranché', 'neu'] };
function vBilan(arg) {
  const vis = visitedList(), me = ME.key, b = id => bil(id, me);
  const nAfaire = vis.filter(a => !bRempli(b(a.id))).length;
  const fut = carnetsList().filter(c => !c.archive && (!c.date || c.date > today()) && items(c).length);
  const futHtml = BLT === 'bilans' && fut.length ? `<div class="card pad bl-fut"><div class="sec-h"><h2>Visites à venir</h2></div>${fut.map(c => `<div class="srow"><div style="flex:1 1 220px;min-width:0"><a href="#carnet/${encodeURIComponent(c.cid)}"><b>${esc(c.titre || 'Carnet')}</b></a> <span class="small muted">· ${c.date ? 'prévu le ' + esc(new Date(c.date + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })) : 'sans date'} · ${items(c).map(i => esc(i.id)).join(', ')}</span><div class="small muted">Ses biens apparaîtront ici le jour de la visite.</div></div><button class="btn sm primary" data-cntoday="${esc(c.cid)}">Visites faites aujourd'hui</button></div>`).join('')}</div>` : '';
  let body = '';
  if (!vis.length) body = `<div class="card pad empty">Aucun bien visité pour l'instant. Un bien apparaît ici dès que la date d'une visite est passée : visite notée sur sa fiche ou bien inscrit dans un carnet de visites.</div>`;
  else if (BLT === 'bilans') {
    const F = { tous: ['Tous', () => true], afaire: [`À compléter (${nAfaire})`, a => !bRempli(b(a.id))], coeur: ['Coups de cœur', a => usersList().some(u => bAvis(a.id, u.k) === 'coeur')], ecarte: ['Écartés', a => usersList().some(u => bAvis(a.id, u.k) === 'ecarte')] };
    const arr = vis.filter(F[BLF] ? F[BLF][1] : () => true);
    body = `<div class="chips bl-filt">${Object.entries(F).map(([k, [l]]) => `<button class="chipbtn" aria-pressed="${BLF === k}" data-blf="${k}">${l}</button>`).join('')}</div>
      <div class="bl-list">${arr.map(bilanCard).join('') || '<div class="card pad empty">Aucun bien dans ce filtre.</div>'}</div>`;
  } else if (BLT === 'classer') {
    const mine = prioOf(me, 'vis'), ec = vis.filter(a => bAvis(a.id, me) === 'ecarte');
    const cands = usersList().filter(u => u.k !== me && hasPrio(u.k, 'vis'));
    if (!BLVS || BLVS === me || !cands.some(u => u.k === BLVS)) BLVS = (cands.find(u => u.k === other()) || cands[0] || {}).k || null;
    body = `<p class="muted" style="margin-top:0">Classe les biens visités du plus au moins prioritaire : glisse-les par la poignée <b>⠿</b> ou utilise les flèches. Les coups de cœur se placent en tête au moment où tu les marques. ✕ écarte un bien de ton classement.</p>
      <ol class="plist" id="plist">${mine.map((id, i) => prow(id, i, mine.length, 'vis', BLVS)).join('') || '<li class="card pad empty" style="list-style:none">Tous les biens visités sont écartés.</li>'}</ol>
      ${ec.length ? `<div class="card pad" style="margin-top:12px"><div class="sec-h"><h2>Écartés (hors classement)</h2></div><div class="avsugg">${ec.map(a => `<div class="srow">${thumb(a.id)}<div style="flex:1;min-width:0"><a href="#fiche/${encodeURIComponent(a.id)}"><b>${esc(a.id)}</b></a> <span class="small muted">${esc(lieu(a))} · ${eur(prixActuel(a))}</span></div><button class="btn sm" data-reint="${esc(a.id)}">Remettre dans le classement</button></div>`).join('')}</div></div>` : ''}`;
  } else {
    const { users, P, rows } = bilanCompare(vis);
    const cnt = k => rows.filter(r => r.etat === k).length;
    const pairs = users.filter(u => u.k !== me);
    if (!BLVS || !pairs.some(u => u.k === BLVS)) BLVS = (pairs.find(u => u.k === other()) || pairs[0] || {}).k || null;
    const vsU = BLVS && users.find(u => u.k === BLVS), meIn = users.some(u => u.k === me);
    body = !users.length ? '<div class="card pad empty">Personne n\'a encore saisi de bilan ou de classement.</div>' : `
    <div class="kpis small-k">
      <div class="kpi"><b>${vis.length}</b><span>biens visités</span></div>
      <div class="kpi"><b style="color:var(--good)">${cnt('coeur')}</b><span>coups de cœur communs</span></div>
      <div class="kpi"><b style="color:var(--bad)">${cnt('conflit')}</b><span>désaccords (cœur d'un côté, écarté de l'autre)</span></div>
      <div class="kpi"><b>${cnt('ecarte')}</b><span>écartés par tous</span></div>
    </div>
    <div class="card pad"><div class="sec-h"><h2>Tous les avis, dans l'ordre commun</h2></div>
      <div class="tblw"><table class="tbl cmp bl-mx"><thead><tr><th>#</th><th>Bien</th>${users.map(u => `<th class="num">${avatar(u.k, u.n)}<span class="uh">${esc(u.n)}</span></th>`).join('')}<th>Lecture</th></tr></thead><tbody>
      ${rows.map(r => `<tr data-href="#bilan/${encodeURIComponent(r.id)}"><td class="num"><b>${r.rc}</b></td><td><div class="bcell">${photoHtml(r.id, 'tth')}<div><b>${esc(r.id)}</b><div class="small muted">${esc(lieu(r.a))}<span class="mprix"> · ${eur(prixActuel(r.a))}</span></div></div></div></td>
        ${r.per.map(p => `<td class="num mx ${p.av}">${p.av === 'coeur' ? '<span class="heart">♥</span> ' : p.av === 'ecarte' ? '<span class="nope">⊘</span>' : ''}${p.av !== 'ecarte' ? (hasPrio(p.k, 'vis') && p.r ? 'n° ' + p.r : p.av ? '' : '<span class="muted">—</span>') : ''}</td>`).join('')}
        <td><span class="pill p-${BETAT[r.etat][1]}">${BETAT[r.etat][0]}</span></td></tr>`).join('')}
      </tbody></table></div>
      <p class="small muted" style="margin:8px 0 0">♥ coup de cœur · ⊘ écarté · n° rang dans le classement de chacun (— : pas encore d'avis). Ordre commun = moyenne des rangs ; un bien écarté compte comme placé après le dernier. Touche une ligne pour lire les bilans du bien.</p>
    </div>
    ${meIn && vsU ? `<div class="card pad" style="margin-top:12px"><div class="sec-h row" style="justify-content:space-between"><h2>Mon classement face à</h2>${pairs.length > 1 ? `<select class="inp" id="bl-vs" style="width:auto">${pairs.map(u => `<option value="${esc(u.k)}" ${u.k === BLVS ? 'selected' : ''}>${esc(u.n)}</option>`).join('')}</select>` : `<b>${esc(vsU.n)}</b>`}</div>
      ${slopeSvg(P[me], P[BLVS], ME.name, vsU.n, etat2)}<p class="small muted" style="margin:6px 0 0">Ligne plate : même priorité. Ligne très inclinée : à discuter. Les biens écartés n'apparaissent pas.</p></div>` : ''}`;
  }
  $('#app').innerHTML = `<div class="wrap"><div class="page-h"><div><div class="eyebrow">Biens visités · ${esc(ME.name)}</div><h1>Bilan des visites</h1></div></div>
    ${segm(BLT, [['bilans', 'Bilans'], ['classer', 'Mon classement'], ['comp', 'Confronter']], 'blt')}${futHtml}${body}</div>`;
  $$('[data-blt]').forEach(x => x.onclick = () => { BLT = x.dataset.blt; LS.set('mn-blt', BLT); vBilan(); window.scrollTo(0, 0); });
  $$('[data-blf]').forEach(x => x.onclick = () => { BLF = x.dataset.blf; LS.set('mn-blf', BLF); vBilan(); });
  bindSlope();
  $$('[data-cntoday]').forEach(x => x.onclick = async () => { await STORE.set(`carnets/${x.dataset.cntoday}/date`, today()); toast('Date du carnet passée à aujourd\'hui : ses biens sont dans le bilan'); });
  if (BLT === 'classer') { bindPrio(prioOf(me, 'vis'), 'vis'); $$('[data-reint]').forEach(x => x.onclick = () => setBilan(x.dataset.reint, 'avis', '')); }
  if (BLT === 'comp') { const s = $('#bl-vs'); if (s) s.onchange = () => { BLVS = s.value; LS.set('mn-blvs', BLVS); vBilan(); }; }
  if (BLT === 'bilans') bindBilans();
  if (arg && BLT === 'bilans') { const el = document.getElementById('bl-' + arg); if (el) { BOPEN.add(arg); const d = el.querySelector('details'); if (d) d.open = true; setTimeout(() => el.scrollIntoView({ block: 'start', behavior: 'smooth' }), 50); el.classList.add('flash'); } }
}
function bindBilans() {
  $$('.bl-card').forEach(card => {
    const id = card.dataset.id;
    $$('[data-bav]', card).forEach(btn => btn.onclick = () => setBilan(id, 'avis', bAvis(id, ME.key) === btn.dataset.bav ? '' : btn.dataset.bav));
    const det = $('details', card); det.ontoggle = () => { det.open ? BOPEN.add(id) : BOPEN.delete(id); };
    $$('[data-bf]', card).forEach(ta => {
      const save = () => { clearTimeout(ta._t); if (ta.value !== (bil(id, ME.key)[ta.dataset.bf] || '')) setBilan(id, ta.dataset.bf, ta.value.trim() ? ta.value : ''); };
      ta.oninput = () => { clearTimeout(ta._t); ta._t = setTimeout(save, 900); };
      ta.onblur = save;
    });
  });
}
// résumé des bilans sur la fiche d'un bien
function bilanFicheHtml(a) {
  const users = usersList().filter(u => bRempli(bil(a.id, u.k)));
  if (!visitState(a).visited && !users.length) return '';
  return `<div class="card pad"><div class="sec-h row" style="justify-content:space-between"><h2>Bilans de visite</h2><a class="btn sm" href="#bilan/${encodeURIComponent(a.id)}">${bRempli(bil(a.id, ME.key)) ? 'Modifier mon bilan' : 'Écrire mon bilan'}</a></div>
    ${users.length ? users.map(u => bilanRow(u, a.id, u.k === ME.key)).join('') : '<p class="small muted" style="margin:0">Personne n\'a encore saisi de bilan pour ce bien.</p>'}</div>`;
}

/* ================================================================ démarrage */
/* Secteurs ajoutés après l'installation (données publiques) : ajoutés à la volée, sans réécrire la référence stockée dans la base. */
const REF_ADD = {
  communes: [{ c: 'POUL', n: 'Poulx', insee: '30206', cp: '30320', lat: 43.9107, lon: 4.4245, del: 12.6, delRef: 36.3, delAn: 2025, delSrc: 'SSMSI', gare: 20, suivie: true }],
  // temps de trajet : OSRM (OpenStreetMap) calé sur les relevés Google de la Boussole pour Marguerittes, Courbessac et Rodilhan
  anchors: [["Poulx", 43.9107, 4.4245, {"cam_LS": [18, 25], "cpm_LS": [18, 26], "kmh_LS": [10.8], "kms_LS": [11.4], "cam_ST": [26, 38], "cpm_ST": [25, 43], "kmh_ST": [13.0], "kms_ST": [13.5], "cam_SV": [23, 31], "cpm_SV": [26, 35], "kmh_SV": [12.2], "kms_SV": [12.1], "kmh_IFSI": [19.8], "kms_IFSI": [20.5], "r_am": [30, 39], "r_pm": [26, 37], "r_kmam": [25.8], "r_kmpm": [22.4], "rb_am": [85.5], "rb_pm": [85.3], "rb_km": [20.8]}]]
};
function patchRef(R) {
  R.communes = R.communes || [];
  for (const c of REF_ADD.communes) if (!R.communes.some(x => x.c === c.c)) { const i = R.communes.findIndex(x => !x.lat); R.communes.splice(i < 0 ? R.communes.length : i, 0, c); }
  if (R.est && R.est.anchors) for (const a of REF_ADD.anchors) if (!R.est.anchors.some(x => x[0] === a[0])) R.est.anchors.push(a);
  if (E.analyse._est) E.analyse._est = null;
}
async function loadRef() {
  let r = await STORE.get('ref');
  if (typeof r === 'string') { try { REF = JSON.parse(r); } catch (e) { REF = null; } }
  if (!REF && STORE.demo) { try { REF = await fetch('data/ref.json').then(x => x.ok ? x.json() : null); } catch (e) { } }
  if (REF) patchRef(REF);
  return !!REF;
}
async function afterStore() {
  if (!(await loadRef())) return vInstall();
  if (ME) subscribe(); else vLogin('who');
}
function vInstall() {
  $('#top').hidden = true; $('#arches').hidden = true;
  $('#app').innerHTML = `<div class="login"><div class="card">
    <div><div class="eyebrow">Maisons Nîmes · installation</div><h1>Données de départ</h1><p class="muted" style="margin:6px 0 0">La base familiale est vide. Charge le fichier d'installation fourni par Claude (<b>maisons-nimes-installation.json</b>) : il contient la cartographie sécuritaire, les avis de Jo, les points de la Boussole et la première sélection d'annonces. Ces données restent privées, dans la base protégée par le code.</p></div>
    <label class="drop" tabindex="0"><input type="file" id="inst" accept=".json,application/json" hidden><b>Choisir le fichier</b></label>
    <div id="inst-msg" class="small"></div></div></div>`;
  $('#inst').onchange = async e => {
    const f = e.target.files[0]; if (!f) return; const msg = $('#inst-msg'); msg.textContent = 'Import…';
    try {
      const d = JSON.parse(await f.text()); if (!d.ref || !d.ref.zones) throw new Error('fichier sans données de référence');
      await STORE.set('ref', JSON.stringify(d.ref));
      for (const [id, a] of Object.entries(d.annonces || {})) await STORE.set('annonces/' + id, a);
      for (const [id, p] of Object.entries(d.photos || {})) await STORE.set('photos/' + id, p);
      msg.textContent = 'Installation terminée.'; afterStore();
    } catch (err) { console.warn(err); msg.innerHTML = '<span style="color:var(--bad)">Fichier refusé : ' + esc(err.message) + '</span>'; }
  };
}
async function start() {
  applyTheme();
  if (HASH) {
    try { STORE = HASH === 'demo' ? localStore() : await fireStore(HASH); }
    catch (e) { console.warn(e); LS.del('mn-hash'); HASH = null; return vLogin('code'); }
    afterStore();
  } else vLogin('code');
}
document.addEventListener('click', e => { const a = e.target.closest('a[href^="#fiche/"]'); if (a && a.closest('.leaflet-popup')) MAP.map && MAP.map.closePopup(); });
start();
})();
