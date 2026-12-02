/* MatSafe — club actif (multi-salles).
 *
 * Les apps Club et Fighter lisent window.MATSAFE_CONFIG.MATSAFE_SLUG pour savoir
 * quelle salle afficher. Ce fichier définit ce club à partir du choix mémorisé
 * sur l'appareil ; par défaut « Le Cube Fight Club » (comportement actuel inchangé).
 *
 * IMPORTANT : aucun secret ici. Les apps utilisent uniquement les clés PUBLIQUES
 * Supabase (déjà intégrées). Les écritures passent par l'enrôlement sécurisé
 * (code d'activation), pas par un secret.
 */
(function(){
  var slug = 'cube-fight-club';
  try{ var s = localStorage.getItem('matsafe_club_slug'); if(s) slug = s; }catch(_){}
  window.MATSAFE_CONFIG = window.MATSAFE_CONFIG || {};
  window.MATSAFE_CONFIG.MATSAFE_SLUG = slug;
})();
