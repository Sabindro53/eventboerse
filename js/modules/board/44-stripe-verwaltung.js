/* ══════════════════════════════════════════════════════════════════
   STRIPE-VERWALTUNG IN DER APP (Inhaber, 07.12.2026)
   ------------------------------------------------------------------
   „Unsere Kunden sollen beim Stripe alle ihre Daten bei uns eintragen und
   managen können." Bis hierher öffnete „Stripe-Dashboard" einen neuen Tab
   bei Stripe. Jetzt liegen Kontostand, Auszahlungen, Zahlungen und
   Kontodaten als Stripes „Connect embedded components" in einem Fenster
   der App — gleiche Anmeldung, gleiche Gestaltung, kein Absprung.

   · connect.js wird ERST geladen, wenn ein Anbieter das Fenster öffnet.
     Wer nie verwaltet, lädt kein fremdes Skript.
   · Das client_secret kommt von POST /stripe/connect/session und gilt nur
     für das Konto des angemeldeten Nutzers (Server liest die Konto-ID aus
     seinem User-Meta, nie aus der Anfrage).
   · Erstattungen und Streitfälle sind in der Zahlungsliste ausgeschaltet —
     die laufen über unseren eigenen Weg mit Gebührenabgleich.
   · Fällt das Laden aus, bleibt der alte Weg: Login-Link ins Express-
     Dashboard. Eine Verwaltung, die nicht lädt, darf niemanden aussperren.
   ══════════════════════════════════════════════════════════════════ */
var EB_CONNECT_JS = 'https://connect-js.stripe.com/v1.0/connect.js';
var _ebStripeVw = { instanz: null, laden: null, offen: false, fokusVorher: null, reiter: {} };

/** connect.js einmal laden; danach dieselbe Zusage. */
function _ebConnectJsLaden() {
  if (window.StripeConnect && window.StripeConnect.init) return Promise.resolve(window.StripeConnect);
  if (_ebStripeVw.laden) return _ebStripeVw.laden;
  _ebStripeVw.laden = new Promise(function(ok, fehler) {
    var s = document.createElement('script');
    s.src = EB_CONNECT_JS;
    s.async = true;
    s.onload = function() {
      if (window.StripeConnect && window.StripeConnect.init) ok(window.StripeConnect);
      else fehler(new Error('connect.js ohne StripeConnect'));
    };
    s.onerror = function() { _ebStripeVw.laden = null; fehler(new Error('connect.js nicht ladbar')); };
    document.head.appendChild(s);
  });
  return _ebStripeVw.laden;
}

/** Holt ein frisches client_secret. Stripe ruft das bei Ablauf selbst erneut. */
function _ebStripeSitzung() {
  return fetch(_apiUrl('stripe/connect/session'), {
    method: 'POST',
    credentials: 'same-origin',
    headers: _apiHeaders()
  }).then(function(r) {
    return r.json().then(function(d) {
      if (!r.ok || !d || !d.client_secret) {
        var e = new Error((d && d.message) || 'Sitzung fehlgeschlagen');
        e.code = d && d.code;
        throw e;
      }
      return d;
    });
  });
}

function _ebStripeInstanz() {
  if (_ebStripeVw.instanz) return Promise.resolve(_ebStripeVw.instanz);
  // Erste Sitzung VOR dem Skript holen: so steht fest, dass ein Konto da ist,
  // bevor ein fremdes Skript in die Seite kommt.
  return _ebStripeSitzung().then(function(erste) {
    return _ebConnectJsLaden().then(function(SC) {
      var benutzt = false;
      var dunkel = document.body.classList.contains('dark-mode');
      _ebStripeVw.instanz = SC.init({
        publishableKey: erste.publishable_key,
        fetchClientSecret: function() {
          if (!benutzt) { benutzt = true; return Promise.resolve(erste.client_secret); }
          return _ebStripeSitzung().then(function(d) { return d.client_secret; });
        },
        locale: 'de-DE',
        appearance: {
          overlays: 'dialog',
          variables: {
            colorPrimary: '#E31C5F',
            colorBackground: dunkel ? '#1c1c1e' : '#ffffff',
            colorText: dunkel ? '#f5f5f7' : '#1d1d1f',
            borderRadius: '12px',
            fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif'
          }
        }
      });
      return _ebStripeVw.instanz;
    });
  });
}

var _EB_STRIPE_REITER = [
  { id: 'uebersicht', label: 'Übersicht', teile: ['notification-banner', 'balances', 'payouts'] },
  { id: 'zahlungen',  label: 'Zahlungen', teile: ['payments'] },
  { id: 'konto',      label: 'Konto',     teile: ['account-management'] }
];

function _ebStripeFenster() {
  var f = document.getElementById('ebStripeVerwaltung');
  if (f) return f;
  f = document.createElement('div');
  f.id = 'ebStripeVerwaltung';
  f.className = 'eb-stripe-vw';
  f.hidden = true;
  f.setAttribute('role', 'dialog');
  f.setAttribute('aria-modal', 'true');
  f.setAttribute('aria-labelledby', 'ebStripeVwTitel');
  var reiter = _EB_STRIPE_REITER.map(function(r, i) {
    return '<button type="button" role="tab" class="eb-stripe-vw-reiter" id="ebStripeTab-' + r.id + '"' +
      ' aria-controls="ebStripePanel-' + r.id + '" aria-selected="' + (i === 0) + '"' +
      ' onclick="_ebStripeReiter(\'' + r.id + '\')">' + r.label + '</button>';
  }).join('');
  var panels = _EB_STRIPE_REITER.map(function(r, i) {
    return '<div role="tabpanel" class="eb-stripe-vw-panel" id="ebStripePanel-' + r.id + '"' +
      ' aria-labelledby="ebStripeTab-' + r.id + '"' + (i === 0 ? '' : ' hidden') + '></div>';
  }).join('');
  f.innerHTML =
    '<div class="eb-stripe-vw-blatt">' +
      '<header class="eb-stripe-vw-kopf">' +
        '<h2 id="ebStripeVwTitel">Auszahlungen &amp; Zahlungen</h2>' +
        '<button type="button" class="eb-stripe-vw-zu" aria-label="Schließen" onclick="schliesseStripeVerwaltung()">' +
          '<span class="material-icons-round" aria-hidden="true">close</span></button>' +
      '</header>' +
      '<div class="eb-stripe-vw-reiterleiste" role="tablist" aria-label="Bereiche">' + reiter + '</div>' +
      '<div class="eb-stripe-vw-inhalt">' +
        '<p class="eb-stripe-vw-status" id="ebStripeVwStatus" aria-live="polite">Wird geladen …</p>' +
        panels +
      '</div>' +
      '<footer class="eb-stripe-vw-fuss">Abgewickelt von Stripe, einem lizenzierten Zahlungsdienstleister. ' +
        '<button type="button" class="eb-stripe-vw-link" onclick="openStripeConnectDashboard()">Im Stripe-Dashboard öffnen</button></footer>' +
    '</div>';
  f.addEventListener('click', function(e) { if (e.target === f) schliesseStripeVerwaltung(); });
  f.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') { e.preventDefault(); schliesseStripeVerwaltung(); }
  });
  document.body.appendChild(f);
  return f;
}

/** Reiter wechseln; Komponenten eines Reiters entstehen beim ersten Öffnen. */
function _ebStripeReiter(id) {
  _EB_STRIPE_REITER.forEach(function(r) {
    var an = r.id === id;
    var tab = document.getElementById('ebStripeTab-' + r.id);
    var panel = document.getElementById('ebStripePanel-' + r.id);
    if (tab) tab.setAttribute('aria-selected', String(an));
    if (panel) panel.hidden = !an;
  });
  if (_ebStripeVw.reiter[id] || !_ebStripeVw.instanz) return;
  var def = _EB_STRIPE_REITER.filter(function(r) { return r.id === id; })[0];
  var panel = document.getElementById('ebStripePanel-' + id);
  if (!def || !panel) return;
  def.teile.forEach(function(teil) { panel.appendChild(_ebStripeVw.instanz.create(teil)); });
  _ebStripeVw.reiter[id] = true;
}

function openStripeVerwaltung() {
  var f = _ebStripeFenster();
  var status = document.getElementById('ebStripeVwStatus');
  _ebStripeVw.fokusVorher = document.activeElement;
  f.hidden = false;
  _ebStripeVw.offen = true;
  document.documentElement.classList.add('eb-stripe-vw-offen');
  var zu = f.querySelector('.eb-stripe-vw-zu');
  if (zu) zu.focus();
  if (status) { status.hidden = false; status.textContent = 'Wird geladen …'; }

  _ebStripeInstanz().then(function() {
    if (status) status.hidden = true;
    _ebStripeReiter('uebersicht');
  }).catch(function(e) {
    if (!status) return;
    status.hidden = false;
    status.textContent = (e && e.code === 'kein_konto')
      ? 'Verbinde zuerst dein Auszahlungskonto — danach verwaltest du hier Kontostand, Auszahlungen und Zahlungen.'
      : 'Die Verwaltung lädt gerade nicht. Über „Im Stripe-Dashboard öffnen" kommst du trotzdem an alles heran.';
  });
}

function schliesseStripeVerwaltung() {
  var f = document.getElementById('ebStripeVerwaltung');
  if (!f || f.hidden) return;
  f.hidden = true;
  _ebStripeVw.offen = false;
  document.documentElement.classList.remove('eb-stripe-vw-offen');
  if (_ebStripeVw.fokusVorher && _ebStripeVw.fokusVorher.focus) _ebStripeVw.fokusVorher.focus();
}
