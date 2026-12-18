/* Traceur temporaire de diagnostic (à retirer avant l'envoi à Apple).
   Signale au journal du serveur : page ouverte, erreurs JavaScript, page cachée.
   Aucune donnée personnelle : seulement le nom de la page et le message d'erreur. */
(function(){
  var U='https://enhyrejspgjywnqgmoth.supabase.co/rest/v1/rpc/list_labelled_clubs?diag=';
  var K='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVuaHlyZWpzcGdqeXducWdtb3RoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwNTgzNzgsImV4cCI6MjEwNTYzNDM3OH0.W0TDwJVB4hF7Xs0MmZGa0SRDq130lQUv4aCNGe_lAfo';
  var page=(location.pathname.split('/').pop()||'index.html')+location.search;
  var n=0;
  function send(m){ if(n++>12) return; try{ fetch(U+encodeURIComponent(('t1 '+page+' | '+m).slice(0,300)),{method:'POST',keepalive:true,headers:{'apikey':K,'Authorization':'Bearer '+K,'Content-Type':'application/json'},body:'{}'}).catch(function(){}); }catch(_){ } }
  window.__trace=send;
  send('start');
  window.addEventListener('error', function(e){ send('ERR '+(e.message||'')+' @'+String(e.filename||'').split('/').pop()+':'+e.lineno); });
  window.addEventListener('unhandledrejection', function(e){ send('REJ '+String(e.reason&&e.reason.message||e.reason)); });
  window.addEventListener('load', function(){ send('load'); });
})();
