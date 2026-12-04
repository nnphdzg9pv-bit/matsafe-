/* MatSafe — club actif (multi-salles).
 *
 * Les apps Club et Fighter lisent window.MATSAFE_CONFIG pour savoir quelle salle
 * afficher et, pour l'enrôlement, à quelle salle relier l'appareil. Ce fichier
 * définit ce club à partir du choix mémorisé sur l'appareil ; par défaut
 * « Le Cube Fight Club » (comportement actuel inchangé).
 *
 * IMPORTANT : aucun secret ici. Les valeurs ci-dessous sont PUBLIQUES —
 * nom affiché, identifiant de club, et UN jeton de zone public (le même type
 * de jeton que celui imprimé sur les QR codes). Les écritures passent par
 * l'enrôlement sécurisé (code d'activation à 6 chiffres), jamais par un secret.
 */
(function(){
  // Annuaire des salles labellisées du réseau. Ajouter une salle = ajouter une ligne.
  var REG = {
    'cube-fight-club': { name:'Le Cube Fight Club',    clubId:'ffb26482-63c5-4ca2-b543-56907bcedaa4', enrollZone:'f96271edff10494cbf325095d50ced74' },
    'demo-matsafe':    { name:'Salle de démo MatSafe', clubId:'dbb78756-06aa-4908-b7fc-0f50bc04cdd2', enrollZone:'demo-matsafe-tatami-0001' }
  };
  var slug = 'cube-fight-club';
  try{ var s = localStorage.getItem('matsafe_club_slug'); if(s) slug = s; }catch(_){}
  var C = window.MATSAFE_CONFIG = window.MATSAFE_CONFIG || {};
  C.MATSAFE_SLUG = slug;
  var e = REG[slug];
  if(e){
    C.MATSAFE_CLUB_NAME   = e.name;
    C.MATSAFE_CLUB_ID     = e.clubId;
    C.MATSAFE_ENROLL_ZONE = e.enrollZone;
    // Nom officiel de la salle connue (cohérence de l'affichage, ex. après bascule).
    try{ localStorage.setItem('matsafe_club_name', e.name); }catch(_){ }
  }
  // Slug inconnu : on n'expose ni clubId ni jeton → l'enrôlement échoue
  // proprement (« club inconnu ») au lieu de relier l'appareil au mauvais club.
})();
