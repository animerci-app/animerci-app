// Fabrique « AniMerci-guides.json » (textes + PDF des 3 guides), que l'administratrice installe depuis le menu Aide.
// Usage : node scripts/generer-aide.js dossier-des-md dossier-des-pdf chemin/AniMerci-guides.json [dossier-des-captures]
// Les captures (JPEG) illustrent aussi le texte affiché à l'écran.
// Ni les .md, ni les PDF, ni le paquet ne doivent être déposés sur GitHub (dépôt public).
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const [dossierMd, dossierPdf, sortie, dossierImg] = process.argv.slice(2);
if (!sortie) { console.error('Usage : node scripts/generer-aide.js dossier-des-md dossier-des-pdf AniMerci-guides.json'); process.exit(1); }
const slug = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

function lireGuide(texte) {
const lignes = texte.split('\n');
let groupes = [], cur = null, curGroupe = null, modeFaq = false, i = 0;
function ajouterParagraphe(texte) { if (cur) cur.paras.push(texte); }

while (i < lignes.length) {
  const ligne = lignes[i];
  if (/^# \d+\./.test(ligne)) {
    curGroupe = { titre: ligne.replace(/^# /, '').trim(), articles: [] };
    groupes.push(curGroupe); cur = null;
    modeFaq = /Questions fr/i.test(curGroupe.titre);
    i++; continue;
  }
  if ((/^### /.test(ligne) || /^## /.test(ligne)) && !modeFaq) {
    cur = { titre: ligne.replace(/^#{2,3} /, '').trim(), paras: [] };
    curGroupe.articles.push(cur);
    i++; continue;
  }
  if (modeFaq) {
    if (/^## Une question qui n'est pas ici/.test(ligne)) {
      cur = { titre: "Une question qui n'est pas ici ?", paras: [] };
      curGroupe.articles.push(cur); i++; continue;
    }
    if (/^\*\*.+/.test(ligne.trim())) {
      // Question en gras, parfois coupée sur plusieurs lignes par le traitement de texte : on la recompose jusqu'à la fermeture **.
      let q = ligne.trim();
      while (!/\*\*\s*$/.test(q) && i + 1 < lignes.length && lignes[i + 1].trim() !== '') { i++; q += ' ' + lignes[i].trim(); }
      cur = { titre: q.replace(/^\*\*/, '').replace(/\*\*$/, '').trim(), paras: [] };
      curGroupe.articles.push(cur); i++; continue;
    }
  }
  if (ligne.trim() === '') { i++; continue; }
  if (/^\*Première version\*/.test(ligne) || /^\*\d+ novembre/.test(ligne)) { i++; continue; } // en-tête du document : pas un article
  let paragraphe = ligne;
  while (i + 1 < lignes.length && lignes[i + 1].trim() !== '' && !/^#/.test(lignes[i + 1]) && !(modeFaq && /^\*\*/.test(lignes[i + 1].trim()))) { i++; paragraphe += ' ' + lignes[i].trim(); }
  ajouterParagraphe(paragraphe.trim());
  i++;
}

const enLigne = t => t.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/---/g, '—');
function paragraphesEnHtml(paras) {
  let html = '', puces = [];
  const vider = () => { if (puces.length) { html += '<ul>' + puces.map(p => `<li>${enLigne(p)}</li>`).join('') + '</ul>'; puces = []; } };
  for (const p of paras) {
    const m = p.match(/^-\s+(.*)$/);
    if (m) { puces.push(m[1]); continue; }
    vider(); html += `<p>${enLigne(p)}</p>`;
  }
  vider();
  return html;
}

const dejaVus = new Set();
function identifiant(base) {
  let s = slug(base) || 'section', n = s, k = 2;
  while (dejaVus.has(n)) n = s + '-' + (k++);
  dejaVus.add(n); return n;
}

dejaVus.clear();
const articles = [];
for (const g of groupes) for (const a of g.articles) articles.push({ id: identifiant(a.titre), groupe: g.titre, titre: a.titre, html: paragraphesEnHtml(a.paras) });
return articles;
}

const sources = { admin: ['MODE-EMPLOI-FAQ.md', 'Administratrice'], equipe: ['MODE-EMPLOI-EQUIPE.md', 'Equipe'], stagiaires: ['MODE-EMPLOI-STAGIAIRES.md', 'Stagiaires'] };
// Illustrations à l'écran : titre de l'article → captures (sans extension)
const ILLUSTRATIONS = {
  admin: { 'Comment se connecter': ['00_login_reel'], 'Accueil': ['admin_home'], 'Personnes': ['admin_seniors'], 'Portage': ['admin_portage'], 'Activités': ['admin_activites'], 'Inscrire une personne à une activité': ['admin_inscriptions', 'admin_inscrire'], 'Planning': ['admin_planning', 'admin_jour'], 'Annuaire': ['admin_annuaire'], 'Équipe': ['admin_equipe', 'admin_equipe_fiche', 'admin_retrait'], 'Jeunes adultes, services civiques et stagiaires': ['admin_horaires'], 'Matériel': ['admin_materiel'], 'Paramètres': ['admin_parametres'], 'Aide (révisé en 1.35.0 : 3 guides, un par rôle)': ['admin_aide'] },
  equipe: { 'Se connecter': ['00_login_reel'], 'Mes activités': ['intervenant_activites'], 'Planning': ['intervenant_planning'], 'Matériel': ['intervenant_materiel'], 'Portage de repas': ['intervenant_portage'] },
  stagiaires: { 'Se connecter': ['00_login_reel'], 'Planning': ['benevole_planning'], 'Mes horaires': ['jeune_horaires'], 'Mes activités et l\'appel': ['intervenant_activites'], 'Portage de repas': ['intervenant_portage'], 'Inscriptions': ['benevole_inscrire'], 'Matériel': ['intervenant_materiel'] }
};
const guides = {};
for (const [k, [md, nom]] of Object.entries(sources)) {
  const articles = lireGuide(fs.readFileSync(path.join(dossierMd, md), 'utf8'));
  const images = {};
  if (dossierImg) for (const [titre, noms] of Object.entries(ILLUSTRATIONS[k])) {
    const art = articles.find(a => a.titre === titre);
    if (!art) throw new Error(`${nom} : article introuvable pour l'illustration « ${titre} »`);
    art.images = noms;
    for (const n of noms) images[n] = 'data:image/jpeg;base64,' + execFileSync('convert', [path.join(dossierImg, n + '.png'), '-resize', '1200x1200>', '-strip', '-quality', '78', 'jpg:-'], { maxBuffer: 2e7 }).toString('base64');
  }
  guides[k] = { articles, images, pdf: fs.readFileSync(path.join(dossierPdf, `AniMerci-mode-emploi-${nom}.pdf`)).toString('base64') };
  console.log(`${nom} : ${articles.length} articles`);
}
fs.writeFileSync(sortie, JSON.stringify({ format: 'animerci-guides', version: '1.39.0', guides }));
