// Responsive: keine Seite darf auf dem Handy seitlich überlaufen.
// Ein horizontaler Scrollbalken ist auf dem Telefon der häufigste Fehler,
// den man auf dem Desktop nie sieht. Geprüft wird jede Seite des Markups
// (id="page-…") in drei Breiten, als Gast und angemeldet.
const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const { openApp } = require('./helpers');

const SHELL = fs.readFileSync(path.join(__dirname, '..', '..', 'app-shell.html'), 'utf8');
const SEITEN = [...new Set([...SHELL.matchAll(/id="page-([a-z0-9-]+)"/g)].map((m) => m[1]))];
const BREITEN = [{ w: 375, h: 812 }, { w: 768, h: 1024 }, { w: 1280, h: 800 }];

// html hat overflow-x: hidden — ein Überstand erzeugt keinen Scrollbalken,
// er wird abgeschnitten. Deshalb wird nicht scrollWidth gemessen, sondern
// jedes sichtbare Element der aktiven Seite, das über den rechten Rand
// ragt. Ausgenommen ist, was in einem eigenen Scroll- oder Clip-Bereich
// liegt (Karussells, Chip-Leisten): dort ist Überstand gewollt.
async function ueberlauf(page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const seite = document.querySelector('.page.active');
    if (!seite) return null;
    const eingefasst = (el) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX;
        if (ox !== 'visible') return p !== document.documentElement;
      }
      return false;
    };
    const raus = [...seite.querySelectorAll('*')].filter((el) => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || r.right <= vw + 1) return false;
      const s = getComputedStyle(el);
      if (s.visibility === 'hidden' || s.position === 'fixed' || s.display === 'none') return false;
      return !eingefasst(el);
    }).filter((el, _, alle) => !alle.includes(el.parentElement));
    if (!raus.length) return null;
    const name = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') +
      (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
    return { zuBreit: Math.round(Math.max(...raus.map((el) => el.getBoundingClientRect().right)) - vw), elemente: raus.slice(0, 3).map(name) };
  });
}

for (const angemeldet of [false, true]) {
  for (const { w, h } of BREITEN) {
    test(`kein seitlicher Überlauf, ${w}px, ${angemeldet ? 'angemeldet' : 'Gast'}`, async ({ page }) => {
      test.setTimeout(120000);
      await page.setViewportSize({ width: w, height: h });
      await page.route('**/wp-json/eventboerse/v1/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
      await openApp(page);
      if (angemeldet) {
        await page.evaluate(() => {
          currentUser = { id: 7, name: 'Test Nutzer', email: 'test@example.test', role: 'dienstleister' };
          isLoggedIn = true;
          if (typeof applyLogin === 'function') try { applyLogin(currentUser); } catch (e) {}
        });
      }
      const fehler = [];
      for (const s of SEITEN) {
        await page.evaluate((p) => { try { navigateTo(p); } catch (e) {} }, s);
        await page.waitForTimeout(150);
        const u = await ueberlauf(page);
        if (u) fehler.push(`${s}: ${u.zuBreit}px zu breit (${u.elemente.join(', ')})`);
      }
      expect(fehler, fehler.join('\n')).toEqual([]);
    });
  }
}
