#!/usr/bin/env node
/**
 * check-google.mjs — les critères Google de 2026 que les autres contrôles ne regardent pas (MASTERFACTORY IV.8).
 *
 * Né du diagnostic du 2026-12-10 (390 sites) : 13 sites sur 22 relus portaient un chiffre faux ou périmé, presque
 * tous affichaient une date « mis à jour » figée, 313 avaient la même date sur toutes les pages du sitemap, 30 une
 * image de partage en 404, 29 une mise à jour automatique en panne. Aucun contrôle ne le voyait.
 * Sert à la FABRICATION (dossier du site, dans `npm run check`) et à l'AUDIT (adresse en ligne).
 *
 *   A. Dates honnêtes (IV.8.2) : date future ; même lastmod sur toutes les pages ; en local, aucune date affichée
 *      n'a suivi le dernier changement de `src/` ; page qui cite un fait plus récent que sa date (à regarder).
 *   B. Estimations (IV.8.3) : toute page qui dit « estimé », « attendu », « sera publié » figure dans
 *      `echeances.json` avec une date de relecture non dépassée.
 *   C. Pages qui se ressemblent (IV.8.4) : deux pages indexables dont 80 % du texte est commun (page « 2027 »
 *      copiée de la page 2026, page par variante de requête).
 *   D. Chiffres relus contre la source (IV.8.1, local) : `reports/chiffres-AAAA-MM-JJ.md` de moins de 100 jours,
 *      sans ligne FAUX ou PÉRIMÉ restée sans « corrigé ».
 *   E. Technique : image de partage introuvable, JSON-LD illisible ; en ligne, une page inexistante répond 404.
 *   F. Mise à jour automatique (local, si un workflow planifié existe et que `gh` répond) : dernier passage réussi.
 *
 * Usage : node check-google.mjs <dossier-du-site | https://domaine> [--pages=120] [--test]
 * Sortie : « !! » défaut (code 1), « ?? » à regarder (ne fait pas échouer).
 */
import { existsSync, readFileSync, readdirSync, statSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, relative } from 'node:path';
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
const AUJ = process.env.CG_AUJOURDHUI || new Date().toISOString().slice(0, 10);
const jours = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
const MOIS = [['jan', 'ene', 'gen', 'sty', 'oca', 'tam'], ['feb', 'fév', 'fev', 'lut', 'şub', 'hel'], ['mar', 'mär', 'maa'], ['apr', 'avr', 'abr', 'kwi', 'nis', 'huh'], ['may', 'mai', 'mag', 'mei', 'maj', 'tou'], ['jun', 'juin', 'giu', 'cze', 'haz', 'kes'], ['jul', 'juil', 'lug', 'lip', 'tem', 'hei'], ['aug', 'aoû', 'aou', 'ago', 'sie', 'ağu', 'elo'], ['sep', 'set', 'wrz', 'eyl', 'syy'], ['oct', 'okt', 'ott', 'out', 'paź', 'eki', 'lok'], ['nov', 'lis', 'kas', 'mar'], ['dec', 'déc', 'dez', 'dic', 'gru', 'ara', 'jou']];
const moisDe = (w) => { w = w.toLowerCase(); for (let i = 0; i < 12; i++) if (MOIS[i].some((p) => w.startsWith(p))) return i + 1; return 0; };
export function dates(t) {
  const D = [], ok = (y, m, d) => { if (y >= 2020 && y <= 2035 && m >= 1 && m <= 12 && d >= 1 && d <= 31) D.push(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`); };
  for (const m of t.matchAll(/\b(20\d\d)-(\d\d)-(\d\d)\b/g)) ok(+m[1], +m[2], +m[3]);
  for (const m of t.matchAll(/\b(\d{1,2})[./](\d{1,2})[./](20\d\d)\b/g)) ok(+m[3], +m[2], +m[1]);
  for (const m of t.matchAll(/\b(\d{1,2})(?:er|\.|º|°)?\s+(?:de\s+)?([\p{L}]{3,12})\.?\s+(?:de\s+)?(20\d\d)\b/gu)) { const mo = moisDe(m[2]); if (mo) ok(+m[3], mo, +m[1]); }
  for (const m of t.matchAll(/\b([\p{L}]{3,12})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d\d)\b/gu)) { const mo = moisDe(m[1]); if (mo) ok(+m[3], mo, +m[2]); }
  return D.sort();
}
const MAJ = /(updated|last reviewed|checked on|read on|mis à jour|mise à jour|relu le|vérifié le|consulté|aktualisiert|stand:?|geprüft|aggiornat|verificat|actualizad|revisad|bijgewerkt|gecontroleerd|atualizad|uppdaterad|päivitetty|oppdatert|opdateret|zaktualizowan|güncellen)[^.\n]{0,60}/giu;
// Une estimation ne compte que si elle porte sur un chiffre à venir : « estimate your pay » est le métier d'un simulateur.
const ATTENTE = /\b(not yet published|pas encore publié[es]?|noch nicht veröffentlicht|non ancora pubblicat[oa]|aún no publicad[oa]|will be published|sera publié[es]?|seront publiés|wird veröffentlicht|sarà pubblicat[oa]|se publicará|wordt gepubliceerd|expected in|attendu[es]? (?:en|le|pour|au)|erwartet (?:im|am|für)|pendiente de|provisional|provisoire|vorläufig\w*|provvisori[oa])\b/iu;
const MOT_ESTIM = /\b(estimate[ds]?|estimation|estimé[es]?|geschätzt\w*|schätzung|stimat[oaie]|estimad[oa]s?|geschat\w*|projected|projection|prévision)\b/iu;
const AN = Number(AUJ.slice(0, 4)), A_VENIR = new RegExp(`\\b(${AN + 1}|${AN + 2})\\b`);
const estimation = (t) => t.split(/(?<=[.!?])\s+/).find((ph) => ATTENTE.test(ph) || (MOT_ESTIM.test(ph) && A_VENIR.test(ph)));
const visible = (h) => h.replace(/<(script|style|noscript|svg|nav|header|footer)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const h32 = (s) => createHash('md5').update(s).digest().readUInt32LE(0);
const shingles = (t) => { const w = t.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [], s = new Set(); for (let i = 0; i + 5 <= w.length; i++) s.add(h32(w.slice(i, i + 5).join(' '))); return s; };
const jac = (a, b) => { if (a.size < 40 || b.size < 40) return 0; let n = 0; for (const x of a) if (b.has(x)) n++; return n / (a.size + b.size - n); };
const SERVICE = /(legal|privacy|terms|mentions|confidential|impressum|datenschutz|cookies|contact|kontakt|about|a-propos|ueber-uns|chi-siamo|widget|404)/i;

// ---------- lecture du site : dossier construit ou adresse en ligne ----------
async function get(u, head) { for (let k = 0; k < 2; k++) { try { const r = await fetch(u, { method: head ? 'HEAD' : 'GET', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) }); return { st: r.status, body: head ? '' : await r.text() }; } catch { await new Promise((r) => setTimeout(r, 1500)); } } return { st: 0, body: '' }; }
const locs = (x) => [...x.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => ({ loc: (m[1].match(/<loc>\s*([^<\s]+)/) || [])[1], lastmod: ((m[1].match(/<lastmod>\s*([^<\s]+)/) || [])[1] || '').slice(0, 10) })).filter((x) => x.loc);
async function lireEnLigne(base, max) {
  const dom = new URL(base).origin; let urls = [];
  for (const c of [`${dom}/sitemap-index.xml`, `${dom}/sitemap.xml`]) {
    const x = (await get(c)).body; const subs = [...x.matchAll(/<sitemap>[\s\S]*?<loc>\s*([^<\s]+)/g)].map((m) => m[1]);
    for (const s of subs.length ? subs : [c]) urls.push(...locs(subs.length ? (await get(s)).body : x));
    if (urls.length) break;
  }
  const pick = urls.length > max ? Array.from({ length: max }, (_, i) => urls[Math.floor(i * urls.length / max)]) : urls;
  const pages = [];
  for (let i = 0; i < pick.length; i += 4) pages.push(...await Promise.all(pick.slice(i, i + 4).map(async (u) => ({ url: new URL(u.loc).pathname, html: (await get(u.loc)).body }))));
  return { pages: pages.filter((p) => p.html), sitemap: urls, existe: async (chemin) => (await get(new URL(chemin, dom).href, true)).st === 200, nf: (await get(`${dom}/page-qui-n-existe-pas-${Date.now()}/`)).st };
}
function lireLocal(dir, max) {
  const root = ['dist', 'out', 'docs', 'output', '_site'].map((d) => join(dir, d)).filter((d) => existsSync(join(d, 'index.html'))).sort((a, b) => readdirSync(b).length - readdirSync(a).length)[0] || (existsSync(join(dir, 'index.html')) && !existsSync(join(dir, 'package.json')) ? dir : null);
  if (!root) { console.error(`check-google : pas de site construit dans ${dir} (lancer npm run build)`); process.exit(2); }
  const fichiers = []; const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (f.endsWith('.html')) fichiers.push(p); } }; walk(root);
  const pages = fichiers.slice(0, max).map((f) => ({ url: '/' + relative(root, f).replace(/index\.html$/, '').replace(/\.html$/, '/'), html: readFileSync(f, 'utf8') }));
  let sm = ''; for (const f of readdirSync(root)) if (/^sitemap.*\.xml$/.test(f)) sm += readFileSync(join(root, f), 'utf8');
  return { pages, sitemap: locs(sm), existe: async (chemin) => { try { return existsSync(join(root, decodeURIComponent(new URL(chemin, 'http://x').pathname))); } catch { return false; } }, nf: 404 };
}

// ---------- les contrôles ----------
export async function controler(site, dir) {
  const D = [], Q = []; // défauts, à regarder
  const idx = site.pages.filter((p) => !/<meta[^>]+robots[^>]+noindex/i.test(p.html) && !/http-equiv=["']refresh/i.test(p.html));
  // A. dates
  const lm = site.sitemap.map((u) => u.lastmod).filter(Boolean);
  if (lm.some((d) => d > AUJ)) D.push(`sitemap : date de modification dans le futur (${lm.filter((d) => d > AUJ)[0]})`);
  if (lm.length > 10 && new Set(lm).size === 1) D.push(`sitemap : les ${lm.length} pages portent la même date de modification (${lm[0]}) ; Google n'en tient compte que si elle est exacte page par page`);
  let plusRecente = '';
  for (const p of idx) {
    const t = visible(p.html), aff = [...t.matchAll(MAJ)].flatMap((m) => dates(m[0])).sort().at(-1);
    const ld = [...p.html.matchAll(/"dateModified"\s*:\s*"(\d{4}-\d\d-\d\d)/g)].map((m) => m[1]).sort().at(-1);
    const d = [aff, ld].filter(Boolean).sort().at(-1); if (!d) continue;
    if (d > plusRecente) plusRecente = d;
    if (d > AUJ) D.push(`${p.url} : date de mise à jour dans le futur (${d})`);
    const cite = dates(t).filter((x) => x <= AUJ).at(-1);
    if (cite && jours(cite, d) > 14) Q.push(`${p.url} : affiche « mis à jour le ${d} » mais cite le ${cite} ; la date a-t-elle suivi le contenu ?`);
  }
  if (dir && plusRecente) { try { const c = execSync('git log -1 --format=%cs -- src data public', { cwd: dir, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); if (c && jours(c, plusRecente) > 14) D.push(`dates figées : dernier changement du site le ${c}, date la plus récente affichée ${plusRecente}`); } catch {} }
  // B. estimations
  let ech = null; if (dir) { try { ech = JSON.parse(readFileSync(join(dir, 'echeances.json'), 'utf8')); } catch { ech = []; } }
  const avecEstim = idx.filter((p) => !SERVICE.test(p.url) && estimation(visible(p.html)));
  if (ech) {
    for (const e of ech) if (!e.relireLe || e.relireLe < AUJ) D.push(`echeances.json : « ${e.chiffre || e.page} » devait être relu le ${e.relireLe || '?'} (${e.source || 'source non notée'})`);
    const suivies = new Set(ech.map((e) => e.page));
    for (const p of avecEstim) if (!suivies.has(p.url) && !suivies.has('*')) D.push(`${p.url} : annonce une estimation ou un chiffre à paraître (« ${estimation(visible(p.html)).slice(0, 110)} ») sans ligne dans echeances.json`);
  } else if (avecEstim.length) Q.push(`${avecEstim.length} page(s) annoncent une estimation ou un chiffre à paraître : vérifier que rien n'est paru depuis (${avecEstim.slice(0, 3).map((p) => p.url).join(', ')})`);
  // C. ressemblance
  const S = idx.filter((p) => !SERVICE.test(p.url)).map((p) => ({ url: p.url, s: shingles(visible(p.html)) }));
  let paires = 0; for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) { const v = jac(S[i].s, S[j].s); if (v >= 0.8 && ++paires <= 5) D.push(`pages quasi identiques (${Math.round(v * 100)} % de texte commun) : ${S[i].url} et ${S[j].url}`); }
  if (paires > 5) D.push(`… et ${paires - 5} autre(s) paire(s) de pages quasi identiques`);
  // D. chiffres relus (local)
  if (dir) {
    const rep = existsSync(join(dir, 'reports')) ? readdirSync(join(dir, 'reports')).filter((f) => /^chiffres-\d{4}-\d\d-\d\d\.md$/.test(f)).sort().at(-1) : null;
    if (!rep) D.push('chiffres : aucun relevé reports/chiffres-AAAA-MM-JJ.md (relecture contre les sources officielles, _trame/BRIEF-CHIFFRES.md)');
    else { const d = rep.slice(9, 19); if (jours(AUJ, d) > 100) D.push(`chiffres : dernier relevé du ${d}, plus de 100 jours`);
      for (const l of readFileSync(join(dir, 'reports', rep), 'utf8').split('\n')) if (/\|\s*(FAUX|PÉRIMÉ)\s*\|?\s*$/i.test(l.trim()) || (/\b(FAUX|PÉRIMÉ)\b/.test(l) && l.trim().startsWith('|') && !/corrig/i.test(l))) D.push(`chiffres : écart non corrigé dans ${rep} : ${l.replace(/\s+/g, ' ').slice(0, 140)}`); }
  }
  // E. technique
  const og = new Set(); let ldKo = 0;
  for (const p of idx) { const m = p.html.match(/<meta[^>]+property=["']og:image["'][^>]*content=["']([^"']+)/i) || p.html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*property=["']og:image/i); if (m) og.add(m[1]); else if (!SERVICE.test(p.url)) Q.push(`${p.url} : pas d'image de partage (og:image)`);
    for (const j of p.html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) { try { JSON.parse(j[1]); } catch { ldKo++; if (ldKo <= 3) D.push(`${p.url} : données structurées illisibles (JSON-LD invalide)`); } } }
  for (const u of og) if (!(await site.existe(u))) D.push(`image de partage introuvable : ${u}`);
  if (site.nf !== 404 && site.nf !== 0) D.push(`une adresse inexistante répond ${site.nf} au lieu de 404`);
  // F. mise à jour automatique (local)
  if (dir && existsSync(join(dir, '.github/workflows')) && readdirSync(join(dir, '.github/workflows')).some((f) => /schedule:/.test(readFileSync(join(dir, '.github/workflows', f), 'utf8')))) {
    try { const r = JSON.parse(execSync('gh run list --event schedule --limit 5 --json conclusion,createdAt,workflowName', { cwd: dir, stdio: ['ignore', 'pipe', 'ignore'], timeout: 30000 }).toString());
      if (r.length && r[0].conclusion && r[0].conclusion !== 'success') D.push(`mise à jour automatique en échec : « ${r[0].workflowName} » le ${r[0].createdAt.slice(0, 10)} (${r[0].conclusion}) ; dernier succès ${r.find((x) => x.conclusion === 'success')?.createdAt.slice(0, 10) || 'introuvable sur 5 passages'}`);
    } catch { Q.push('mise à jour automatique : état illisible (gh absent ou dépôt sans remote)'); }
  }
  return { D, Q: [...new Set(Q)], pages: idx.length };
}

// ---------- auto-test : un cas mauvais par contrôle, un cas bon ----------
function autoTest() {
  const corps = (n, extra = '') => `<html><head><meta property="og:image" content="/og.png"><script type="application/ld+json">{"dateModified":"2026-10-05"}</script></head><body><h1>P${n}</h1><p>${Array.from({ length: 80 }, (_, i) => `mot${n}x${i}`).join(' ')} ${extra}</p></body></html>`;
  const faire = (pages, fichiers = {}) => { const d = mkdtempSync(join(tmpdir(), 'cg-')); mkdirSync(join(d, 'dist'), { recursive: true }); writeFileSync(join(d, 'dist/og.png'), 'x'); writeFileSync(join(d, 'dist/index.html'), corps(0));
    pages.forEach((h, i) => { mkdirSync(join(d, 'dist', `p${i}`), { recursive: true }); writeFileSync(join(d, 'dist', `p${i}`, 'index.html'), h); });
    for (const [f, c] of Object.entries(fichiers)) { mkdirSync(join(d, f, '..'), { recursive: true }); writeFileSync(join(d, f), c); } return d; };
  const bonRapport = { 'reports/chiffres-2026-12-01.md': '| p | x | 1 | 1 | src | JUSTE |\n', 'echeances.json': '[]' };
  const cas = [
    ['site sain', faire([corps(1), corps(2)], bonRapport), null],
    ['estimation sans échéance', faire([corps(1, 'The 2027 rate is an estimate.'), corps(2, 'Estimate your pay in seconds.')], bonRapport), /estimation ou un chiffre à paraître/],
    ['échéance dépassée', faire([corps(1)], { ...bonRapport, 'echeances.json': '[{"page":"/p0/","chiffre":"Smic 2027","relireLe":"2026-11-01"}]' }), /devait être relu/],
    ['pages quasi identiques', faire([corps(1), corps(1).replace('P1', 'P1 2027')], bonRapport), /quasi identiques/],
    ['chiffre faux non corrigé', faire([corps(1)], { ...bonRapport, 'reports/chiffres-2026-12-01.md': '| p | Smic | 12,31 | 12,51 | legifrance | FAUX |\n' }), /écart non corrigé/],
    ['pas de relevé de chiffres', faire([corps(1)], { 'echeances.json': '[]' }), /aucun relevé/],
    ['image de partage absente', faire([corps(1).replace('/og.png', '/og-en.png')], bonRapport), /image de partage introuvable/],
    ['JSON-LD cassé', faire([corps(1).replace('{"dateModified":"2026-10-05"}', '{oops')], bonRapport), /JSON-LD invalide/],
    ['date future', faire([corps(1).replace('2026-10-05', '2031-01-01')], bonRapport), /dans le futur/],
  ];
  return Promise.all(cas.map(async ([nom, d, attendu]) => { const r = await controler(lireLocal(d, 500), d); const ok = attendu ? r.D.some((x) => attendu.test(x)) : r.D.length === 0; console.log(`${ok ? 'ok   ' : 'ÉCHEC'} ${nom}${ok ? '' : ' → ' + JSON.stringify(r.D)}`); return ok; })).then((r) => process.exit(r.every(Boolean) ? 0 : 1));
}

const arg = process.argv[2];
if (process.argv.includes('--test')) { process.env.CG_AUJOURDHUI ||= '2026-12-10'; await autoTest(); }
else if (!arg) { console.error('usage : node check-google.mjs <dossier-du-site | https://domaine> [--pages=120]'); process.exit(2); }
else {
  const max = Number((process.argv.find((a) => a.startsWith('--pages=')) || '--pages=120').split('=')[1]);
  const enLigne = /^https?:\/\//.test(arg), dir = enLigne ? null : resolve(arg);
  const r = await controler(enLigne ? await lireEnLigne(arg, max) : lireLocal(dir, 5000), dir);
  for (const d of r.D) console.log('  !! ' + d);
  for (const q of r.Q.slice(0, 12)) console.log('  ?? ' + q);
  if (r.Q.length > 12) console.log(`  ?? … et ${r.Q.length - 12} autre(s) point(s) à regarder`);
  console.log(`check-google : ${r.pages} page(s) lues, ${r.D.length} défaut(s), ${r.Q.length} à regarder`);
  process.exit(r.D.length ? 1 : 0);
}
