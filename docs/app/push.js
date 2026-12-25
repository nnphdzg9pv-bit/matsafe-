/* MatSafe — notifications à distance (APNs) via @capacitor/push-notifications.
 * Adhérent : « Cours annulé », « Votre retour a été traité ». Gérant : « Nouveau retour », « Hygiène du jour » (22 h).
 * Le téléphone s'enregistre auprès de Supabase (register_push_device) avec sa salle,
 * son rôle et les codes de suivi de ses retours (stockés côté serveur sous forme d'empreinte).
 * Aucun secret ici : clé publique uniquement.
 */
(function(){
  var C=window.Capacitor, P=C&&C.Plugins&&C.Plugins.PushNotifications;
  var URL_='https://enhyrejspgjywnqgmoth.supabase.co';
  var ANON='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVuaHlyZWpzcGdqeXducWdtb3RoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwNTgzNzgsImV4cCI6MjEwNTYzNDM3OH0.W0TDwJVB4hF7Xs0MmZGa0SRDq130lQUv4aCNGe_lAfo';
  var K_TOK='matsafe_push_token';
  var GERANT=!!document.querySelector('[data-view="hygiene"]');   // app.html = espace gérant
  function ls(k){ try{ return localStorage.getItem(k); }catch(_){ return null; } }
  function retourTokens(){ try{ return (JSON.parse(ls('matsafe_fighter_v1')||'[]')||[]).filter(function(r){ return r&&r.token; }).map(function(r){ return r.token; }).slice(0,50); }catch(_){ return []; } }
  function send(token){
    var slug=ls('matsafe_club_slug'); if(!slug) return Promise.resolve();   // pas encore de salle choisie
    // Adhérent connecté : le téléphone est rattaché à son compte (réponses reçues sur tous ses téléphones).
    var A=window.MatSafeAccount, auth=(!GERANT && A && A.connected()) ? A.fresh().then(function(s){ return s.at; }, function(){ return ANON; }) : Promise.resolve(ANON);
    return auth.then(function(bearer){
      return fetch(URL_+'/rest/v1/rpc/register_push_device',{ method:'POST', headers:{ apikey:ANON, Authorization:'Bearer '+bearer, 'Content-Type':'application/json' },
        body:JSON.stringify({ p_token:token, p_slug:slug, p_role:GERANT?'gerant':'adherent', p_retour_tokens:GERANT?[]:retourTokens() }) });
    }).catch(function(){});
  }
  document.addEventListener('matsafe:account', function(){ var t=ls(K_TOK); if(t) send(t); });
  var wired=false;
  function wire(){
    if(wired||!P) return; wired=true;
    P.addListener('registration', function(t){ try{ localStorage.setItem(K_TOK, t.value); }catch(_){ } send(t.value); });
    P.addListener('registrationError', function(){});
    P.addListener('pushNotificationActionPerformed', function(a){
      var go=a&&a.notification&&a.notification.data&&a.notification.data.go;
      try{
        if(go==='returns' && document.getElementById('msgBtn')) document.getElementById('msgBtn').click();
        else if(go==='retours'){ var t=document.querySelector('.tab[data-go="retours"]'); if(t) t.click(); }
        else if(go==='bilan' && window.MatSafeBilan){ MatSafeBilan.open(-1); }
        else if(go==='emploi'){ var c=document.getElementById('calBtn'); if(c) c.click(); }
        else if(go==='hygiene'){ var h=document.querySelector('.tab[data-go="hygiene"]'); if(h) h.click(); }
      }catch(_){ }
    });
  }
  // Demande l'autorisation (une seule fois par iOS) puis enregistre le téléphone.
  function enable(){
    if(!P) return Promise.resolve(false); wire();
    return P.checkPermissions().then(function(s){ return s.receive==='granted' ? s : P.requestPermissions(); })
      .then(function(s){ if(s.receive!=='granted') return false; return P.register().then(function(){ return true; }); })
      .catch(function(){ return false; });
  }
  // Au lancement : si déjà autorisé, on se ré-enregistre (salle ou retours ont pu changer).
  function refresh(){
    if(!P) return; wire();
    P.checkPermissions().then(function(s){ if(s.receive==='granted') P.register(); }).catch(function(){});
  }
  window.MatSafePush={ enable:enable, refresh:refresh, available:!!P };
  refresh();
  document.addEventListener('visibilitychange', function(){ if(!document.hidden){ var t=ls(K_TOK); if(t) send(t); } });
})();
