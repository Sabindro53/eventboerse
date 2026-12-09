// Nutzbarkeit, Rundgang vom 09.12.2026 (Handy, 390 px, Gast).
//
// Gefunden auf der Live-Seite:
//   1. Neue Anbieter trugen „★ 0" auf der Karte und „0 (0 Bewertungen)"
//      im Kopf der Detailseite — liest sich wie eine schlechte Note.
//   2. Gäste sahen oben ein rotes „U" als Profilbild sowie Freunde,
//      Glocke und Chat, die alle nur zur Anmeldung führen.
//   3. Beta-Hinweis (6 Zeilen), Plakette, Logo-Zeile und Unterzeile
//      füllten den ersten Bildschirm; kein Angebot war zu sehen.
const { test, expect } = require('@playwright/test');
const { openApp } = require('./helpers');

test.describe('Bewertungen: keine „0" für neue Anbieter', () => {
  test.beforeEach(async ({ page }) => { await openApp(page); });

  test('Karte ohne Bewertung zeigt keinen Stern, mit Bewertung deutsch gerundet', async ({ page }) => {
    const r = await page.evaluate(() => {
      const karte = (l) => { const d = document.createElement('div'); d.innerHTML = renderListingCard(l); return d; };
      const basis = { id: 99001, title: 'Testangebot', category: 'dj', categoryLabel: 'DJ & Musik', listingType: 'offer',
        location: 'Köln', region: 'Köln', priceLabel: 'ab 100€ / Event', images: [], image: '', providerId: 1 };
      const ohne = karte(Object.assign({}, basis, { rating: 0, reviews: 0 }));
      const mit = karte(Object.assign({}, basis, { rating: 4.85, reviews: 3 }));
      return {
        ohneStern: !!ohne.querySelector('.listing-card-rating'),
        ohneText: ohne.textContent,
        mitStern: (mit.querySelector('.listing-card-rating') || {}).textContent || '',
      };
    });
    expect(r.ohneStern).toBe(false);
    expect(r.ohneText).not.toMatch(/★\s*0|star\s*0\b/);
    expect(r.mitStern).toContain('4,9');
  });

  test('Detailkopf: „Noch keine Bewertungen" statt „0 (0 Bewertungen)"', async ({ page }) => {
    const r = await page.evaluate(() => {
      ebDetailBewertungZeigen(0, 0);
      const z = document.getElementById('detailRating');
      const a = { zahlSichtbar: !z.hidden, text: document.getElementById('detailReviewCount').textContent };
      ebDetailBewertungZeigen(4.9, 1);
      return { a, b: { zahlSichtbar: !z.hidden, zahl: z.textContent, text: document.getElementById('detailReviewCount').textContent } };
    });
    expect(r.a.zahlSichtbar).toBe(false);
    expect(r.a.text).toBe('Noch keine Bewertungen');
    expect(r.b.zahlSichtbar).toBe(true);
    expect(r.b.zahl).toBe('4,9');
    expect(r.b.text).toBe('(1 Bewertung)');
  });
});

test.describe('Kopfleiste für Gäste', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('Gast: Knopf „Anmelden", kein „U", keine Glocke', async ({ page }) => {
    await openApp(page);
    await expect(page.locator('#navAnmelden')).toBeVisible();
    await expect(page.locator('#avatarBtn img')).toBeHidden();
    await expect(page.locator('.nav-icon-btn[aria-label="Benachrichtigungen"]')).toBeHidden();
    await page.locator('#navAnmelden').click();
    await expect(page.locator('#loginModal')).toBeVisible();
  });

  test('angemeldet: Profilbild statt Knopf', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => document.body.classList.add('eb-angemeldet'));
    await expect(page.locator('#navAnmelden')).toBeHidden();
    await expect(page.locator('#avatarBtn img')).toBeVisible();
  });
});

test.describe('Erster Bildschirm auf dem Handy', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('Beta-Hinweis zeigt eine Zeile, „Mehr" klappt den vollen Wortlaut auf', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => { const b = document.getElementById('betaBanner'); if (b) b.hidden = false; });
    const rest = page.locator('#betaBannerRest');
    const mehr = page.locator('.beta-banner-mehr');
    await expect(rest).toBeHidden();
    const hoehe = await page.locator('#betaBanner').evaluate((e) => e.getBoundingClientRect().height);
    expect(hoehe).toBeLessThan(70);
    await mehr.click();
    await expect(rest).toBeVisible();
    await expect(rest).toContainText('Stripe läuft im Testmodus');
    await expect(mehr).toHaveAttribute('aria-expanded', 'true');
  });

  test('Suchfeld liegt in der oberen Bildschirmhälfte', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => { const b = document.getElementById('betaBanner'); if (b) b.hidden = false; });
    const y = await page.locator('.ai-searchbar').first().evaluate((e) => e.getBoundingClientRect().top);
    expect(y).toBeLessThan(844 / 2);
  });
});
