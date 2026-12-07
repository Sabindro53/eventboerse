// CSS-Minify-Regressionstest: Verlaufsschrift muss die Minifizierung überleben.
//
// Hintergrund (Leitplanke 3): csso hat schon einmal die `background`-Kurzform
// hinter `background-clip: text` geschoben und damit die Hero-Verlaufsschrift
// in massive Farbblöcke verwandelt — lokal unsichtbar, live kaputt (ae3f624).
// Diese Suite prüft deshalb IMMER gegen das MINIFIZIERTE Ergebnis:
//   1. Statisch: keine background-Kurzform in Regeln mit background-clip:text.
//   2. Live: Seite mit minifiziertem CSS laden und computed styles messen.
const { test, expect } = require('@playwright/test');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { openApp } = require('./helpers');

const ROOT = path.join(__dirname, '..', '..');
let minifiedCss = null;

// Identischer Aufruf wie im Deploy (ionos-deploy.yml): csso-cli gepinnt,
// --no-restructure ist PFLICHT.
function minify() {
  if (minifiedCss) return minifiedCss;
  // Ein selbst gebauter Name in `os.tmpdir()` wäre vorhersagbar und damit
  // von einem fremden Prozess vorbelegbar — CodeQL meldet genau das als
  // „Insecure creation of file in the os temp dir". `mkdtempSync` legt das
  // Verzeichnis atomar mit 0700 und zufälligem Namen an.
  const heim = fs.mkdtempSync(path.join(os.tmpdir(), 'eb-min-'));
  const tmp = path.join(heim, 'styles.min.css');
  execFileSync('npx', ['--yes', 'csso-cli@4.0.2', '--no-restructure', 'styles.css', '-o', tmp], {
    cwd: ROOT, encoding: 'utf8', timeout: 120000,
  });
  minifiedCss = fs.readFileSync(tmp, 'utf8');
  fs.rmSync(heim, { recursive: true, force: true });
  return minifiedCss;
}

/** Alle Regel-Blöcke eines CSS extrahieren (naiv, reicht für Deklarations-Checks). */
function ruleBlocks(css) {
  const blocks = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(css)) !== null) {
    blocks.push({ selector: m[1].trim(), body: m[2] });
  }
  return blocks;
}

test.describe('CSS-Minifizierung: Verlaufsschrift', () => {
  test('Minifiziertes CSS entsteht und ist deutlich kleiner als das Original', () => {
    const min = minify();
    const orig = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    expect(min.length).toBeGreaterThan(10000);
    expect(min.length, 'Minifizierung muss real verkleinern').toBeLessThan(orig.length * 0.95);
  });

  test('Keine background-Kurzform in Regeln mit background-clip:text (min. CSS)', () => {
    const min = minify();
    const verletzer = [];
    for (const { selector, body } of ruleBlocks(min)) {
      if (!/background-clip\s*:\s*text/i.test(body)) continue;
      // Die Kurzform `background:` setzt background-clip zurück — in einer
      // Verlaufsschrift-Regel ist sie IMMER ein Fehler, egal an welcher Stelle.
      if (/(^|;)\s*background\s*:/i.test(body)) {
        verletzer.push(selector);
      }
    }
    expect(verletzer, `background-Kurzform neben background-clip:text gefunden — Verlaufsschrift bricht nach Minify: ${verletzer.join(', ')}`).toEqual([]);
  });

  test('Live-Check: Hero-Parole bleibt mit MINIFIZIERTEM CSS sichtbar', async ({ page }) => {
    // Seit 07.12.2026 ist die Parole einfarbig (Inhaber: ruhig wie Apple).
    // Geprüft wird, was der Minifier noch kaputtmachen kann: dass die Schrift
    // nach dem Minify transparent oder als Farbblock erscheint.
    const min = minify();
    await page.route('**/styles.css*', (route) => {
      route.fulfill({ status: 200, contentType: 'text/css', body: min });
    });
    const errors = await openApp(page);
    await page.waitForSelector('.ai-hero-brand', { timeout: 10000 });
    for (const sel of ['.ai-hero-brand', '.ai-hero-gradient']) {
      const style = await page.evaluate((s) => {
        const el = document.querySelector(s);
        if (!el) return null;
        const cs = getComputedStyle(el);
        return { fill: cs.webkitTextFillColor, clip: cs.webkitBackgroundClip || cs.backgroundClip, bild: cs.backgroundImage };
      }, sel);
      expect(style, `${sel} muss im DOM existieren`).not.toBeNull();
      expect(style.fill, `${sel}: Schrift ist transparent`).not.toMatch(/rgba\(\s*\d+,\s*\d+,\s*\d+,\s*0\s*\)|transparent/);
      expect(style.bild, `${sel}: Hintergrundbild hinter der Schrift`).toBe('none');
    }
    expect(errors).toEqual([]);
  });

  test('styles.css Quelle: Verlaufsschrift-Regeln nutzen background-image, nie die Kurzform', () => {
    // Leitplanke 3, präventiv an der Quelle: wer eine neue Verlaufsschrift
    // hinzufügt, muss background-image verwenden.
    const src = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
    const verletzer = [];
    for (const { selector, body } of ruleBlocks(src)) {
      if (!/background-clip\s*:\s*text/i.test(body)) continue;
      if (/(^|;)\s*background\s*:/i.test(body)) verletzer.push(selector);
    }
    expect(verletzer, `Kurzform in Verlaufsschrift-Regel (Quelle): ${verletzer.join(', ')}`).toEqual([]);
  });
});
