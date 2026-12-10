---
layer: L5
domain: evolution
share: internal
tags: [layer/L5, domain/evolution, share/internal]
---

# Roadmap: Aktueller Sprint

> Ziel: Die beste und funktionalste Eventplattform für jedermann

## Stand heute (2026-11-28)

Diese Zeilen sind der Ist-Stand; der Ensemble-Kontext liest genau diesen Abschnitt.

- **Playwright-Suite: 1697 Tests in 118 Suiten**, blockierendes Gate in `pr-check.yml`
  (Pflicht-Kontexte: PR-Validierung **und** E2E-Testsuite). Läuft ohne Netzzugang.
- **16 Tore** (`npm run gate`) grün; `kontext.mjs` misst die Zahlen in `CLAUDE.md`.
- **Live-Stand-Tor bewährt:** Deploy vergleicht den ausgelieferten `eb-stand` mit dem
  hochgeladenen (zuletzt `94d2228fa573`, 29.10.2026).
- **Release ist gesperrt** — alle Sperren liegen beim Inhaber (nächster Abschnitt).
- **Claude-Routinen laufen nicht** (`ACCESS_DENIED`, Kontoeinstellung der
  Organisation); `tagesroutine.yml` auf GitHub läuft weiter.
- **CLAUDE.md** ist seit 28.11.2026 ein Kern (305 Zeilen); Begründungen in
  `50-Evolution/Lehren/`, die alte Sprint-Historie in `50-Evolution/Archiv/`.

## Fahrplan zum Ziel des Inhabers (07.12.2026)

Auftrag: „Finden und gefunden werden" — Feeds wie Instagram, Inserate mit eBay-Gefühl,
KI aus unserem RAG ohne viel Token-Kosten, iOS + Android + Web, Stripe-Verwaltung,
Termine, Buchungen, Zahlungen, Mails und Chat in der App, ruhiges Apple-Design.
Vieles davon steht schon (Feed, Inserate, Profile, Chat, Buchung, Stripe Connect,
Board, iOS über Capacitor). Die Etappen, nach Wirkung geordnet:

1. **Wissenssuche ohne Modell** — erledigt in `claude/rag-sparsam`: umformulierte
   Alltagsfragen 65 % → 93 % lokal richtig (72 Fragen, `node scripts/wissen-messen.mjs`),
   0 Schein-Treffer. Jede lokal beantwortete Frage kostet keine Tokens.
2. **Kopfbereich ruhig im Apple-Stil** — Regenbogen-Verlauf in „Plane dein perfektes
   Event.", Konfetti/Funken, Attrappen-Karten („DJ Max Beats ★ 4.9"). *Gestaltung →
   Inhaber entscheidet.*
3. **Stripe-Verwaltung in der App** — Auszahlungen, Kontostand, Belege über
   Connect-Embedded-Components statt Absprung ins Stripe-Dashboard. *Zahlungsweg →
   nur mit Inhaber.*
4. **Android** — Capacitor-Plattform `android` anlegen, wie `native/` für iOS.
5. **KI-Antworten für alle Nutzer** — erst wenn die lokale Suche nichts findet, mit
   Antwort-Zwischenspeicher und Tageslimit. *Neue Weitergabe von Nutzerfragen an
   OpenRouter → Datenschutzerklärung → Inhaber.*

## Was den Release sperrt (Inhaber)

**Nachgeprüft am 28.11.2026** (Code auf `main`, Deploy-Log Lauf 46098656925). Keine Sperre
ist erledigt. Stripe-Dashboard, Live-Seite und Rechtsberatung sind aus der Agent-Umgebung
nicht erreichbar — diese Punkte tragen weiter den Stand vom September.
Details: Archiv, Abschnitt „Release-Bereitschaft".

1. **Kein verbundenes Stripe-Connect-Konto** → jede Buchung endet mit 409. Der Code trägt
   (am 24.09. im Browser bis `POST /stripe/connect/onboard` gemessen); es fehlt nur der
   echte Onboarding-Durchlauf. *28.11.: von hier nicht prüfbar (Stripe/HQ).*
2. **`EB_STEUERNUMMER` / `EB_UST_ID`**: Secret-Weg über den Deploy ist gebaut, die Werte
   gibt es erst mit der Eintragung der UG. Vorher entsteht bewusst kein Provisionsbeleg.
   *28.11.: weiter offen — im Deploy-Log sind `STEUERNUMMER` und `UST_ID` leer.*
3. **Impressum:** Platzhalter füllen, danach „i. G." entfernen (das Tor verlangt beides).
   *28.11.: zwei von vier gefüllt; offen `[TELEFON-GESCHÄFTLICH]` und `HRB [HR-NUMMER]`
   (`app-shell.html`, Impressum), „i. G." steht noch.*
4. **Stripe-Konto** von `business_type: individual` auf die UG umstellen.
   *28.11.: von hier nicht prüfbar (Stripe-Dashboard).*
5. **Chargebacks:** werden festgehalten und gemeldet; offen ist die AGB-Klausel, ob der
   Dienstleister einsteht — erst danach ist eine Rückholung baubar.
   *28.11.: weiter offen — die AGB in `app-shell.html` enthalten keine solche Klausel.*
6. **Rechtsfragen:** ZAG-Einordnung (Anwalt) · PStTG/DAC7 inkl. Abdeckung durch Stripe
   Connect (Steuerberater) · Datenschutzerklärung § 10a, danach `EB_HANDLE_NACHTRAG`.
   *28.11.: nur durch den Inhaber klärbar.*

Erledigt seit September: `EB_APPLE_TEAM_ID` ist gesetzt (der Deploy schreibt sie in die
Server-Konfiguration) — Voraussetzung für Passkeys in der iOS-App.

## Weitere Entscheidungen des Inhabers

- [ ] **Claude-Routinen wieder freigeben:** API-Schlüssel für Routine-Sitzungen oder
      „Claude subscription access for Claude Code" in den Kontoeinstellungen (29.10.).
- [ ] **113 Branches ohne eigenen Inhalt** löschen (80 `routine/*`); gelistet, Löschung
      macht der Inhaber (29.10.).
- [ ] **WordPress-Testumgebung mit Rücksetzpunkt** vor jeder Live-Freigabe: `GET_LOCK` auf
      IONOS belegen, Rollenweg mit getrennten Testkonten (Codex, 21.10.).
- [ ] **Nickname-Probelauf** (`GET /hq/nicknames`) einmal live ansehen, **bevor**
      `EB_HANDLE_NACHTRAG` gesetzt wird.
- [ ] **Profil-Vorschlag F01** wartet auf die Antworten P1–P4 (`PRODUCT_REDESIGN.md` 1.5);
      Datenkorrektur nur nach Entscheidung.
- [ ] **Alte Arbeitskopien** nicht ohne vollständigen Vergleich entfernen; Juni-Patch nie
      blind über neuere Auth-/Migrationslogik legen.
- [ ] **Gestaltung:** die 105 Deko-Animationen (−257 ms Hauptthread) und die
      Oberflächenpunkte unten sind Gestaltungsentscheidungen.

## Technisch offen — nach Priorität

**P0**
- [ ] **Stripe Connect E2E im Testmodus:** Onboarding, PaymentIntent, Webhook, Reconcile,
      Refund/Dispute. Keine echte Buchung ohne aktives Auszahlungskonto.
      *07.12.: gebaut (`npm run test:stripe`, Workflow „Stripe-Testlauf"). Erster Lauf mit
      echten Test-Schlüsseln laut Inhaber (Commit `18e3635`) lokal gegen die Sandbox
      bestanden; offen bis zum ersten grünen Lauf des Workflows in GitHub.*

**P1**
- [ ] Stripe-Flow härten (Reconcile, Return, Regressionsszenarien); API-Version pinnen nur
      mit Gegenprobe im Testmodus.
- [ ] Suche auf DB-Volltext (MySQL FULLTEXT).
- [ ] Echtzeit-Messaging — **Vorsicht:** SSE hält auf dem kleinen IONOS-PHP-Pool je
      Verbindung einen Worker (siehe `CLAUDE.md` · Bekannte Schwächen).
- [ ] CSP ohne `'unsafe-inline'` für Skripte: Nonce in die durchgesetzte `script-src-elem`,
      erst wenn `bereit` im HQ true ist (`Lehren/Sicherheit-und-Geheimnisse.md`).
- [ ] App-Store-Reste: APNs-Schlüssel, Zwecktexte in `Info.plist` (nur Xcode/Mac),
      Händlerstatus vor EU-Listung umstellen.
- [ ] `timeout-minutes` am Job auch für `tagesroutine.yml` und die übrigen Workflows
      (die Regel im Test gilt bisher nur für `pr-check.yml`).
- [ ] Nicknames: Suche nach öffentlichem Anzeigenamen, Hinweis beim nächsten Besuch,
      Profil-Links per Nickname.
- [ ] Seitenpakete aus dem UX-Briefing: Angebote/Gesuche, Rollen-Shell, Planerprojekt,
      Anbieterablauf.
- [ ] Recherche- und Verbesserungs-Routine laufen nur per Hand; ob die Action `--add-dir`
      und die Werkzeugliste annimmt, zeigt erst ein echter Lauf.

**Oberfläche (kein Tor kann es melden)**
- [ ] Die drei Einstiege der Landeseite auf eigenen Grund stellen (Weiß auf Hell, ~3,5 s).
- [ ] Landeseite auf die Schriftskala von `auftraege` zurückführen (41 vs. 10 Größen).
- [ ] Kennzeichnung „KI-generierter Inhalt" ist der kleinste Text (9–10 px).
- [ ] Mobilleisten-Beschriftung bei 8,32 px.

**Wartbarkeit** (Archify-Diagnose 28.11.2026, nur JavaScript gemessen)
- [ ] Sieben Module über 1500 Zeilen (Board 3180/3748/3083, Auth 2242, Suche 2263,
      Detail 1741, Inserat 1849); `openStageAdvanceModal` mit Verzweigungsgrad 259.
      Vor Änderungen dort zuerst Tests. Keine Import-Zyklen gefunden.

**Beobachten**
- [ ] `radar.spec.js` flackerte am 24.09. einmal; beim nächsten Auftreten die
      **Fehlermeldung** festhalten, nicht als „Flake" abhaken.

**P2:** PWA + Push · Analytics je Listing/Flow · SEO-Pre-Rendering für Landing/Browse.

## Übergaben

Format (`AGENTS.md` §7): **Befund** mit Zahl · **Nächster Schritt** mit Datei und
Fundstelle · **Wer** (`claude` oder `codex`). Neue Einträge oben; abgeschlossene wandern
ins Archiv.

### Stripe-Testlauf gebaut — und eine frische Installation hatte keine Inserate (07.12.2026)

**Wer:** claude, auf Wunsch des Inhabers. Zweig `claude/stripe-testlauf`.

**Befund 1:** `eb_create_tables()` legte `eb_listings` auf **jeder frischen Installation** nie
an: ein `;` im SQL-Kommentar zu `lat`/`lng` (seit `cea1c5f`, 10.08.2026), `dbDelta()` trennt
dort. Live unbetroffen (Tabelle bestand, `lat`/`lng` kommen per eigenem ALTER). Der
Migrationstest in `radar.spec.js` ersetzt `eb_create_tables()` durch einen Stub und sah es
nicht. Behoben, `EB_DB_VERSION` bewusst nicht erhöht (kein Schemawechsel); neuer Test prüft
jede CREATE TABLE so, wie dbDelta sie trennt (Mutation: Semikolon zurück → rot).

**Befund 2:** Der Testlauf ist gebaut. Vorher stand hier „noch nie mit echten
Test-Schlüsseln gelaufen“ — der Inhaber hat ihn am 07.12. lokal gegen die Sandbox laufen
lassen, alle Schritte bestanden (Commit `18e3635`). Dabei fielen zwei Fehler im Skript auf,
die ohne Stripe nicht sichtbar waren: `wp()` lief ohne die Compose-Umgebung, Compose baute
WordPress ohne Webhook-Geheimnis neu (jeder Webhook 500); und `Idempotency-Key:
booking_offer_<id>` gab auf frischer DB den PaymentIntent eines früheren Laufs zurück.
Belegt ohne Stripe, in Docker: frische Installation mit
allen 12 Tabellen, Anmeldung per Anwendungspasswort, 409 ohne Connect-Konto, 409 bei
abweichendem Betrag, 400 bei falscher Signatur, signierter Webhook → Buchungseintrag.

**Nächster Schritt:** Inhaber lokal `npm run test:stripe` mit Test-Schlüsseln, Test-
Onboarding einmal durchklicken, ausgegebene `acct_…` als Repository-Variable
`EB_STRIPE_TEST_CONNECT_ID` speichern; danach Workflow „Stripe-Testlauf" starten.

### CLAUDE.md auf den Kern gebracht, Sprint aufgeräumt (28.11.2026)

**Wer:** claude, auf Wunsch des Inhabers. PR #384, Zweig `claude/claude-md-kern`.

**Befund:** `CLAUDE.md` hatte 7083 Zeilen (372 KB), diese Datei 1911 Zeilen — beide
werden in jeder Sitzung geladen. Der OpenRouter-Kontext las von dieser Datei nur die
ersten 22 000 Zeichen und erreichte die Prioritätenliste am Ende nie.

**Umgesetzt:** `CLAUDE.md` → 305 Zeilen; 77 Vorfall-Abschnitte wörtlich in
`50-Evolution/Lehren/`. Diese Datei → Ist-Stand, offene Punkte, Übergaben; die
vollständige Historie wörtlich in `50-Evolution/Archiv/Sprint-Protokoll-2026-05-bis-11.md`.
Offene Punkte aus allen Abschnitten hier zusammengeführt, jeweils mit Datum der letzten
Messung. `kontext.mjs --check` und alle 16 Tore grün.

**Nächster Schritt:** Inhaber prüft die Release-Sperren oben auf Aktualität (Stand
September); erledigte Punkte abhaken statt löschen.

## Verknüpfte Notizen

- [[50-Evolution/Archiv/Sprint-Protokoll-2026-05-bis-11]] — vollständige Sprint-Historie
- [[50-Evolution/Roadmap/Feature-Ideen]] — Ideen-Sammlung
- [[50-Evolution/Roadmap/Bekannte-Bugs]] — Offene Bugs
- [[50-Evolution/AI-Gedaechtnis/Claude-Kontext]] — Prioritätsliste P0/P1
