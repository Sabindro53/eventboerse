// Bewegung „ausdrucksstark" (Inhaber, 07.12.2026).
//
// Gesichert wird, was die Bewegung NICHT darf: im Leerlauf laufen, den
// Hover-Effekt überschreiben, Seiten zum Bezugsrahmen für fixed machen,
// bei „Bewegung reduzieren" stattfinden.
const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const { openApp, spaNavigate } = require('./helpers');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'styles.css'), 'utf8');
const BLOCK = CSS.slice(CSS.indexOf('BEWEGUNG: AUSDRUCKSSTARK'));
const NAMEN = ['ebSeiteRein', 'ebKarteRein', 'ebParallaxe', 'ebHerz'];

const ebAnimationen = (page) => page.evaluate((namen) => document.getAnimations()
  .map((a) => ({ name: a.animationName || '', unendlich: a.effect.getTiming().iterations === Infinity }))
  .filter((a) => namen.includes(a.name)), NAMEN);

test.describe('Bewegung: Quelltext', () => {
  test('der Block existiert und hat keine Endlos-Animation', () => {
    expect(BLOCK.length).toBeGreaterThan(500);
    expect(BLOCK).not.toMatch(/\binfinite\b/);
  });

  test('Keyframes bewegen nie transform (Hover bleibt), Seiten nur die Deckkraft', () => {
    const koerper = {};
    for (const m of BLOCK.matchAll(/@keyframes (\w+) \{/g)) {
      let tiefe = 1, i = m.index + m[0].length;
      while (tiefe && i < BLOCK.length) { tiefe += BLOCK[i] === '{' ? 1 : BLOCK[i] === '}' ? -1 : 0; i++; }
      koerper[m[1]] = BLOCK.slice(m.index + m[0].length, i - 1);
    }
    expect(Object.keys(koerper).sort()).toEqual([...NAMEN].sort());
    for (const [name, k] of Object.entries(koerper)) expect(k, name).not.toMatch(/transform/);
    expect(koerper.ebSeiteRein).not.toMatch(/translate|scale/);
  });

  test('kein animation-range mit zwei Paaren — csso klebt sie zu „0%entry" zusammen', () => {
    expect(BLOCK.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/animation-range\s*:\s*[a-z-]+\s+[\d.]+%\s+[a-z-]+/);
  });

  test('alles Bewegte steht unter prefers-reduced-motion: no-preference', () => {
    const vor = BLOCK.slice(0, BLOCK.indexOf('@media (prefers-reduced-motion: no-preference)'));
    expect(vor).not.toMatch(/animation\s*:|@keyframes/);
  });
});

test.describe('Bewegung: im Browser', () => {
  test('Seitenwechsel blendet ein, Feed-Karten hängen am Scrollen', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const fehler = await openApp(page);
    await spaNavigate(page, 'aktuelles');
    await page.waitForSelector('.feed-post-card');
    const a = await ebAnimationen(page);
    expect(a.map((x) => x.name)).toEqual(expect.arrayContaining(['ebKarteRein']));
    expect(a.filter((x) => x.unendlich)).toEqual([]);
    expect(fehler).toEqual([]);
  });

  test('mit „Bewegung reduzieren" läuft keine davon', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openApp(page);
    await spaNavigate(page, 'aktuelles');
    await page.waitForSelector('.feed-post-card');
    expect(await ebAnimationen(page)).toEqual([]);
  });

  test('der Hover-Effekt der Inseratkarte überlebt die Scroll-Animation', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openApp(page);
    await spaNavigate(page, 'provider', 90001);
    const karte = page.locator('#providerListings .listing-card').first();
    await karte.waitFor();
    await karte.scrollIntoViewIfNeeded();
    await karte.hover();
    await expect.poll(() => karte.evaluate((el) => getComputedStyle(el).transform)).not.toBe('none');
  });

  test('Leisten sind aus Glas: Hintergrund durchscheinend, dahinter weichgezeichnet', async ({ page }) => {
    await openApp(page);
    const nav = await page.locator('#navbar').evaluate((el) => {
      const s = getComputedStyle(el);
      return { filter: s.backdropFilter || s.webkitBackdropFilter, bg: s.backgroundColor };
    });
    expect(nav.filter).toMatch(/blur\(22px\)/);
    expect(nav.bg).toMatch(/rgba\(.*, 0\.\d+\)/);
  });
});
