// Statusfarben (10.12.2026): Fehler, Erfolg und Warnung haben je drei
// Werte — Fläche, Schrift, zarte Fläche. Die Schrift muss auf Weiß bzw.
// dem dunklen Grund UND auf der eigenen zarten Fläche lesbar sein, sonst
// wäre z. B. ein Warnhinweis auf orangem Grund nur Dekoration.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { openApp } = require('./helpers');

const ROLLEN = ['danger', 'success', 'warn'];

for (const dunkel of [false, true]) {
  test(`Statusschrift ist lesbar — ${dunkel ? 'dunkel' : 'hell'}`, async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(([rollen, d]) => {
      document.body.classList.toggle('dark-mode', d);
      const cs = getComputedStyle(document.body);
      const rgb = (v) => { const e = document.createElement('i'); e.style.color = v; document.body.appendChild(e);
        const m = getComputedStyle(e).color.match(/\d+/g).map(Number); e.remove(); return m; };
      const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const k = (a, b) => { const x = lum(rgb(a)), y = lum(rgb(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
      const grund = cs.getPropertyValue('--bg').trim();
      return rollen.map((n) => {
        const text = cs.getPropertyValue(`--${n}-text`).trim();
        const soft = cs.getPropertyValue(`--${n}-soft`).trim();
        const flaeche = cs.getPropertyValue(`--${n}`).trim();
        const auf = cs.getPropertyValue(`--on-${n}`).trim();
        return { n, text, soft, auf, aufGrund: +k(text, grund).toFixed(2), aufSoft: +k(text, soft).toFixed(2),
          aufFlaeche: auf ? +k(auf, flaeche).toFixed(2) : 0 };
      });
    }, [ROLLEN, dunkel]);
    for (const x of r) {
      expect(x.text, `--${x.n}-text fehlt`).not.toBe('');
      expect(x.soft, `--${x.n}-soft fehlt`).not.toBe('');
      expect(x.aufGrund, `--${x.n}-text auf dem Grund`).toBeGreaterThanOrEqual(4.5);
      expect(x.aufSoft, `--${x.n}-text auf --${x.n}-soft`).toBeGreaterThanOrEqual(4.5);
      // Plaketten und Knöpfe sind fett gesetzt: 3:1 (WCAG, grosse/fette Schrift).
      expect(x.aufFlaeche, `--on-${x.n} auf --${x.n}`).toBeGreaterThanOrEqual(3);
    }
  });
}

test('Statusfarben stehen als Variable, nicht als Literal', () => {
  // Ein neues #e53935 neben var(--danger) wäre wieder der alte Zustand:
  // zwanzig Rottöne. Erlaubt bleiben die Definitionen selbst.
  const css = fs.readFileSync(path.join(__dirname, '..', '..', 'styles.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n').filter((z) => !/^\s*--[\w-]+\s*:/.test(z)).join('\n');
  const werte = ['#e53935', '#f44336', '#dc2626', '#cf2e2e', '#43a047', '#66bb6a', '#ff9800', '#e65100'];
  const treffer = werte.filter((w) => css.toLowerCase().includes(w));
  expect(treffer).toEqual([]);
});
