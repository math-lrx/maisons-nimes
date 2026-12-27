/* Maisons Nîmes — moteur : lecture des annonces, géocodage, analyse du secteur.
   Fonctions pures, utilisables dans le navigateur (window.ENG) et sous Node (module.exports). */
(function (root) {
'use strict';

/* ------------------------------------------------------------------ outils */
const ABR = {av:'avenue',ave:'avenue',bd:'boulevard',bld:'boulevard',ch:'chemin',chem:'chemin',che:'chemin',r:'rue',imp:'impasse',pl:'place',rte:'route',rt:'route',all:'allee',st:'saint',ste:'sainte',fbg:'faubourg',sq:'square',res:'residence',lot:'lotissement',crs:'cours',pas:'passage',mte:'montee',qu:'quai',qua:'quartier'};
const STOP = new Set(['de','du','des','la','le','les','l','d','et','a','au','aux','en','sur']);
const strip = x => (x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const norm = x => strip(x).replace(/[’'`\-]/g, ' ').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map(w => ABR[w] || w).join(' ');
const gdist = (a, b) => Math.hypot((a[0] - b[0]) * 111.0, (a[1] - b[1]) * 80.25);           // km
const r1 = x => Math.round(x * 10) / 10;
const toNum = s => { if (s == null) return null; const n = parseFloat(String(s).replace(/[\s\u00a0\u202f.]/g, '').replace(',', '.')); return isFinite(n) ? n : null; };
const WORDN = {un:1,une:1,deux:2,trois:3,quatre:4,cinq:5,six:6,sept:7,huit:8};
const wn = s => /^\d+$/.test(s) ? +s : (WORDN[strip(s)] || null);

function polyDist(P, pts) {           // m ; 0 si à l'intérieur
  const c = Math.cos(P[0] * Math.PI / 180), xy = ([a, b]) => [b * 111.32 * c, a * 110.54], [px, py] = xy(P), Q = pts.map(xy);
  let ins = false, best = 1e9;
  for (let i = 0; i < Q.length; i++) {
    const [x1, y1] = Q[i], [x2, y2] = Q[(i + 1) % Q.length];
    if ((y1 > py) !== (y2 > py) && px < (x2 - x1) * (py - y1) / (y2 - y1) + x1) ins = !ins;
    const dx = x2 - x1, dy = y2 - y1, t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / ((dx * dx + dy * dy) || 1)));
    best = Math.min(best, Math.hypot(px - x1 - t * dx, py - y1 - t * dy));
  }
  return ins ? 0 : best * 1000;
}

/* ------------------------------------------------------------------ plateformes */
function platform(url) {
  const u = strip(url || '');
  if (/leboncoin\./.test(u)) return 'Leboncoin';
  if (/seloger\./.test(u)) return 'SeLoger';
  if (/bienici\./.test(u)) return "Bien'ici";
  if (/logic-immo\./.test(u)) return 'Logic-Immo';
  if (/pap\.fr/.test(u)) return 'PAP';
  if (/orpi\./.test(u)) return 'Orpi';
  if (/laforet\./.test(u)) return 'Laforêt';
  if (/century21\./.test(u)) return 'Century 21';
  if (/iadfrance\./.test(u)) return 'iad';
  if (/safti\./.test(u)) return 'SAFTI';
  if (/paruvendu\./.test(u)) return 'ParuVendu';
  if (/avendrealouer\./.test(u)) return 'AVendreALouer';
  if (/properstar\./.test(u)) return 'Properstar';
  if (/notaires\./.test(u)) return 'Notaires';
  const m = u.match(/https?:\/\/(?:www\.)?([^/]+)/); return m ? m[1] : 'Autre';
}
function cleanUrl(url) {
  try { const x = new URL(url.trim()); x.hash = ''; ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','m'].forEach(k => x.searchParams.delete(k)); return x.toString().replace(/\?$/, ''); }
  catch (e) { return (url || '').trim(); }
}

/* ------------------------------------------------------------------ lecture du texte d'une annonce */
function parse(text, url, ref) {
  const raw = (text || '').replace(/\u00a0|\u202f/g, ' ').replace(/[ \t]+/g, ' ');
  const T = raw.replace(/\s*\n\s*/g, '\n');
  const L = strip(T);                         // minuscules sans accents, mêmes positions de lignes
  const flat = L.replace(/\n/g, ' ');
  const out = { champs: {}, alertes: [] };
  const set = (k, v, how) => { if (v == null || v === '' || (typeof v === 'number' && !isFinite(v))) return; if (out[k] == null) { out[k] = v; out.champs[k] = how || 'lu'; } };
  const grab = (re, s = flat) => { const m = s.match(re); return m ? m : null; };
  let m;

  out.plateforme = platform(url);

  // --- prix
  const prices = [];
  const reP = /(\d{2,3}(?:[ .]\d{3}){1,2})\s?(?:€|eur\b)/g;
  while ((m = reP.exec(flat))) { const v = toNum(m[1]); if (v >= 50000 && v <= 3000000) prices.push([v, m.index]); }
  if ((m = grab(/prix[^0-9]{0,25}(\d{2,3}(?:[ .]\d{3}){1,2})/))) set('prix', toNum(m[1]), 'lu');
  if (prices.length) {
    const cnt = {}; prices.forEach(([v]) => cnt[v] = (cnt[v] || 0) + 1);
    const best = prices.slice(0, 6).sort((a, b) => (cnt[b[0]] - cnt[a[0]]) || (a[1] - b[1]))[0];
    set('prix', best[0], 'lu');
  }
  if ((m = grab(/honoraires?[^.]{0,40}charge (?:du|de l) ?acquereur/))) out.alertes.push('Honoraires à la charge de l\'acquéreur : vérifier si le prix les inclut.');

  // --- surfaces
  const surfRes = [/surface habitable\s*:?\s*(\d{2,3}(?:[.,]\d+)?)\s*m/, /(\d{2,3}(?:[.,]\d+)?)\s*m(?:2|²)?\s*habitables?/, /maison[^\n]{0,40}?(\d{2,3}(?:[.,]\d+)?)\s*m(?:2|²)/,
                  /pieces?\s*[•·|,]\s*\d+\s*chambres?\s*[•·|,]\s*(\d{2,3}(?:[.,]\d+)?)\s*m/, /villa[^\n]{0,40}?(\d{2,3}(?:[.,]\d+)?)\s*m(?:2|²)/, /(\d{2,3}(?:[.,]\d+)?)\s*m(?:2|²)\b(?! de terrain| terrain)/];
  for (const re of surfRes) { if ((m = grab(re))) { const v = toNum(m[1]); if (v >= 30 && v <= 600) { set('surface', v); break; } } }
  const landRes = [/surface totale du terrain\s*:?\s*(\d[\d .]*)\s*m/, /terrain (?:de |d une surface de |clos de |arbore de |plat de |piscinable de )?(?:environ |plus de |pres de )?(\d[\d .]{1,7})\s*m/, /(\d[\d .]{1,7})\s*m(?:2|²)? de terrain/, /parcelle (?:de )?(\d[\d .]{1,7})\s*m/, /terrain\s*:?\s*(\d[\d .]{1,7})\s*m/];
  for (const re of landRes) { if ((m = grab(re))) { const v = toNum(m[1]); if (v >= 50 && v <= 50000) { set('terrain', v); break; } } }

  // --- pièces, chambres, salles d'eau, WC
  if ((m = grab(/nombre de pieces\s*:?\s*(\d{1,2})/) || grab(/(\d{1,2})\s*pieces?\b/) || grab(/\b[tf](\d{1,2})\b/))) { const v = +m[1]; if (v >= 2 && v <= 15) set('pieces', v); }
  if ((m = grab(/nombre de chambres\s*:?\s*(\d{1,2})/) || grab(/(\d{1,2}|une|deux|trois|quatre|cinq|six|sept)\s*(?:belles |grandes |vraies )?chambres?\b/))) { const v = wn(m[1]); if (v && v <= 12) set('chambres', v); }
  const sdb = grab(/nombre de salles? de bains?\s*:?\s*(\d)/) || grab(/(\d|une|deux|trois|quatre)\s*salles? de bains?/);
  const sde = grab(/nombre de salles? d eau\s*:?\s*(\d)/) || grab(/(\d|une|deux|trois|quatre)\s*salles? (?:d eau|de douches?)/);
  if (sdb) set('sdb', wn(sdb[1])); if (sde) set('sde', wn(sde[1]));
  if (!sdb && /salle de bains?/.test(flat)) set('sdb', 1, 'déduit');
  if (!sde && /salle d eau|salle de douche/.test(flat)) set('sde', (flat.match(/salle d eau|salle de douche/g) || []).length > 1 ? 2 : 1, 'déduit');
  if ((m = grab(/(\d|deux|trois|quatre)\s*(?:wc|toilettes?)\b/) || grab(/nombre de (?:wc|toilettes)\s*:?\s*(\d)/))) set('wc', wn(m[1]));
  else if (/plusieurs toilettes/.test(flat)) set('wc', 2, 'déduit');
  else { const n = (flat.match(/\bwc\b|\btoilettes?\b/g) || []).length; if (n) set('wc', Math.min(n, 3), 'déduit'); }

  // --- divers chiffres
  if ((m = grab(/(?:annee de construction|construite? en|construction de|batie en|datant de)\s*:?\s*((?:18|19|20)\d{2})/))) set('annee', +m[1]);
  if ((m = grab(/(?:classe (?:energie|energetique)|dpe)\s*:?\s*(?:\(?[a-z ]*\)?\s*)?\b([a-g])\b/)) || (m = grab(/diagnostic de performance energetique[^a-z]{0,10}(?:\(dpe\))?\s*([a-g])\b/))) set('dpe', m[1].toUpperCase());
  if ((m = grab(/(\d|deux|trois|quatre)\s*(?:places? de (?:parking|stationnement)|parkings?|stationnements?|emplacements?)\b/) || grab(/places? de parking\s*:?\s*(\d)\b/))) set('places', wn(m[1]));
  if ((m = grab(/taxe fonciere\s*:?\s*(\d[\d .]{2,6})\s*(?:€|eur)/))) set('taxe', toNum(m[1]));

  // --- équipements (lus dans tout le texte)
  const has = re => re.test(flat);
  set('piscine', has(/piscine(?! ?able)(?!s? (?:municipale|publique))/) && !has(/sans piscine|pas de piscine/) ? (has(/piscine hors.?sol|hors.?sol/) ? 'hors-sol' : true) : (has(/piscinable/) ? false : null), 'texte');
  set('garage', has(/garage|car.?port|box ferme/) ? true : null, 'texte');
  if (out.garage == null && has(/avec garage ou place de parking/)) set('garage', 'garage ou place', 'texte');
  if (has(/clim(?:atisation)?s? reversibles?|reversible|pompe a chaleur air.?air|gainable/)) set('clim', 'réversible', 'texte');
  else if (has(/climatis|\bclim\b/)) set('clim', 'oui', 'texte');
  set('cave', has(/\bcave\b|caveau|sous.?sol|semi.?enterre/) ? true : null, 'texte');
  set('plainpied', has(/plain.?pied/) ? true : (has(/\br\+1\b|a l etage|etage/) ? false : null), 'texte');
  if (has(/non mitoyenne?|pas mitoyenne?|(?:maison|villa|propriete) (?:individuelle|independante)|independante (?:de tous|sur son terrain)|4 faces|quatre faces/)) set('mitoyen', false, 'texte');
  else if (has(/mitoyenne? par (?:le |un )?garage/)) set('mitoyen', 'par le garage', 'texte');
  else if (has(/mitoyenne?|maison de ville|maison de village/)) set('mitoyen', true, 'texte');
  if (has(/gros travaux|renovation (?:totale|complete|importante) a prevoir|a renover entierement|a restaurer|a rehabiliter/)) set('travaux', 'importants', 'texte');
  else if (has(/travaux a prevoir|a rafraichir|rafraichissement|a renover|quelques travaux/)) set('travaux', 'à prévoir', 'texte');
  else if (has(/aucun travaux|sans travaux|cle en main|entierement renovee?|refaite? a neuf|renovee? en|tres bon etat/)) set('travaux', 'aucun', 'texte');
  set('logement2', has(/deux appartements|deux logements|2 logements|appartement independant|logement independant|studio independant|\bt2 independant|\bp2 independant|gite/) ? true : null, 'texte');
  set('espacePlus', has(/bureau|dressing|mezzanine|salle de jeux?|buanderie|palier amenage|combles amenag/) ? true : null, 'texte');
  set('viager', has(/viager|nue.?propriete|bouquet/) ? true : null, 'texte');
  set('occupe', has(/vendu occupe|actuellement loue|locataires? en place|bail en cours/) ? true : null, 'texte');
  set('jardin', has(/jardin|terrain/) ? true : null, 'texte');

  // --- localisation
  const coms = (ref && ref.communes) || [];
  const cp = (flat.match(/\b30\d{3}\b/g) || []);
  let com = null;
  for (const c of coms) { const n = strip(c.n); const re = new RegExp('\\b' + n.replace(/[-\s]/g, '[- ]') + '\\b'); if (re.test(flat)) { com = c; break; } }
  if (!com && cp.length) com = coms.find(c => c.cp === cp[0]) || null;
  if (!com && url) { const u = strip(url); com = coms.find(c => u.includes(norm(c.n).replace(/ /g, '-'))) || null; }
  if (com) set('commune', com.c, 'lu');
  if (com && com.c === 'NIM' && ref && ref.quartiers) {
    const nf = ' ' + norm(T) + ' ';
    let best = null, bi = 1e9;
    for (const q of ref.quartiers) for (const a of q.a) { const i = nf.indexOf(' ' + a + ' '); if (i >= 0 && i < bi) { bi = i; best = q; } }
    if (best) set('quartier', best.c, 'lu');
  }
  if ((m = T.match(/(?:quartier|secteur)\s+(?:de |du |des |d['’])?([A-ZÉÈÀ][\wÉÈÀéèàêâîôûç'’ -]{2,30})/))) set('quartierTexte', m[1].trim().replace(/[ ,.]+$/, ''), 'lu');

  // --- contact
  const tels = (raw.match(/(?:\+33\s?|0)[1-9](?:[ .-]?\d{2}){4}/g) || []).map(t => t.replace(/[^\d+]/g, '').replace(/^\+33/, '0').replace(/(\d{2})(?=\d)/g, '$1 ').trim());
  if (tels.length) set('tel', [...new Set(tels)].slice(0, 2).join(' / '), 'lu');
  const agRes = [/D[ée]couvrez l['’]agence\s*\n?\s*([^\n]{3,60})/i, /Agence\s*:?\s*([A-Z][^\n]{2,50})/, /(iad France)/i, /(SAFTI)/, /(Capifrance)/i, /(Orpi[^\n]{0,30})/, /(Lafor[êe]t[^\n]{0,30})/, /(Century 21[^\n]{0,30})/, /(Nid[ée]al Immobilier)/i, /([A-Z][\w'’ -]{2,30} Immobilier)\b/];
  for (const re of agRes) { if ((m = raw.match(re))) { set('agence', m[1].trim().replace(/\s+/g, ' ').slice(0, 60)); break; } }
  const agtRes = [/(?:votre (?:conseiller|contact|agent)[^:\n]{0,30}[:\n]\s*)([A-ZÉ][a-zéèë]+(?:[ -][A-ZÉ][\wéèë-]+){1,2})/, /([A-ZÉ][a-zéèë]+ [A-ZÉ][A-ZÉ-]{2,})\s*(?:agent commercial|mandataire|conseill)/, /responsabilit[ée] [ée]ditoriale de (?:M\.? |Mme |Mr )?([A-ZÉ][\wéèë-]+ [A-ZÉ][\wéèë-]+)/];
  for (const re of agtRes) { if ((m = raw.match(re))) { set('agent', m[1].trim()); break; } }
  if ((m = raw.match(/(?:R[ée]f[ée]rence(?: annonce)?|R[ée]f\.)\s*:?\s*([A-Z0-9][\w-]{2,30})/))) set('ref', m[1]);
  if (/propri[ée]taire particulier|particulier/i.test(raw) && !out.agence) set('agence', 'Particulier', 'lu');

  // --- titre et description
  const firstLines = T.split('\n').map(s => s.trim()).filter(s => s.length > 12 && s.length < 110 && !/€|cookies|connexion|se connecter|menu|publicit/i.test(s));
  const cands = firstLines.slice(0, 25).filter(s => /maison|villa|propri|mas\b|demeure/i.test(s));
  const titre = cands.sort((x, y) => (y.length > 24) - (x.length > 24) || (/vendre$/i.test(x) - /vendre$/i.test(y)))[0];
  if (titre) set('titre', titre);
  const dI = L.indexOf('description'); const desc = (dI >= 0 ? T.slice(dI + 11) : T).trim();
  out.description = desc.slice(0, 4000);

  // --- contrôles
  if (out.viager) out.alertes.push('Viager ou nue-propriété mentionné : critère éliminatoire.');
  if (/appartement/.test(flat) && !/maison|villa/.test(flat)) out.alertes.push('Le texte parle d\'appartement : vérifier le type de bien.');
  if (out.prix && out.prix < 120000) out.alertes.push('Prix anormalement bas : viager, bouquet ou erreur ?');
  return out;
}

/* ------------------------------------------------------------------ géocodage (BAN embarquée) */
let ADDR = null;
function loadBan(d) {
  ADDR = { c: d.c, cn: d.c.map(c => norm(c[0])), v: d.v.map(v => ({ c: v[0], name: v[1], n: norm(v[1]), la: v[2], lo: v[3], p: v[4] })) };
  return ADDR;
}
function pickPoint(v, num, rep) {
  let best = null, exact = false;
  if (num != null) {
    best = v.p.find(p => p[0] === num && (rep ? (p[3] || '').startsWith(rep[0]) : !p[3])) || v.p.find(p => p[0] === num); exact = !!best;
    if (!best) best = v.p.filter(p => p[0] > 0).sort((a, b) => Math.abs(a[0] - num) - Math.abs(b[0] - num))[0] || null;
  }
  if (!best) best = v.p[Math.floor(v.p.length / 2)];
  const c = ADDR.c[v.c];
  return { label: (exact ? best[0] + (best[3] ? ' ' + best[3] : '') + ' ' : '') + v.name + ', ' + c[0], lat: (v.la + best[1]) / 1e5, lon: (v.lo + best[2]) / 1e5, commune: c[0], insee: c[2], cp: c[1],
    exact, note: num != null && !exact ? `n° ${num} introuvable : numéro le plus proche` : num == null ? 'milieu de la voie' : '' };
}
function parseGPS(q) {
  let x = q.trim().replace(/[()]/g, '');
  const dms = x.match(/(\d{1,2})\s*°\s*(\d{1,2})\s*['′]\s*(\d{1,2}(?:[.,]\d+)?)?\s*(?:"|″|'')?\s*([NS])[\s,;]+(\d{1,3})\s*°\s*(\d{1,2})\s*['′]\s*(\d{1,2}(?:[.,]\d+)?)?\s*(?:"|″|'')?\s*([EOW])/i);
  if (dms) { const f = (d, m, s) => +d + (+m) / 60 + (s ? parseFloat(s.replace(',', '.')) : 0) / 3600; let la = f(dms[1], dms[2], dms[3]), lo = f(dms[5], dms[6], dms[7]); if (/S/i.test(dms[4])) la = -la; if (/[OW]/i.test(dms[8])) lo = -lo; return [la, lo]; }
  x = x.replace(/,\s+/g, ' ').replace(/;/g, ' ');
  const p = x.split(/\s+/).filter(Boolean); if (p.length !== 2 || p.some(v => !/^-?\d+(?:[.,]\d+)?$/.test(v))) return null;
  let [la, lo] = p.map(v => parseFloat(v.replace(',', '.'))); if (la < 10 && lo > 40) [la, lo] = [lo, la];
  return (la > 43 && la < 44.5 && lo > 3.5 && lo < 5.5) ? [la, lo] : null;
}
function searchAddr(q) {
  if (!ADDR) return [];
  const g = parseGPS(q); if (g) return [{ label: `GPS ${g[0].toFixed(5)}, ${g[1].toFixed(5)}`, lat: g[0], lon: g[1], exact: true, gps: true, commune: '', insee: '', cp: '', note: '' }];
  let toks = norm(q).split(' ').filter(Boolean), num = null, rep = '', pc = null;
  if (toks.length && /^\d+$/.test(toks[0])) { num = +toks[0]; toks = toks.slice(1); if (toks[0] && /^(bis|ter|quater|b|t)$/.test(toks[0])) { rep = toks[0]; toks = toks.slice(1); } }
  toks = toks.filter(t => { if (/^\d{5}$/.test(t)) { pc = t; return false; } return true; });
  const words = toks.filter(t => !STOP.has(t)); if (!words.length) return [];
  const res = [];
  for (const v of ADDR.v) {
    const cn = ADDR.cn[v.c]; if (pc && ADDR.c[v.c][1] !== pc) continue;
    const vw = v.n.split(' '), cw = cn.split(' '); let sc = 0, ok = true;
    for (const w of words) { if (vw.includes(w)) sc += 2; else if (vw.some(x => x.startsWith(w))) sc += 1.4; else if (cw.includes(w) || cw.some(x => x.startsWith(w))) sc += 1; else { ok = false; break; } }
    if (!ok) continue; if (ADDR.c[v.c][2] === '30189') sc += .3;
    res.push([sc - v.n.length / 300, v]);
  }
  res.sort((a, b) => b[0] - a[0]);
  return res.slice(0, 8).map(([, v]) => pickPoint(v, num, rep));
}

/* ------------------------------------------------------------------ localisation d'une annonce */
function locate(a, ref) {
  if (a.adresseGeo && a.adresseGeo.lat) return { lat: a.adresseGeo.lat, lon: a.adresseGeo.lon, prec: a.adresseGeo.gps ? 'gps' : 'adresse', label: a.adresseGeo.label, r: 30 };
  if (a.gps && a.gps.lat) return { lat: a.gps.lat, lon: a.gps.lon, prec: 'gps', label: 'Coordonnées saisies', r: 30 };
  if (a.pos && a.pos.lat) return { lat: a.pos.lat, lon: a.pos.lon, prec: 'estimée', label: a.pos.label || 'Position estimée', r: a.pos.r || 350 };
  const com = ref.communes.find(c => c.c === a.commune);
  if (a.quartier && com && com.c === 'NIM') { const q = ref.quartiers.find(q => q.c === a.quartier); if (q) return { lat: q.lat, lon: q.lon, prec: 'quartier', label: q.n, r: 800 }; }
  if (com && com.c !== 'NIM' && com.lat) return { lat: com.lat, lon: com.lon, prec: 'commune', label: com.n, r: 1500 };
  return null;
}

/* ------------------------------------------------------------------ estimation des trajets (modèle Boussole) */
function makeEst(ref) {
  const E = ref.est;
  const famOf = k => (k.startsWith('r') || k === 'chi' || k === 'cih') ? k : k.split('_')[0];
  const tgtOf = k => k.startsWith('r') ? E.T.RT : (k === 'chi' || k === 'cih') ? E.T.IFSI : E.T[k.split('_')[1]];
  function leg(P, key, q) {
    const T = tgtOf(key), dP = gdist(P, T), sl = E.slope[famOf(key) + '|' + q]; if (!sl) return null; const [b, a0] = sl; const c = [];
    for (const [id, la, lo, Lg] of E.anchors) { if (!Lg[key]) continue; const A = [la, lo]; c.push([gdist(P, A), Lg[key][q] + b * (dP - gdist(A, T))]); }
    c.sort((x, y) => x[0] - y[0]); const cc = c.slice(0, 4); if (!cc.length) return Math.max(1, a0 + b * dP);
    let sw = 0, sv = 0; for (const [x, v] of cc) { const w = 1 / ((x + .4) ** 2); sw += w; sv += w * v; } return Math.max(1, sv / sw);
  }
  const rng = (P, key) => { let lo = leg(P, key, 0), hi = leg(P, key, 1); if (lo == null) return null; if (hi == null) hi = lo; if (hi < lo) [lo, hi] = [hi, lo]; return [Math.round(lo), Math.round(hi)]; };
  return { leg, rng, near: P => Math.min(...E.anchors.map(a => gdist(P, [a[1], a[2]]))) };
}
const CSI = { LS: [14, 26], ST: [10, 16], SV: [12, 22] };   // école → IFSI en voiture, matin (Boussole)

/* ------------------------------------------------------------------ analyse */
const AVIS_RANK = { 'Très bien': 3, 'Bien': 2, 'Correct': 1, 'Mitigé': 0, 'Méfiance': -1, 'À éviter': -2, 'Fortement déconseillé': -3 };
// délinquance d'une commune : référence nationale propre à la source (48,4 pour les chiffres d'origine)
function delInfo(com) {
  if (!com || com.del == null) return null;
  const ref = com.delRef || 48.4, f = v => String(v).replace('.', ',');
  return { r: com.del / ref, ref, cls: com.del / ref > 1.25 ? 'bad' : com.del / ref > .93 ? 'warn' : 'good',
    txt: `${f(com.del)} faits / 1 000 hab.${com.delAn ? ' en ' + com.delAn : ''} (moyenne française ${f(ref)}${com.delSrc ? ', ' + com.delSrc : ''})`,
    court: `${f(com.del)} <small>(moy. ${f(ref)}${com.delAn ? ', ' + com.delAn : ''})</small>` };
}
function secLabel(i) { return i >= 8 ? 'Critique' : i >= 6 ? 'Très élevé' : i >= 5 ? 'Élevé' : i >= 3 ? 'Vigilance' : 'Calme'; }

function analyse(a, ref) {
  const EST = analyse._est || (analyse._est = makeEst(ref));
  const R = ref.regles, loc = locate(a, ref), com = ref.communes.find(c => c.c === a.commune) || null;
  const out = { loc, commune: com, atouts: [], vigilance: [], aSavoir: [], crit: [], secteur: null };
  // --- critères du bien
  const C = (k, label, ok, val, elim) => out.crit.push({ k, label, ok, val, elim });
  C('prix', 'Prix ≤ 400 000 €', a.prix == null ? null : a.prix <= 400000, a.prix, true);
  C('surface', 'Surface ≥ 90 m²', a.surface == null ? null : a.surface >= 90, a.surface, true);
  const ch = a.chambres; C('chambres', 'Chambres : 4 ou plus (3 + espace en plus)', ch == null ? null : ch >= 4 ? true : (ch === 3 ? (a.espacePlus ? true : null) : false), ch, true);
  C('wc', '2 WC', a.wc == null ? null : a.wc >= 2, a.wc, true);
  C('garage', 'Garage, car-port ou place', a.garage ? true : (a.places > 0 ? true : null), a.garage === true ? 'garage' : a.garage || (a.places ? a.places + ' place(s)' : null), true);
  C('mitoyen', 'Non mitoyenne (sauf garage)', a.mitoyen === false || a.mitoyen === 'par le garage' ? true : a.mitoyen === true ? false : null, a.mitoyen, true);
  C('travaux', 'Pas de gros travaux', a.travaux === 'importants' ? false : a.travaux ? true : null, a.travaux, true);
  C('viager', 'Ni viager ni nue-propriété', a.viager ? false : true, null, true);
  C('piscine', 'Piscine', a.piscine === true ? true : a.piscine === 'hors-sol' ? null : a.piscine === false ? false : null, a.piscine, false);
  C('places', '2e place de stationnement', a.places >= 2 ? true : a.places === 1 ? false : null, a.places, false);
  C('clim', 'Clim réversible', a.clim === 'réversible' ? true : a.clim === 'non' ? false : a.clim === 'oui' ? null : null, a.clim, false);
  C('cave', 'Cave ou sous-sol', a.cave ? true : null, a.cave, false);
  C('plainpied', 'Plain-pied', a.plainpied === true ? true : a.plainpied === false ? false : null, a.plainpied, false);
  out.elimKo = out.crit.filter(c => c.elim && c.ok === false).map(c => c.label);
  out.elimInconnu = out.crit.filter(c => c.elim && c.ok == null).map(c => c.label);
  if (a.prix && a.surface) out.m2 = Math.round(a.prix / a.surface);

  // --- secteur
  if (loc) {
    const P = [loc.lat, loc.lon], nimes = com ? com.c === 'NIM' : false, prec = loc.prec, marge = prec === 'quartier' ? 'à ±800 m près' : prec === 'estimée' ? 'à quelques centaines de mètres près' : prec === 'commune' ? 'centre de la commune' : '';
    const zones = ref.zones.map(z => ({ n: z.n, lv: z.lv, ix: z.ix, qpv: z.qpv, info: z.info, d: Math.round(polyDist(P, z.p)) })).filter(z => z.d <= 2000).sort((x, y) => x.d - y.d);
    const near800 = zones.filter(z => z.d <= R.zoneRayon_m).sort((x, y) => y.ix - x.ix);
    const qpv = zones.filter(z => z.qpv).sort((x, y) => x.d - y.d)[0] || null;
    const jo = ref.jo.map(j => ({ ...j, d: Math.round(gdist(P, [j.lat, j.lon]) * 1000) })).sort((x, y) => x.d - y.d);
    const joNear = jo.filter(j => j.d <= 900);
    const my = ref.mymaps.map(s => ({ ...s, d: Math.round(gdist(P, [s.lat, s.lon]) * 1000) })).filter(s => s.d <= 800).sort((x, y) => x.d - y.d)[0] || null;
    const bou = ref.boussole.map(b => ({ ...b, d: Math.round(gdist(P, [b.lat, b.lon]) * 1000) })).sort((x, y) => x.d - y.d)[0];
    const quart = ref.quartiers.map(q => ({ ...q, d: gdist(P, [q.lat, q.lon]) })).sort((x, y) => x.d - y.d)[0];
    const pts = ref.points, dg = gdist(P, [pts.gare.lat, pts.gare.lon]);
    const walk = Math.round(dg * 1.3 / 4.8 * 60);
    const gareCat = !nimes && com ? (com.gare ? `${com.gare} min en voiture` : 'voiture') : walk <= 15 ? 'à pied' : dg <= 3 ? 'court trajet (vélo ou bus)' : 'voiture ou bus';
    const ecoles = ['LS', 'ST', 'SV'].map(k => ({ k, n: pts[k].n, d: r1(gdist(P, [pts[k].lat, pts[k].lon])), car: EST.rng(P, 'cam_' + k) }));
    // chaîne de Julia en voiture : domicile → école → IFSI (milieu des fourchettes + dépose 7 + stationnement 5)
    const julia = ecoles.map(e => ({ k: e.k, min: e.car ? Math.round((e.car[0] + e.car[1]) / 2 + 7 + (CSI[e.k][0] + CSI[e.k][1]) / 2 + 5) : null, pire: e.car ? e.car[1] + 7 + CSI[e.k][1] + 5 : null })).sort((x, y) => (x.min || 999) - (y.min || 999));
    const rt = EST.rng(P, 'r_am'), rtKm = EST.leg(P, 'r_kmam', 0), ifsi = EST.rng(P, 'chi');
    const veloRT = EST.leg(P, 'rb_am', 0);
    const fiab = EST.near(P);
    const sev = near800[0] || null, sevIx = sev ? sev.ix : 0;
    // verdict de secteur
    let verdict = 'À voir sur place', raisons = [];
    if (!nimes) {
      const di = delInfo(com);
      verdict = di ? (di.r <= 1 ? 'Favorable' : di.r >= 90 / 48.4 ? 'Vigilance renforcée' : 'À voir sur place') : 'Non évalué';
      if (di) raisons.push(`${com.n} : ${di.txt}`);
    } else {
      const joWorst = joNear.filter(j => j.d <= 600).sort((x, y) => AVIS_RANK[x.av] - AVIS_RANK[y.av])[0];
      const joBest = joNear.filter(j => j.d <= 900).sort((x, y) => AVIS_RANK[y.av] - AVIS_RANK[x.av])[0];
      if ((qpv && qpv.d < R.vigilanceQPV_m) || sevIx >= 5 || (joWorst && AVIS_RANK[joWorst.av] <= -1)) {
        verdict = 'Vigilance renforcée';
        if (qpv && qpv.d < R.vigilanceQPV_m) raisons.push(`quartier prioritaire ${qpv.n} à ${qpv.d === 0 ? '0 m (dedans)' : '~' + Math.round(qpv.d / 10) * 10 + ' m'} (seuil 550 m)`);
        if (sevIx >= 5 && !(qpv && sev.n === qpv.n)) raisons.push(`zone ${sev.n} (${sev.lv.toLowerCase()}, ${String(sev.ix).replace('.', ',')}) à ${sev.d} m`);
        if (joWorst && AVIS_RANK[joWorst.av] <= -1) raisons.push(`Jo : « ${joWorst.n} » ${joWorst.av.toLowerCase()} (${joWorst.d} m)`);
      } else if (joBest && AVIS_RANK[joBest.av] >= 2 && sevIx < 3) { verdict = 'Favorable'; raisons.push(`Jo : « ${joBest.n} » ${joBest.av.toLowerCase()}`); }
      else { if (sevIx >= 3) raisons.push(`zone ${sev.n} (vigilance, ${String(sev.ix).replace('.', ',')}) à ${sev.d} m`); if (!joNear.length) raisons.push('secteur non cité par Jo'); }
      if (my) raisons.push(`notre secteur « ${my.n} » : ${my.v.toLowerCase()}`);
    }
    out.secteur = { nimes, prec, marge, quartier: nimes ? quart && quart.n : com && com.n, zones, near800, sev, sevLabel: nimes ? (sev ? secLabel(sev.ix) : 'Aucune zone') : 'Non évalué',
      qpv, jo: jo.slice(0, 3), joNear, my, bou: bou && bou.d <= 1500 ? bou : null, gare: { km: r1(dg), walk, cat: gareCat }, ecoles, julia, rt, rtKm: rtKm ? r1(rtKm) : null, ifsi, veloRT: veloRT ? Math.round(veloRT) : null,
      fiab: r1(fiab), verdict, raisons };
  }

  // --- avis rédigé
  const A = out.atouts, V = out.vigilance, S = out.aSavoir, s = out.secteur;
  if (out.elimKo.length) V.push('Critère éliminatoire non rempli : ' + out.elimKo.join(', ').toLowerCase() + '.');
  if (a.chambres >= 5) A.push(`${a.chambres} chambres.`); else if (a.chambres === 4) A.push('4 chambres.');
  if (a.terrain >= 800) A.push(`Grand terrain (${a.terrain.toLocaleString('fr-FR')} m²).`); else if (a.terrain && a.terrain < 350) V.push(`Petit terrain (${a.terrain} m²).`);
  if (a.piscine === true) A.push('Piscine.');
  if (a.clim === 'réversible') A.push('Clim réversible.');
  if (a.garage === true) A.push('Garage.');
  if (a.places >= 2) A.push(`${a.places} places de stationnement.`);
  if (a.travaux === 'aucun') A.push('Sans travaux annoncés.'); else if (a.travaux === 'à prévoir') V.push('Travaux à prévoir mentionnés.');
  if (['A', 'B'].includes(a.dpe)) A.push(`DPE ${a.dpe}.`); else if (['E', 'F', 'G'].includes(a.dpe)) V.push(`DPE ${a.dpe} : passoire ou presque.`);
  if (a.occupe) V.push('Vendu occupé (locataires en place).');
  if (a.logement2) S.push('Deuxième logement ou partie indépendante.');
  if (s) {
    if (s.verdict === 'Favorable') A.push('Secteur favorable : ' + s.raisons.join(' ; ') + '.');
    else if (s.verdict === 'Vigilance renforcée') V.push('Secteur en vigilance renforcée : ' + s.raisons.join(' ; ') + '.');
    else if (s.raisons.length) S.push('Secteur à voir sur place : ' + s.raisons.join(' ; ') + '.');
    if (s.nimes && s.gare.cat === 'à pied') A.push(`Gare à pied (~${s.gare.walk} min).`);
    if (s.julia[0] && s.julia[0].min && s.julia[0].min <= 30) A.push(`Julia en voiture : ~${s.julia[0].min} min jusqu'à l'IFSI via ${s.julia[0].k === 'LS' ? 'La Salle' : s.julia[0].k === 'ST' ? 'St-Stanislas' : 'St-Vincent'}.`);
    if (s.rt && s.rt[1] <= 15) A.push(`Mathieu : 503e RT à ${s.rt[0]}–${s.rt[1]} min.`); else if (s.rt && s.rt[1] >= 30) V.push(`Mathieu : 503e RT à ${s.rt[0]}–${s.rt[1]} min.`);
    if (s.prec !== 'adresse' && s.prec !== 'gps') S.push(`Analyse faite sur ${s.prec === 'quartier' ? 'le centre du quartier (±800 m)' : s.prec === 'estimée' ? 'une position estimée (±350 m)' : 'le centre de la commune'} : l'adresse exacte peut changer le verdict.`);
    if (s.fiab > 4) S.push('Point éloigné des secteurs relevés par la Boussole : temps de trajet moins fiables.');
  } else S.push('Bien non localisé : indiquer le quartier ou l\'adresse pour obtenir l\'analyse du secteur.');

  // --- score /100 (transparent)
  let sc = 0, max = 0; const P = out.parts = [];
  const add = (k, label, w, v) => { P.push({ k, label, w, v: v == null ? null : Math.round(v * 100) / 100 }); max += w; if (v != null) sc += w * v; };
  add('elim', 'Critères éliminatoires', 25, out.elimKo.length ? 0 : (out.elimInconnu.length ? .6 : 1));
  add('secteur', 'Secteur (sécurité)', 20, s ? ({ 'Favorable': 1, 'À voir sur place': .6, 'Non évalué': .6, 'Vigilance renforcée': .15 }[s.verdict]) : .4);
  add('julia', 'Trajet de Julia (école + IFSI)', 10, s && s.julia[0] && s.julia[0].min ? Math.max(0, Math.min(1, (45 - s.julia[0].min) / 25)) : .4);
  add('rt', 'Trajet de Mathieu (503e RT)', 5, s && s.rt ? Math.max(0, Math.min(1, (40 - (s.rt[0] + s.rt[1]) / 2) / 25)) : .4);
  add('prix', 'Prix', 10, a.prix ? Math.max(0, Math.min(1, (420000 - a.prix) / 140000)) : .3);
  add('piscine', 'Piscine', 10, a.piscine === true ? 1 : a.piscine === 'hors-sol' ? .4 : 0);
  add('chambres', 'Chambres', 8, a.chambres >= 5 ? 1 : a.chambres === 4 ? .8 : a.chambres === 3 ? (a.espacePlus ? .5 : .3) : 0);
  add('clim', 'Clim réversible', 6, a.clim === 'réversible' ? 1 : a.clim === 'oui' ? .6 : 0);
  add('parking', 'Stationnement', 6, a.places >= 2 || (a.garage === true && a.places >= 1) ? 1 : (a.garage || a.places) ? .5 : 0);
  add('terrain', 'Terrain', 5, a.terrain ? Math.min(1, a.terrain / 800) : 0);
  add('plainpied', 'Plain-pied', 3, a.plainpied === true ? 1 : 0);
  add('cave', 'Cave ou sous-sol', 2, a.cave ? 1 : 0);
  out.score = Math.round(100 * sc / max);
  return out;
}

/* ------------------------------------------------------------------ identifiants */
function makeId(a, existing, ref) {
  const com = ref.communes.find(c => c.c === a.commune);
  let base = com ? com.c : 'XX';
  if (com && com.c === 'NIM') base += '-' + (a.quartier ? a.quartier.replace(/\d/g, '').slice(0, 4) : 'NC');
  let n = 1; const re = new RegExp('^' + base.replace(/[-]/g, '\\-') + '-(\\d+)$');
  for (const id of existing) { const m = id.match(re); if (m) n = Math.max(n, +m[1] + 1); }
  return base + '-' + n;
}

/* ------------------------------------------------------------------ doublons */
function similar(a, b) {
  if (!a || !b) return false;
  if ((a.commune || '') !== (b.commune || '')) return false;
  const pOk = a.prix && b.prix && Math.abs(a.prix - b.prix) <= Math.max(15000, 0.06 * a.prix);
  const sOk = a.surface && b.surface && Math.abs(a.surface - b.surface) <= 3;
  const tOk = !a.terrain || !b.terrain || Math.abs(a.terrain - b.terrain) <= 0.1 * Math.max(a.terrain, b.terrain);
  return !!(sOk && tOk && (pOk || (a.chambres && a.chambres === b.chambres)));
}

const ENG = { norm, strip, gdist, polyDist, platform, cleanUrl, parse, loadBan, searchAddr, parseGPS, locate, analyse, makeId, similar, secLabel, delInfo, AVIS_RANK };
if (typeof module !== 'undefined' && module.exports) module.exports = ENG; else root.ENG = ENG;
})(typeof window !== 'undefined' ? window : globalThis);
