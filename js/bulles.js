// Bulles d'explication à la première ouverture (v1.38.0), façon bande dessinée : une bulle avec un bec pointe la rubrique expliquée.
// Une bulle par rubrique ouverte à la personne ; pour l'administratrice, une par groupe du menu. « Déjà vu » est mémorisé par compte
// sur l'appareil : un accès coché plus tard ne montre que sa bulle, marquée « Nouveau ».
import { MODE_REEL } from './store.js';
import { $, esc } from './ui.js';

const TEXTES = {
  activites: 'Les activités qui vous sont confiées. Ouvrez-en une pour voir les inscrits et faire l\'appel.',
  planning: 'Toutes les activités du service, mois par mois.',
  portage: 'Le portage de repas : les bénéficiaires, leurs jours de livraison et les échanges avec le prestataire.',
  residence: 'L\'organisation de la résidence : remplacements, familles, transmissions.',
  materiel: 'Le matériel : ce qu\'il y a, où le trouver et qui l\'a emprunté.',
  budgets: 'Les dépenses du service, budget par budget.',
  regie: 'Le suivi mensuel de la régie et ses échéances.',
  horaires: 'Vos horaires de mission, semaine par semaine. C\'est l\'administratrice qui les saisit.',
  inscrire: 'Enregistrez une inscription reçue sur papier ou par téléphone.',
  aide: 'Votre mode d\'emploi. Vous pourrez aussi y revoir ces explications.',
  mespart: 'Vos échanges avec le service : notez-les et relisez-les ici.'
};
const TEXTES_GROUPES = {
  'Pilotage du jour': 'L\'essentiel de la journée : alertes, recherche, tâches et bilans.',
  'Publics accompagnés': 'Les personnes, le portage de repas, le lien social et la résidence.',
  'Activités et sorties': 'Les activités, le planning, les questionnaires et les voyages.',
  'Partenaires et équipe': 'L\'annuaire, les partenaires et les accès de votre équipe.',
  'Ressources': 'Le matériel, les budgets et la régie.',
  'Administration': 'Les réglages, les sauvegardes et le mode d\'emploi.'
};
/** Les bulles d'une personne, dans l'ordre du menu. */
export function etapes(role, items, groupes) {
  if (role === 'admin') return groupes.map(g => ({ g, k: g.cles.find(c => items.some(it => it[0] === c)) })).filter(x => x.k)
    .map(({ g, k }) => ({ cle: 'g:' + g.titre, cible: k, titre: g.titre, texte: TEXTES_GROUPES[g.titre] || '' }));
  return items.filter(([k]) => TEXTES[k]).map(([k, l]) => ({ cle: k, cible: k, titre: l, texte: TEXTES[k] }));
}

const lire = cle => { try { return JSON.parse(localStorage.getItem(cle) || '[]'); } catch (e) { return []; } };
const ecrire = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); } catch (e) { /* stockage refusé : les bulles reviendront */ } };
const cleDe = uid => 'animerci-bulles-' + uid;
let visite = null, contexte = null, forcer = false;

export function fermer() {
  if (!visite) return;
  visite = null;
  ['bulle-voile', 'bulle-halo', 'bulle'].forEach(id => { const el = document.getElementById(id); if (el) el.remove(); });
  removeEventListener('resize', placer); removeEventListener('keydown', clavier);
}
function terminer() {
  ecrire(visite.cle, [...new Set([...lire(visite.cle), ...visite.liste.map(e => e.cle)])]);
  fermer();
}
const clavier = e => { if (e.key === 'Escape') terminer(); };
const cibleDe = k => document.querySelector(k === 'chercher' ? '#nav [data-action="rech-globale"]' : `#nav [data-v="${k}"]`);

function placer() {
  const bulle = $('#bulle'), halo = $('#bulle-halo'); if (!visite || !bulle) return;
  const cible = cibleDe(visite.liste[visite.i].cible); if (!cible) return;
  const r = cible.getBoundingClientRect(), etroit = matchMedia('(max-width:860px)').matches, H = bulle.offsetHeight, W = bulle.offsetWidth;
  Object.assign(halo.style, { left: r.left - 4 + 'px', top: r.top - 4 + 'px', width: r.width + 8 + 'px', height: r.height + 8 + 'px' });
  const bec = bulle.querySelector('.bec');
  if (etroit) { // barre du menu en bas : bulle au-dessus, bec vers le bas
    const cx = r.left + r.width / 2, left = Math.max(10, Math.min(cx - W / 2, innerWidth - W - 10));
    Object.assign(bulle.style, { left: left + 'px', top: Math.max(8, r.top - H - 40) + 'px' });
    bulle.dataset.bec = 'bas';
    Object.assign(bec.style, { left: Math.max(12, Math.min(cx - left - 22, W - 56)) + 'px', top: '' });
  } else { // menu à gauche : bulle à droite, bec vers la gauche
    const cy = r.top + r.height / 2, top = Math.max(8, Math.min(cy - 60, innerHeight - H - 8));
    Object.assign(bulle.style, { left: r.right + 40 + 'px', top: top + 'px' });
    bulle.dataset.bec = 'gauche';
    Object.assign(bec.style, { left: '', top: Math.max(10, Math.min(cy - top - 20, H - 50)) + 'px' });
  }
}
const BEC = '<svg class="bec bec-gauche" aria-hidden="true" width="34" height="36" viewBox="0 0 34 36"><path d="M34 3C24 11 13 15 2 18C15 20 25 25 34 33"/></svg>';
const BEC_BAS = '<svg class="bec bec-bas" aria-hidden="true" width="36" height="34" viewBox="0 0 36 34"><path d="M3 0C11 10 15 21 18 32C20 19 25 9 33 0"/></svg>';
function montrer() {
  const e = visite.liste[visite.i], cible = cibleDe(e.cible);
  if (cible) cible.scrollIntoView({ block: 'nearest', inline: 'center' });
  const bulle = $('#bulle'), etroit = matchMedia('(max-width:860px)').matches, n = visite.liste.length;
  bulle.innerHTML = `${etroit ? BEC_BAS : BEC}${visite.nouveau ? '<span class="bulle-nouv">Nouveau</span>' : ''}<h3 id="bulle-titre">${esc(e.titre)}</h3><p>${esc(e.texte)}</p>
    <div class="bulle-bas"><span>${visite.i + 1} sur ${n}</span>${visite.i + 1 < n ? '<button type="button" class="bulle-passer">Passer</button>' : ''}<button type="button" class="btn bulle-suite">${visite.i + 1 < n ? 'Suivant' : 'Terminer'}</button></div>`;
  const passer = bulle.querySelector('.bulle-passer'); if (passer) passer.onclick = terminer;
  bulle.querySelector('.bulle-suite').onclick = () => { if (++visite.i >= n) terminer(); else montrer(); };
  placer(); bulle.querySelector('.bulle-suite').focus({ preventScroll: true });
}
/** Appelée après chaque affichage de l'écran : lance la visite s'il reste des bulles à voir, sinon replace la bulle ouverte. */
export function apres(user, items, groupes) {
  contexte = [user, items, groupes];
  if (visite) { if (visite.uid !== user.uid) fermer(); else return void placer(); }
  // En démonstration, les bulles ne s'ouvrent que sur demande (bouton « Revoir les explications » ou adresse ?bulles)
  if (!MODE_REEL && !forcer && !/[?&]bulles/.test(location.search)) return;
  if (document.querySelector('.modal-bg') || document.getElementById('maj')) return;
  const cle = cleDe(user.uid), vues = lire(cle), liste = etapes(user.role, items, groupes).filter(e => !vues.includes(e.cle) && cibleDe(e.cible));
  if (!liste.length) return;
  visite = { uid: user.uid, cle, liste, i: 0, nouveau: vues.length > 0 };
  document.body.insertAdjacentHTML('beforeend', '<div id="bulle-voile"></div><div id="bulle-halo"></div><div id="bulle" role="dialog" aria-modal="true" aria-labelledby="bulle-titre"></div>');
  addEventListener('resize', placer); addEventListener('keydown', clavier);
  montrer();
}
export const actions = { 'bulles-revoir': () => { if (!contexte) return; fermer(); forcer = true; ecrire(cleDe(contexte[0].uid), []); apres(...contexte); } };
