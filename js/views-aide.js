// Écran « Aide » (menu Aide) : le Mode d'emploi + FAQ d'AniMerci, consultable directement dans l'outil, avec sommaire, recherche et bouton de téléchargement du PDF illustré.
// Depuis la v1.35.0 : 3 guides distincts, un par rôle (Administratrice / Équipe / Stagiaires).
// Contenu : les textes et les PDF ne sont PAS dans le code (dépôt public). Ils sont dans Firestore (collection « guides »), protégés par les règles selon le rôle.
// L'administratrice les installe depuis cet écran avec le fichier « AniMerci-guides.json » (fabriqué par scripts/generer-aide.js, à ne jamais déposer sur GitHub).
// Accès : l'administratrice voit les 3 guides. Un ou une intervenant·e voit toujours le guide Équipe ; un ou une bénévole voit toujours le guide Stagiaires (jamais les partenaires). L'administratrice peut, en plus, donner à une personne précise l'accès au guide Administratrice, depuis l'écran Équipe (case « Guide Administratrice ») — voir logic.js, accesActif.
import { S, $, esc, render, aujourdhui, toast, modal } from './ui.js';
import { store } from './store.js';
import * as L from './logic.js';

const sansAccent = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const texteBrut = html => String(html || '').replace(/<[^>]+>/g, ' ');
const libelleGroupe = g => g.replace(/^\d+\.\s*/, '').replace(/\s*\(FAQ\)\s*$/, '');

// Un guide par rôle : libellé d'onglet et nom du PDF téléchargé.
const GUIDES = {
  admin: { label: 'Administratrice', fichier: 'AniMerci-mode-emploi-Administratrice.pdf' },
  equipe: { label: 'Équipe', fichier: 'AniMerci-mode-emploi-Equipe.pdf' },
  stagiaires: { label: 'Stagiaires', fichier: 'AniMerci-mode-emploi-Stagiaires.pdf' }
};
const TAILLE_MORCEAU = 700000; // caractères base64 par document (limite Firestore : 1 Mo)

// Guides déjà lus pendant cette session, propres au compte connecté. Valeur : document, null (pas installé), false (lecture refusée) ou undefined (en cours).
let cache = {}, cacheDe = '';
function guideCharge(k) {
  if (cacheDe !== S.user.uid) { cache = {}; cacheDe = S.user.uid; }
  if (!(k in cache)) {
    cache[k] = undefined;
    const c = cache;
    store.lireDoc('guides', k).then(d => { c[k] = d; }, e => { console.error('guide', k, e); c[k] = false; })
      .then(() => { if (c === cache && S.view === 'aide') render(); });
  }
  return cache[k];
}

/** Les guides que la personne connectée peut consulter, le sien d'abord (toujours en premier, donc sélectionné par défaut). */
function guidesVisibles(user) {
  if (!user) return [];
  if (user.role === 'admin') return ['admin', 'equipe', 'stagiaires'];
  // v1.37.0 : jeunes adultes, services civiques et stagiaires ont le guide Stagiaires, quel que soit leur rôle.
  if (L.estAccueilli(user)) return L.accesActif(user, 'aide', aujourdhui()) ? ['stagiaires', 'admin'] : ['stagiaires'];
  if (user.role === 'intervenant') return L.accesActif(user, 'aide', aujourdhui()) ? ['equipe', 'admin'] : ['equipe'];
  if (user.role === 'benevole') return L.accesActif(user, 'aide', aujourdhui()) ? ['stagiaires', 'admin'] : ['stagiaires'];
  return []; // partenaire : pas de guide
}
export const guideCourant = () => { const vis = guidesVisibles(S.user); return vis.includes(S.ongletAide) ? S.ongletAide : vis[0]; };

/* ---------- Sommaire + contenu d'un guide, filtrés ensemble par la recherche ---------- */
function articlesFiltres(articles, q) {
  const n = sansAccent(q || '');
  if (!n) return articles;
  return articles.filter(a => sansAccent(a.titre).includes(n) || sansAccent(texteBrut(a.html)).includes(n));
}
// Illustrations (v1.39.0) : rangées avec les morceaux du PDF (mêmes règles d'accès), lues seulement quand elles arrivent à l'écran.
const vignettes = a => (a.images || []).map(n => `<button type="button" class="aide-img" data-img="${esc(n)}" aria-label="Agrandir l'illustration : ${esc(a.titre)}"><span>Chargement de l'illustration…</span></button>`).join('');
const imagesLues = {};
function lireImage(k, n) {
  const cle = `${S.user.uid}/${k}/${n}`;
  if (!imagesLues[cle]) { imagesLues[cle] = store.lireDoc(`guides/${k}/pdf`, 'img-' + n).then(d => (d && /^data:image\//.test(d.data) ? d.data : '')); imagesLues[cle].catch(() => { delete imagesLues[cle]; }); }
  return imagesLues[cle];
}
let guetteur = null;
function chargerImages() {
  if (guetteur) guetteur.disconnect();
  const k = guideCourant();
  const remplir = async b => {
    let src = ''; try { src = await lireImage(k, b.dataset.img); } catch (e) { console.error(e); }
    if (!src) { b.innerHTML = '<span>Illustration indisponible</span>'; return; }
    const i = document.createElement('img'); i.src = src; i.alt = ''; b.replaceChildren(i);
    b.onclick = () => modal(`<img src="${esc(src)}" alt="Illustration agrandie" style="width:100%;height:auto"><div class="quick" style="margin-top:12px"><button class="btn ghost" data-action="close">Fermer</button></div>`);
  };
  const tous = document.querySelectorAll('.aide-img[data-img]');
  if (!('IntersectionObserver' in window)) return tous.forEach(remplir);
  guetteur = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { guetteur.unobserve(e.target); remplir(e.target); } }), { rootMargin: '300px' });
  tous.forEach(b => guetteur.observe(b));
}
function sommaireEtContenu(articles, q) {
  const arts = articlesFiltres(articles, q);
  if (!arts.length) return '<div class="empty"><b>Aucun résultat</b>Essayez un autre mot, ou un mot plus court.</div>';
  const groupes = [...new Set(arts.map(a => a.groupe))];
  const som = `<nav class="aide-som" aria-label="Sommaire">${groupes.map(g => `<div class="aide-som-groupe"><b>${esc(libelleGroupe(g))}</b>
    <ul>${arts.filter(a => a.groupe === g).map(a => `<li><a href="#art-${esc(a.id)}">${esc(a.titre)}</a></li>`).join('')}</ul></div>`).join('')}</nav>`;
  const corps = `<div class="aide-corps">${groupes.map(g => `<h2>${esc(libelleGroupe(g))}</h2>
    ${arts.filter(a => a.groupe === g).map(a => `<div class="card" id="art-${esc(a.id)}" style="margin-bottom:12px"><h3 style="margin-top:0">${esc(a.titre)}</h3>${a.html}${vignettes(a)}</div>`).join('')}`).join('')}</div>`;
  return som + corps;
}

/* ---------- Écran ---------- */
export function aide() {
  const vis = guidesVisibles(S.user);
  if (!vis.length) return `<div class="top"><div><h1>Aide</h1></div></div><div class="empty"><b>Aucun guide disponible</b>Ce menu ne concerne pas votre rôle.</div>`;
  const tab = guideCourant(), guide = GUIDES[tab];
  const barre = vis.length > 1
    ? `<div class="filters" role="tablist">${vis.map(k => `<button role="tab" data-action="aide-tab" data-v="${k}" aria-pressed="${tab === k}">${esc(GUIDES[k].label)}</button>`).join('')}</div>`
    : '';
  const sousTitre = S.user.role === 'admin' ? 'Mode d\'emploi et FAQ des 3 guides (Administratrice, Équipe, Stagiaires), directement dans l\'outil.' : 'Mode d\'emploi et FAQ de votre guide, directement dans l\'outil.';
  const entete = `<div class="top"><div><h1>Aide</h1><p>${sousTitre}</p></div><button class="btn sec" data-action="bulles-revoir">Revoir les explications</button></div>`;
  const installer = S.user.role === 'admin'
    ? `<div class="card" style="margin-bottom:14px"><p class="sub" style="margin-top:0">Pour installer ou mettre à jour les 3 guides, choisissez le fichier <b>AniMerci-guides.json</b>.</p><input type="file" id="fichierGuides" accept=".json,application/json"></div>`
    : '';
  const doc = guideCharge(tab);
  if (doc === undefined) return `${entete}${barre}<div class="empty"><b>Chargement…</b></div>`;
  if (!doc) return `${entete}${barre}<div class="empty"><b>${doc === false ? 'Lecture impossible' : 'Guide pas encore installé'}</b>${doc === false ? 'Vérifiez la connexion ; les règles Firestore doivent aussi être à jour.' : S.user.role === 'admin' ? 'Utilisez le bouton ci-dessous.' : 'L\'administratrice doit d\'abord l\'installer.'}</div>${installer}`;
  return `${entete}${barre}
    <div class="card" style="margin-bottom:14px;display:flex;align-items:center;gap:10px;flex-wrap:wrap">
      <span class="sub" style="margin:0">Guide <b>${esc(guide.label)}</b> — illustré ci-dessous (touchez une image pour l\'agrandir) ; aussi en PDF :</span>
      <button class="btn ghost" data-action="aide-pdf">⭳ Télécharger le PDF — ${esc(guide.label)}</button>
    </div>
    <input class="search" id="rechAide" type="search" placeholder="Chercher dans l'aide…" aria-label="Chercher dans l'aide" value="${esc(S.rechAide || '')}">
    <div id="aideCorps">${sommaireEtContenu(doc.articles, S.rechAide)}</div>${installer}`;
}

/* ---------- Installation (administratrice) et téléchargement ---------- */
async function installerGuides(fichier) {
  try {
    const paquet = JSON.parse(await fichier.text());
    const cles = Object.keys(GUIDES);
    if (paquet.format !== 'animerci-guides' || !cles.every(k => paquet.guides && Array.isArray(paquet.guides[k]?.articles) && paquet.guides[k].pdf)) throw new Error('ce fichier n\'est pas le paquet des guides.');
    toast('Installation des guides…');
    for (const k of cles) {
      const g = paquet.guides[k], nb = Math.ceil(g.pdf.length / TAILLE_MORCEAU);
      for (let i = 0; i < nb; i++) await store.save(`guides/${k}/pdf`, { id: String(i), data: g.pdf.slice(i * TAILLE_MORCEAU, (i + 1) * TAILLE_MORCEAU) });
      // La fiche est écrite en dernier : elle n'annonce que des morceaux complets.
      for (const [n, data] of Object.entries(g.images || {})) await store.save(`guides/${k}/pdf`, { id: 'img-' + n, data });
      await store.save('guides', { id: k, articles: g.articles, version: paquet.version, morceaux: nb, taille: g.pdf.length });
    }
    cache = {}; toast('Les 3 guides sont installés.'); render();
  } catch (e) { console.error(e); toast('Installation impossible : ' + e.message); }
}
async function telechargerPdf() {
  const k = guideCourant(), doc = cache[k];
  if (!doc) return;
  try {
    let b64 = '';
    for (let i = 0; i < doc.morceaux; i++) b64 += (await store.lireDoc(`guides/${k}/pdf`, String(i))).data;
    if (b64.length !== doc.taille) throw new Error('fichier incomplet');
    const octets = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([octets], { type: 'application/pdf' }));
    const a = document.createElement('a'); a.href = url; a.download = GUIDES[k].fichier; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  } catch (e) { console.error(e); toast('Téléchargement impossible. Réinstallez les guides ou réessayez.'); }
}

export function apresAide() {
  const f = $('#fichierGuides');
  if (f) f.onchange = () => { if (f.files[0]) installerGuides(f.files[0]); };
  const r = $('#rechAide');
  if (r) r.oninput = () => { S.rechAide = r.value; const d = cache[guideCourant()]; if (d) { $('#aideCorps').innerHTML = sommaireEtContenu(d.articles, S.rechAide); chargerImages(); } };
  chargerImages();
}

export const actions = { 'aide-tab': el => { S.ongletAide = el.dataset.v; S.rechAide = ''; render(); }, 'aide-pdf': telechargerPdf };
