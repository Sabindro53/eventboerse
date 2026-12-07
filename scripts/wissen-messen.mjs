#!/usr/bin/env node
// Misst, wie oft die lokale Wissenssuche (ohne KI, ohne Tokens) eine
// umformulierte Frage dem richtigen Abschnitt zuordnet.
//
// Die Fragen sind absichtlich NICHT die Überschriften der Notizen, sondern so,
// wie Planer und Dienstleister sie tippen: Umgangssprache, Tippfehler,
// Synonyme. Jede Antwort, die hier lokal gelingt, ist eine Modellanfrage
// weniger. Aufruf:  node scripts/wissen-messen.mjs [--check] [--zeigen]
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(ROOT, 'js/modules/ui/31-modals-toast-qabot.js'), 'utf8');
const start = src.indexOf('var _EB_KB_STOP');
const ende = src.indexOf('/** Alle erklärbaren Themen');
if (start < 0 || ende < 0) throw new Error('Suchcode in 31-modals-toast-qabot.js nicht gefunden');
const kb = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/eb-knowledge.json'), 'utf8'));
const ctx = { _ebKb: kb, _ebKbState: 'ready' };
vm.createContext(ctx);
vm.runInContext(src.slice(start, ende), ctx);

// [Frage, Anfang der erwarteten Überschrift] — null = muss abgelehnt werden
export const FRAGEN = [
  ['was nehmt ihr an provision', 'Wie hoch ist die Provision'],
  ['wieviel prozent bekommt eventbörse', 'Wie hoch ist die Provision'],
  ['wie viel geht an euch von meinem honorar', 'Was bekomme ich als Dienstleister'],
  ['wer bezahlt die gebühr der kunde oder ich', 'Wer zahlt die Provision'],
  ['muss ich stripe gebühren zahlen', 'Zahle ich als Dienstleister auch die Stripe'],
  ['wann krieg ich mein geld', 'Wann wird mein Geld'],
  ['wie lange dauert die auszahlung', 'Wann wird mein Geld'],
  ['kann ich mit paypal zahlen', 'Wie bezahle ich'],
  ['zahlungsmethoden', 'Wie bezahle ich'],
  ['ich will meine buchung absagen', 'Kann ich stornieren'],
  ['geld zurück nach absage', 'Was passiert bei einer Stornierung'],
  ['krieg ich eine quittung', 'Bekomme ich eine Rechnung'],
  ['ist inserieren kostenlos', 'Was kostet das Inserieren'],
  ['kostet anzeige aufgeben was', 'Was kostet das Inserieren'],
  ['anzeige aufgeben', 'Wie erstelle ich ein Inserat'],
  ['wie stelle ich mein angebot online', 'Wie erstelle ich ein Inserat'],
  ['anzeige ändern', 'Wie bearbeite ich'],
  ['anzeige entfernen', 'Wie lösche ich ein Inserat'],
  ['warum bekomme ich keine anfragen', 'Wie bekomme ich mehr Anfragen'],
  ['mehr kunden bekommen', 'Wie bekomme ich mehr Anfragen'],
  ['passwort vergessen', 'Ich habe mein Passwort vergessen'],
  ['ich komme nicht mehr in mein konto', 'Ich habe mein Passwort vergessen'],
  ['account löschen', 'Kann ich mein Konto löschen'],
  ['code kommt nicht an', 'Mein Bestätigungscode'],
  ['wie melde ich mich an', 'Wie registriere ich mich'],
  ['dj finden', 'Wie finde ich passende'],
  ['fotograf in meiner nähe', 'Was bedeutet „In deiner Nähe'],
  ['was kostet ein dj', 'Was kostet ein DJ'],
  ['preis für catering', 'Was kostet ein DJ'],
  ['hochzeit planen', 'Wie plane ich eine Hochzeit'],
  ['weihnachtsfeier für die firma organisieren', 'Wie plane ich eine Firmenfeier'],
  ['geburtstagsparty planen', 'Wie plane ich einen Geburtstag'],
  ['wie viel geld brauche ich für mein event', 'Wie viel Budget'],
  ['wie schreibe ich dem anbieter', 'Wie kontaktiere ich'],
  ['wo sind meine nachrichten', 'Wo finde ich meine Unterhaltungen'],
  ['warum wird meine handynummer blockiert', 'Warum kann ich keine Telefonnummer'],
  ['jemand belästigt mich', 'Jemand verhält sich unangemessen'],
  ['betrug melden', 'Was mache ich bei einem verdächtigen'],
  ['ist das seriös', 'Woran erkenne ich vertrauenswürdige'],
  ['gibt es eine iphone app', 'Gibt es eine App'],
  ['android app', 'Gibt es eine App'],
  ['support erreichen', 'Wie erreiche ich den Support'],
  ['speichert ihr cookies', 'Nutzt die Seite Tracking'],
  ['anbieter merken', 'Wie speichere ich interessante'],
  ['was ist das board', 'Was ist das Planungs-Board'],
  ['wofür ist der kalender', 'Wozu ist der Verfügbarkeitskalender'],
  ['was ist der unterschied zwischen biete und suche', 'Was ist der Unterschied zwischen „Biete'],
  ['gegenangebot machen', 'Was ist ein Gegenangebot'],
  ['wie funktioniert der feed', 'Wie funktioniert der Feed'],
  ['zwei faktor', 'Was ist die Zwei-Faktor'],
  // Kontrollfragen: erst NACH dem Abstimmen geschrieben, nicht darauf getrimmt.
  // Vorher 18/20, nachher 18/20 — die Verbesserung oben kostet hier nichts.
  ['Wie hoch ist die Provision?', 'Wie hoch ist die Provision'],
  ['Wie erstelle ich ein Inserat?', 'Wie erstelle'],
  ['Wie kann ich einen Dienstleister kontaktieren?', 'Wie kontaktiere'],
  ['Sind meine Zahlungsdaten sicher?', 'Wie sicher sind'],
  ['kann ich meine buchung stornieren', 'Kann ich stornieren'],
  ['wie ändere ich mein profilbild', 'Wie ändere ich meine Rolle'],
  ['gibt es versteckte gebühren', 'Gibt es versteckte'],
  ['welche kategorien gibt es', 'Welche Kategorien'],
  ['wie lege ich ein neues projekt an', 'Wie lege ich ein Projekt'],
  ['passkey einrichten', 'Was ist ein Passkey'],
  ['bewertung melden', 'Wie melde ich einen Inhalt'],
  ['ich finde keinen anbieter in meiner stadt', 'Ich finde nichts in meiner Region'],
  ['wann sollte ich den fotografen buchen', 'Wann sollte ich welche'],
  ['was mache ich wenn ich ein komisches angebot bekomme', 'Was mache ich bei einem verdächtigen'],
  ['wird mein board gespeichert', 'Gehen meine Board-Daten'],
  ['kann man nachrichten löschen', 'Kann ich Nachrichten löschen'],
  ['bekomme ich eine benachrichtigung', 'Bekomme ich eine Benachrichtigung'],
  ['wie mache ich mein inserat besser', 'Was macht ein gutes Inserat'],
  // Abzulehnen: kein Schein-Treffer
  ['wie wird das wetter morgen', null],
  ['schreib mir ein gedicht über katzen', null],
  ['wer hat die fußball wm gewonnen', null],
  ['rezept für lasagne', null],
];

const zeigen = process.argv.includes('--zeigen');
let richtig = 0, falsch = 0, leer = 0, schein = 0;
const fehler = [];
for (const [q, soll] of FRAGEN) {
  const hit = ctx._ebKbGoodHit(q);
  const ist = hit ? hit.heading : null;
  if (soll === null) {
    if (ist) { schein++; fehler.push(`SCHEIN  ${q} → ${ist}`); } else richtig++;
  } else if (!ist) { leer++; fehler.push(`LEER    ${q}  (soll: ${soll}…)`); }
  else if (ist.startsWith(soll)) richtig++;
  else { falsch++; fehler.push(`FALSCH  ${q} → ${ist}  (soll: ${soll}…)`); }
}
const quote = Math.round((richtig / FRAGEN.length) * 100);
console.log(`Lokal richtig beantwortet: ${richtig}/${FRAGEN.length} (${quote} %) · ohne Treffer ${leer} · falscher Abschnitt ${falsch} · Schein-Treffer ${schein}`);
if (zeigen) fehler.forEach((f) => console.log('  ' + f));

// Untergrenze: darf nur steigen. Schein-Treffer sind nie erlaubt.
// Stand 07.12.2026: vorher 54 % (nur die ersten 54 Fragen), jetzt siehe Ausgabe.
const MINDEST_QUOTE = Number(process.env.EB_WISSEN_MINDEST || 88);
if (process.argv.includes('--check') && (quote < MINDEST_QUOTE || schein > 0)) {
  console.error(`✗ Unter ${MINDEST_QUOTE} % oder Schein-Treffer.`);
  process.exit(1);
}
