// Horaires des jeunes adultes, services civiques et stagiaires (v1.38.0).
// L'administratrice seule saisit (depuis le dossier) ; la personne consulte ses propres horaires. Aucun motif d'absence, aucune donnée de santé.
import { store } from './store.js';
import * as L from './logic.js';
import { S, pret, chargement, $, esc, aujourdhui, render, toast, modal, closeModal, sauver, peutAdmin, go } from './ui.js';
import { documentHtml, imprimer } from './backup.js';
import { P } from './parametres.js';

const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const fr = d => L.fmtDate(d);
const dossier = () => S.cache.accueils.find(d => d.id === S.horId);
/** Le compte de la personne : celui noté dans le dossier, sinon celui de la même adresse e-mail. */
const compteDe = d => d.compteUid || ((S.cache.users || []).find(u => u.email && d.email && u.email.toLowerCase() === d.email.toLowerCase()) || {}).id || '';
const vide = d => ({ id: d.id, compteUid: compteDe(d), debut: d.debut || '', fin: d.fin || '', modeles: [], jours: {}, fermetures: [] });
/** Les horaires du dossier ouvert, avec la période et le compte du dossier. */
function courant() {
  const d = dossier(); if (!d) return null;
  return { ...vide(d), ...(S.cache.horaires.find(x => x.id === d.id) || {}), compteUid: compteDe(d), debut: d.debut || '', fin: d.fin || '' };
}
/** Après une modification du dossier : la personne doit voir la même période. */
export async function synchroHoraires(d) {
  if (!d || !d.id) return;
  const h = await store.lireDoc('horaires', d.id); if (!h) return;
  const n = { compteUid: compteDe(d) || h.compteUid || '', debut: d.debut || '', fin: d.fin || '' };
  if (Object.keys(n).some(k => (h[k] || '') !== n[k])) await store.save('horaires', { id: d.id, ...n });
}
const enregistrer = (h, msg) => sauver('horaires', h, msg);
function lundiAffiche(h) {
  if (S.horSem) return S.horSem;
  const auj = aujourdhui(), ref = h.debut && auj < h.debut ? h.debut : h.fin && auj > h.fin ? h.fin : auj;
  return L.lundiDe(ref);
}
const ligneJour = (j, saisie) => {
  if (j.hors) return '';
  const modifie = j.fait !== undefined && j.fait !== j.prevu;
  const etat = j.fait === undefined ? '' : j.fait === '' && j.min ? '<span class="pill p-warn">Absent</span>' : modifie ? '<span class="pill p-warn">Horaire modifié</span>' : j.min ? '<span class="pill p-ok">Réalisé</span>' : '';
  return `<div class="row" style="border-top:1px solid var(--ligne);padding:8px 0;align-items:center;gap:8px"><span style="min-width:130px"><b>${JOURS[L.jourSemaine(j.date) - 1]}</b> <span class="sub">${fr(j.date).slice(0, 5)}</span></span>
    <span class="grow">${j.prevu ? `${esc(L.creneauxTexte(j.prevu))} <span class="sub">(${L.dureeTexte(j.min)})</span>` : `<span class="sub">${j.motif || '—'}</span>`}${modifie && j.fait ? `<div class="sub">réalisé : ${esc(L.creneauxTexte(j.fait))}</div>` : ''}</span>${etat}
    ${saisie ? `<button class="btn ghost" data-action="hor-jour" data-v="${j.date}">Ajuster</button>` : ''}</div>`;
};
const navSemaine = lundi => `<div class="row" style="align-items:center;gap:8px;margin-bottom:6px"><button class="btn ghost" data-action="hor-sem" data-v="${L.plusJours(lundi, -7)}" aria-label="Semaine précédente">‹</button><b class="grow" style="text-align:center">Semaine du ${fr(lundi)}</b><button class="btn ghost" data-action="hor-sem" data-v="${L.plusJours(lundi, 7)}" aria-label="Semaine suivante">›</button></div>`;

function vuePersonne() {
  if (!pret('horaires', 'moi')) return chargement('Mes horaires');
  // Une personne revenue pour une nouvelle mission : la plus récente.
  const h = S.cache.horaires.filter(x => x.compteUid === S.user.uid).sort((a, b) => String(b.debut).localeCompare(String(a.debut)))[0];
  const titre = '<div class="top"><div><h1>Mes horaires</h1><p>Vos horaires pendant votre mission. Pour tout changement, parlez-en à l\'administratrice.</p></div></div>';
  if (!h) return titre + '<div class="card"><div class="empty"><b>Aucun horaire pour le moment</b>Ils apparaîtront ici dès qu\'ils seront saisis.</div></div>';
  const lundi = lundiAffiche(h), s = L.semaineHoraire(h, lundi), total = L.semainesMission(h).reduce((n, x) => n + x.fait, 0);
  return `${titre}<div class="card">${navSemaine(lundi)}${s.jours.filter(j => j.prevu || j.fait || j.motif).map(j => ligneJour(j, false)).join('') || '<p class="sub">Rien de prévu cette semaine.</p>'}
    <p style="margin:10px 0 0"><b>Prévu cette semaine : ${L.dureeTexte(s.prevu)}</b></p><p class="sub" style="margin:4px 0 0">Depuis le début de la mission : ${L.dureeTexte(total)} réalisées.</p></div>`;
}
export function horaires() {
  if (!peutAdmin()) return vuePersonne();
  if (!pret('accueils') || !pret('horaires') || !pret('users')) return chargement('Horaires');
  const d = dossier(), h = courant();
  if (!d) return '<div class="card"><div class="empty"><b>Dossier introuvable</b>Revenez à la rubrique Équipe.</div></div>';
  const entete = `<button class="back" data-action="hor-retour">‹ Dossier</button><div class="top"><div><h1>Horaires : ${esc(L.nomAccueil(d))}</h1><p>${L.TYPES_ACCUEIL[d.type]}${h.debut && h.fin ? ` · du ${fr(h.debut)} au ${fr(h.fin)}` : ''}</p></div>
    <div class="quick"><button class="btn sec" data-action="hor-pdf">Relevé PDF</button></div></div>`;
  if (!h.debut || !h.fin) return entete + '<div class="card"><div class="empty"><b>Indiquez d\'abord les dates</b>Dans le dossier, « Modifier la fiche » : début et fin de mission.</div></div>';
  const m = L.modeleAu(h, aujourdhui() > h.debut ? aujourdhui() : h.debut) || h.modeles[h.modeles.length - 1];
  const type = m ? JOURS.map((n, i) => m.jours[i + 1] ? `<div>${n} : ${esc(L.creneauxTexte(m.jours[i + 1]))}</div>` : '').join('') : '<p class="sub">Pas encore de semaine type.</p>';
  const lundi = lundiAffiche(h), s = L.semaineHoraire(h, lundi), alertes = L.alertesHoraires(h, d.type);
  let cumul = 0;
  const lim = L.lundiDe(aujourdhui()), lignes = L.semainesMission(h).filter(x => x.lundi <= lim || x.confirmes).map(x => { cumul += x.ecart; return `<tr><td>${fr(x.lundi)}</td><td>${L.dureeTexte(x.prevu)}</td><td>${x.confirmes ? L.dureeTexte(x.fait) : '—'}</td><td>${x.confirmes ? L.dureeTexte(x.ecart) : '—'}</td><td>${L.dureeTexte(cumul)}</td></tr>`; });
  return `${entete}${alertes.length ? `<div class="err" role="alert" style="background:#fff6e0;border-color:#e0b060;color:#5a3a00">${alertes.map(esc).join('<br>')}</div>` : ''}
  <div class="card" style="margin-bottom:14px"><h2>Semaine type</h2>${type}${h.modeles.length > 1 ? `<p class="sub">${h.modeles.length} semaines types successives : le passé est conservé.</p>` : ''}
    <div class="quick" style="margin-top:10px"><button class="btn sec" data-action="hor-modele">${m ? 'Changer la semaine type' : 'Préparer la semaine type'}</button><button class="btn ghost" data-action="hor-ferme">Ajouter une fermeture</button></div>
    ${h.fermetures.length ? h.fermetures.map((f, i) => `<div class="sub">Fermeture du ${fr(f.du)} au ${fr(f.au)} <button class="btn ghost" data-action="hor-ferme-x" data-v="${i}" aria-label="Retirer cette fermeture">✕</button></div>`).join('') : ''}</div>
  <div class="card" style="margin-bottom:14px">${navSemaine(lundi)}${s.jours.map(j => ligneJour(j, true)).join('')}
    <p style="margin:10px 0"><b>Prévu ${L.dureeTexte(s.prevu)}${s.confirmes ? ` · réalisé ${L.dureeTexte(s.fait)} · écart ${L.dureeTexte(s.ecart)}` : ''}</b></p>
    <button class="btn" data-action="hor-confirmer">Confirmer la semaine</button><p class="sub" style="margin:6px 0 0">Confirme comme réalisés les horaires prévus jusqu'à aujourd'hui, sauf les jours déjà ajustés.</p></div>
  <div class="card"><h2>Évolution</h2>${lignes.length ? `<div style="overflow-x:auto"><table class="tbl" style="width:100%"><thead><tr><th>Semaine du</th><th>Prévu</th><th>Réalisé</th><th>Écart</th><th>Cumul écart</th></tr></thead><tbody>${lignes.join('')}</tbody></table></div>` : '<p class="sub">La mission n\'a pas encore commencé.</p>'}</div>`;
}

/* ---------- Saisies (administratrice) ---------- */
const plage = (id, v) => `<input id="${id}a" type="time" step="900" value="${esc((v || '').split('-')[0] || '')}" aria-label="début"> – <input id="${id}b" type="time" step="900" value="${esc((v || '').split('-')[1] || '')}" aria-label="fin">`;
const paire = (p, t) => { const c = String(t || '').split(',').map(x => x.trim()); const l = (n, i) => `<span style="display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap"><span class="sub" style="min-width:74px">${n}</span>${plage(p + i, c[i - 1])}</span>`;
  return `<div style="display:flex;flex-direction:column;gap:6px">${l('Matin', 1)}${l('Après-midi', 2)}</div>`; };
/** Lit les deux plages d'une ligne ; null si incomplètes ou incohérentes. */
function lirePaire(p) {
  const R = [];
  for (const n of ['1', '2']) { const a = $('#' + p + n + 'a').value, b = $('#' + p + n + 'b').value; if (!a && !b) continue; if (!a || !b) return null; R.push(a + '-' + b); }
  const t = R.join(', '); return L.minutesCreneaux(t) === null ? null : t;
}
const ERREUR = 'Vérifiez les heures : début et fin remplis, début avant fin, matin avant après-midi, minutes 00, 15, 30 ou 45.';
function formModele() {
  const h = courant(), du = !h.modeles.length ? h.debut : aujourdhui() < h.debut ? h.debut : L.lundiDe(aujourdhui()), m = L.modeleAu(h, du) || h.modeles[h.modeles.length - 1];
  modal(`<h2>Semaine type</h2><div class="field" style="max-width:240px"><label for="hm-du">À partir du</label><input id="hm-du" type="date" value="${esc(du)}" min="${esc(h.debut)}" max="${esc(h.fin)}" ${h.modeles.length ? '' : 'disabled'}></div>
    ${JOURS.map((n, i) => `<div class="field"><b>${n}</b>${paire('hm' + (i + 1), m && m.jours[i + 1])}${i ? '' : '<div style="margin-top:8px"><button type="button" class="btn sec" id="hm-copie">Recopier le lundi sur la semaine</button> <span class="sub">du mardi au vendredi</span></div>'}</div>`).join('')}
    <p class="sub">Laissez vide les jours sans mission. Ce qui précède la date choisie reste inchangé.</p>
    <div class="quick"><button class="btn" id="hm-ok">Enregistrer</button><button class="btn ghost" data-action="close">Annuler</button></div>`);
  $('#hm-copie').onclick = () => {
    const t = lirePaire('hm1'); if (!t) return toast(t === null ? 'Lundi : ' + ERREUR : 'Remplissez d\'abord le lundi.');
    for (let i = 2; i <= 5; i++) for (const s of ['1a', '1b', '2a', '2b']) $('#hm' + i + s).value = $('#hm1' + s).value;
    toast('Lundi recopié du mardi au vendredi');
  };
  $('#hm-ok').onclick = async () => {
    const date = $('#hm-du').value; if (!date) return toast('Indiquez la date.');
    const jours = {}; for (let i = 1; i <= 7; i++) { const t = lirePaire('hm' + i); if (t === null) return toast(JOURS[i - 1] + ' : ' + ERREUR); if (t) jours[i] = t; }
    await enregistrer({ ...h, modeles: [...h.modeles.filter(x => x.du < date), { du: date, jours }] }, 'Semaine type enregistrée'); closeModal(); render();
  };
}
/** Enregistre les horaires, puis reporte le réalisé dans le journal d'heures de la bourse. */
async function appliquer(h, dates, msg) {
  await enregistrer(h, msg);
  const d = dossier(); if (d.type !== 'bourse') return;
  let n = d; for (const date of dates) n = L.avecHeuresHoraires(n, date, L.jourHoraire(h, date).minFait || 0, S.user.nom);
  if (JSON.stringify(n.heures || []) !== JSON.stringify(d.heures || [])) await sauver('accueils', n);
}
function formJour(date) {
  const h = courant(), j = L.jourHoraire(h, date), passe = date <= aujourdhui();
  modal(`<h2>${JOURS[L.jourSemaine(date) - 1]} ${fr(date)}</h2><div class="field"><b>Horaire prévu</b>${paire('hp', j.prevu)}</div>
    ${passe ? `<div class="field"><b>Horaire réalisé</b>${paire('hf', j.fait === undefined ? j.prevu : j.fait)}</div><label class="chk"><input type="checkbox" id="hf-abs" ${j.fait === '' ? 'checked' : ''}> Absent (aucun motif à noter)</label>` : ''}
    <div class="quick" style="margin-top:12px"><button class="btn" id="hj-ok">Enregistrer</button><button class="btn ghost" id="hj-raz">Revenir à la semaine type</button><button class="btn ghost" data-action="close">Annuler</button></div>`);
  $('#hj-ok').onclick = async () => {
    const prevu = lirePaire('hp'), fait = passe ? ($('#hf-abs').checked ? '' : lirePaire('hf')) : undefined;
    if (prevu === null || fait === null) return toast(ERREUR);
    await appliquer({ ...h, jours: { ...h.jours, [date]: { prevu, ...(fait === undefined ? {} : { fait }) } } }, [date], 'Jour enregistré'); closeModal(); render();
  };
  $('#hj-raz').onclick = async () => { const jours = { ...h.jours }; delete jours[date]; await appliquer({ ...h, jours }, [date], 'Jour remis comme la semaine type'); closeModal(); render(); };
}
function confirmerSemaine() {
  const h = courant(), auj = aujourdhui(), s = L.semaineHoraire(h, lundiAffiche(h)), jours = { ...h.jours };
  const dates = s.jours.filter(j => !j.hors && j.date <= auj && j.fait === undefined && j.min).map(j => { jours[j.date] = { ...(jours[j.date] || {}), prevu: j.prevu, fait: j.prevu }; return j.date; });
  if (!dates.length) return toast('Rien à confirmer : jours à venir ou déjà confirmés.');
  return appliquer({ ...h, jours }, dates, 'Semaine confirmée').then(render);
}
function formFermeture() {
  const h = courant();
  modal(`<h2>Fermeture</h2><div class="two"><div class="field"><label for="hf-du">Du</label><input id="hf-du" type="date"></div><div class="field"><label for="hf-au">Au</label><input id="hf-au" type="date"></div></div><div class="quick"><button class="btn" id="hf-ok">Ajouter</button><button class="btn ghost" data-action="close">Annuler</button></div>`);
  $('#hf-ok').onclick = async () => {
    const du = $('#hf-du').value, au = $('#hf-au').value || du; if (!du || au < du) return toast('Vérifiez les dates.');
    await enregistrer({ ...h, fermetures: [...h.fermetures, { du, au }] }, 'Fermeture ajoutée'); closeModal(); render();
  };
}
function releve() {
  const d = dossier(), h = courant(), S1 = L.semainesMission(h);
  const rows = S1.flatMap(s => s.jours).filter(j => j.minFait !== null).map(j => [fr(j.date), JOURS[L.jourSemaine(j.date) - 1], L.creneauxTexte(j.prevu), j.fait === '' && j.min ? 'Absent' : L.creneauxTexte(j.fait), L.dureeTexte(j.minFait)]);
  const titre = `Relevé des horaires : ${L.nomAccueil(d)}`, total = S1.reduce((n, s) => n + s.fait, 0);
  const html = documentHtml([{ titre: 'Horaires réalisés', cols: ['Date', 'Jour', 'Prévu', 'Réalisé', 'Durée'], rows }], [`${titre} (${P('nomService')})`, `Mission du ${fr(h.debut)} au ${fr(h.fin)} · total réalisé : ${L.dureeTexte(total)} · édité le ${fr(aujourdhui())}.`], titre);
  imprimer(html.replace('</body>', '<p style="margin-top:30pt">Signature de la personne :</p><p style="margin-top:40pt">Signature de la responsable :</p></body>'));
}
export const actions = {
  'hor-ouvrir': el => { if (!peutAdmin()) return; S.horId = el.dataset.id; S.horSem = null; closeModal(); go('horaires'); },
  'hor-retour': () => { go('accueils'); },
  'hor-sem': el => { S.horSem = el.dataset.v; render(); },
  'hor-modele': () => peutAdmin() && formModele(),
  'hor-jour': el => peutAdmin() && formJour(el.dataset.v),
  'hor-confirmer': () => peutAdmin() && confirmerSemaine(),
  'hor-ferme': () => peutAdmin() && formFermeture(),
  'hor-ferme-x': el => { if (!peutAdmin()) return; const h = courant(); enregistrer({ ...h, fermetures: h.fermetures.filter((_, i) => i !== +el.dataset.v) }, 'Fermeture retirée').then(render); },
  'hor-pdf': () => peutAdmin() && releve()
};
