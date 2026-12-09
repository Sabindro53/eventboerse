/* ═══════════════════════════════════════════════════════════════════════
   MEINE BUCHUNGEN — der Ort, an dem ein Eventsuchender nachsieht
   ═══════════════════════════════════════════════════════════════════════

   ── DER BEFUND, 09.12.2026, ANGEMELDET DURCHGESPIELT ──────────────────

   Ein Dienstleister hat „Aufträge": jede Buchung, nach Datum geordnet,
   mit Zahlung und Knöpfen. Ein Eventsuchender hatte nichts davon. Wer
   „Anfragen" drückt, landet im Chat; die Buchung selbst wird eine Karte
   im Planungs-Board, und zwar in dem Projekt, das gerade offen war —
   bei drei Events also verstreut über drei Boards. Die Frage „Was habe
   ich gebucht, wann ist es, ist es bezahlt?" hatte keine Antwort an
   einem Ort.

   ── KEINE ZWEITE WAHRHEIT ──────────────────────────────────────────

   Dieselbe Regel wie bei den Dienstleister-Terminen (46): diese Seite
   ist eine ANSICHT auf `_boardProjects`, kein eigener Speicher. Sie
   liest jede Karte, die an einem Anbieter hängt, aus allen Projekten,
   und ordnet sie mit `ebAuftraegeGruppieren()` — dieselbe Ordnung
   (nächste Tage, ohne Datum, vergangen), dieselbe Regel „kein Eintrag
   fällt heraus".

   Eine Karte in Phase „geplant" ist nur eine Idee im Board, noch keine
   Anfrage; sie gehört nicht hierher. Alles ab „kontaktiert" schon.
   ═══════════════════════════════════════════════════════════════════════ */

/** Alle Buchungen des Nutzers als Liste von { project, card }. */
function ebMeineBuchungen(projekte) {
  var liste = [];
  var ab = EB_BOARD_STAGE_ORDER.indexOf('kontaktiert');
  (Array.isArray(projekte) ? projekte : []).forEach(function (p) {
    if (!p) return;
    (p.cards || []).forEach(function (c) {
      if (!c || !(c.listingId || c.providerId)) return;
      var stufe = EB_BOARD_STAGE_ORDER.indexOf(c.stage);
      if (stufe < ab && !_cardHasConfirmedPayment(c)) return;
      liste.push({ project: p, card: c });
    });
  });
  return liste;
}

/** Ist die Buchung bezahlt? Dieselbe Prüfung wie im Board. */
function ebBuchungBezahlt(job) {
  return !!(job && job.card && _cardHasConfirmedPayment(job.card));
}

/* Datei für den Kalender (RFC 5545). Ganztägig, wenn keine Uhrzeit da
   ist; sonst mit Ortszeit ohne Zeitzone, wie sie im Board steht. */
function _ebIcsText(s) {
  return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}
function ebBuchungIcs(job, jetzt) {
  var iso = ebAuftragDatum(job);
  if (!iso) return '';
  var tag = iso.replace(/-/g, '');
  var zeiten = ebAuftragZeiten(job);
  var start, ende;
  if (zeiten.length && /^\d{2}:\d{2}$/.test(zeiten[0].start)) {
    start = 'DTSTART:' + tag + 'T' + zeiten[0].start.replace(':', '') + '00';
    var e = zeiten[0].end && /^\d{2}:\d{2}$/.test(zeiten[0].end) ? zeiten[0].end : '';
    ende = e ? 'DTEND:' + tag + 'T' + e.replace(':', '') + '00' : '';
  } else {
    var folge = new Date(iso + 'T12:00:00');
    folge.setDate(folge.getDate() + 1);
    start = 'DTSTART;VALUE=DATE:' + tag;
    ende = 'DTEND;VALUE=DATE:' + ebTerminTag(folge).replace(/-/g, '');
  }
  var c = job.card;
  var stempel = (jetzt instanceof Date ? jetzt : new Date()).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  var zeilen = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Eventboerse//Meine Buchungen//DE', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    'UID:' + String(c.id || tag) + '@eventbörse.de',
    'DTSTAMP:' + stempel,
    start
  ];
  if (ende) zeilen.push(ende);
  zeilen.push('SUMMARY:' + _ebIcsText((c.category ? c.category + ': ' : '') + (c.name || 'Buchung')));
  var notiz = [c.listingTitle, job.project && job.project.name ? 'Event: ' + job.project.name : ''].filter(Boolean).join('\n');
  if (notiz) zeilen.push('DESCRIPTION:' + _ebIcsText(notiz));
  zeilen.push('END:VEVENT', 'END:VCALENDAR');
  return zeilen.join('\r\n') + '\r\n';
}

function ebBuchungInKalender(projektId, kartenId) {
  var job = _ebBuchungFinden(projektId, kartenId);
  var ics = job ? ebBuchungIcs(job) : '';
  if (!ics) { showToast('Für diese Buchung steht noch kein Datum fest.', 'info'); return; }
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  a.download = 'buchung-' + ebAuftragDatum(job) + '.ics';
  document.body.appendChild(a);
  a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
}

function _ebBuchungFinden(projektId, kartenId) {
  var p = (_boardProjects || []).find(function (x) { return x && String(x.id) === String(projektId); });
  var c = p && (p.cards || []).find(function (x) { return x && String(x.id) === String(kartenId); });
  return c ? { project: p, card: c } : null;
}

function ebBuchungChat(projektId, kartenId) {
  var job = _ebBuchungFinden(projektId, kartenId);
  if (!job) return;
  var c = job.card;
  if (c.conversationId && typeof openChat === 'function') {
    navigateTo('messages');
    setTimeout(function () { try { openChat(parseInt(c.conversationId, 10)); } catch (e) {} }, 300);
  } else if (c.listingId) {
    navigateTo('detail', c.listingId);
  } else {
    navigateTo('messages');
  }
}

function ebBuchungBewerten(kartenListing) {
  navigateTo('detail', kartenListing);
  setTimeout(function () { if (typeof openReviewModal === 'function') openReviewModal(); }, 600);
}

/* ── Darstellung ─────────────────────────────────────────────────── */

function _ebBuchungStatus(job) {
  var info = EB_BOARD_STAGE_INFO[job.card.stage] || EB_BOARD_STAGE_INFO.kontaktiert;
  if (ebBuchungBezahlt(job)) info = EB_BOARD_STAGE_INFO.abgeschlossen;
  return info;
}

function _ebBuchungKarte(job, vergangen) {
  var c = job.card, p = job.project;
  var info = _ebBuchungStatus(job);
  var bezahlt = ebBuchungBezahlt(job);
  var zeit = ebAuftragZeitText(job);
  var preis = parseFloat(c.price) > 0
    ? (Math.round(parseFloat(c.price) * 100) / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })
    : '';
  var pid = _escHtml(String(p.id)), cid = _escHtml(String(c.id));
  var bild = c.listingImage || c.avatar || '';
  var knoepfe = '<button type="button" class="btn-outline" onclick="ebBuchungChat(\'' + pid + '\',\'' + cid + '\')">'
    + '<span class="material-icons-round" aria-hidden="true">chat_bubble_outline</span> Chat</button>';
  if (ebAuftragDatum(job)) {
    knoepfe += '<button type="button" class="btn-outline" onclick="ebBuchungInKalender(\'' + pid + '\',\'' + cid + '\')">'
      + '<span class="material-icons-round" aria-hidden="true">event</span> In Kalender</button>';
  }
  if (c.paymentIntentId && /^pi_[A-Za-z0-9_]+$/.test(c.paymentIntentId) && typeof bookingPaymentDetails === 'function') {
    knoepfe += '<button type="button" class="btn-outline" onclick="bookingPaymentDetails(\'' + _escHtml(c.paymentIntentId) + '\')">'
      + '<span class="material-icons-round" aria-hidden="true">receipt_long</span> Zahlung</button>';
  }
  if (vergangen && c.listingId) {
    knoepfe += '<button type="button" class="btn-outline" onclick="ebBuchungBewerten(' + (parseInt(c.listingId, 10) || 0) + ')">'
      + '<span class="material-icons-round" aria-hidden="true">rate_review</span> Bewerten</button>';
  }
  return '<article class="eb-buchung" data-stage="' + _escHtml(c.stage || '') + '">'
    + (bild ? '<img class="eb-buchung-bild" src="' + _escHtml(bild) + '" alt="" loading="lazy" decoding="async">' : '<span class="eb-buchung-bild eb-buchung-bild-leer material-icons-round" aria-hidden="true">event</span>')
    + '<div class="eb-buchung-text">'
    + '<span class="eb-buchung-status is-' + _escHtml(info.cls) + '"><span class="material-icons-round" aria-hidden="true">' + _escHtml(info.icon) + '</span>' + _escHtml(info.label) + '</span>'
    + '<h3>' + _escHtml(c.name || 'Dienstleister') + '</h3>'
    + '<p class="eb-buchung-meta">' + [c.category, c.listingTitle].filter(Boolean).map(_escHtml).join(' · ') + '</p>'
    + '<p class="eb-buchung-meta">' + [p.name ? 'Event: ' + p.name : '', zeit].filter(Boolean).map(_escHtml).join(' · ') + '</p>'
    + (preis ? '<p class="eb-buchung-preis">' + _escHtml(preis) + (bezahlt ? ' · bezahlt' : ' · noch offen') + '</p>' : '')
    + '<div class="eb-buchung-knoepfe">' + knoepfe + '</div>'
    + '</div></article>';
}

function renderMeineBuchungen() {
  var ziel = document.getElementById('meineBuchungenListe');
  if (!ziel) return;
  if (!currentUser) { ziel.innerHTML = ''; return; }
  var jobs = ebMeineBuchungen(_boardProjects);
  var offen = jobs.filter(function (j) { return !ebBuchungBezahlt(j) && parseFloat(j.card.price) > 0; }).length;
  var zahl = document.getElementById('meineBuchungenZahl');
  if (zahl) {
    zahl.textContent = jobs.length
      ? (jobs.length === 1 ? '1 Buchung' : jobs.length + ' Buchungen') + (offen ? ' · ' + offen + ' noch nicht bezahlt' : '')
      : '';
  }
  if (!jobs.length) {
    ziel.innerHTML = '<div class="eb-buchungen-leer">'
      + '<span class="material-icons-round" aria-hidden="true">event_available</span>'
      + '<h2>Noch keine Buchungen</h2>'
      + '<p>Sobald du einen Dienstleister anfragst, steht die Anfrage hier — mit Datum, Preis und ob sie bezahlt ist.</p>'
      + '<button type="button" class="btn-primary" onclick="navigateTo(\'browse\')"><span class="material-icons-round" aria-hidden="true">search</span> Dienstleister finden</button>'
      + '</div>';
    return;
  }
  ziel.innerHTML = ebAuftraegeGruppieren(jobs).map(function (g) {
    return '<section class="eb-buchungen-gruppe' + (g.vergangen ? ' is-vergangen' : '') + '" aria-label="' + _escHtml(g.titel) + '">'
      + '<h2 class="eb-buchungen-tag">' + _escHtml(g.titel) + '</h2>'
      + g.jobs.map(function (j) { return _ebBuchungKarte(j, !!g.vergangen); }).join('')
      + '</section>';
  }).join('');
}

/** Einstieg vom Router: sofort aus dem Cache zeichnen, nach dem Abgleich erneut. */
function ebMeineBuchungenOeffnen() {
  try { if (!_boardProjects || !_boardProjects.length) _loadBoardProjects(); } catch (e) {}
  renderMeineBuchungen();
  if (typeof _syncBoardFromServer === 'function' && currentUser) {
    Promise.resolve(_syncBoardFromServer({})).then(function () {
      var seite = document.getElementById('page-buchungen');
      if (seite && seite.classList.contains('active')) renderMeineBuchungen();
    }).catch(function () {});
  }
}

/**
 * Eine gesendete Anfrage als Karte „kontaktiert" festhalten.
 *
 * Nutzt `_recordBookingToBoard()` (payments/44), damit dieselbe Karte
 * später zum Angebot und zur Zahlung weiterwächst, statt dass eine zweite
 * entsteht. Das Datum steht an der Karte (`eventDate`): eine Anfrage
 * nennt ihren Tag, das Projekt „Meine Buchungen" hat keinen.
 */
function ebAnfrageAlsBuchung(listing, konversation, datum, gaeste) {
  if (!listing || typeof _recordBookingToBoard !== 'function') return null;
  try {
    var r = _recordBookingToBoard({ listing: listing, stage: 'kontaktiert', note: gaeste ? gaeste + ' Gäste' : '' });
    if (!r || !r.card) return null;
    if (konversation) r.card.conversationId = konversation;
    if (datum && /^\d{4}-\d{2}-\d{2}$/.test(datum)) r.card.eventDate = datum;
    if (typeof _saveBoardProjects === 'function') _saveBoardProjects({ immediate: true });
    return r;
  } catch (e) { return null; }
}
