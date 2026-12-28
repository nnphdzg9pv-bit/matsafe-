/* === Module d'authentification MatSafe (inliné) === */
/* =====================================================================
   MatSafe Club — Module d'authentification (sans dépendance, autonome)
   ---------------------------------------------------------------------
   Remplace le "secret partagé" baké dans l'app par une vraie
   authentification : session anonyme Supabase + enrôlement du poste
   (code d'activation + choix du membre) + écriture de validation signée.

   NE CONTIENT AUCUN SECRET SERVEUR :
     - clé "publishable" (publique, protégée par RLS + verify_jwt)  ✅ OK à publier
     - zone_tokens (ceux des QR, semi-publics)                       ✅ OK à publier
     - PAS de pepper, PAS de service_role, PAS de secret d'écriture.

   Contrats serveur vérifiés le 2026-11-07 (lecture directe des Edge
   Functions q-context / activation-redeem / validation-record).

   ⚠️ Testé en MOCK (voir matsafe-club-auth.test.mjs). Une seule
   vérification "live" reste à faire sur un vrai appareil une fois le
   tableau de bord configuré (anonymous sign-ins + ACTIVATION_PEPPER).
   ===================================================================== */
(function (global) {
  "use strict";

  // ---- Configuration (valeurs réelles du projet pilote) --------------
  // Club actif (multi-salles) : valeurs PUBLIQUES fournies par config.js.
  // Cube ou aucun choix → valeurs du Cube (comportement STRICTEMENT inchangé).
  // Slug inconnu → null → l'enrôlement échoue proprement (jamais relié au Cube).
  var _MC = (typeof window !== "undefined" && window.MATSAFE_CONFIG) || {};
  var _slug = _MC.MATSAFE_SLUG || "cube-fight-club";
  var _isCube = (_slug === "cube-fight-club");
  var CONFIG = {
    url: "https://enhyrejspgjywnqgmoth.supabase.co",
    // Clé publique côté client (publishable). Sûre à embarquer.
    publishableKey: "sb_publishable_XpZfOO9EvD9REVqvYoSp4Q_bLY7-MLc",
    clubId: _MC.MATSAFE_CLUB_ID || (_isCube ? "ffb26482-63c5-4ca2-b543-56907bcedaa4" : null),
    // Jetons de zone (QR) — un par zone physique du club.
    zones: {
      "mat 1":                { token: "f96271edff10494cbf325095d50ced74", type: "tatami" },
      "MAT 2":                { token: "1d2895a7cbc84b419244e01e1801f735", type: "tatami" },
      "Accueil et circulation": { token: "dda448d4665947019e15f2502bdb127f", type: "reception" },
      "Douches":              { token: "992b3f440e8c49be9f390a3d36395298", type: "shower" },
      "Matériel partagé":     { token: "2089cfb857f24191a7c7f78ca94b7e64", type: "shared_equipment" },
      "Sanitaires":           { token: "88f54d0242d641df9ec242e85738f6f5", type: "restroom" },
      "Vestiaires":           { token: "2889dc8fad0e49aa8ae08309d4eebaab", type: "changing_room" }
    },
    // Zone utilisée par défaut pour l'enrôlement / lecture de contexte
    // (n'importe quelle zone du club convient ; q-context renvoie la
    //  liste des membres du club quelle que soit la zone).
    // Multi-salles : jeton de la salle active (config.js) ; défaut = Cube.
    enrollZoneToken: _MC.MATSAFE_ENROLL_ZONE || (_isCube ? "f96271edff10494cbf325095d50ced74" : null),
    storageKey: "matsafe_club_auth_session_v1",
    // Marge (ms) avant expiration pour rafraîchir le jeton de façon anticipée.
    refreshSkewMs: 60000,
    // Réglages réseau
    fetchTimeoutMs: 12000
  };

  // Permet de surcharger la config (tests, autre club) :
  //   MatSafeAuth.configure({ fetch: myFetch, storage: myStore, ... })
  var _fetch = (typeof fetch === "function") ? fetch.bind(global) : null;
  var _storage = safeStorage();

  // ---- État en mémoire -----------------------------------------------
  var session = null;          // { access_token, refresh_token, expires_at(ms) }
  var lastContext = null;      // dernier résultat q-context
  var signupInFlight = null;   // dédoublonnage des signups concurrents

  // =====================================================================
  //  Utilitaires
  // =====================================================================
  function safeStorage() {
    try {
      var k = "__ms_test__";
      global.localStorage.setItem(k, "1");
      global.localStorage.removeItem(k);
      return global.localStorage;
    } catch (e) {
      // Mode privé / stockage bloqué → mémoire volatile de secours.
      var mem = {};
      return {
        getItem: function (k) { return k in mem ? mem[k] : null; },
        setItem: function (k, v) { mem[k] = String(v); },
        removeItem: function (k) { delete mem[k]; }
      };
    }
  }

  function loadSession() {
    try {
      var raw = _storage.getItem(CONFIG.storageKey);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (s && s.access_token && s.refresh_token && s.expires_at) return s;
    } catch (e) {}
    return null;
  }

  function saveSession(s) {
    session = s;
    try { _storage.setItem(CONFIG.storageKey, JSON.stringify(s)); } catch (e) {}
  }

  function clearSession() {
    session = null;
    try { _storage.removeItem(CONFIG.storageKey); } catch (e) {}
  }

  // ---- État d'enrôlement du poste (persistant, source de vérité côté client) ----
  var ENROLL_KEY = CONFIG.storageKey + "_enroll";
  function loadEnroll() {
    try { var r = _storage.getItem(ENROLL_KEY); if (r) { var o = JSON.parse(r); if (o && o.member) return o; } } catch (e) {}
    return null;
  }
  function saveEnroll(member) { try { if (member) _storage.setItem(ENROLL_KEY, JSON.stringify({ member: member })); } catch (e) {} }
  function clearEnroll() { try { _storage.removeItem(ENROLL_KEY); } catch (e) {} }
  function isEnrolled() { return !!loadEnroll(); }
  function enrolledMember() { var e = loadEnroll(); return e ? e.member : null; }

  function normalizeSession(raw) {
    // GoTrue renvoie expires_in (s) et/ou expires_at (s epoch).
    var now = Date.now();
    var expMs;
    if (raw.expires_at) expMs = Number(raw.expires_at) * 1000;
    else if (raw.expires_in) expMs = now + Number(raw.expires_in) * 1000;
    else expMs = now + 3600 * 1000;
    return {
      access_token: raw.access_token,
      refresh_token: raw.refresh_token,
      expires_at: expMs
    };
  }

  function withTimeout(promise, ms, label) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () {
        reject(new Error("timeout:" + (label || "request")));
      }, ms);
      promise.then(function (v) { clearTimeout(t); resolve(v); },
                   function (e) { clearTimeout(t); reject(e); });
    });
  }

  function authHeaders(bearer) {
    return {
      "Content-Type": "application/json",
      "apikey": CONFIG.publishableKey,
      "Authorization": "Bearer " + (bearer || CONFIG.publishableKey)
    };
  }

  // =====================================================================
  //  Authentification Supabase (GoTrue) — session anonyme + refresh
  // =====================================================================
  function goTrue(path, body, bearer) {
    if (!_fetch) return Promise.reject(new Error("no_fetch"));
    return withTimeout(
      _fetch(CONFIG.url + "/auth/v1" + path, {
        method: "POST",
        headers: authHeaders(bearer),
        body: JSON.stringify(body || {})
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) {
            var err = new Error((j && (j.error_code || j.error || j.msg)) || ("http_" + r.status));
            err.status = r.status; err.payload = j;
            throw err;
          }
          return j;
        });
      }),
      CONFIG.fetchTimeoutMs, "auth"
    );
  }

  function signInAnonymously() {
    // Dédoublonne les appels concurrents.
    if (signupInFlight) return signupInFlight;
    signupInFlight = goTrue("/signup", { data: {}, gotrue_meta_security: {} })
      .then(function (raw) {
        signupInFlight = null;
        if (!raw.access_token) throw new Error("anon_signup_no_token");
        var s = normalizeSession(raw);
        saveSession(s);
        return s;
      })
      .catch(function (e) {
        signupInFlight = null;
        throw e;
      });
    return signupInFlight;
  }

  function refreshSession(s) {
    return goTrue("/token?grant_type=refresh_token", { refresh_token: s.refresh_token })
      .then(function (raw) {
        if (!raw.access_token) throw new Error("refresh_no_token");
        var ns = normalizeSession(raw);
        saveSession(ns);
        return ns;
      });
  }

  /**
   * Garantit une session valide et renvoie un access_token utilisable.
   * - restaure la session locale si présente,
   * - rafraîchit si (proche de) l'expiration,
   * - crée une session anonyme sinon.
   */
  function ensureSession() {
    if (!session) session = loadSession();
    var now = Date.now();

    if (session && session.expires_at - CONFIG.refreshSkewMs > now) {
      return Promise.resolve(session.access_token);
    }
    if (session && session.refresh_token) {
      return refreshSession(session)
        .then(function (s) { return s.access_token; })
        .catch(function () {
          // refresh échoué (session révoquée / expirée) → nouvelle session anonyme
          clearSession();
          return signInAnonymously().then(function (s) { return s.access_token; });
        });
    }
    return signInAnonymously().then(function (s) { return s.access_token; });
  }

  // =====================================================================
  //  Appels Edge Functions (signés par le JWT de la session)
  // =====================================================================
  function callFunction(slug, body) {
    return ensureSession().then(function (token) {
      if (!_fetch) return Promise.reject(new Error("no_fetch"));
      return withTimeout(
        _fetch(CONFIG.url + "/functions/v1/" + slug, {
          method: "POST",
          headers: authHeaders(token),
          body: JSON.stringify(body || {})
        }).then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (j) {
            return { ok: r.ok, status: r.status, body: j };
          });
        }),
        CONFIG.fetchTimeoutMs, slug
      ).then(function (res) {
        // 401 → le jeton a peut-être expiré entre-temps : on réessaie 1 fois.
        if (res.status === 401 && !body.__retried) {
          clearSession();
          body.__retried = true;
          return callFunction(slug, body);
        }
        if ("__retried" in body) delete body.__retried;
        return res;
      });
    });
  }

  // Appel RPC PostgREST signé par le JWT (pour les RPC authentifiées *_auth).
  function callRpc(fn, params) {
    return ensureSession().then(function (token) {
      if (!_fetch) return Promise.reject(new Error("no_fetch"));
      return withTimeout(
        _fetch(CONFIG.url + "/rest/v1/rpc/" + fn, {
          method: "POST",
          headers: authHeaders(token),
          body: JSON.stringify(params || {})
        }).then(function (r) {
          return r.json().catch(function () { return null; }).then(function (j) {
            return { ok: r.ok, status: r.status, body: j };
          });
        }),
        CONFIG.fetchTimeoutMs, fn
      );
    });
  }

  // =====================================================================
  //  API publique
  // =====================================================================

  /** Lit le contexte d'une zone (membres du club, état d'enrôlement). */
  function context(zoneToken) {
    zoneToken = zoneToken || CONFIG.enrollZoneToken;
    return callFunction("q-context", { zoneToken: zoneToken }).then(function (res) {
      if (!res.ok) return { ok: false, error: (res.body && res.body.error) || ("http_" + res.status) };
      lastContext = res.body;
      // Synchronise l'état d'enrôlement local sur la vérité serveur.
      if (res.body.activated && res.body.member) saveEnroll(res.body.member);
      else clearEnroll();
      return {
        ok: true,
        activated: !!res.body.activated,
        member: res.body.member || null,
        members: res.body.members || [],
        club: res.body.club || null,
        zone: res.body.zone || null
      };
    });
  }

  /** Enrôle CE poste : code d'activation + membre choisi. */
  function redeem(code, memberId, zoneToken) {
    zoneToken = zoneToken || CONFIG.enrollZoneToken;
    if (!code) return Promise.resolve({ ok: false, error: "missing_fields" });
    return callFunction("activation-redeem", {
      zoneToken: zoneToken, code: String(code).trim(), memberId: memberId
    }).then(function (res) {
      if (res.ok && res.body && res.body.ok) {
        saveEnroll(res.body.member || null);
        return { ok: true, member: res.body.member || null, binding: res.body.binding || null };
      }
      var b = res.body || {};
      return {
        ok: false,
        error: b.error || ("http_" + res.status),
        remainingAttempts: (typeof b.remainingAttempts === "number") ? b.remainingAttempts : null
      };
    });
  }

  /**
   * Enregistre une validation de nettoyage signée.
   * payload accepte les libellés "qui a nettoyé" tels qu'affichés à l'écran :
   *   { zone, courseRef, courseLabel, courseTime,
   *     coachMemberId, cleanedByMemberId, cleanedByLabel, cleanedAt }
   * 'zone' peut être le nom d'une zone connue ("MAT 2") ou un zoneToken brut.
   */
  function recordValidation(payload) {
    payload = payload || {};
    var zoneToken = resolveZoneToken(payload.zone) || CONFIG.enrollZoneToken;
    var body = {
      zoneToken: zoneToken,
      courseRef: payload.courseRef || null,
      courseLabel: payload.courseLabel || null,
      courseTime: payload.courseTime || null,
      coachMemberId: payload.coachMemberId || null,
      cleanedByMemberId: payload.cleanedByMemberId || null,
      cleanedByLabel: payload.cleanedByLabel || null,
      cleanedAt: payload.cleanedAt || null
    };
    return callFunction("validation-record", body).then(function (res) {
      if (res.ok && res.body && res.body.ok) {
        return {
          ok: true,
          duplicate: !!res.body.duplicate,
          validation: res.body.validation || null,
          validatedBy: res.body.validatedBy || null
        };
      }
      var b = res.body || {};
      return { ok: false, error: b.error || ("http_" + res.status) };
    });
  }

  function resolveZoneToken(nameOrToken) {
    if (!nameOrToken) return null;
    // déjà un token (32 hex) ?
    if (/^[0-9a-f]{32}$/i.test(nameOrToken)) return nameOrToken;
    // recherche par nom exact puis insensible à la casse / espaces
    if (CONFIG.zones[nameOrToken]) return CONFIG.zones[nameOrToken].token;
    var norm = String(nameOrToken).trim().toLowerCase();
    for (var k in CONFIG.zones) {
      if (k.trim().toLowerCase() === norm) return CONFIG.zones[k].token;
    }
    return null;
  }

  /** Réinitialise l'enrôlement local de CE poste (ne révoque pas côté serveur). */
  function reset() { clearSession(); clearEnroll(); lastContext = null; }

  function configure(opts) {
    opts = opts || {};
    if (opts.fetch) _fetch = opts.fetch;
    if (opts.storage) _storage = opts.storage;
    if (opts.config) {
      for (var k in opts.config) { if (opts.config.hasOwnProperty(k)) CONFIG[k] = opts.config[k]; }
    }
    // réinitialise l'état en mémoire pour repartir de la config fournie
    session = null; lastContext = null; signupInFlight = null;
    return API;
  }

  var API = {
    configure: configure,
    ensureSession: ensureSession,
    context: context,
    redeem: redeem,
    recordValidation: recordValidation,
    callRpc: callRpc,
    callFunction: callFunction,
    isEnrolled: isEnrolled,
    enrolledMember: enrolledMember,
    resolveZoneToken: resolveZoneToken,
    reset: reset,
    // introspection (lecture seule)
    get config() { return CONFIG; },
    get lastContext() { return lastContext; },
    _debug: { loadSession: loadSession, normalizeSession: normalizeSession }
  };

  global.MatSafeAuth = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;

})(typeof globalThis !== "undefined" ? globalThis : this);

