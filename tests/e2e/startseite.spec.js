// Startseite ruhig (10.12.2026): eine Suche pro Bildschirm, Inserate auf
// dem Handy im ersten Bild, keine Handy-Leiste unten auf dem Desktop,
// Abzeichen nur aus echten Daten, Icons statt Emojis.
const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const { openApp } = require('./helpers');
const ROOT = path.join(__dirname, '..', '..');

test('Handy: eine Suche, und das erste Inserat ist ohne Scrollen zu sehen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page);
  await expect(page.locator('#navSearchBar')).toBeVisible();
  await expect(page.locator('#page-browse .ai-searchbar-outer')).toBeHidden();
  const karte = page.locator('#page-browse .listing-card').first();
  await expect(karte).toBeVisible();
  expect((await karte.boundingBox()).y).toBeLessThan(844);
});

test('Desktop: Kopfzeilen-Suche erst, wenn die große Suche aus dem Bild ist', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await expect(page.locator('#page-browse .ai-searchbar')).toBeVisible();
  await expect(page.locator('#navSearchBar')).toBeHidden();
  await page.evaluate(() => window.scrollTo({ top: 1200, behavior: 'instant' }));
  await expect(page.locator('#navSearchBar')).toBeVisible();
});

test('Desktop: die Navigation sitzt links, nicht als Handy-Leiste unten', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  const box = await page.locator('#mobileNav').boundingBox();
  expect(box.x).toBe(0);
  expect(box.width).toBeLessThan(120);
  expect(box.height).toBeGreaterThan(400);
  // Inhalt liegt nicht unter der Leiste.
  const seite = await page.locator('#page-browse .ai-hero').boundingBox();
  expect(seite.x).toBeGreaterThanOrEqual(box.width - 1);
});

test('Abzeichen: nur „Neu" und „Lücken-Deal", kein Superhost auf der Detailseite', async ({ page }) => {
  await openApp(page);
  const r = await page.evaluate(() => ({
    super: ebEchtesAbzeichen({ badge: 'Superhost' }),
    verif: ebEchtesAbzeichen({ badge: 'Verifiziert' }),
    neu: ebEchtesAbzeichen({ badge: 'Neu' }),
    deal: ebEchtesAbzeichen({ badge: 'Lücken-Deal' }),
    karten: [...document.querySelectorAll('.listing-badge')].map((b) => b.textContent.trim()),
  }));
  expect(r).toMatchObject({ super: '', verif: '', neu: 'Neu', deal: 'Lücken-Deal' });
  for (const k of r.karten) expect(['Neu', 'Lücken-Deal']).toContain(k);
  const detail = fs.readFileSync(path.join(ROOT, 'js/modules/search/12-detail-provider.js'), 'utf8');
  expect(detail).not.toMatch(/`Superhost ·/);
});

test('ein Anbieter kann sich kein Abzeichen selbst geben', () => {
  const php = fs.readFileSync(path.join(ROOT, 'functions.php'), 'utf8');
  const felder = php.match(/\$text_fields = array\(([\s\S]*?)\);/)[1];
  expect(felder).not.toMatch(/'badge'\s*=>/);
});

test('Kategorien und Beliebt-Chips tragen Icons, keine Emojis', () => {
  const html = fs.readFileSync(path.join(ROOT, 'app-shell.html'), 'utf8');
  expect(html).not.toContain('class="cat-emoji"');
  const chips = html.match(/<button class="ai-sug-chip"[^>]*>[^<]*/g) || [];
  for (const c of chips) expect(c).not.toMatch(/\p{Extended_Pictographic}/u);
});

test('kein Code zeigt mehr ein Emoji als Symbol an', () => {
  // Die Daten dürfen `emoji` noch tragen (Suche, Synonyme); angezeigt
  // wird überall das Material-Icon. Gesucht wird jedes `x.emoji`, das
  // nicht nur ein Datenfeld `emoji: '…'` ist.
  const dir = path.join(ROOT, 'js', 'modules');
  const treffer = [];
  for (const d of fs.readdirSync(dir)) {
    const sub = path.join(dir, d);
    if (!fs.statSync(sub).isDirectory()) continue;
    for (const f of fs.readdirSync(sub).filter((n) => n.endsWith('.js'))) {
      fs.readFileSync(path.join(sub, f), 'utf8').split('\n').forEach((z, i) => {
        if (/^\s*\/\//.test(z)) return;
        if (/[a-z_]\.emoji\b/i.test(z)) treffer.push(`${d}/${f}:${i + 1}`);
      });
    }
  }
  expect(treffer).toEqual([]);
});

test('auf dem Desktop verdeckt die Leiste den Betreiber-Hinweis nicht', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openApp(page);
  const r = await page.evaluate(() => {
    const leiste = document.querySelector('.mobile-nav').getBoundingClientRect();
    const text = document.querySelector('#betaBanner p');
    if (!text || !text.offsetParent) return { fehlt: true };
    return { leiste: leiste.right, text: text.getBoundingClientRect().left };
  });
  expect(r.fehlt, 'kein sichtbarer Hinweis — der Test prüfte nichts').toBeUndefined();
  expect(r.text).toBeGreaterThanOrEqual(r.leiste);
});
