// Deko auf der Landeseite — Entscheidung des Inhabers vom 07.12.2026:
// „Kopfbereich ruhig wie Apple". Feuerwerk, Konfetti-Popper, Luftschlangen,
// Funken und die Regenbogen-Schrift sind entfernt.
//
// ── VORGESCHICHTE ──────────────────────────────────────────────────────
// Bis dahin hielt diese Suite das Konfetti fest: am 13.09.2026 waren fünf
// Popper ausgeliefert und nur zwei gerendert (78 Zeilen SVG, die nie
// erschienen), danach liefen zwei Popper zwei Runden. Gemessen hatte das
// Konfetti allein 107 der 141 ms Hauptthread je 3 s, die auf Animationen
// entfielen. Die Lehre bleibt: was ausgeliefert wird, muss erscheinen —
// und was nicht gewollt ist, gehört aus dem Markup, nicht hinter
// `display: none`.
//
// Diese Suite hält jetzt die neue Entscheidung: keine Party-Deko im
// Kopfbereich, weder im Markup noch als CSS-Leiche, und beim Laden läuft
// keine solche Animation.
const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const { openApp } = require('./helpers');

const WURZEL = path.join(__dirname, '..', '..');
const lies = (d) => fs.readFileSync(path.join(WURZEL, d), 'utf8');

// Klassen und Animationen, die es nicht mehr geben soll.
const KLASSEN = ['ai-popper', 'hero-fw', 'hero-popper', 'hero-confetti', 'ai-streamer', 'ai-nightsky', 'ai-hero-decor', 'hero-fx'];
const ANIMATIONEN = /^(aiPopper|aiSpark|aiStreamer|heroFw|heroConfetti|heroPopper)/;

test.describe('Deko: Kopfbereich ruhig (Inhaber, 07.12.2026)', () => {
  test('kein Konfetti, Feuerwerk oder Funken im Markup', () => {
    const shell = lies('app-shell.html');
    for (const k of KLASSEN) {
      expect(shell, `class="${k}" steht wieder in app-shell.html`).not.toMatch(new RegExp(`class="[^"]*\\b${k}\\b`));
    }
    // Die Funken hießen .ai-spark.sp-N; .ai-spark allein ist das Symbol
    // neben „Suche" und bleibt.
    expect(shell).not.toMatch(/class="ai-spark sp-\d/);
  });

  test('keine CSS-Leiche: die Regeln sind mit dem Markup gegangen', () => {
    const css = lies('styles.css');
    for (const k of KLASSEN) {
      expect(css, `.${k} hat noch eine Regel in styles.css`).not.toMatch(new RegExp(`\\.${k}\\b`));
    }
    expect(css).not.toMatch(/@keyframes (aiPopper|aiSpark|aiStreamer|heroFw|heroConfetti|heroPopper)/);
    expect(css).not.toMatch(/--pp-runden/);
  });

  test('beim Laden läuft keine Party-Animation', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openApp(page);
    await page.waitForTimeout(800);
    const namen = await page.evaluate(() => {
      const aus = new Set();
      for (const el of document.querySelectorAll('*'))
        for (const a of (el.getAnimations ? el.getAnimations() : []))
          if (a.animationName) aus.add(a.animationName);
      return [...aus];
    });
    expect(namen.filter((n) => ANIMATIONEN.test(n))).toEqual([]);
  });

  test('die Demo „So funktioniert\'s" zeigt keine erfundenen Bewertungen', () => {
    // Eine Bewertung, die es nicht gibt, ist auch in einer Demo eine
    // Bewertung, die es nicht gibt.
    const shell = lies('app-shell.html');
    const demo = shell.slice(shell.indexOf('id="ebscDemo"'), shell.indexOf('id="ebscProgress"'));
    expect(demo.length, 'die Demo ist nicht auffindbar').toBeGreaterThan(100);
    expect(demo, 'Sterne in der Demo').not.toMatch(/★/);
    expect(demo, 'erfundener Anbietername').not.toMatch(/Max Beats|Blumenträume|Feinkost Catering/);
    expect(demo, 'erfundenes Zitat').not.toMatch(/Beste Party/);
  });
});
