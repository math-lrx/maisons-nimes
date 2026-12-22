/* Maisons Nîmes — environnement du bien : bruit (données de l'État) et inondation (Géorisques). */
(function (root) {
'use strict';
const SRC = {
  cs: { t: 'Classement sonore des infrastructures de transport terrestre du Gard (DDTM 30, arrêté préfectoral, mise à jour 2024)', u: 'https://www.data.gouv.fr/datasets/l-classement-sonore-030' },
  cbs: { t: 'Cartes de bruit stratégiques du Gard, 4e échéance (DDTM 30, 2022)', u: 'https://www.data.gouv.fr/datasets/zones-de-bruit-des-infrastructures-terrestres-du-gard' },
  peb: { t: 'Plan d\'exposition au bruit de l\'aérodrome de Nîmes-Garons (arrêté du 26/04/2018, DGAC)', u: 'http://piece-jointe-carto.developpement-durable.gouv.fr/NAT003/PEB/PEB_LFTW_26_04_2018.pdf' },
  geo: { t: 'Géorisques (BRGM, ministère de la Transition écologique) : rapport « Mes risques », arrêtés CatNat (base GASPAR), PPR et atlas des zones inondables', u: 'https://www.georisques.gouv.fr' },
};
const CAT_W = { 1: 300, 2: 250, 3: 100, 4: 30, 5: 10 };   // largeur réglementaire des secteurs affectés (m)
let DATA = null, PROM = null;
function load(url) { if (DATA) return Promise.resolve(DATA); if (!PROM) PROM = fetch(url || 'data/bruit.json').then(r => { if (!r.ok) throw new Error('bruit ' + r.status); return r.json(); }).then(d => { prep(d); return (DATA = d); }).catch(e => { PROM = null; throw e; }); return PROM; }
function prep(d) {
  d.features.forEach(f => { const c = f.geometry.coordinates, bb = [180, 90, -180, -90]; const walk = a => { if (typeof a[0] === 'number') { bb[0] = Math.min(bb[0], a[0]); bb[1] = Math.min(bb[1], a[1]); bb[2] = Math.max(bb[2], a[0]); bb[3] = Math.max(bb[3], a[1]); } else a.forEach(walk); }; walk(c); f.bb = bb; });
}
const M_LAT = 110540;
function proj(lat0) { const k = Math.cos(lat0 * Math.PI / 180) * 111320; return (lon, lat) => [(lon) * k, lat * M_LAT]; }
function segDist(px, py, ax, ay, bx, by) { const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy; let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0; t = Math.max(0, Math.min(1, t)); const x = ax + t * dx - px, y = ay + t * dy - py; return Math.sqrt(x * x + y * y); }
function lineDist(lat, lon, geom) {
  const P = proj(lat), [px, py] = P(lon, lat); let best = Infinity;
  const lines = geom.type === 'LineString' ? [geom.coordinates] : geom.type === 'MultiLineString' ? geom.coordinates : [];
  lines.forEach(l => { for (let i = 1; i < l.length; i++) { const [ax, ay] = P(l[i - 1][0], l[i - 1][1]), [bx, by] = P(l[i][0], l[i][1]); best = Math.min(best, segDist(px, py, ax, ay, bx, by)); } });
  return best;
}
function inRing(x, y, r) { let ins = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1]; if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) ins = !ins; } return ins; }
function inPoly(lat, lon, geom) {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
  return polys.some(p => inRing(lon, lat, p[0]) && !p.slice(1).some(h => inRing(lon, lat, h)));
}
function famille(f) {
  const p = f.properties; if (p.src === 'F') return 'fer';
  const n = (p.nom || p.infra || '').toUpperCase().replace(/\s/g, '');
  if (/^A\d/.test(n)) return 'autoroute'; if (/^(RN|N)\d/.test(n)) return 'nationale'; if (/^(RD|D)\d/.test(n)) return 'departementale'; return 'urbaine';
}
function nomVoie(f) { const p = f.properties; if (p.src === 'F') return /CONIM|CNM/i.test(p.nom || '') ? 'ligne à grande vitesse (contournement Nîmes-Montpellier)' : 'voie ferrée'; let n = (p.nom || p.infra || '').split(':')[0].trim(); n = n.replace(/^RN(\d)/, 'N$1').replace(/^RD(\d)/, 'D$1'); return n || 'voie classée'; }
const FAM_L = { autoroute: 'Autoroute', nationale: 'Route nationale', departementale: 'Route départementale', fer: 'Voie ferrée', urbaine: 'Voie urbaine classée' };
/* Analyse du bruit en un point. prec : 'adresse'|'gps'|'estimée'|'quartier'|'commune' ; r : rayon d'incertitude (m) */
function bruit(lat, lon, prec, r) {
  if (!DATA) return null;
  const near = [], cbsD = [], cbsN = [], peb = [];
  const pad = 0.02;
  DATA.features.forEach(f => {
    const b = f.bb; if (lon < b[0] - pad || lon > b[2] + pad || lat < b[1] - pad || lat > b[3] + pad) return;
    const p = f.properties;
    if (p.k === 'cs') { const d = lineDist(lat, lon, f.geometry); if (d < 1500) near.push({ d: Math.round(d), cat: p.cat, larg: p.larg || CAT_W[p.cat] || 0, fam: famille(f), nom: nomVoie(f), com: p.com }); }
    else if (p.k === 'cbs') { if (inPoly(lat, lon, f.geometry)) (p.ind === 'Lden' ? cbsD : cbsN).push({ v: p.v, src: p.src, infra: p.infra }); }
    else if (p.k === 'peb') { if (inPoly(lat, lon, f.geometry)) peb.push(p.zone); }
  });
  near.sort((a, b) => a.d - b.d);
  // une entrée par voie (la plus proche)
  const seen = {}, voies = []; near.forEach(n => { const k = n.nom + '|' + n.fam; if (!seen[k]) { seen[k] = 1; voies.push(n); } });
  const inSect = voies.filter(v => v.cat && v.cat <= 5 && v.d <= v.larg);
  const majeures = {}; voies.forEach(v => { if (['autoroute', 'nationale', 'fer'].includes(v.fam) && !majeures[v.fam]) majeures[v.fam] = v; });
  const lden = cbsD.length ? Math.max(...cbsD.map(c => c.v)) : null, ln = cbsN.length ? Math.max(...cbsN.map(c => c.v)) : null;
  const pebZ = peb.sort()[0] || null;
  const catMin = inSect.length ? Math.min(...inSect.map(v => v.cat)) : null;
  let niv = 0; const pourquoi = [];
  if (lden != null && lden >= 65) { niv = 2; pourquoi.push(`niveau sonore Lden ${lden}${lden >= 75 ? '+' : '-' + (lden + 5)} dB(A) selon la carte de bruit de l'État`); }
  else if (lden != null) { niv = Math.max(niv, 1); pourquoi.push(`niveau sonore Lden ${lden}-${lden + 5} dB(A) selon la carte de bruit de l'État`); }
  if (catMin && catMin <= 2) { niv = 2; pourquoi.push(`dans le secteur affecté par le bruit d'une voie de catégorie ${catMin}`); }
  else if (catMin === 3) { niv = Math.max(niv, 1); pourquoi.push('dans le secteur affecté par le bruit d\'une voie de catégorie 3'); }
  else if (catMin) pourquoi.push(`dans le secteur affecté d'une voie de catégorie ${catMin} (gêne limitée)`);
  if (pebZ && 'ABC'.includes(pebZ)) { niv = 2; pourquoi.push(`zone ${pebZ} du plan d'exposition au bruit de l'aérodrome`); }
  else if (pebZ === 'D') { niv = Math.max(niv, 1); pourquoi.push('zone D du plan d\'exposition au bruit de l\'aérodrome (gêne modérée)'); }
  Object.values(majeures).forEach(v => { if (v.d < 300 && !(v.d <= v.larg)) { niv = Math.max(niv, 1); pourquoi.push(`${FAM_L[v.fam].toLowerCase()} ${v.nom} à ${v.d} m`); } });
  const approx = !(prec === 'adresse' || prec === 'gps');
  const incertain = approx && niv === 0 && Object.values(majeures).some(v => v.d < (r || 800) + 300);
  if (incertain) pourquoi.push('une grande infrastructure passe à proximité de la zone : l\'adresse exacte est nécessaire pour conclure');
  const verdict = incertain ? 'À confirmer avec l\'adresse exacte' : ['Peu exposé', 'Exposition modérée', 'Exposition forte'][niv];
  return { niv, incertain, verdict, pourquoi, lden, ln, peb: pebZ, catMin, voies: voies.slice(0, 6), majeures, inSect, approx, prec, r: r || 0, src: [SRC.cs, SRC.cbs].concat(pebZ ? [SRC.peb] : []) };
}
/* Inondation : Géorisques (rapport à l'adresse + arrêtés CatNat sur 10 ans + PPR + AZI) */
const G = 'https://georisques.gouv.fr/api/v1/';
const gj = u => fetch(G + u).then(r => { if (!r.ok) throw new Error('Géorisques ' + r.status); return r.json(); });
const parseFr = s => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s || ''); return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null; };
async function inondation(lat, lon, insee, prec) {
  const ll = lon.toFixed(5) + ',' + lat.toFixed(5);
  const [rap, cat, ppr, azi] = await Promise.all([
    gj('resultats_rapport_risque?latlon=' + ll).catch(() => null),
    insee ? gj('gaspar/catnat?code_insee=' + insee + '&page_size=100').catch(() => null) : null,
    insee ? gj('gaspar/pprn?codeInsee=' + insee + '&page_size=20').catch(() => null) : null,
    insee ? gj('gaspar/azi?code_insee=' + insee + '&page_size=20').catch(() => null) : null,
  ]);
  if (!rap && !cat) throw new Error('Géorisques indisponible');
  const rn = rap && rap.risquesNaturels || {};
  const st = k => rn[k] ? { adresse: rn[k].libelleStatutAdresse || null, commune: rn[k].libelleStatutCommune || null } : null;
  const lim = new Date(); lim.setFullYear(lim.getFullYear() - 10);
  const evts = (cat && cat.data || []).map(x => ({ deb: x.date_debut_evt, fin: x.date_fin_evt, lib: x.libelle_risque_jo, d: parseFr(x.date_debut_evt) })).filter(x => x.d);
  const inond10 = evts.filter(x => /inond|coul/i.test(x.lib) && x.d >= lim).sort((a, b) => b.d - a.d).map(({ deb, fin, lib }) => ({ deb, fin, lib }));
  const inondTot = evts.filter(x => /inond|coul/i.test(x.lib)).length;
  const sech10 = evts.filter(x => /s[ée]cheresse/i.test(x.lib) && x.d >= lim).length;
  const pprs = (ppr && ppr.content || []).filter(p => /PPRN?-I|inond/i.test((p.modeleProcedure || '') + ' ' + (p.libPpr || ''))).map(p => ({ nom: p.libPpr, revision: !!p.etatRevision, zones: (p.zonageReglementaire && p.zonageReglementaire.listTypeReg || []).map(z => z.nom).filter(Boolean) }));
  const azis = (azi && azi.data || []).map(a => a.libelle_azi);
  const ina = st('inondation'), nappe = st('remonteeNappe'), argile = st('retraitGonflementArgile');
  const exist = s => !!(s && /existant/i.test(s));
  let niv = exist(ina && ina.adresse) ? 2 : (exist(ina && ina.commune) ? 1 : 0);
  const verdict = niv === 2 ? 'Zone à risque d\'inondation à cet endroit' : niv === 1 ? 'Pas de zone inondable identifiée à cet endroit (risque présent dans la commune)' : 'Pas de risque d\'inondation identifié';
  return { t: Date.now(), ll, niv, verdict, inondation: ina, nappe, argile, url: rap && rap.url || null, adresseGeo: rap && rap.adresse && rap.adresse.libelle || null, catnat10: inond10, catnatTot: inondTot, secheresse10: sech10, ppr: pprs, azi: azis, approx: !(prec === 'adresse' || prec === 'gps'), src: [SRC.geo] };
}
/* Questions à poser pendant la visite, tirées de l'analyse */
function questions(a, x, env) {
  const Q = [], add = (q, p) => Q.push({ q, p: p || 5 });
  const s = x && x.secteur, desc = String(a.description || '').toLowerCase(), L = Object.values(a.liens || {}).filter(l => l && !l.inactif);
  add('Pourquoi vendez-vous, depuis quand le bien est-il en vente et avez-vous déjà reçu des offres ?', 4);
  if (a.wc == null) add('Combien y a-t-il de WC (il nous en faut deux) ?', 9); else if (a.wc < 2) add('Un deuxième WC peut-il être créé facilement (où, quel coût) ?', 8);
  if (a.mitoyen == null) add('La maison est-elle mitoyenne, et si oui par quel côté (garage, mur d\'habitation) ?', 9);
  else if (a.mitoyen === 'par le garage') add('La mitoyenneté par le garage : quels bruits ou servitudes avec le voisin ?', 6);
  if (a.chambres != null && a.chambres < 4) add(`Il y a ${a.chambres} chambres : le bureau ou la pièce en plus peut-il devenir une vraie chambre (fenêtre, surface) ?`, 8);
  if (a.clim === 'oui') add('La climatisation est-elle réversible ? Dans quelles pièces, quel âge, quel entretien ?', 7);
  else if (a.clim == null || a.clim === 'non') add('Comment la maison est-elle chauffée et rafraîchie l\'été ? Montant réel des factures d\'énergie ?', 6);
  if (a.piscine === true) add('Âge et état de la piscine (liner, filtration), sécurité (alarme, barrière, volet) et coût d\'entretien annuel ?', 6);
  if (a.piscine === 'hors-sol') add('La piscine hors-sol reste-t-elle ? Une piscine enterrée est-elle autorisée sur le terrain ?', 5);
  if (a.travaux === 'importants' || a.travaux === 'à prévoir') add('Quels travaux exactement, et avez-vous des devis ou des estimations chiffrées ?', 9);
  if (a.annee && a.annee < 1995) add(`Maison de ${a.annee} : âge de la toiture, de l'électricité, de la plomberie et de l'isolation ? Factures des derniers travaux ?`, 7);
  if (!a.dpe || 'EFG'.includes(a.dpe)) add(`DPE ${a.dpe || 'non communiqué'} : pouvez-vous nous montrer le diagnostic complet et les factures d'énergie ?`, 7);
  if (a.taxe == null) add('Montant de la taxe foncière ?', 6);
  if ((a.garage === false || a.garage == null) && !(a.places >= 2)) add('Où garer deux voitures (garage, car-port, places devant) ?', 8);
  if (a.occupe) add('Le bien est vendu occupé : à quelle date sera-t-il libre ?', 9);
  if (a.logement2) add('Le deuxième logement est-il déclaré et conforme (permis, compteurs séparés) ?', 7);
  if (/fosse|septique|assainissement individuel|spanc/.test(desc)) add('Assainissement individuel : date et conclusion du contrôle SPANC ?', 7);
  if (/copropri|lotissement|asl\b/.test(desc)) add('Lotissement ou copropriété : montant des charges, règlement (piscine, clôtures, extensions) ?', 7);
  if (/forage/.test(desc)) add('Le forage est-il déclaré en mairie, quel débit et quel usage ?', 4);
  const ps = L.map(l => l.prix).filter(Boolean); if (ps.length > 1 && Math.max(...ps) !== Math.min(...ps)) add(`Le bien est affiché à des prix différents selon les agences (${[...new Set(ps)].sort((p, q) => p - q).map(p => Math.round(p / 1000) + ' k€').join(', ')}) : quel est le prix net vendeur, le mandat est-il exclusif ?`, 8);
  const H = Object.values(a.prixHist || {}).map(h => h.prix).filter(Boolean); if (H.length > 1 && Math.max(...H) > Math.min(...H)) add('Le prix a baissé : depuis quand et pourquoi ? Une marge de négociation reste-t-elle possible ?', 6);
  if (s && s.verdict === 'Vigilance renforcée') add(`Secteur en vigilance${s.qpv && s.qpv.d < 800 ? ' (' + s.qpv.n + ' à ' + s.qpv.d + ' m)' : ''} : comment est le voisinage le soir ? Cambriolages ou incivilités récents dans la rue ?`, 9);
  else if (s && s.verdict === 'À voir sur place') add('Comment décririez-vous le voisinage et l\'ambiance de la rue, le soir et le week-end ?', 6);
  if (s && s.julia && s.julia[0] && s.julia[0].min > 35) add(`Trajet du matin vers l'école puis l'IFSI estimé à ~${s.julia[0].min} min : quels sont les bouchons habituels ?`, 5);
  const b = env && env.bruit;
  if (b && b.niv >= 1) { const v = b.voies[0]; add(`Bruit ${v ? 'de la ' + (v.fam === 'fer' ? v.nom : v.nom) : 'des infrastructures'} : est-il audible dans le jardin et les chambres ? Fenêtres double vitrage côté voie ?`, b.niv === 2 ? 9 : 7); }
  else if (b && b.approx && Object.values(b.majeures || {}).some(v => v.d < 900)) add('Entend-on la circulation (grande route, voie ferrée) depuis le jardin ou les chambres ?', 6);
  const f = env && env.inond;
  if (f && f.niv === 2) add('Le terrain est en zone à risque d\'inondation : la maison a-t-elle déjà été inondée ? Quel est le zonage du PPRi sur la parcelle ? Sinistres indemnisés ?', 10);
  else if (f && f.catnat10 && f.catnat10.length) add(`La commune a connu ${f.catnat10.length} épisode(s) d'inondation reconnus depuis 10 ans : la maison ou la rue ont-elles été touchées ?`, 7);
  if (f && f.argile && /fort|important|moyen|modéré/i.test(f.argile.adresse || '')) add('Sol argileux (retrait-gonflement) : y a-t-il des fissures sur les murs ou le carrelage, des sinistres sécheresse déclarés ?', 6);
  add('Pouvez-vous nous transmettre l\'état des risques (ERP) et les diagnostics obligatoires ?', 3);
  add('Orientation et ensoleillement de la maison et du jardin, vis-à-vis ?', 3);
  return Q.sort((p, q) => q.p - p.p).map(o => o.q).filter((q, i, A) => A.indexOf(q) === i);
}
const ENV = { load, bruit, inondation, questions, SRC, CAT_W, FAM_L };
if (typeof module !== 'undefined') module.exports = ENV; else root.ENV = ENV;
})(typeof window !== 'undefined' ? window : globalThis);
