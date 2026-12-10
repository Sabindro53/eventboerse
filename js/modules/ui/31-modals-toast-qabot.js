// ========== MODALS ==========
function openModal(id) {
  var modal = document.getElementById(id);
  var firstInteractive = modal.querySelector('input, button, select, textarea, a[href]');
  // Reset-Zustand bei Forgot-Modal
  if (id === 'forgotModal') {
    var fg = modal.querySelector('.form-group');
    var sb = modal.querySelector('button[type="submit"]');
    var sc = document.getElementById('forgotSuccess');
    if (fg) fg.style.display = '';
    if (sb) sb.style.display = '';
    if (sc) sc.style.display = 'none';
  }
  modal.classList.add('show');
  document.body.style.overflow = 'hidden';
  if (id === 'loginModal') initConditionalPasskeyLogin();
  if (firstInteractive) {
    firstInteractive.focus();
  }
  modal.addEventListener('focusin', function(e) { if (!modal.contains(e.target)) e.target.focus(); });
}

function closeModal(id) {
  var el = document.getElementById(id);
  el.classList.remove('show');
  document.body.style.overflow = '';
  // Fehler-Anzeigen zurücksetzen
  _clearFieldErrors(el);
  if (id === 'loginModal' && _conditionalAbort) {
    _conditionalAbort.abort();
    _conditionalAbort = null;
  }
}

function closeModalOnOverlay(e) {
  if (e.target.classList.contains('modal-overlay')) {
    closeModal(e.target.id);
  }
}

// ========== USER MENU ==========
// Das Menü sagt jetzt, ob es offen ist (`aria-expanded`), schließt mit
// Escape und gibt den Fokus an den Avatar zurück. Vorher war es per Tastatur
// zu öffnen, aber nicht wieder zu verlassen — und ein Screenreader erfuhr
// nicht, dass sich etwas geöffnet hatte.
function _userMenuSetzen(offen) {
  const menu = document.getElementById('userMenu');
  const avatar = document.getElementById('avatarBtn');
  if (!menu) return;
  menu.classList.toggle('show', !!offen);
  if (avatar) avatar.setAttribute('aria-expanded', offen ? 'true' : 'false');
}

function toggleUserMenu() {
  const menu = document.getElementById('userMenu');
  const offen = !menu.classList.contains('show');
  _userMenuSetzen(offen);
  if (offen) {
    // Der erste SICHTBARE Knopf — nicht der erste im DOM: der liegt beim
    // Planer im versteckten Abschnitt „Mein Geschäft", und dorthin kann der
    // Fokus nicht. Er blieb dann still am Avatar stehen.
    const erster = [...menu.querySelectorAll('button')].find((b) => b.offsetParent !== null);
    if (erster) erster.focus();
  }
}

// Close menu on outside click
document.addEventListener('click', (e) => {
  const menu = document.getElementById('userMenu');
  const avatar = document.getElementById('avatarBtn');
  if (!menu.contains(e.target) && !avatar.contains(e.target)) {
    _userMenuSetzen(false);
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const menu = document.getElementById('userMenu');
  if (!menu || !menu.classList.contains('show')) return;
  _userMenuSetzen(false);
  const avatar = document.getElementById('avatarBtn');
  if (avatar) avatar.focus();
});

// ========== TOAST ==========
var _toastTimer = null;
function showToast(message, icon = 'check_circle') {
  const toast = document.getElementById('toast');
  document.getElementById('toastMessage').textContent = message;
  document.getElementById('toastIcon').textContent = icon;
  toast.classList.add('show');
  if (_toastTimer) clearTimeout(_toastTimer);
  _toastTimer = setTimeout(function() {
    toast.classList.remove('show');
    _toastTimer = null;
  }, 3000);
}

// ========== QA SUPPORT BOT (tokenfrei / muster-basiert) ==========
var _qaBotOpenedOnce = false;
var _qaAnswerCursor = 0;

var QA_TOPICS = [
  {
    id: 'login',
    icon: 'login',
    triggers: ['login', 'anmelden', 'einloggen', 'konto', 'passwort', 'email', 'e-mail', 'code', 'bestätigen', 'bestaetigen', 'registrierung'],
    replies: [
      'Ich prüfe zuerst den Zugangspfad: E-Mail, Passwort, Bestätigungscode und Passkey. Wenn du gerade festhängst, starte am besten direkt bei der Anmeldung neu.',
      'Klingt nach Zugang oder Verifizierung. Ich kann dich direkt zur Anmeldung, Registrierung oder zum Passwort-Reset bringen.',
      'Bei Login-Problemen ist der schnellste Weg: anmelden, dann Code bestätigen. Wenn ein Code abgelaufen ist, neu senden lassen.'
    ],
    actions: [
      { label: 'Anmelden', icon: 'login', kind: 'modal', target: 'loginModal' },
      { label: 'Registrieren', icon: 'person_add', kind: 'modal', target: 'registerModal' },
      { label: 'Passwort vergessen', icon: 'lock_reset', kind: 'modal', target: 'forgotModal' },
      { label: 'Support kontaktieren', icon: 'support_agent', kind: 'page', target: 'contact' }
    ]
  },
  {
    id: 'board',
    icon: 'view_kanban',
    triggers: ['board', 'planungsboard', 'planung', 'projekt', 'karte', 'geplant', 'baustein', 'paket', 'ablauf'],
    replies: [
      'Das Planungsboard ist deine Kommandozentrale: Bausteine sammeln, Pakete planen, Dienstleister kontaktieren und den Status verfolgen.',
      'Wenn es um Planung geht, ist das Board der richtige Ort. Dort kannst du Bausteine einzeln nutzen oder mehrere Angebote als Paket strukturieren.',
      'Ich leite dich ins Board. Falls du etwas bestimmtes gesucht hast, starte dort mit dem Projekt und füge passende Bausteine hinzu.'
    ],
    actions: [
      { label: 'Zum Board', icon: 'view_kanban', kind: 'page', target: 'board' },
      { label: 'Angebote suchen', icon: 'search', kind: 'page', target: 'browse' },
      { label: 'Nachrichten öffnen', icon: 'forum', kind: 'page', target: 'messages' }
    ]
  },
  {
    id: 'listing',
    icon: 'storefront',
    triggers: ['inserat', 'angebot', 'dienstleister', 'anbieter', 'erstellen', 'veröffentlichen', 'veroeffentlichen', 'bearbeiten', 'listing'],
    replies: [
      'Für Inserate gibt es zwei Wege: neues Inserat erstellen oder deine bestehenden Inserate prüfen.',
      'Wenn du Dienstleister bist, kannst du dein Angebot als Inserat veröffentlichen und später im Profil oder unter Meine Inserate kontrollieren.',
      'Ich bringe dich dorthin, wo du dein Angebot anlegen oder prüfen kannst. Achte auf klare Bilder, Preis und Leistungsumfang.'
    ],
    actions: [
      { label: 'Inserat erstellen', icon: 'add_circle', kind: 'page', target: 'create-listing' },
      { label: 'Meine Inserate', icon: 'storefront', kind: 'page', target: 'my-listings' },
      { label: 'Profil prüfen', icon: 'person', kind: 'page', target: 'profile' }
    ]
  },
  {
    id: 'payment',
    icon: 'payments',
    triggers: ['stripe', 'zahlung', 'bezahlen', 'auszahlung', 'konto', 'iban', 'connect', 'buchung', 'rechnung', 'apple pay', 'kreditkarte'],
    replies: [
      'Für Zahlungen und Auszahlungen ist Stripe zuständig. Als Dienstleister brauchst du ein verbundenes Auszahlungskonto in den Einstellungen.',
      'Bei Zahlungsfragen prüfe zuerst: Stripe-Konto verbunden, Buchung nicht eigenes Inserat, und Testmodus/Live-Modus korrekt.',
      'Ich schicke dich in die Zahlungs-/Auszahlungs-Einstellungen. Dort siehst du, ob Stripe Connect noch offen ist.'
    ],
    actions: [
      { label: 'Auszahlungs-Konto', icon: 'account_balance', kind: 'page', target: 'settings' },
      { label: 'Board-Zahlungen', icon: 'paid', kind: 'page', target: 'board' },
      { label: 'Support kontaktieren', icon: 'support_agent', kind: 'page', target: 'contact' }
    ]
  },
  {
    id: 'search',
    icon: 'travel_explore',
    triggers: ['suchen', 'suche', 'finden', 'dj', 'catering', 'fotograf', 'location', 'musik', 'event', 'hochzeit', 'geburtstag'],
    replies: [
      'Ich würde mit der Suche starten und dann nach Kategorie oder Region eingrenzen. Gute Treffer kannst du direkt ins Board übernehmen.',
      'Für Dienstleister-Suche: erst Kategorie, dann Region, dann Favorit oder Board. So verlierst du nichts.',
      'Wenn du konkrete Bausteine suchst, öffne die Suche und filtere nach Dienstleistung, Ort und Budget.'
    ],
    actions: [
      { label: 'Suche öffnen', icon: 'search', kind: 'page', target: 'browse' },
      { label: 'Feed ansehen', icon: 'dynamic_feed', kind: 'page', target: 'aktuelles' },
      { label: 'Board planen', icon: 'view_kanban', kind: 'page', target: 'board' }
    ]
  },
  {
    id: 'messages',
    icon: 'forum',
    // „anschreiben" und „kontaktieren" fehlten. Gemessen an echten Sätzen
    // landete „Wie schreibe ich einen Anbieter an?" deshalb bei `listing` —
    // `anbieter` ist dort ein Auslöser und traf als einziger. Wer jemanden
    // anschreiben will, bekam „Inserat erstellen" angeboten.
    triggers: ['nachricht', 'chat', 'kontakt', 'anfrage', 'antwort', 'kommunikation', 'support',
      // Wortstämme, nicht Vollformen: geprüft wird, ob der Auslöser IM Satz
      // vorkommt — „kontaktieren" steht nicht in „kontaktiere".
      'anschreib', 'kontaktier', 'schreibe ich', 'erreiche ich'],
    replies: [
      'Für laufende Abstimmungen ist der Nachrichtenbereich richtig. Für Plattform-Support gehe zu Kontakt & Support.',
      'Wenn du mit einem Dienstleister sprechen willst, öffne Nachrichten. Wenn Eventbörse helfen soll, nimm Kontakt & Support.',
      'Ich unterscheide kurz: Chat mit Nutzern läuft über Nachrichten, Plattformhilfe über Kontakt.'
    ],
    actions: [
      { label: 'Nachrichten', icon: 'forum', kind: 'page', target: 'messages' },
      { label: 'Kontakt & Support', icon: 'support_agent', kind: 'page', target: 'contact' }
    ]
  },
  {
    id: 'radar',
    icon: 'radar',
    triggers: ['radar', 'radius', 'umkreis', 'umgebung', 'unterwegs', 'reise', 'berlin fahren', 'in der nähe', 'in der naehe'],
    replies: [
      'Im Radar wählst du eine Stadt oder gibst freiwillig deinen Standort frei. Danach siehst du Events und Dienstleister nach Entfernung und kannst den Radius bis 250 km erweitern.',
      'Für eine Reise in eine andere Stadt: Öffne Aktuelles, wähle Radar, stelle die Zielstadt ein und passe den Radius an. Der genaue Standort bleibt im Browser.'
    ],
    actions: [
      { label: 'Radar öffnen', icon: 'radar', kind: 'page', target: 'aktuelles', data: 'radar' },
      { label: 'Suche öffnen', icon: 'search', kind: 'page', target: 'browse' }
    ]
  },
  {
    id: 'business',
    icon: 'insights',
    triggers: ['business', 'cockpit', 'umsatz', 'einnahmen', 'statistik', 'steuer', 'steuern', 'pdf', 'rechnung', 'rechnungen', 'auftrag'],
    replies: [
      'Oben auf der Seite „Aufträge" siehst du Auftragsvolumen, Auszahlungen, offene Aufträge und Rechnungs-PDFs. Dort pflegst du auch Kleinunternehmerstatus, Steuersatz und Rechnungspräfix.',
      'Deine Plattformbuchungen werden im Business-Cockpit zu Umsatz, Pipeline und PDF-Abrechnungen zusammengeführt. Steuerangaben kannst du direkt dort speichern.'
    ],
    actions: [
      { label: 'Aufträge', icon: 'assignment', kind: 'page', target: 'auftraege' },
      { label: 'Steuern & Rechnungen', icon: 'insights', kind: 'page', target: 'business' },
      { label: 'Auszahlungen', icon: 'account_balance', kind: 'page', target: 'settings' }
    ]
  },
  {
    id: 'collaboration',
    icon: 'handshake',
    triggers: ['partnerschaft', 'partner', 'zusammenarbeit', 'arbeitet zusammen', 'referenz', 'empfehlung', 'connection'],
    replies: [
      'Unter „Arbeitet zusammen mit“ kannst du eine echte Zusammenarbeit anfragen. Sie wird erst öffentlich, wenn der andere Dienstleister bestätigt – so bleibt die Referenz glaubwürdig.',
      'Bestätigte Partner schaffen Vertrauen und werden bei passenden Angeboten als Netzwerk vorgeschlagen. Offene Anfragen findest du im eigenen Profil.'
    ],
    actions: [
      { label: 'Mein Profil', icon: 'person', kind: 'page', target: 'profile' },
      { label: 'Benachrichtigungen', icon: 'notifications', kind: 'page', target: 'notifications' }
    ]
  },
  {
    id: 'media',
    icon: 'auto_awesome',
    triggers: ['bild', 'bilder', 'foto', 'fotos', 'galerie', 'portfolio', 'motiv', 'ki bild', 'profilbild'],
    replies: [
      'Eigene Uploads und neue Motive werden deinem Account zugeordnet. Im Business-Cockpit kannst du ein einzigartiges Markenmotiv entwerfen und direkt ins Portfolio oder als Profilbild übernehmen.',
      'Deine Bilder pflegst du im Profil. Für einen schnellen individuellen Entwurf gibt es zusätzlich das Smart Media Studio im Business-Cockpit.'
    ],
    actions: [
      { label: 'Media Studio', icon: 'auto_awesome', kind: 'page', target: 'business' },
      { label: 'Profil bearbeiten', icon: 'photo_library', kind: 'page', target: 'profile' }
    ]
  },
  {
    id: 'safechat',
    icon: 'shield',
    triggers: ['telefonnummer', 'adresse teilen', 'mailadresse', 'außerhalb', 'ausserhalb', 'kontaktdaten', 'whatsapp'],
    replies: [
      'Zum Schutz beider Seiten blockiert Eventbörse Telefonnummern, E-Mail-Adressen, Anschriften, externe Links und Messenger im Chat. Nutzt Nachrichten, Angebot und Buchung vollständig auf der Plattform.',
      'Kontaktdaten außerhalb der Plattform sind im Nutzerchat nicht erlaubt. So bleiben Absprachen, Zahlungen und Nachweise geschützt und nachvollziehbar.'
    ],
    actions: [
      { label: 'Nachrichten', icon: 'forum', kind: 'page', target: 'messages' },
      { label: 'Sicherheitsinfos', icon: 'policy', kind: 'page', target: 'community' }
    ]
  },
  {
    id: 'legal',
    icon: 'policy',
    triggers: ['agb', 'datenschutz', 'recht', 'impressum', 'widerruf', 'cookie', 'cookies', 'melden', 'dsa', 'sicherheit'],
    replies: [
      'Für rechtliche Infos leite ich dich direkt zur passenden Seite. Wenn es um einen konkreten Inhalt geht, nutze zusätzlich den Supportkontakt.',
      'Rechtsthemen sollten sauber nachvollziehbar sein. Ich kann dich zu Datenschutz, AGB, Impressum oder Meldeweg bringen.',
      'Ich gebe hier keine Rechtsberatung, aber ich bringe dich zur passenden Eventbörse-Infoseite.'
    ],
    actions: [
      { label: 'Datenschutz', icon: 'privacy_tip', kind: 'page', target: 'datenschutz' },
      { label: 'AGB', icon: 'description', kind: 'page', target: 'agb' },
      { label: 'Impressum', icon: 'badge', kind: 'page', target: 'impressum' },
      { label: 'Meldeweg', icon: 'flag', kind: 'page', target: 'dsa' }
    ]
  }
];

/* ══════════════════════════════════════════════════════════════════
   WISSENSBASIS (Vault → Website)  ·  Impuls 5 aus vault/00-Kern/Wissensstroeme
   ------------------------------------------------------------------
   assets/eb-knowledge.json wird aus dem Obsidian-Vault erzeugt und enthält
   AUSSCHLIESSLICH Notizen mit `share: public` (siehe
   vault/00-Kern/Sicherheits-Klassifikation.md). Sowohl der QA-Bot als auch
   der Board-Planungs-Assistent befragen dieselbe Basis — dadurch hat die
   Seite auf deutlich mehr Fragen eine fundierte Antwort statt eines
   allgemeinen Fallbacks.
   Läuft rein lokal im Browser: Laden = eine statische JSON-Datei, die Suche
   ist ein kleines Keyword-Ranking. Keine externe KI, keine Tokens.
   ══════════════════════════════════════════════════════════════════ */
var _ebKb = null;          // { entries: [...] } sobald geladen
var _ebKbState = 'idle';   // idle | loading | ready | failed
var _ebKbMiss = [];        // Impuls 6: Fragen ohne Treffer (Wissenslücken)

function _ebKbLoad() {
  if (_ebKbState === 'loading' || _ebKbState === 'ready') return;
  _ebKbState = 'loading';
  // Basis-URL über `ebAssetUrl()` — EINMAL beim Laden bestimmt.
  //
  // Hier stand die Auflösung selbst, mit dem Kommentar, sie funktioniere
  // „auch auf Unterrouten wie /detail/10010". Die Absicht war richtig, die
  // Umsetzung nicht: `tag.src` wird gegen `document.baseURI` gerechnet, und
  // `pushState` verschiebt den. Auf /detail/10010 ging die Anfrage an
  // /detail/assets/eb-knowledge.json — der KI-Bot stand ohne Wissen da.
  // Begründung und Messung: `EB_THEME_BASIS` in `core/00-basis.js`.
  var url = ebAssetUrl('assets/eb-knowledge.json');
  fetch(url, { credentials: 'same-origin' })
    .then(function(r) { if (!r.ok) throw new Error('kb'); return r.json(); })
    .then(function(kb) {
      _ebKb = (kb && Array.isArray(kb.entries)) ? kb : null;
      _ebKbState = _ebKb ? 'ready' : 'failed';
    })
    .catch(function() { _ebKbState = 'failed'; });
}

var _EB_KB_STOP = ['und','oder','der','die','das','den','dem','ein','eine','ist','sind','wie','was','wer',
  'wo','wann','warum','kann','ich','mir','mich','mein','meine','für','mit','von','auf','aus','bei','zum',
  'zur','man','sich','nicht','nur','man','habe','hab','soll','muss','wird','werden','wenn','dann','denn',
  // Füllverben in Fragen — sonst gewinnt „…funktioniert nicht" jede „Wie funktioniert X?"-Frage
  'funktioniert','funktionieren','funktionierts','geht','gehts','macht','machen','erklär','erkläre',
  'erklaer','erklaere','sagen','sag','bitte','eigentlich','genau','überhaupt','ueberhaupt',
  // Frage-Modifikatoren ohne eigenen Inhalt („Wie hoch/viel/lange …")
  'hoch','viel','viele','lange','oft','weit','groß','gross',
  // Anrede und Füllwörter aus umgangssprachlichen Fragen („was nehmt ihr an …")
  'ihr','euch','uns','an','in','im','es','auch','noch','schon','mal','dauert','nehmt','krieg',
  'kriege','kriegt','denn','so','als','meiner','meinem','meinen','wieviel'];

/* Trennbare Verben: „Wie melde ich mich an?" meint Registrieren, nicht
   Melden — als Wörter allein sähe die Suche nur „melde". */
var _EB_KB_PHRASEN = [
  [/\bmelde\b(.*)\ban\b/g, ' registriere $1 '],
  [/\bstelle\b(.*)\bein\b/g, ' erstelle $1 '],
  [/\bsage\b(.*)\bab\b/g, ' stornieren $1 '],
  [/\bwie ?viel geld\b/g, ' budget '],
  [/\bkomm\w* nicht (mehr )?(in|rein)\b/g, ' passwort vergessen ']
];

function _ebKbTokens(text) {
  var t = String(text || '').toLowerCase();
  _EB_KB_PHRASEN.forEach(function(p) { t = t.replace(p[0], p[1]); });
  return t
    .replace(/[^a-zäöüß0-9\s-]/g, ' ')
    .split(/\s+/)
    // ab 2 Zeichen, damit Fachbegriffe wie „dj" nicht verloren gehen
    .filter(function(w) { return w.length >= 2 && _EB_KB_STOP.indexOf(w) === -1; });
}

/** Grober deutscher Wortstamm — fängt Beugungen ab (kostet→kost, Zahlungen→zahlung). */
function _ebKbStem(w) {
  if (w.length <= 4) return w;
  return w.replace(/(ungen|ende|erin|keit|heit|ung|est|ern|em|en|er|es|et|st|e|n|s|t)$/, '');
}

/* Alltagswörter → Wörter, die in der Wissensbasis stehen.
   Gemessen mit `node scripts/wissen-messen.mjs`: Nutzer schreiben „Anzeige",
   die Notizen „Inserat"; Nutzer „absagen", die Notizen „stornieren". Ohne
   diese Brücke findet die Suche nichts und die Frage geht ins Leere — oder,
   wo ein Modell angeschlossen ist, an das Modell, das dafür Tokens kostet. */
var _EB_KB_SYN = {
  anzeige: ['inserat'], anzeigen: ['inserat'], annonce: ['inserat'], aufgeben: ['erstelle'],
  online: ['erstelle'], ändern: ['bearbeite'], aendern: ['bearbeite'], entfernen: ['lösche'],
  absagen: ['stornieren', 'stornierung'], absage: ['stornierung'], abgesagt: ['stornierung'],
  zurück: ['rückerstattung'], erstattung: ['rückerstattung'],
  quittung: ['rechnung'], beleg: ['rechnung'],
  auszahlung: ['ausgezahlt'], überweisung: ['ausgezahlt'], honorar: ['ausgezahlt'],
  prozent: ['provision'], kommission: ['provision'], anteil: ['provision'],
  bezahlt: ['zahlt'], zahlungsmethoden: ['bezahle'], zahlungsarten: ['bezahle'], paypal: ['bezahle'],
  account: ['konto'], profil: ['konto'], login: ['passwort'], einloggen: ['passwort'],
  handynummer: ['telefonnummer'], nummer: ['telefonnummer'], handy: ['telefonnummer'],
  seriös: ['vertrauenswürdige'], seriöse: ['vertrauenswürdige'], vertrauen: ['vertrauenswürdige'],
  betrug: ['verdächtigen'], betrüger: ['verdächtigen'], fake: ['verdächtigen'], scam: ['verdächtigen'],
  merken: ['speichere'], favoriten: ['speichere'], merkliste: ['speichere'],
  weihnachtsfeier: ['firmenfeier'], firma: ['firmenfeier'], betriebsfeier: ['firmenfeier'],
  geburtstagsparty: ['geburtstag'], party: ['geburtstag'], heirat: ['hochzeit'],
  kunden: ['anfragen'], aufträge: ['anfragen'], schreibe: ['kontaktiere'], schreiben: ['kontaktiere'],
  nachrichten: ['unterhaltungen'], postfach: ['unterhaltungen'],
  iphone: ['app'], ios: ['app'],
  cookie: ['cookies'], tracking: ['cookies'],
  stadt: ['region'], ort: ['region'], gegend: ['region'],
  keinen: ['nichts'], keine: ['nichts'], kein: ['nichts'],
  code: ['bestätigungscode'], anbieter: ['dienstleister'],
  registrieren: ['registriere'], anmelden: ['registriere'], konto_anlegen: ['registriere']
};

/** Ein Fragewort und die Wörter, für die es steht. */
function _ebKbVarianten(w) {
  return [w].concat(_EB_KB_SYN[w] || []);
}

/** Wie gut trifft EIN Wort einen Abschnitt? 0 = gar nicht. */
function _ebKbWortWert(w, e, hay, head) {
  var keys = e.keys || [];
  // Kurze Wörter nur als ganzes Wort werten — sonst trifft „hoch" die
  // „Hochzeit" und eine Off-Topic-Frage bekommt eine Scheinantwort.
  var whole = function(h) {
    if (w.length >= 6) return h.indexOf(w) !== -1;
    return new RegExp('(^|[^a-zäöüß])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-zäöüß]|$)').test(h);
  };
  if (whole(head)) return 6;
  if (keys.indexOf(w) !== -1) return 4;
  if (whole(hay)) return 2;
  // Beugung abfangen: „kostet" ~ „Kosten"
  var stem = _ebKbStem(w);
  var frag = (stem.length >= 4 && hay.indexOf(stem) !== -1) ? stem : '';
  // Komposita über Präfixe: „provisionsregelung" ~ „Provision"
  if (!frag && w.length >= 8) {
    for (var L = w.length - 1; L >= 6 && !frag; L--) {
      if (hay.indexOf(w.slice(0, L)) !== -1) frag = w.slice(0, L);
    }
  }
  if (!frag) return 0;
  // Lange, spezifische Wörter sind ein starkes Signal — und noch stärker,
  // wenn sie in der Überschrift des Abschnitts stecken.
  return head.indexOf(frag) !== -1 ? 5 : (w.length >= 8 ? 4 : 1.5);
}

/** Beste Wissens-Abschnitte zu einer Frage (Keyword-Ranking, lokal). */
function _ebKbSearch(query, limit) {
  if (_ebKbState !== 'ready' || !_ebKb) return [];
  var qs = _ebKbTokens(query);
  if (!qs.length) return [];
  var entries = _ebKb.entries;
  // Pro Abschnitt und Fragewort den besten Wert über alle Varianten.
  var tabelle = entries.map(function(e) {
    var hay = (e.title + ' ' + e.heading + ' ' + e.text).toLowerCase();
    var head = (e.heading || '').toLowerCase();
    return qs.map(function(w) {
      var best = 0;
      _ebKbVarianten(w).forEach(function(v) {
        // Eine Synonym-Brücke zählt etwas weniger als das Wort selbst.
        var wert = _ebKbWortWert(v, e, hay, head) * (v === w ? 1 : 0.9);
        if (wert > best) best = wert;
      });
      return best;
    });
  });
  // Seltene Wörter entscheiden, häufige kaum: „Geld" steht in vielen
  // Abschnitten, „Quittung" in einem. Ohne diese Gewichtung gewann bei
  // „ich komme nicht mehr in mein Konto" der Abschnitt mit dem meisten „Geld".
  var N = entries.length;
  var gewicht = qs.map(function(_, i) {
    var df = 0;
    tabelle.forEach(function(z) { if (z[i] >= 4) df++; });
    var w = Math.log(1 + N / Math.max(1, df)) / Math.log(1 + N / 4);
    return Math.min(1.5, Math.max(0.6, w));
  });
  // Fragewort als leiser Hinweis: „Wo sind meine Nachrichten?" sucht den
  // Abschnitt „Wo finde ich …", nicht „Kann ich Nachrichten löschen?".
  var frageWort = (String(query).toLowerCase().match(/[a-zäöüß]+/) || [''])[0];
  // „wie" fehlt bewusst: damit beginnt fast jede Überschrift, es unterscheidet nichts.
  var FRAGEWOERTER = ['wo', 'wann', 'warum', 'was', 'wer', 'kann', 'gibt', 'woran', 'wozu'];
  var scored = [];
  entries.forEach(function(e, j) {
    var score = 0, hits = 0;
    tabelle[j].forEach(function(wert, i) {
      if (wert > 0) { score += wert * gewicht[i]; hits++; }
    });
    if (!hits) return;
    // Abdeckung belohnen: viele der Frage-Wörter gefunden = relevanter
    score *= (0.5 + hits / qs.length);
    if (FRAGEWOERTER.indexOf(frageWort) !== -1 &&
        (e.heading || '').toLowerCase().indexOf(frageWort + ' ') === 0) score += 1;
    scored.push({ e: e, score: score, hits: hits });
  });
  scored.sort(function(a, b) { return b.score - a.score; });
  return scored.slice(0, limit || 3);
}

/** Reicht der beste Treffer als echte Antwort? */
function _ebKbGoodHit(query) {
  var r = _ebKbSearch(query, 1);
  if (!r.length) return null;
  var qs = _ebKbTokens(query);
  var need = qs.length <= 2 ? 1 : 2;
  if (r[0].hits < need || r[0].score < 5) return null;
  return r[0].e;
}

/** Alle erklärbaren Themen (Notiztitel) mit ihren Fragen — für „Was kannst du erklären?". */
function _ebKbTopics() {
  if (_ebKbState !== 'ready' || !_ebKb) return [];
  var byTitle = {};
  _ebKb.entries.forEach(function(e) {
    // Themenliste = nutzerseitige Hilfe-Notizen. Feature-/Flow-Doku bleibt als
    // Antwortquelle nutzbar, taucht aber nicht als „Thema" auf.
    if (String(e.source || '').indexOf('10-Produkt/Wissen/') !== 0) return;
    if (!byTitle[e.title]) byTitle[e.title] = [];
    if (e.heading) byTitle[e.title].push(e.heading);
  });
  return Object.keys(byTitle).map(function(title) {
    return { title: title, questions: byTitle[title] };
  });
}

/** Ähnliche Fragen vorschlagen, wenn kein sicherer Treffer da ist. */
function _ebKbSuggestions(query, n) {
  return _ebKbSearch(query, n || 3)
    .filter(function(r) { return r.e.heading; })
    .map(function(r) { return r.e.heading; });
}

/** Wissenslücke merken (Impuls 6). */
function _ebKbNoteMiss(q) {
  try {
    if (!q) return;
    _ebKbMiss.push({ q: String(q).slice(0, 140), t: Date.now() });
    if (_ebKbMiss.length > 50) _ebKbMiss.shift();
    ebSpeichern('eb_kb_misses', JSON.stringify(_ebKbMiss));
  } catch (e) {}
}

var QA_FALLBACK = {
  id: 'fallback',
  icon: 'support_agent',
  replies: [
    'Ich bin noch nicht sicher, was du meinst. Ich kann dich aber direkt zu den wichtigsten Bereichen bringen.',
    'Ich habe dafür keinen eindeutigen Treffer. Wähle einen der nächsten Wege, dann bist du schneller am Ziel.',
    'Hilf mir mit einem Wort wie Login, Board, Inserat, Zahlung oder Suche. Bis dahin zeige ich dir die sinnvollsten Abkürzungen.'
  ],
  actions: [
    { label: 'Suche', icon: 'search', kind: 'page', target: 'browse' },
    { label: 'Board', icon: 'view_kanban', kind: 'page', target: 'board' },
    { label: 'Kontakt', icon: 'support_agent', kind: 'page', target: 'contact' },
    { label: 'Anmelden', icon: 'login', kind: 'modal', target: 'loginModal' }
  ]
};

function _qaNormalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss');
}

function _qaPick(list, seed) {
  if (!list || !list.length) return '';
  var n = 0;
  var s = String(seed || '') + ':' + _qaAnswerCursor++;
  for (var i = 0; i < s.length; i++) n = (n + s.charCodeAt(i) * (i + 3)) % 997;
  return list[n % list.length];
}

function _qaFindTopic(text) {
  var q = _qaNormalize(text);
  if (!q) return QA_FALLBACK;
  var best = null;
  var bestScore = 0;
  var bestLaengster = 0;
  QA_TOPICS.forEach(function(topic) {
    var score = 0;
    var laengster = 0;
    topic.triggers.forEach(function(t) {
      var key = _qaNormalize(t);
      if (q.indexOf(key) !== -1) {
        score += key.length > 5 ? 3 : 2;
        if (key.length > laengster) laengster = key.length;
      }
    });
    // Bei Gleichstand gewinnt der LAENGSTE wirklich getroffene Ausloeser.
    // Vorher entschied die Reihenfolge im Array, also der Zufall der
    // Sortierung: „Wie schreibe ich einen Anbieter an?" traf `anbieter`
    // (listing) und `schreibe ich` (messages) mit je 3 Punkten und landete
    // beim Inserat — der Fragende bekam „Inserat erstellen" angeboten.
    if (score > bestScore || (score === bestScore && score > 0 && laengster > bestLaengster)) {
      bestScore = score;
      bestLaengster = laengster;
      best = topic;
    }
  });
  return best || QA_FALLBACK;
}

/**
 * Traegt die gefragte Kategorie in den Such-Knopf — oder laesst alles, wie es ist.
 *
 * ── Der Befund (01.10.2026, vom Inhaber gemeldet) ─────────────────────
 * „Zeige alle DJ auf" beantwortete der Bot richtig und bot darunter
 * „Suche öffnen" an. Im echten Browser gemessen trug dieser Knopf
 * `data-data=""`, lief also auf `navigateTo('browse', null)` — und
 * `browse` IST die Landeseite. Der Fragende stand danach auf derselben
 * Seite wie vorher, mit allen 21 Inseraten und ohne markierten Chip.
 *
 * Die ganze Kette war dabei fertig: `_guideCategoryFor()` erkennt den
 * Satz (gemessen: `dj`), `runQaAction` reicht `daten` an `navigateTo`
 * weiter (seit dem 15.09. fuer den Radar), und `navigateTo('browse','dj')`
 * filtert seit dem 01.10. wirklich. **Es fehlte allein die Verbindung** —
 * dieselbe Klasse wie die Hochzeit-Bausteine, der Aktivitaeten-Bestand
 * neben der erfundenen Terminliste und der Storno-Vorgang ohne Knopf.
 *
 * ── Fuenf Entscheidungen ──────────────────────────────────────────────
 * 1 · NUR `browse`. `aktuelles` nimmt einen Kanal (`radar`), `board` ein
 *     Projekt — eine Kategorie dorthin zu reichen waere ein Knopf, der
 *     woandershin fuehrt, als er verspricht.
 * 2 · NUR ohne eigenes `data`. „Radar öffnen" traegt seinen Unterkanal
 *     schon; ihn zu ueberschreiben nimmt dem Knopf sein Ziel.
 * 3 · EINE KOPIE, nie das Original. `topic.actions` sind modulweite
 *     Konstanten, die JEDE spaetere Antwort wiederverwendet. Wer sie
 *     beschreibt, vergiftet sie dauerhaft: die naechste Frage nach dem
 *     Impressum bekaeme den DJ-Filter mit.
 * 4 · BESCHRIFTUNG UND ZIEL WANDERN ZUSAMMEN. Der Knopf heisst dann
 *     „DJ & Musik suchen", und das Wort kommt aus derselben Tabelle wie
 *     der Filter — nicht aus einer zweiten Liste in dieser Datei.
 * 5 · WEISSLISTE. Der Schluessel landet in einem `onclick`-Attribut.
 *     `_guideCategoryFor` liefert zwar nur Tabellenschluessel, aber eine
 *     Wache, die auch bei einem erfundenen Argument traegt, ist die
 *     einzige, die man nicht nachrechnen muss — dieselbe Begruendung wie
 *     beim `pi_…`-Knopf des Stornos.
 *
 * KEIN `typeof`-Schutz auf den Helfern: alle drei sind Funktions- bzw.
 * `const`-Deklarationen desselben verketteten Skripts. Ein `typeof` auf
 * eine `const` WIRFT in der TDZ, statt `'undefined'` zu liefern — genau
 * daran war der Ersatzzweig in `_getNavAiCategories()` toter Code.
 */
function _qaAktionenMitKategorie(actions, kategorie) {
  if (!actions || !actions.length || !kategorie) return actions;
  if (!ebKategorieBekannt(kategorie)) return actions;

  var eintrag = null;
  AI_CATEGORIES.forEach(function (c) { if (c.key === kategorie) eintrag = c; });
  if (!eintrag) return actions;

  return actions.map(function (action) {
    if (action.kind !== 'page' || action.target !== 'browse' || action.data) return action;
    // Flache Kopie: das Original bleibt unberuehrt (Entscheidung 3).
    return {
      label: eintrag.label + ' suchen',
      icon: eintrag.icon,
      kind: 'page',
      target: 'browse',
      data: kategorie
    };
  });
}

function _qaRenderActions(actions) {
  if (!actions || !actions.length) return '';
  return '<div class="eb-qa-actions">' + actions.map(function(action) {
    var kind = String(action.kind || '').replace(/[^a-z_-]/gi, '');
    var target = String(action.target || '').replace(/[^a-z0-9_-]/gi, '');
    // Ein Unterkanal (z. B. `aktuelles/radar`) war bisher unerreichbar: die
    // Aktion reichte nur `target` weiter, und `navigateTo('aktuelles')`
    // landet auf „Für dich". Der Knopf „Radar öffnen" hat deshalb NIE zum
    // Radar geführt — gemeldet am 15.09.2026.
    var daten = String(action.data || '').replace(/[^a-z0-9_-]/gi, '');
    return '<button type="button" class="eb-qa-action" data-kind="' + kind + '" data-target="' + target + '"'
      + (daten ? ' data-data="' + daten + '"' : '')
      + ' onclick="runQaAction(this.dataset.kind,this.dataset.target,this.dataset.data)">' +
      '<span class="material-icons-round">' + _escHtml(action.icon || 'arrow_forward') + '</span>' +
      _escHtml(action.label || 'Öffnen') +
    '</button>';
  }).join('') + '</div>';
}

function _qaAddMessage(role, text, actions) {
  var box = document.getElementById('qaMessages');
  if (!box) return;
  var row = document.createElement('div');
  row.className = 'eb-qa-msg ' + (role === 'user' ? 'user' : 'bot');
  row.innerHTML =
    '<div class="eb-qa-bubble">' + _escHtml(text) + '</div>' +
    (role === 'bot' ? _qaRenderActions(actions) : '');
  box.appendChild(row);
  box.scrollTop = box.scrollHeight;
}

function _qaWelcomeText() {
  var role = currentUser ? (currentUser.role || currentUser.baseRole || 'Mitglied') : 'Gast';
  return _qaPick([
    'Hi, ich bin dein Eventbörse-Assistent. Frag mich zu Planung, Radar, Buchung, Partnerschaften, Rechnungen oder deinem Profil.',
    'Willkommen! Beschreibe kurz, was du vorhast – ich erkläre den passenden Ablauf und bringe dich direkt dorthin.',
    'Ich helfe dir bei deinem nächsten Schritt auf Eventbörse. Du bist gerade als ' + role + ' unterwegs.'
  ], role + Date.now());
}

function openQaBot() {
  var panel = document.getElementById('qaPanel');
  var btn = document.getElementById('qaLauncher');
  var input = document.getElementById('qaInput');
  if (!panel || !btn) return;
  _ebKbLoad(); // Wissensbasis beim Öffnen laden (einmalig, still)
  // Memoji-Nicken (styles.css, ebMemojiNicken): einmal je Öffnen. Klasse
  // neu setzen, damit es auch beim zweiten Öffnen wieder nickt.
  btn.classList.remove('is-nicken');
  void btn.offsetWidth;
  btn.classList.add('is-nicken');
  setTimeout(function() { btn.classList.remove('is-nicken'); }, 700);
  panel.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
  if (!_qaBotOpenedOnce) {
    _qaAddMessage('bot', _qaWelcomeText(), [
      { label: 'Login', icon: 'login', kind: 'modal', target: 'loginModal' },
      { label: 'Board', icon: 'view_kanban', kind: 'page', target: 'board' },
      { label: 'Suche', icon: 'search', kind: 'page', target: 'browse' }
    ]);
    _qaBotOpenedOnce = true;
  }
  // Beim ersten Öffnen ohne Wahl erscheint die Figurenauswahl (ui/33). Dann
  // gehört der Fokus ihr, nicht dem Eingabefeld.
  if (typeof ebAssistentFigurBeimOeffnen === 'function') ebAssistentFigurBeimOeffnen();
  setTimeout(function() {
    var wahl = document.getElementById('qaFigurWahl');
    if (input && (!wahl || wahl.hidden)) input.focus();
  }, 80);
}

function closeQaBot() {
  var panel = document.getElementById('qaPanel');
  var btn = document.getElementById('qaLauncher');
  if (panel) panel.hidden = true;
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

function toggleQaBot() {
  var panel = document.getElementById('qaPanel');
  if (!panel || panel.hidden) openQaBot();
  else closeQaBot();
}

function askQaPreset(text) {
  openQaBot();
  var input = document.getElementById('qaInput');
  if (input) input.value = text;
  _qaAnswer(text);
  if (input) input.value = '';
}

/* ══════════════════════════════════════════════════════════════════════
   WAS NICHT GEHT, MUSS DER BOT AUCH SAGEN KÖNNEN
   ══════════════════════════════════════════════════════════════════════

   Gemeldet am 15.09.2026: der Assistent „verweist nicht richtig" und soll
   auch Nicht-Möglichkeiten beantworten — ein Eventplaner, der eine
   Dienstleistung anbieten will, bekam bis dahin den Knopf „Inserat
   erstellen" und lief in eine Sackgasse.

   Die Rollenzusage war dabei LEER. `_qaAnswer` hängte an jede Antwort
   „Ich berücksichtige, dass du gerade als X unterwegs bist." — und gab
   danach für jede Rolle exakt dieselbe Antwort mit denselben Aktionen.
   Ein Satz, der eine Leistung behauptet und keine erbringt, ist schlimmer
   als gar keiner: er nimmt dem Nutzer den Verdacht, selbst nachsehen zu
   müssen. Dieselbe Klasse wie ein Prüfer ohne Subjekt, nur im Gespräch.

   Eine Nicht-Möglichkeit gewinnt VOR der Wissensbasis und vor dem Thema:
   sie ist die spezifischere Auskunft. Wer „ich will eine Dienstleistung
   anbieten" fragt, ist mit einem Wissensbasis-Absatz über Inserate nicht
   bedient, wenn er sie gar nicht anlegen kann.

   Die Auskunft ist am Code belegt, nicht erfunden: `30-auth.js` verlangt
   für eine Dienstleister-Registrierung einen Firmennamen UND die
   bestätigte Gewerbeanmeldung (`regGewerbe`), sonst bricht das Formular
   ab. Der Bot darf das also zusagen.
*/
var QA_NICHT_MOEGLICH = [
  {
    id: 'planer-will-anbieten',
    /* Nur für angemeldete Nicht-Dienstleister. Ein Gast bekommt weiter die
       normale Auskunft — er kann sich ja noch als Dienstleister anmelden,
       ihm etwas zu verbieten wäre falsch. */
    gilt: function () {
      return !!currentUser && !(typeof isDienstleister === 'function' && isDienstleister());
    },
    /* Wortgruppen, nicht Einzelwörter: „anbieter" allein trifft auch
       „welche anbieter gibt es" — eine Suchfrage, keine Absicht zu
       inserieren. Genau daran wäre die Regel gescheitert. */
    triggers: [
      'anbieten', 'inserieren', 'inserat erstellen', 'inserat anlegen',
      'angebot einstellen', 'angebot erstellen', 'anzeige aufgeben',
      'verkaufen', 'vermieten',
      'meine leistung', 'meine dienstleistung', 'selbst dj', 'als dj',
      /* „Dienstleister werden" und „werde ich Dienstleister" sind derselbe
         Wunsch in zwei Wortstellungen. Eine Teilzeichenkette trifft nur eine
         davon — gemessen am Korpus, „Wie werde ich Dienstleister?" fiel
         durch. Deshalb hier ein Ausdruck statt zweier Wortlisten. */
      /\b(dienstleister|anbieter)\s+werden\b/,
      /\bwerde\s+ich\s+(ein\s+)?(dienstleister|anbieter)\b/,
    ],
    antwort: 'Das geht mit diesem Konto nicht: du bist als Eventplaner angemeldet, '
      + 'und Inserate können nur Dienstleister-Konten anlegen. Dafür brauchst du ein '
      + 'eigenes Dienstleister-Konto — die Registrierung verlangt dort einen Firmennamen '
      + 'und die Bestätigung, dass eine Gewerbeanmeldung vorliegt. Dein Planer-Konto '
      + 'bleibt davon unberührt; beide Konten brauchen je eine eigene E-Mail-Adresse.',
    actions: [
      { label: 'Dienstleister-Konto anlegen', icon: 'person_add', kind: 'modal', target: 'registerModal' },
      { label: 'Was Dienstleister brauchen', icon: 'help', kind: 'page', target: 'contact' },
    ],
  },
];

/** Trifft eine Nicht-Möglichkeit? Gibt den Eintrag zurück oder null. */
function _qaNichtMoeglich(text) {
  var t = String(text || '').toLowerCase();
  for (var i = 0; i < QA_NICHT_MOEGLICH.length; i++) {
    var n = QA_NICHT_MOEGLICH[i];
    if (!n.gilt()) continue;
    for (var k = 0; k < n.triggers.length; k++) {
      var au = n.triggers[k];
      // Wortgruppen als Zeichenkette, Wortstellungen als Ausdruck.
      if (au instanceof RegExp ? au.test(t) : t.indexOf(au) !== -1) return n;
    }
  }
  return null;
}

function _qaAnswer(text) {
  var topic = _qaFindTopic(text);
  _qaAddMessage('user', text);

  // Die gefragte Kategorie wird EINMAL bestimmt und EINMAL angewandt —
  // nicht an jedem der vier Antwortwege. Eine Regel, die man an jedem
  // neuen Zweig wiederholen muss, wird beim naechsten vergessen, und dann
  // fuehrt genau dieser Knopf wieder ins Leere. Dieselbe Begruendung wie
  // `defaults: run: shell: bash` am Job statt je Schritt.
  var kategorie = _guideCategoryFor(text);
  var senden = function (inhalt, aktionen) {
    setTimeout(function () {
      _qaAddMessage('bot', inhalt, _qaAktionenMitKategorie(aktionen, kategorie));
    }, 180);
  };

  // Eine Nicht-Möglichkeit zuerst: sie ist die genauere Auskunft, und ein
  // Weiterleiten in eine Sackgasse wäre die schlechtere.
  var nein = _qaNichtMoeglich(text);
  if (nein) {
    senden(nein.antwort, nein.actions);
    return;
  }

  // Wissensbasis zuerst befragen: liefert sie einen klaren Treffer, antworten
  // wir inhaltlich statt nur weiterzuleiten (Impuls 5).
  var hit = _ebKbGoodHit(text);
  if (hit) {
    var kbAnswer = hit.text;
    if (kbAnswer.length > 460) kbAnswer = kbAnswer.slice(0, 450).replace(/\s+\S*$/, '') + ' …';
    var acts = (topic.id !== 'fallback' && topic.actions) ? topic.actions : QA_FALLBACK.actions;
    senden(kbAnswer, acts);
    return;
  }

  // Themenübersicht: „Was kannst du erklären?"
  if (/(was kannst du|welche themen|worüber|worueber|themen|hilfe|womit hilfst)/i.test(text)) {
    var topics = _ebKbTopics();
    if (topics.length) {
      var list = 'Ich kann dir zu allem Auskunft geben, was öffentlich ist: ' +
        topics.map(function(t) { return t.title; }).join(' · ') +
        '. Stell einfach deine Frage — z. B. „Wie hoch ist die Provision?".';
      senden(list, QA_FALLBACK.actions);
      return;
    }
  }

  var answer = _qaPick(topic.replies, topic.id + ':' + text);
  /* Hier stand: „Ich berücksichtige, dass du gerade als X unterwegs bist."
     Der Satz behauptete eine Rücksicht, die es nicht gab — dieselbe Antwort,
     dieselben Aktionen, für jede Rolle. Er ist ersatzlos weg; die Rolle wirkt
     jetzt dort, wo sie etwas ändert: in QA_NICHT_MOEGLICH oben und beim Ziel
     des Auftrags-Knopfes für Dienstleister. */
  if (topic.id === 'listing' && currentUser
      && typeof isDienstleister === 'function' && isDienstleister()) {
    answer += ' Deine laufenden Anfragen und Termine findest du unter Aufträge.';
  }
  if (topic.id === 'fallback') {
    _ebKbNoteMiss(text);
    // Statt Sackgasse: ähnliche beantwortbare Fragen anbieten.
    var sug = _ebKbSuggestions(text, 3);
    if (sug.length) answer += ' Vielleicht hilft dir eine dieser Fragen: „' + sug.join('", „') + '".';
    // Angemeldet und lokal nichts Sicheres: die KI-Hilfe darf aus denselben
    // Abschnitten formulieren. Ohne Abschnitt fragen wir das Modell nicht.
    var ids = currentUser ? _ebKbSearch(text, 4).map(function(r) { return r.e.id; }) : [];
    if (ids.length) {
      _ebKiHilfeFragen(text, ids, function() { senden(answer, topic.actions); });
      return;
    }
  }
  senden(answer, topic.actions);
}

/* KI-Hilfe für Angemeldete — Server: eb_ki_hilfe() in functions.php.
   Ist sie aus (verfuegbar:false), gesperrt oder gestört, läuft `sonst`:
   die bisherige Antwort ohne Modell. Niemand sieht einen Fehler, weil die
   KI fehlt. Jede Modell-Antwort trägt sichtbar „KI-Antwort" (AI Act
   Art. 50: wer mit einer KI spricht, muss das erkennen können). */
function _ebKiHilfeFragen(frage, ids, sonst) {
  var box = document.getElementById('qaMessages');
  var warte = document.createElement('div');
  warte.className = 'eb-qa-msg bot eb-qa-denkt';
  warte.setAttribute('aria-label', 'Antwort wird formuliert');
  warte.innerHTML = '<div class="eb-qa-bubble">…</div>';
  if (box) { box.appendChild(warte); box.scrollTop = box.scrollHeight; }
  fetch(_apiUrl('hilfe/frage'), {
    method: 'POST',
    credentials: 'same-origin',
    headers: _apiHeaders(),
    body: JSON.stringify({ frage: frage, ids: ids })
  })
  .then(function(r) { return r.json().catch(function() { return {}; }); })
  .then(function(d) {
    if (warte.parentNode) warte.parentNode.removeChild(warte);
    if (!d || !d.antwort) {
      if (d && d.grund === 'limit_nutzer') {
        _qaAddMessage('bot', 'Für heute hast du alle KI-Antworten genutzt. Ich antworte dir weiter aus der Hilfe.', []);
      }
      sonst();
      return;
    }
    _qaAddMessage('bot', d.antwort, QA_FALLBACK.actions);
    var letzte = box && box.lastElementChild;
    var blase = letzte && letzte.querySelector('.eb-qa-bubble');
    if (blase) {
      var marke = document.createElement('span');
      marke.className = 'eb-qa-ki-marke';
      marke.textContent = 'KI-Antwort aus unserer Hilfe · kann Fehler enthalten';
      blase.appendChild(marke);
    }
  })
  .catch(function() {
    if (warte.parentNode) warte.parentNode.removeChild(warte);
    sonst();
  });
}

function handleQaAsk(e) {
  e.preventDefault();
  var input = document.getElementById('qaInput');
  var value = input ? input.value.trim() : '';
  if (!value) {
    _qaAddMessage('bot', 'Frag mich zum Beispiel nach Radar, Hochzeit planen, Partnerschaften, Rechnungen, Bildern oder sicheren Nachrichten.', QA_FALLBACK.actions);
    return;
  }
  if (input) input.value = '';
  _qaAnswer(value);
}

function runQaAction(kind, target, daten) {
  closeQaBot();
  if (kind === 'modal' && target) {
    openModal(target);
    return;
  }
  if (kind === 'page' && target) {
    // `daten` ist der Unterkanal. Ohne ihn landete „Radar öffnen" auf dem
    // Feed „Für dich" — der Knopf versprach ein Ziel und lieferte ein
    // anderes. Genau die Klasse, die dieses Projekt „Beschriftung und Ziel
    // wandern zusammen" nennt.
    navigateTo(target, daten || null);
    return;
  }
  if (kind === 'toast') {
    showToast(target || 'Erledigt.', 'info');
  }
}

document.addEventListener('keydown', function(e) {
  if (e.key === 'Escape') closeQaBot();
});
