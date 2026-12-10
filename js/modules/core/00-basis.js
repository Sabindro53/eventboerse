
/* ============================================
   Eventbörse – Event Marketplace Application
   SPA Router, Chat, Negotiation, Listings, Auth

   ⚠️ app.js IST GENERIERT — NICHT VON HAND EDITIEREN!
   Quelle: js/modules/** (Reihenfolge: js/modules/modules.list).
   Nach Modul-Änderungen: ./build-app-js.sh ausführen und app.js
   mitcommitten. CI prüft Drift (./build-app-js.sh --check).
   ============================================ */

/* ============================================================================
 * THEME-BASIS — EINMAL beim Laden bestimmt, danach unveränderlich
 *
 * Drei Stellen bauten ihre Asset-Adresse selbst zusammen (Wissensbasis,
 * Demo-Feed, Aktivitäten-Bestand), jede mit derselben Kopie:
 *
 *     var tag = document.querySelector('script[src*="app.js"]');
 *     if (tag) base = String(tag.src).replace(/\/app\.js.*$/, '');
 *
 * DAS IST AUF UNTERROUTEN FALSCH, und zwar still. `tag.src` ist eine
 * *aufgelöste* Adresse: der Browser rechnet das Attribut bei JEDEM Zugriff
 * gegen `document.baseURI`. Und `history.pushState` ändert `baseURI`.
 * Derselbe Script-Tag liefert deshalb je nach Route etwas anderes:
 *
 *     auf „/"                → …/assets/eb-aktivitaeten.json
 *     auf „/aktuelles/jetzt" → …/aktuelles/assets/eb-aktivitaeten.json  → 404
 *
 * Der Kommentar an der ältesten Fundstelle behauptete das Gegenteil
 * („funktioniert auch auf Unterrouten wie /detail/10010") — die Absicht war
 * richtig, die Umsetzung nicht.
 *
 * LIVE FIEL ES NICHT AUF: WordPress setzt `eventboerseApi.themeUrl`
 * (functions.php), und die wird zuerst gefragt. Getroffen war der
 * RÜCKFALL — also die Dev-Shell, in der entwickelt und geprüft wird. Ein
 * Fehler, der sich genau dort versteckt, wo man ihn suchen würde.
 *
 * Deshalb: einmal beim Laden von app.js auflösen, bevor der Router die
 * erste Adresse verschieben kann. `app.js` läuft mit `defer` — das DOM
 * steht, `pushState` hat noch nicht stattgefunden.
 * ========================================================================= */

var EB_THEME_BASIS = (function () {
  if (typeof window !== 'undefined' && window.eventboerseApi && window.eventboerseApi.themeUrl) {
    return String(window.eventboerseApi.themeUrl).replace(/\/$/, '');
  }
  var tag = typeof document !== 'undefined'
    ? document.querySelector('script[src*="app.js"]') : null;
  return tag ? String(tag.src).replace(/\/app\.js.*$/, '') : '';
})();

/** Adresse einer mitgelieferten Datei — routenfest. */
function ebAssetUrl(datei) {
  return (EB_THEME_BASIS ? EB_THEME_BASIS + '/' : '') + String(datei).replace(/^\//, '');
}

/* ============================================================================
 * GEBÜHRENMODELL — der Satz kommt vom Server, nicht aus dem Code
 *
 * `eb_stripe_platform_fee_rate()` und ihre zwei Nachbarn in `functions.php`
 * lesen Konstanten aus `wp-config.php`. Der Satz ist damit ein
 * Betriebsparameter, kein Naturgesetz — und genau dieser Satz geht als
 * `application_fee_amount` an Stripe.
 *
 * Bis zum 14.09.2026 trug das Frontend ihn als DREI feste Zahlen nach und
 * schrieb „3 %" an ACHT Stellen aus. Darunter: der Abrechnungsbeleg, den
 * `downloadBusinessInvoice()` erzeugt, zwei Nachrichten an den
 * Dienstleister und der Satz in der Buchungserklärung. Hätte der Inhaber
 * die Konstante gesetzt — wozu sie da ist —, wären alle acht falsch
 * geworden, ohne dass jemand eine Zeile anfasst.
 *
 * Der Kommentar über der alten Definition nannte sich selbst einen
 * „Spiegel von eb_stripe_calculate_fee_quote" und beschrieb damit die
 * Drift, gegen die er nichts unternahm.
 *
 * Der Wert wird GEPRÜFT, nicht geglaubt: eine kaputte oder verfälschte
 * Antwort darf keine Provision von 500 % erfinden. Die Grenzen sind
 * dieselben, die PHP setzt.
 * ========================================================================= */

function ebGebuehrenWert(feld, standard, hoechstens) {
  var g = (typeof window !== 'undefined' && window.eventboerseApi
    && window.eventboerseApi.gebuehren) || null;
  var wert = g ? Number(g[feld]) : NaN;
  if (!isFinite(wert) || wert < 0 || wert > hoechstens) return standard;
  return wert;
}

var EB_PLATFORM_FEE_RATE = ebGebuehrenWert('plattformSatz', 0.03, 0.30);
var EB_STRIPE_FEE_RATE = ebGebuehrenWert('stripeSatz', 0.015, 0.10);
// PHP rechnet in Cent, das Frontend in Euro.
var EB_STRIPE_FEE_FIXED = ebGebuehrenWert('stripeFixCent', 25, 500) / 100;

/**
 * Der Satz als Text — „3 %", „4,5 %".
 *
 * Wer ihn ausschreibt, statt ihn zu rechnen, baut die neunte Fundstelle.
 */
function ebProvisionText() {
  var prozent = Math.round(EB_PLATFORM_FEE_RATE * 1000) / 10;
  return String(prozent).replace('.', ',') + ' %';
}

/**
 * Füllt jede feste Textstelle in der Shell mit dem geltenden Satz.
 *
 * Markup kann nicht rechnen. Der Vorgabewert steht deshalb im HTML — wer
 * die Seite ohne JavaScript liest, sieht den Regelfall — und hier wird er
 * einmal beim Start gegen die Wahrheit getauscht.
 */
function ebProvisionTexteFuellen() {
  if (typeof document === 'undefined') return 0;
  var stellen = document.querySelectorAll('[data-eb-provision]');
  for (var i = 0; i < stellen.length; i++) stellen[i].textContent = ebProvisionText();
  return stellen.length;
}

/* ============================================================================
 * PREISANGABE — § 3 PAngV verlangt den GESAMTPREIS
 *
 * Befund vom 22.09.2026: die AGB für gewerbliche Eventplaner versprachen in
 * § 5 „Preise werden vom Dienstleister angegeben (Brutto, USt ausgewiesen)" —
 * und das Inseratsformular kannte weder Brutto noch Netto noch einen
 * Steuersatz. „inkl./zzgl. USt" kam im ganzen Frontend NICHT vor. Ein
 * Rechtstext, der eine Eingabe beschreibt, die es nicht gibt.
 *
 * Gegenüber Verbrauchern ist der Gesamtpreis anzugeben, also der Betrag
 * einschließlich Umsatzsteuer und aller sonstigen Bestandteile.
 *
 * „INKL. MWST." IST NICHT IMMER WAHR. Ein Dienstleister, der als
 * Kleinunternehmer nach § 19 UStG abrechnet, weist keine Umsatzsteuer aus —
 * in seinem Preis steckt keine. Ihm „inkl. MwSt." unterzuschieben wäre eine
 * Falschaussage auf seinem eigenen Angebot, und zwar eine, die ihm gehört
 * und nicht uns.
 *
 * Deshalb ist „Gesamtpreis" die Grundaussage — sie stimmt in beiden Fällen —
 * und der Zusatz kommt nur dazu, wenn der Anbieter wirklich ausweist. Der
 * Status liegt bereits vor: das Business-Cockpit führt ihn als
 * `smallBusiness`.
 * ==========================================================================*/

/**
 * Der Hinweis, der neben einem Preis stehen muss.
 *
 * @param {object} anbieter Inserat oder Anbieterprofil.
 * @returns {string}
 */
function ebPreisHinweis(anbieter) {
  var a = anbieter || {};
  // `smallBusiness === false` heißt AUSDRÜCKLICH „weist USt aus". Alles
  // andere — true, undefined, fehlendes Profil — bleibt bei der Aussage,
  // die immer stimmt. Im Zweifel nichts behaupten, was der Anbieter nicht
  // gesagt hat.
  if (a.smallBusiness === false) return 'Gesamtpreis inkl. USt.';
  return 'Gesamtpreis';
}

/**
 * Setzt den Hinweis an der Buchungskarte.
 *
 * Wie bei der Provision: der Vorgabewert steht im Markup, damit die Seite
 * ohne JavaScript nichts Falsches sagt, und hier wird er gegen die Fassung
 * getauscht, die zu diesem Anbieter passt.
 */
function ebPreisHinweisSetzen(anbieter) {
  if (typeof document === 'undefined') return '';
  var el = document.getElementById('detailPreisHinweis');
  var text = ebPreisHinweis(anbieter);
  if (el) el.textContent = text;
  return text;
}

/* ============================================================================
 * BEWEGUNGSREDUKTION — eine Stelle, live gefragt
 *
 * Vier Module fragten `prefers-reduced-motion` je mit einer eigenen Kopie der
 * Medienabfrage ab — und der Hero-Marquee als einziges bewegtes Element gar
 * nicht. Am 10.09.2026 im echten Chromium gemessen, drei Runden verschachtelt,
 * Landeseite im Leerlauf:
 *
 *   normal            542 / 590 / 501 ms Hauptthread je drei Sekunden
 *   reduce           1132 / 1085 / 1169 ms   ← das DOPPELTE
 *
 * Wer Bewegungsreduktion einschaltet, zahlte also mehr und sah nichts davon.
 * Der Posten dahinter war `Layerize: 914 ms`, und der Treiber war der Marquee:
 * derselbe Zustand ohne seine rAF-Schleife ergab 158 / 400 ms.
 *
 * Der Mechanismus: laufende Deko-Animationen befördern ihre Elemente auf
 * eigene Compositor-Ebenen. Im Ruhe-Modus sind die Animationen aus, die
 * Beförderung fällt weg — und jeder Marquee-Frame erzwingt danach einen
 * Ebenenbaum, der ungleich mehr Inhalt umfasst. Die Maßnahme gegen Bewegung
 * machte die verbliebene Bewegung teuer.
 *
 * LIVE GEFRAGT, NICHT EINMAL GEMERKT. Die Einstellung ist im Betriebssystem
 * umschaltbar, während die Seite offen ist. Ein beim Start eingefrorener Wert
 * hieße: wer sie einschaltet, muss neu laden — und genau das kann jemand mit
 * Bewegungsempfindlichkeit im Zweifel nicht abwarten.
 * ========================================================================= */

var _ebBewegungMql = null;

function _ebBewegungQuelle() {
  if (_ebBewegungMql !== null) return _ebBewegungMql;
  try {
    _ebBewegungMql = (typeof window !== 'undefined' && window.matchMedia)
      ? window.matchMedia('(prefers-reduced-motion: reduce)') : false;
  } catch (e) { _ebBewegungMql = false; }
  return _ebBewegungMql;
}

/* ── Gesuch oder Angebot ────────────────────────────────────────────────
 * Die EINE Erkennung für alle Stellen (Karten, Laufband, Meine Inserate,
 * Board-Auswahl, Assistent). Vorher hatten zwei Stellen je eine eigene
 * Fassung und alle Karten gar keine — Gesuche erschienen mit Stern und
 * Anbieterpreis in der Suche (F01–F03, 15.10.2026).
 *
 * `listingType: 'offer'` ist KEINE Aussage: es ist der Vorgabewert der
 * Spalte. Die Nachmarkierung alter Gesuche in Migration 2.3 lief nie, weil
 * dbDelta die Spalte vorher selbst anlegt und `if ( ! $tcol )` danach nie
 * wahr ist. Deshalb gilt die Titelregel der Migration hier als Rückfall.
 * Daten werden dafür nicht umgeschrieben (Entscheidung Q3 des Inhabers). */
function ebIstGesuch(l) {
  if (!l) return false;
  var t = String(l.listingType || l.kind || l.type || '').toLowerCase();
  if (t === 'search' || t === 'gesuch' || t === 'such' || t.indexOf('suche') === 0) return true;
  var titel = String(l.title || '').toLowerCase();
  var kat = String(l.categoryLabel || l.category || '').toLowerCase();
  return /\bgesucht\b/.test(titel) || /\bgesucht\b/.test(kat) || /^\s*suche\s/.test(titel);
}

/* ── Bewertungen anzeigen ─────────────────────────────────────────────
 * Ohne Bewertung stand überall „★ 0" bzw. „0 (0 Bewertungen)". Für neue
 * Anbieter liest sich das wie eine schlechte Note, und die Seite wirkt
 * tot. Ohne echte Bewertung zeigt die Kurzanzeige darum gar nichts (das
 * Bild trägt schon die Plakette „Neu"), die Detailseite schreibt es aus.
 * Eine Stelle für alle Anzeigen, damit keine wieder „0" zeigt. */
function ebHatBewertung(l) {
  // Ein Beispiel hat nie eine Bewertung — auch wenn ein Server-Datensatz
  // eine Zahl mitbringt (10.12.2026).
  if (ebIstBeispiel(l)) return false;
  var r = parseFloat(l && l.rating);
  return r > 0 && r <= 5;
}
/** Bewertung auf eine Stelle, deutsch: 4.85 → „4,9". */
function ebBewertungZahl(l) {
  return (Math.round(parseFloat(l.rating) * 10) / 10).toLocaleString('de-DE');
}
/** Kurzanzeige als HTML (Stern + Zahl) oder '' ohne Bewertung. */
function ebBewertungKurzHtml(l, klasse) {
  if (!ebHatBewertung(l)) return '';
  return '<span class="' + (klasse || 'listing-card-rating') + '"><span class="material-icons-round" aria-hidden="true">star</span> ' +
    ebBewertungZahl(l) + '</span>';
}
/** Kurzanzeige als Text („★ 4,9") oder '' ohne Bewertung. */
function ebBewertungKurzText(l) {
  return ebHatBewertung(l) ? '★ ' + ebBewertungZahl(l) : '';
}
/** Anzahl ausgeschrieben: „1 Bewertung", „12 Bewertungen", „Noch keine Bewertungen". */
function ebBewertungenAnzahl(n) {
  n = parseInt(n, 10) || 0;
  return n === 0 ? 'Noch keine Bewertungen' : n === 1 ? '1 Bewertung' : n + ' Bewertungen';
}
/** Kopf der Detailseite: Stern und Zahl nur mit Bewertung. */
function ebDetailBewertungZeigen(rating, anzahl) {
  var zahl = document.getElementById('detailRating');
  var text = document.getElementById('detailReviewCount');
  if (!zahl || !text) return;
  var stern = zahl.previousElementSibling;
  var hat = ebHatBewertung({ rating: rating }) && (parseInt(anzahl, 10) || 0) > 0;
  zahl.hidden = !hat;
  if (stern) stern.hidden = !hat;
  zahl.textContent = hat ? ebBewertungZahl({ rating: rating }) : '';
  text.textContent = hat ? '(' + ebBewertungenAnzahl(anzahl) + ')' : ebBewertungenAnzahl(0);
}

/** Preiszeile eines Gesuchs: ein Budget, kein „ab … € / Event".
 *  Ein schon als Budget gespeicherter Text bleibt; alte Zeilen tragen den
 *  Anbieter-Text der Maske von damals und bekommen ihn aus dem Betrag. */
function ebGesuchBudgetText(l) {
  var label = String((l && l.priceLabel) || '');
  if (/^\s*budget/i.test(label)) return label;
  var betrag = parseInt(l && l.price, 10) || 0;
  return betrag > 0 ? 'Budget: ' + betrag.toLocaleString('de-DE') + ' €' : 'Budget nach Absprache';
}

/** true, wenn der Nutzer weniger Bewegung wünscht. */
function ebBewegungReduziert() {
  var q = _ebBewegungQuelle();
  return !!(q && q.matches);
}

var _ebBewegungHorcher = [];

/**
 * Auf Änderungen der Einstellung horchen. `fn(reduziert)` läuft bei jedem
 * Umschalten — ein Fehler in einem Horcher darf die übrigen nie mitreißen.
 */
function ebBewegungBeobachten(fn) {
  if (typeof fn !== 'function') return;
  var q = _ebBewegungQuelle();
  if (!q) return;
  _ebBewegungHorcher.push(fn);
  if (_ebBewegungHorcher.length > 1) return;   // ein Abonnement genügt für alle
  var melden = function () {
    var jetzt = ebBewegungReduziert();
    for (var i = 0; i < _ebBewegungHorcher.length; i++) {
      try { _ebBewegungHorcher[i](jetzt); } catch (e) { /* Kür, nie Pflicht */ }
    }
  };
  if (typeof q.addEventListener === 'function') q.addEventListener('change', melden);
  else if (typeof q.addListener === 'function') q.addListener(melden);   // Safari < 14
}

/**
 * Horcher wieder abmelden.
 *
 * PFLICHT FÜR JEDEN, DER SEIN ZIEL VERWIRFT. Der Hero-Marquee baut sich bei
 * jedem Rendern der Startseite neu auf und räumt seine Zuhörer dabei ab.
 * Ohne diese Zeile bliebe je Aufbau ein Horcher auf einem toten Element
 * zurück — eine Liste, die nur wächst, und jeder Eintrag darin schreibt beim
 * nächsten Umschalten in ein Element, das längst niemand mehr sieht.
 */
function ebBewegungVergessen(fn) {
  var i = _ebBewegungHorcher.indexOf(fn);
  if (i >= 0) _ebBewegungHorcher.splice(i, 1);
}

/* ============================================================================
 * AVATAR-GENERATOR (Self-Hosted, deterministisch, kein externer Roundtrip)
 *
 * Erzeugt deterministisch eine Initial-Avatar-SVG-Data-URI aus einem Seed.
 * Ersatz für DiceBear-API: keine DNS-Queries, kein Drittanbieter-Tracking,
 * kein Drittlandtransfer (DSGVO-Plus), instant render, voll cachebar.
 *
 * Kompatibilitätsschicht: ebAvatar(seed, name?) ist drop-in-Ersatz für
 *   'https://api.dicebear.com/7.x/avataaars/svg?seed=' + seed.
 * ============================================================================ */
(function(){
  // 12 zugängliche Tailwind-ähnliche Pastell-Töne (gegen Reizüberflutung).
  var PALETTE = [
    '#FF385C', '#7C3AED', '#0EA5E9', '#10B981', '#F59E0B', '#EF4444',
    '#06B6D4', '#8B5CF6', '#EC4899', '#84CC16', '#F97316', '#3B82F6'
  ];
  function _hash(s){ var h=0; s = String(s||'guest'); for(var i=0;i<s.length;i++){ h = ((h<<5)-h) + s.charCodeAt(i); h |= 0; } return Math.abs(h); }
  function _initials(name){
    if(!name) return '?';
    var parts = String(name).trim().split(/[\s\-_\.]+/).filter(Boolean);
    if(parts.length === 1) return parts[0][0].toUpperCase();
    return (parts[0][0] + parts[parts.length-1][0]).toUpperCase();
  }
  var _cache = Object.create(null);
  /**
   * @param {string} seed eindeutiger Seed (User-ID, Slug, etc.)
   * @param {string} [name] Anzeigename für Initialen; fällt zurück auf Seed
   * @returns {string} data:image/svg+xml;utf8,…
   */
  window.ebAvatar = function(seed, name){
    var key = (seed||'') + '|' + (name||'');
    if(_cache[key]) return _cache[key];
    var h = _hash(seed);
    var bg = PALETTE[h % PALETTE.length];
    var bg2 = PALETTE[(h >> 4) % PALETTE.length];
    var initials = _initials(name || seed);
    var svg = ''
      + '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
      + '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">'
      + '<stop offset="0%" stop-color="' + bg + '"/>'
      + '<stop offset="100%" stop-color="' + bg2 + '"/>'
      + '</linearGradient></defs>'
      + '<rect width="100" height="100" rx="50" fill="url(#g)"/>'
      + '<text x="50" y="50" text-anchor="middle" dominant-baseline="central" font-family="-apple-system,Segoe UI,Roboto,sans-serif" '
      + 'font-size="40" font-weight="700" fill="#fff">' + initials + '</text>'
      + '</svg>';
    var url = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
    _cache[key] = url;
    return url;
  };

  // Drop-in-Replacement: Wenn alter DiceBear-Code irgendwo seine URL mitbringt,
  // fängt das hier den Request ab und rendert lokal. Spart DNS + Roundtrip.
  if (typeof Image !== 'undefined') {
    document.addEventListener('error', function(e){
      var t = e.target;
      if (!t || t.tagName !== 'IMG' || !t.src) return;
      if (t.src.indexOf('api.dicebear.com') === -1) return;
      // Fallback auf lokalen Avatar
      var m = t.src.match(/seed=([^&]+)/);
      var seed = m ? decodeURIComponent(m[1]) : (t.alt || 'user');
      t.src = window.ebAvatar(seed, t.alt || seed);
    }, true);
  }
})();

// Avatar-Normalisierung: PHP-generierte data:SVG-Avatare (y="58", kein dominant-baseline)
// durch JS-generierte ersetzen. Echte Foto-URLs (https://...) werden unverändert durchgereicht.
function _resolveAvatar(img, name) {
  if (!img || img.startsWith('data:')) return window.ebAvatar(name || 'user', name || '');
  return img;
}

// ========== DEMO / BOT-ACCOUNT FILTER ==========
// Bot-Inserate (90001–90009) sind hardcoded und sollen vor Release ausblendbar sein.
// Flag wird vom Backend per <script>window.EB_HIDE_DEMO=…</script> in den <head> gesetzt.
// Admin-Toggle: POST /admin/hide-demo. Falls das Flag (noch) nicht im Window steht, default: false.
window.EB_DEMO_PROVIDER_IDS = window.EB_DEMO_PROVIDER_IDS || [90001,90002,90003,90004,90005,90006,90007,90008,90009,90010,90011,90012,90013,90014,90015];
// Default: Demo-Inserate ausblenden. Backend kann window.EB_HIDE_DEMO=false setzen, um sie wieder anzuzeigen.
window.EB_HIDE_DEMO = (typeof window.EB_HIDE_DEMO !== 'undefined') ? !!window.EB_HIDE_DEMO : true;
// Einzige Quelle der Wahrheit für die Sichtbarkeit ALLER Demo-Daten
// (Listings, Chats, Events). Folgt dem Admin-Switch — die Startseiten-Zahlen
// nicht: sie zählen immer nur echte Inserate (updateHeroStats).
function demoVisible() { return !window.EB_HIDE_DEMO; }
// Berechnet die Startseiten-Zahlen aus den ECHTEN Inseraten — Demo-Inserate
// zählen nie mit, auch wenn der Admin-Switch sie einblendet. Eine Zahl über
// Demo-Daten wäre eine Werbeaussage ohne Deckung (UWG). Gibt es noch kein
// echtes Inserat, bleibt die Zeile verborgen statt „0 Dienstleister" zu sagen.
function updateHeroStats() {
  var row = document.querySelector('.ai-hero-stats');
  if (!row) return;
  var echte = (Array.isArray(LISTINGS) ? LISTINGS : []).filter(function(l) { return l && !isDemoListing(l); });
  var providerIds = {};
  var ratedSum = 0, ratedCount = 0;
  echte.forEach(function(l) {
    var pid = l.providerId != null ? l.providerId : (l.provider && l.provider.id);
    if (pid != null) providerIds[pid] = true;
    var r = parseFloat(l.rating);
    if (r > 0) { ratedSum += r; ratedCount++; }
  });
  var providerCount = Object.keys(providerIds).length || echte.length;
  if (providerCount === 0) { row.hidden = true; return; }

  document.getElementById('statProviders').textContent = String(providerCount);
  document.getElementById('statCategories').textContent = String(AI_CATEGORIES.length);
  var elRatingItem = document.getElementById('statRatingItem');
  if (ratedCount > 0) {
    var avg = Math.round((ratedSum / ratedCount) * 10) / 10;
    elRatingItem.innerHTML = '<strong>' + avg.toFixed(1).replace('.', ',') + '★</strong> Ø Bewertung';
  } else {
    elRatingItem.innerHTML = '<strong>Neu</strong> gestartet';
  }
  row.hidden = false;
}
function isDemoListing(l) {
  if (!l) return false;
  // Server liefert isDemo=true für alle als Test/Bot markierten User
  // (hardcoded 90001–90009 ODER user_meta eb_is_demo='1').
  // Diese Prüfung greift VOR dem _fromDb-Check, damit auch nachträglich
  // angelegte DB-Inserate von Demo-Usern korrekt ausgeblendet werden.
  if (l.isDemo === true) return true;
  if (l._fromDb) return false; // echte DB-Inserate (nicht-Demo) sind nie Demo
  var pid = l.providerId != null ? l.providerId : (l.provider && l.provider.id);
  return pid != null && window.EB_DEMO_PROVIDER_IDS.indexOf(+pid) !== -1;
}
/** Beispiel-Inserat: Demo-Daten, sichtbar gekennzeichnet, nicht buchbar. */
function ebIstBeispiel(l) {
  return typeof isDemoListing === 'function' && typeof window.EB_DEMO_PROVIDER_IDS !== 'undefined' && isDemoListing(l);
}
/** Label für Karten. */
function ebBeispielLabelHtml(l) {
  return ebIstBeispiel(l) ? '<span class="listing-beispiel" title="Beispiel-Inserat, nicht buchbar">Beispiel</span>' : '';
}
/**
 * Sperre für Buchen, Anfragen, Bewerten, aufs Board legen. Gibt true zurück,
 * wenn die Handlung NICHT stattfinden darf (und sagt warum).
 */
function ebBeispielGesperrt(l) {
  if (!ebIstBeispiel(l)) return false;
  showToast('Das ist ein Beispiel-Inserat. Es zeigt, wie ein Angebot aussieht – buchen oder anfragen kannst du es nicht.', 'info');
  return true;
}

function isDemoUserId(uid) {
  return uid != null && window.EB_DEMO_PROVIDER_IDS.indexOf(+uid) !== -1;
}
function filterDemos(arr) {
  if (!window.EB_HIDE_DEMO || !Array.isArray(arr)) return arr;
  return arr.filter(function(l) { return !isDemoListing(l); });
}

// Einheitliche Sichtbarkeit für alle UI-Flächen.
// Wenn Admin Testdaten eingeblendet hat, werden sie überall angezeigt.
function _surfaceVisibleListings(arr) {
  var rows = Array.isArray(arr) ? arr : [];
  var adminWantsDemo = !!(
    !window.EB_HIDE_DEMO &&
    typeof currentUser !== 'undefined' &&
    currentUser &&
    currentUser.isAdmin
  );
  return adminWantsDemo ? rows : filterDemos(rows);
}

// AI transparency is stored separately for copy and media so a human photo
// is never falsely classified merely because the description used AI.
// "undeclared" is reserved for migrated legacy records and is not shown as
// proof of human authorship.
function _aiDisclosureValue(item, kind) {
  var key = kind === 'media' ? 'aiMediaDisclosure' : 'aiTextDisclosure';
  var nested = item && item.aiDisclosure && item.aiDisclosure[kind];
  var raw = item && (item[key] != null ? item[key] : nested);
  raw = String(raw || 'undeclared').toLowerCase();
  return ['none', 'assisted', 'generated', 'undeclared'].indexOf(raw) !== -1 ? raw : 'undeclared';
}

function _aiDisclosureAttrs(item) {
  return ' data-ai-text="' + _aiDisclosureValue(item, 'text') + '"' +
    ' data-ai-media="' + _aiDisclosureValue(item, 'media') + '"';
}

function _aiDisclosureLabels(item) {
  var textStatus = _aiDisclosureValue(item, 'text');
  var mediaStatus = _aiDisclosureValue(item, 'media');
  if (textStatus === 'generated' || mediaStatus === 'generated') {
    return [{ state: 'generated', label: 'KI-generierter Inhalt' }];
  }
  if (textStatus === 'assisted' || mediaStatus === 'assisted') {
    return [{ state: 'assisted', label: 'KI-unterstützter Inhalt' }];
  }
  if (textStatus === 'undeclared' || mediaStatus === 'undeclared') {
    return [{ state: 'open', label: 'KI-Status offen', legacy: true }];
  }
  return [];
}

function _aiDisclosureLabelsHtml(item, extraClass) {
  var labels = _aiDisclosureLabels(item);
  if (!labels.length) return '';
  return '<span class="ai-disclosure-stack' + (extraClass ? ' ' + _escHtml(extraClass) : '') + '" aria-label="KI-Transparenz">' +
    labels.map(function(info) {
      return '<span class="ai-content-label ai-content-label-' + info.state + (info.legacy ? ' ai-content-label-open' : '') + '" title="' +
        (info.legacy ? 'Altbestand: noch nicht nachdeklariert' : 'Von der einstellenden Person deklariert') + '">' +
        _escHtml(info.label) + '</span>';
    }).join('') + '</span>';
}

function _safeRun(label, fn) {
  try {
    if (typeof fn === 'function') fn();
  } catch (err) {
    console.error('Init-Fehler [' + label + ']', err);
  }
}
function _removeClassById(id, cls) {
  var el = document.getElementById(id);
  if (el) el.classList.remove(cls);
}
function _addClassById(id, cls) {
  var el = document.getElementById(id);
  if (el) el.classList.add(cls);
}

function _toPositiveInt(value) {
  var n = parseInt(value, 10);
  return isNaN(n) || n <= 0 ? 0 : n;
}

function _currentUserId() {
  return (typeof currentUser !== 'undefined' && currentUser) ? _toPositiveInt(currentUser.id) : 0;
}

function _sameUserId(a, b) {
  var aa = _toPositiveInt(a);
  var bb = _toPositiveInt(b);
  return aa > 0 && bb > 0 && aa === bb;
}

function _listingOwnerId(listing) {
  if (!listing || typeof listing !== 'object') return 0;
  var candidates = [
    listing.providerId,
    listing.user_id,
    listing.userId,
    listing.ownerId,
    listing.authorId,
    listing.provider_user_id,
    listing.providerUserId,
    listing.provider && listing.provider.id
  ];
  for (var i = 0; i < candidates.length; i++) {
    var val = _toPositiveInt(candidates[i]);
    if (val > 0) return val;
  }
  return 0;
}

function _isCurrentUserListingOwner(listing) {
  var uid = _currentUserId();
  var ownerId = _listingOwnerId(listing);
  return uid > 0 && ownerId > 0 && uid === ownerId;
}

function _listingMatchesId(listing, anyId) {
  if (!listing) return false;
  var needle = _toPositiveInt(anyId);
  if (!needle) return false;
  return _toPositiveInt(listing.id) === needle || _toPositiveInt(listing._dbId) === needle;
}

function _findListingByAnyId(anyId) {
  var needle = _toPositiveInt(anyId);
  if (!needle || !Array.isArray(LISTINGS)) return null;
  for (var i = 0; i < LISTINGS.length; i++) {
    if (_listingMatchesId(LISTINGS[i], needle)) return LISTINGS[i];
  }
  return null;
}

function _fetchWithTimeout(url, options, timeoutMs) {
  var ms = timeoutMs || 30000;
  if (typeof AbortController === 'undefined') return fetch(url, options || {});
  var controller = new AbortController();
  var opts = Object.assign({}, options || {}, { signal: controller.signal });
  var timer = setTimeout(function() { controller.abort(); }, ms);
  return fetch(url, opts).finally(function() {
    clearTimeout(timer);
  });
}

function registerEventboerseServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
    return;
  }
  window.addEventListener('load', function() {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function(err) {
      console.warn('Service Worker konnte nicht registriert werden:', err);
    });
  });
}

async function _ensureWriteSessionMatchesCurrentUser(actionLabel) {
  if (!isLoggedIn || !currentUser) {
    openModal('loginModal');
    showToast('Bitte melde dich an, bevor du fortfährst.', 'warning');
    return false;
  }

  var response;
  try {
    response = await _fetchWithTimeout(_apiUrl('me') + '?_t=' + Date.now(), {
      credentials: 'same-origin',
      headers: _apiHeaders()
    }, 12000);
    _refreshNonce(response);
  } catch (e) {
    showToast('Sitzung konnte nicht geprüft werden. Bitte lade die Seite neu.', 'warning');
    return false;
  }

  var data = {};
  try { data = await response.json(); } catch (_) {}

  if (!response.ok || !data || data.loggedIn === false) {
    isLoggedIn = false;
    currentUser = null;
    openModal('loginModal');
    showToast('Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.', 'warning');
    return false;
  }

  var serverId = _toPositiveInt(data.user_id || data.id);
  var localId = _currentUserId();
  var serverEmail = String(data.email || '').toLowerCase();
  var localEmail = String(currentUser.email || '').toLowerCase();
  var idMismatch = localId > 0 && serverId > 0 && localId !== serverId;
  var emailMismatch = localEmail && serverEmail && localEmail !== serverEmail;

  if (idMismatch || emailMismatch) {
    var serverUser = _normalizeUserPayload(data, {});
    var serverName = serverUser.name || serverEmail || 'einem anderen Account';
    currentUser = serverUser;
    isLoggedIn = true;
    showToast((actionLabel || 'Aktion') + ' gestoppt: Die Browser-Sitzung ist als ' + serverName + ' angemeldet. Bitte neu anmelden und erneut speichern.', 'warning');
    applyLogin();
    return false;
  }

  _applyAuthenticatedUser(data, currentUser);
  return true;
}

// ========== IMAGE FALLBACK ==========
// Manche externen Demo-URLs (Pexels) liefern 404. Damit die Karte nicht kaputt aussieht,
// wird bei einem Image-Load-Fehler ein neutrales SVG-Placeholder eingesetzt.
window.EB_IMG_FALLBACK = window.EB_IMG_FALLBACK || (
  'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
        '<stop offset="0" stop-color="#FFE4E9"/><stop offset="1" stop-color="#FFC9D2"/>' +
      '</linearGradient></defs>' +
      '<rect width="600" height="400" fill="url(%23g)"/>' +
      '<g fill="#FF385C" opacity="0.55" transform="translate(260 160)">' +
        '<rect x="0" y="0" width="80" height="60" rx="6" fill="none" stroke="#FF385C" stroke-width="4"/>' +
        '<circle cx="22" cy="22" r="6"/>' +
        '<path d="M0 60 L24 36 L44 50 L80 18 L80 60 Z"/>' +
      '</g>' +
      '<text x="300" y="260" text-anchor="middle" font-family="sans-serif" font-size="18" fill="#FF385C" font-weight="600">Bild nicht verf&#252;gbar</text>' +
    '</svg>'
  )
);
// HTML-Attribut, das Card-Images verwenden – "this.onerror=null" verhindert Endlosschleife.
window.EB_IMG_ERR_ATTR = ' onerror="this.onerror=null;this.src=window.EB_IMG_FALLBACK"';

/**
 * Bilder, die nicht im Sichtfenster stehen, gar nicht erst holen.
 *
 * Gemessen am 22.08.2026 auf der Startseite: 191 Bilder, davon 180 eifrig.
 * Jedes davon war eine eigene Verbindung zu einem fremden Host, bevor der
 * Nutzer auch nur gescrollt hatte.
 *
 * `loading` muss IM MARKUP stehen, bevor das Bild im Dokument landet — es
 * nachträglich zu setzen ist wirkungslos, weil der Abruf dann schon läuft.
 * Deshalb eine Konstante wie beim Fehler-Fallback daneben und keine
 * nachgelagerte Reparatur über einen Observer.
 *
 * NICHT für das erste sichtbare Bild verwenden: ein verzögertes
 * LCP-Element macht die Seite langsamer, nicht schneller. Dort gehört
 * `EB_IMG_EAGER_ATTR` hin.
 */
/**
 * Demo-Bilder auf die eigene Mediathek umbiegen.
 *
 * Die hardcodierten Demo-Daten tragen Pexels-Adressen. Sobald der Import im
 * HQ gelaufen ist, liegen dieselben Bilder in wp-content/uploads auf unserem
 * Server, und `eventboerseApi.demoBilder` bringt die Zuordnung mit.
 *
 * Umgeschrieben wird EINMAL beim Start, nicht bei jedem Rendern: eine
 * Ersetzung pro Bildausgabe wäre 191-mal dieselbe Arbeit und würde bei jedem
 * neuen Render-Ort vergessen.
 *
 * Was nicht in der Zuordnung steht, bleibt unverändert. Eine fehlende Adresse
 * ist ein noch nicht geholtes Bild, kein Fehler — und ein stillschweigend
 * verändertes Bild wäre schlimmer als eines, das weiterhin von aussen kommt.
 */
window.ebDemoBilderUmschreiben = function (wurzel) {
  var map = (window.eventboerseApi && window.eventboerseApi.demoBilder) || null;
  if (!map || typeof map !== 'object') return 0;
  var ersetzt = 0;
  var biegen = function (v) {
    if (typeof v === 'string') {
      if (Object.prototype.hasOwnProperty.call(map, v)) { ersetzt++; return map[v]; }
      return v;
    }
    if (Array.isArray(v)) { for (var i = 0; i < v.length; i++) v[i] = biegen(v[i]); return v; }
    if (v && typeof v === 'object') {
      for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k)) v[k] = biegen(v[k]);
      return v;
    }
    return v;
  };
  biegen(wurzel);
  return ersetzt;
};

window.EB_IMG_LAZY_ATTR  = ' loading="lazy" decoding="async"';
/** Für das grosse Bild oben: früh holen, mit Vorrang. */
window.EB_IMG_EAGER_ATTR = ' loading="eager" decoding="async" fetchpriority="high" data-eb-critical="true"';

// Globaler Bild-Fehler-Auffang (Capture-Phase, da error-Events nicht bubblen).
// Stellt sicher, dass JEDES <img> ein Fallback bekommt – auch Render-Stellen ohne
// eigenes inline-onerror. Bilder mit eigenem onerror-Handler werden übersprungen.
// Avatar-Bilder bekommen einen generierten Avatar, Inhaltsbilder das neutrale Placeholder.
(function installGlobalImgFallback() {
  if (window.__ebImgFallbackInstalled) return;
  window.__ebImgFallbackInstalled = true;
  document.addEventListener('error', function(e) {
    var el = e && e.target;
    if (!el || el.tagName !== 'IMG') return;
    // Schon ein Fallback gesetzt? -> nichts tun (keine Endlosschleife).
    if (el.dataset.ebFallback === 'done') return;
    // Render-Stelle hat einen eigenen inline-onerror -> der kümmert sich selbst.
    if (el.getAttribute('onerror')) return;
    el.dataset.ebFallback = 'done';
    var cls = el.className || '';
    var isAvatar = /avatar/i.test(cls) || el.hasAttribute('data-eb-avatar');
    if (isAvatar && typeof ebAvatar === 'function') {
      el.src = ebAvatar(el.alt || 'user', el.alt || '');
    } else {
      el.src = window.EB_IMG_FALLBACK;
    }
  }, true);
})();

// --- Admin-Bild-Blocklist ---
// Vom Admin gelöschte Bilder (auch bei hardcodierten Demo-Listings, die nicht
// in der DB liegen). Der Server liefert normalisierte Pfade via eventboerseApi;
// der Client blendet passende Bilder aus, sodass Löschungen Reload-fest sind.
window.EB_IMG_BLOCKLIST = (function() {
  var set = new Set();
  try {
    var list = (window.eventboerseApi && window.eventboerseApi.imageBlocklist) || [];
    if (Array.isArray(list)) list.forEach(function(p) { if (p) set.add(String(p)); });
  } catch (e) {}
  return set;
})();

// Normalisiert eine Bild-URL auf ihren Pfad ohne Query (spiegelt serverseitiges
// eb_norm_img_url) — so matchen verschiedene Größen-/Query-Varianten desselben Bilds.
function _imgNormPath(u) {
  if (!u) return '';
  try {
    var s = String(u);
    var q = s.indexOf('?');
    if (q >= 0) s = s.slice(0, q);
    try { return new URL(s, window.location.origin).pathname; }
    catch (e) { return s; }
  } catch (e) { return ''; }
}

function _isImgBlocked(u) {
  if (!u || !window.EB_IMG_BLOCKLIST || window.EB_IMG_BLOCKLIST.size === 0) return false;
  return window.EB_IMG_BLOCKLIST.has(_imgNormPath(u));
}

// Entfernt geblockte Bilder aus einer Listing-Liste (images[] + image-Cover).
function _applyImageBlocklist(arr) {
  if (!window.EB_IMG_BLOCKLIST || window.EB_IMG_BLOCKLIST.size === 0) return;
  (Array.isArray(arr) ? arr : []).forEach(function(l) {
    if (!l) return;
    if (Array.isArray(l.images)) {
      l.images = l.images.filter(function(u) { return !_isImgBlocked(u); });
    }
    if (l.image && _isImgBlocked(l.image)) {
      l.image = (Array.isArray(l.images) && l.images.length) ? l.images[0] : window.EB_IMG_FALLBACK;
    }
  });
}

// Feed-Bild Auto-Fit: Banner / Hochformat -> contain (volles Bild), normale Fotos -> cover
window._fitFeedImg = function(img) {
  if (!img || !img.naturalWidth || !img.naturalHeight) return;
  var ratio = img.naturalWidth / img.naturalHeight;
  // Sehr breit (Banner mit Text/Logo) oder Hochformat -> komplett zeigen
  if (ratio > 2.2 || ratio < 0.85) {
    img.classList.add('feed-post-image-contain');
  }
};

// Explore-Bild Auto-Fit: gleiche Logik wie Feed. Banner / Hochformat -> contain (volles Bild),
// normale Fotos behalten "cover". Dahinter liegt das Bild als unscharfer Hintergrund (siehe CSS).

/* ============================================================================
 * BILD-UPLOAD — gemeinsames Limit, klare Rückmeldung, Auto-Verkleinerung
 *
 * Eine Quelle der Wahrheit für alle Upload-Pfade (Inserat, Galerie, Avatar,
 * Cover, Chat, Feed). Vorher stand "5 MB" an neun Stellen im Code und in zwei
 * Hinweistexten — jede Änderung musste alle finden.
 *
 * ebPrepareImageFile(file) liefert ein Promise auf eine hochladbare Datei
 * oder auf null, wenn die Datei abgelehnt wurde. Abgelehnt wird nur noch,
 * was sich nicht retten lässt; zu große JPG/PNG/WebP werden im Browser
 * heruntergerechnet, statt den Nutzer mit einer Fehlermeldung wegzuschicken.
 * Jeder Ausgang gibt Rückmeldung — stiller Abbruch ist immer ein Bug.
 * ========================================================================== */

var EB_MAX_IMAGE_BYTES   = 15 * 1024 * 1024;   // 15 MB — Client wie Server
var EB_MAX_IMAGE_LABEL   = '15 MB';
var EB_IMAGE_TYPES       = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
var EB_IMAGE_TYPES_LABEL = 'JPG, PNG, WebP oder GIF';
var EB_DOWNSCALE_EDGE    = 2560;               // längste Kante nach dem Verkleinern
var EB_DOWNSCALE_QUALITY = 0.85;

function ebFormatBytes(bytes) {
  var n = Number(bytes) || 0;
  if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1).replace('.', ',') + ' MB';
  if (n >= 1024) return Math.round(n / 1024) + ' KB';
  return n + ' B';
}

function _ebShortName(name) {
  var s = String(name || 'Bild');
  return s.length > 32 ? s.slice(0, 29) + '…' : s;
}

function _ebToast(msg, icon) {
  if (typeof showToast === 'function') showToast(msg, icon || 'error');
  else if (icon === 'error') console.warn(msg);
}

/**
 * Zeichnet die Datei auf ein Canvas und gibt sie kleiner zurück.
 * Reduziert notfalls mehrfach, bis das Limit unterschritten ist.
 * @returns {Promise<File>}
 */
function _ebDownscaleImage(file) {
  return new Promise(function(resolve, reject) {
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function() {
      URL.revokeObjectURL(url);
      var edge = EB_DOWNSCALE_EDGE;
      var quality = EB_DOWNSCALE_QUALITY;

      function attempt(round) {
        var scale = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight));
        var w = Math.max(1, Math.round(img.naturalWidth * scale));
        var h = Math.max(1, Math.round(img.naturalHeight * scale));
        var canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        var ctx = canvas.getContext('2d');
        if (!ctx) { reject(new Error('Canvas nicht verfügbar')); return; }
        ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob(function(blob) {
          if (!blob) { reject(new Error('Verkleinern fehlgeschlagen')); return; }
          if (blob.size <= EB_MAX_IMAGE_BYTES || round >= 4) {
            if (blob.size > EB_MAX_IMAGE_BYTES) { reject(new Error('Bild bleibt zu groß')); return; }
            var base = String(file.name || 'bild').replace(/\.[^.]+$/, '');
            resolve(new File([blob], base + '.jpg', { type: 'image/jpeg', lastModified: Date.now() }));
          } else {
            // Noch zu groß: Kante und Qualität weiter zurücknehmen.
            edge = Math.round(edge * 0.75);
            quality = Math.max(0.6, quality - 0.08);
            attempt(round + 1);
          }
        }, 'image/jpeg', quality);
      }
      attempt(0);
    };
    img.onerror = function() {
      URL.revokeObjectURL(url);
      reject(new Error('Bild nicht lesbar'));
    };
    img.src = url;
  });
}

/**
 * Prüft Typ und Größe einer Datei und macht sie hochladbar.
 * Gibt in jedem Fall Rückmeldung an den Nutzer.
 * @param {File} file
 * @param {{quiet?: boolean}} [opts] quiet unterdrückt nur den Erfolgs-Hinweis
 * @returns {Promise<File|null>} null = abgelehnt, Grund wurde bereits angezeigt
 */
function ebPrepareImageFile(file, opts) {
  opts = opts || {};
  var name = _ebShortName(file && file.name);

  if (!file) {
    _ebToast('Keine Datei erkannt. Bitte erneut versuchen.', 'error');
    return Promise.resolve(null);
  }
  if (EB_IMAGE_TYPES.indexOf(file.type) === -1) {
    _ebToast(name + ': nicht unterstützt. Erlaubt sind ' + EB_IMAGE_TYPES_LABEL + '.', 'error');
    return Promise.resolve(null);
  }
  if (file.size <= EB_MAX_IMAGE_BYTES) {
    return Promise.resolve(file);
  }
  // GIFs würden beim Umzeichnen ihre Animation verlieren — lieber ehrlich ablehnen.
  if (file.type === 'image/gif') {
    _ebToast(name + ' ist ' + ebFormatBytes(file.size) + ' groß — max. ' + EB_MAX_IMAGE_LABEL + ' für GIFs.', 'error');
    return Promise.resolve(null);
  }

  _ebToast('Bild wird verkleinert…', 'image');
  var originalSize = file.size;
  return _ebDownscaleImage(file).then(function(smaller) {
    if (!opts.quiet) {
      _ebToast('Bild automatisch verkleinert: ' + ebFormatBytes(originalSize) + ' → ' + ebFormatBytes(smaller.size), 'check_circle');
    }
    return smaller;
  }).catch(function() {
    _ebToast(name + ' ist ' + ebFormatBytes(originalSize) + ' groß und ließ sich nicht verkleinern (max. ' + EB_MAX_IMAGE_LABEL + ').', 'error');
    return null;
  });
}

/**
 * Mehrere Dateien nacheinander prüfen/verkleinern (nacheinander, damit ein
 * 20-MB-Stapel den Hauptthread nicht blockiert).
 * @returns {Promise<File[]>} nur die Dateien, die durchgekommen sind
 */
function ebPrepareImageFiles(files, opts) {
  var list = Array.prototype.slice.call(files || []);
  var out = [];
  return list.reduce(function(chain, f) {
    return chain.then(function() {
      return ebPrepareImageFile(f, opts).then(function(ok) { if (ok) out.push(ok); });
    });
  }, Promise.resolve()).then(function() { return out; });
}

/* ═══════════════════════════════════════════════════════════════════════
   SPEICHER UND EINWILLIGUNG (TDDDG § 25)

   Bis zum 20.08.2026 wurde die Einwilligung erhoben und von KEINER
   schreibenden Stelle gelesen. Der Banner sagte zusätzlich „ausschließlich
   technisch notwendige Cookies" — während `eb_taste_v1` ein Präferenzprofil
   aus dem Klickverhalten ablegte und `eb_radar_ort` den Standort. Das war
   nicht nur eine wirkungslose Einwilligung, sondern eine falsche Aussage
   gegenüber Nutzern.

   Seitdem entscheidet die Antwort wirklich. Drei Klassen, eine Quelle:

     essenziell   Anmeldung, laufende Zahlung, die Einwilligung selbst.
                  Ohne sie funktioniert die Plattform nicht — keine
                  Einwilligung nötig (§ 25 Abs. 2 Nr. 2 TDDDG).
     funktional   Komfort und selbst angelegte Inhalte.
     profil       leitet aus Verhalten Vorlieben ab. Immer einwilligungspflichtig.

   Diese Tabelle ist die Codeseite von vault/40-Governance/Legal/Cookie-Liste.md.
   `node scripts/recht.mjs --check` vergleicht beide und bricht ab, sobald ein
   Schlüssel hier oder dort fehlt — eine Klassifizierung, die nur in einer
   Prosa-Notiz steht, wird beim nächsten Feature vergessen.
   ═══════════════════════════════════════════════════════════════════════ */

var EB_SPEICHER_KLASSEN = {
  eb_cookie_consent: 'essenziell',
  eb_user: 'essenziell',
  eb_demo_session: 'essenziell',
  eb_demo_users: 'essenziell',
  eb_demo_passkeys: 'essenziell',
  eb_pending_payment: 'essenziell',
  eventboerse_pending_login_otp: 'essenziell',

  eb_dark_mode: 'funktional',
  eb_favs_: 'funktional',
  eb_board_projects: 'funktional',
  eb_board_projects_: 'funktional',
  eb_board_tombstones_: 'funktional',
  eb_accepted_bookings: 'funktional',
  eb_social_posts: 'funktional',
  eb_post_comments: 'funktional',
  eb_liked_posts: 'funktional',
  eb_nav_search: 'funktional',
  eb_passkey_prompt_dismissed_: 'funktional',
  eb_stripe_onboarding_prompt_: 'funktional',
  eb_ai_chat_v1_: 'funktional',
  // Der Sprachausgabe-Schalter des Assistenten. Funktional, nicht
  // profilbildend: er hält eine Bedieneinstellung, kein Verhalten.
  eb_assistent_stimme_v1: 'funktional',
  // Die gewählte Figur des Event-Assistenten — nur '01' … '10'.
  eb_assistent_figur_v1: 'funktional',
  eb_radar_ort: 'funktional',

  eb_kb_misses: 'profil',
  eb_taste_v1: 'profil'
};

/**
 * Klasse eines Schlüssels. Längster passender Eintrag gewinnt, damit
 * `eb_board_projects_17` nicht am kürzeren `eb_board_projects` hängen bleibt.
 *
 * Unbekannt heißt 'profil', nicht 'essenziell': ein neuer Schlüssel, den
 * niemand eingeordnet hat, wird zurückhaltend behandelt statt großzügig.
 * Der Fehler faellt dann in der Oberflaeche auf — und nicht erst, wenn
 * jemand fragt, warum ohne Einwilligung Daten liegen.
 */
function ebSpeicherKlasse(key) {
  var k = String(key || '');
  var treffer = '';
  for (var muster in EB_SPEICHER_KLASSEN) {
    if (!Object.prototype.hasOwnProperty.call(EB_SPEICHER_KLASSEN, muster)) continue;
    if (k === muster || k.indexOf(muster) === 0) {
      if (muster.length > treffer.length) treffer = muster;
    }
  }
  return treffer ? EB_SPEICHER_KLASSEN[treffer] : 'profil';
}

/** Darf dieser Schlüssel gerade geschrieben werden? */
function ebDarfSpeichern(key) {
  if (ebSpeicherKlasse(key) === 'essenziell') return true;
  var c = (typeof _getCookieConsent === 'function') ? _getCookieConsent() : null;
  // Vor der Antwort wird nichts Nicht-Essenzielles gesetzt. Das ist Schritt 2
  // der dokumentierten Bannerlogik, der vorher fehlte.
  if (!c) return false;
  return ebSpeicherKlasse(key) === 'profil' ? !!c.profil : !!c.funktional;
}

/** Schreiben, wenn erlaubt. Gibt zurück, ob wirklich geschrieben wurde. */
function ebSpeichern(key, wert) {
  if (!ebDarfSpeichern(key)) return false;
  try { localStorage.setItem(key, wert); return true; } catch (e) { return false; }
}

/**
 * Alles wegräumen, was die aktuelle Antwort nicht mehr deckt.
 *
 * Ohne diesen Schritt wäre ein Widerruf wirkungslos für alles, was vor dem
 * Widerruf schon dalag — und genau das ist der Punkt an Art. 7 Abs. 3 DSGVO:
 * Widerruf so einfach wie Erteilung.
 */
function ebSpeicherAufraeumen() {
  var weg = [];
  try {
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && !ebDarfSpeichern(k)) weg.push(k);
    }
    weg.forEach(function(k) { try { localStorage.removeItem(k); } catch (e) {} });
  } catch (e) { /* privater Modus o. Ä. — dann liegt ohnehin nichts */ }
  return weg;
}

/* ── Abzeichen nur aus echten Daten (10.12.2026) ─────────────────────────
   Bis hierher trug jede Karte ein Abzeichen: Superhost, Top-Pick, Empfohlen,
   Premium, Verifiziert. Keines davon kam aus einer Prüfung oder einer Zahl,
   sie standen fest in den Demo-Daten — und ein Anbieter konnte über
   PUT /listings/{id} jedes beliebige in sein eigenes Inserat schreiben.
   Angezeigt wird nur noch, was die Plattform selbst vergibt:
   „Neu" (beim Anlegen) und „Lücken-Deal" (freier Termin mit Rabatt). */
var EB_ECHTE_ABZEICHEN = ['Neu', 'Lücken-Deal'];
function ebEchtesAbzeichen(l) {
  var b = l && typeof l.badge === 'string' ? l.badge.trim() : '';
  return EB_ECHTE_ABZEICHEN.indexOf(b) !== -1 ? b : '';
}

/* ── Eine Suche pro Bildschirm (10.12.2026) ─────────────────────────────
   Auf der Startseite standen zwei Suchfelder übereinander: die Leiste in
   der Kopfzeile und die große im Hero. Solange der Hero zu sehen ist,
   trägt der body `eb-hero-sichtbar`; das Stylesheet blendet auf dem
   Desktop dann die Kopfzeilen-Suche aus. Verlässt man die Seite, wird der
   Hero display:none und der Beobachter meldet „nicht sichtbar". */
(function () {
  function start() {
    var hero = document.querySelector('#page-browse .ai-hero');
    if (!hero || typeof IntersectionObserver !== 'function') return;
    new IntersectionObserver(function (e) {
      document.body.classList.toggle('eb-hero-sichtbar', !!(e[0] && e[0].isIntersecting && e[0].intersectionRatio > 0.35));
    }, { threshold: [0, 0.35, 1] }).observe(hero);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();

// ── AUSGEBLENDETE BEREICHE (Funktionsliste, Entscheidung 10.12.2026) ──
//
// Bereiche, die nicht zum Kern „finden und gefunden werden" gehören, sind
// ausgeblendet, nicht gelöscht: ihre Einstiege tragen data-funktion="…",
// die Klasse eb-aus-… am <html> blendet sie aus (styles.css). Ein Name
// weniger in dieser Liste holt den Bereich vollständig zurück. Routen und
// Code bleiben, alte Links funktionieren weiter.
var EB_AUSGEBLENDET = ['gruppen', 'figur', 'stimme', 'guide'].filter(function(n) {
  // Vor dem Laden gesetztes window.EB_FUNKTIONEN_AN holt Bereiche zurück —
  // für die Tests, die diese Bereiche weiter prüfen (helpers.funktionenAn).
  var an = window.EB_FUNKTIONEN_AN;
  return !(Array.isArray(an) && an.indexOf(n) !== -1);
});
function ebFunktionAn(name) { return EB_AUSGEBLENDET.indexOf(name) === -1; }
/** Holt einen Bereich zur Laufzeit zurück (Tests, Betreiber-Konsole). */
function ebFunktionEinschalten(name) {
  var i = EB_AUSGEBLENDET.indexOf(name);
  if (i !== -1) EB_AUSGEBLENDET.splice(i, 1);
  document.documentElement.classList.remove('eb-aus-' + name);
}
EB_AUSGEBLENDET.forEach(function(n) { document.documentElement.classList.add('eb-aus-' + n); });
