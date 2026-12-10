#!/usr/bin/env node
/**
 * Design-Sperre: das Stylesheet darf nicht weiter auseinanderlaufen.
 *
 * Am 10.12.2026 gemessen (ohne Kommentare): styles.css nutzt 281
 * verschiedene Farbwerte, 106 Schriftgrößen, 25 Eckenradien, 37 z-index-
 * Werte und 217-mal !important. So entsteht der „zusammengewürfelt"-Eindruck: jede neue
 * Komponente bringt ihren eigenen Rosaton und ihre eigene Größe mit.
 *
 * Diese Sperre ändert nichts am Aussehen. Sie schreibt den heutigen Stand
 * fest und lässt ihn nur noch schrumpfen:
 *   - ein Farbwert, eine Schriftgröße, ein Radius oder ein z-index, der noch
 *     nirgends vorkommt, macht den PR rot — nimm eine vorhandene Variable;
 *   - mehr !important als festgeschrieben macht ihn rot.
 * Wird etwas zusammengeführt, schreibt `node scripts/design-sperre.mjs`
 * den kleineren Stand fest.
 *
 *   node scripts/design-sperre.mjs          Stand festschreiben
 *   node scripts/design-sperre.mjs --check  CI-Tor
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WURZEL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const CSS = path.join(WURZEL, 'styles.css');
export const STAND = path.join(WURZEL, 'scripts', 'lib', 'design-sperre.json');

const ohneKommentare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const menge = (s, re, norm = (x) => x) => [...new Set([...s.matchAll(re)].map((m) => norm(m[1])))].sort();

export function messen(css) {
  const s = ohneKommentare(css);
  return {
    farben: menge(s, /(#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b)/g, (x) => x.toLowerCase()),
    schriftgroessen: menge(s, /font-size:\s*([0-9.]+(?:px|rem|em))/g),
    radien: menge(s, /border-radius:\s*([0-9.]+px)\b/g),
    ebenen: menge(s, /z-index:\s*(-?\d+)/g),
    important: (s.match(/!important/g) || []).length,
  };
}

const NAMEN = { farben: 'Farbwert', schriftgroessen: 'Schriftgröße', radien: 'Eckenradius', ebenen: 'z-index' };

export function pruefen(ist, soll) {
  const fehler = [];
  for (const k of Object.keys(NAMEN)) {
    const neu = ist[k].filter((v) => !soll[k].includes(v));
    if (neu.length) fehler.push(`neu (${NAMEN[k]}): ${neu.join(', ')} — bitte einen vorhandenen Wert oder eine Variable nehmen`);
  }
  if (ist.important > soll.important) fehler.push(`!important ${ist.important}× statt höchstens ${soll.important}×`);
  return fehler;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ist = messen(fs.readFileSync(CSS, 'utf8'));
  const zahl = (m) => `${m.farben.length} Farben, ${m.schriftgroessen.length} Schriftgrößen, ${m.radien.length} Radien, ${m.ebenen.length} z-index, ${m.important}× !important`;
  if (process.argv.includes('--check')) {
    const soll = JSON.parse(fs.readFileSync(STAND, 'utf8'));
    const fehler = pruefen(ist, soll);
    if (fehler.length) {
      console.log('✗ Design-Sperre:');
      for (const f of fehler) console.log(`  · ${f}`);
      process.exit(1);
    }
    const kleiner = Object.keys(NAMEN).some((k) => ist[k].length < soll[k].length) || ist.important < soll.important;
    console.log(`✓ Design-Sperre: ${zahl(ist)}${kleiner ? ' — kleiner als festgeschrieben, `node scripts/design-sperre.mjs` schreibt das fest' : ''}`);
  } else {
    fs.writeFileSync(STAND, JSON.stringify(ist, null, 1) + '\n');
    console.log(`festgeschrieben: ${zahl(ist)}`);
  }
}
