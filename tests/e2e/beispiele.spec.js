// @ts-check
/**
 * Ehrlicher Start — Entscheidung des Inhabers vom 10.12.2026.
 *
 * Beispiel-Inserate dürfen mitlaufen, aber nur ehrlich: keine erfundenen
 * Sterne, Bewertungen, Abzeichen, Bewertungstexte, Likes oder Chats. Jede
 * Fläche kennzeichnet sie als „Beispiel", und buchen, anfragen, bewerten
 * oder aufs Board legen lässt sich keins.
 */
const { test, expect } = require('@playwright/test');
const { openApp, warteAufAppBereit } = require('./helpers');

// openApp() stellt den Live-Zustand her (EB_HIDE_DEMO=false, helpers.js);
// danach wird der gewünschte Zustand gesetzt, gelesen wird er beim Zeichnen.
async function mitBeispielen(page, zeigen) {
  await openApp(page);
  await warteAufAppBereit(page);
  await page.evaluate((z) => {
    window.EB_HIDE_DEMO = !z;
    const b = document.getElementById('betaBanner'); if (b) b.hidden = true;
  }, zeigen);
}

const ERSTES_BEISPIEL = () => LISTINGS.find((l) => ebIstBeispiel(l)).id;

test.describe('Keine erfundenen Zahlen', () => {
  test('kein Beispiel trägt Sterne, Bewertungszahl oder Abzeichen', async ({ page }) => {
    await mitBeispielen(page, true);
    const r = await page.evaluate(() => {
      const bsp = LISTINGS.filter((l) => ebIstBeispiel(l));
      return {
        anzahl: bsp.length,
        mitZahl: bsp.filter((l) => Number(l.rating) > 0 || Number(l.reviews) > 0).map((l) => l.title),
        mitAbzeichen: bsp.filter((l) => l.badge).map((l) => l.title),
        reviewsKonstante: typeof DEMO_REVIEWS !== 'undefined',
        chatsKonstante: typeof DEMO_CHATS !== 'undefined',
      };
    });
    expect(r.anzahl, 'es gibt keine Beispiele mehr — der Test misst nichts').toBeGreaterThan(0);
    expect(r.mitZahl).toEqual([]);
    expect(r.mitAbzeichen).toEqual([]);
    expect(r.reviewsKonstante, 'erfundene Bewertungstexte sind zurück').toBe(false);
    expect(r.chatsKonstante, 'erfundene Chats sind zurück').toBe(false);
  });

  test('auch ein Server-Beispiel mit Sternen zeigt keine', async ({ page }) => {
    await mitBeispielen(page, true);
    const r = await page.evaluate(() => ebHatBewertung({ isDemo: true, rating: 4.9, reviews: 80 }));
    expect(r).toBe(false);
  });
});

test.describe('Sichtbar gekennzeichnet', () => {
  test('Suche: jede Beispielkarte sagt „Beispiel", oben steht der Starthinweis', async ({ page }) => {
    await mitBeispielen(page, true);
    await page.evaluate(() => navigateTo('browse'));
    await expect(page.locator('#browseGrid .listing-card').first()).toBeVisible();
    const r = await page.evaluate(() => [...document.querySelectorAll('#browseGrid .listing-card')].map((k) => {
      const l = LISTINGS.find((x) => String(x.id) === k.getAttribute('data-listing-id'));
      return { bsp: ebIstBeispiel(l), label: !!k.querySelector('.listing-beispiel'), stern: !!k.querySelector('.listing-card-rating') };
    }));
    const bsp = r.filter((x) => x.bsp);
    expect(bsp.length).toBeGreaterThan(0);
    expect(bsp.filter((x) => !x.label), 'Beispiel ohne Label').toEqual([]);
    expect(bsp.filter((x) => x.stern), 'Beispiel mit Stern').toEqual([]);
    expect(r.filter((x) => !x.bsp && x.label), 'echtes Inserat als Beispiel markiert').toEqual([]);
    const leiste = await page.evaluate(() => [...document.querySelectorAll('.hero-marquee-card')].map((k) => {
      const id = Number(((k.getAttribute('onclick') || '').match(/'detail',(\d+)/) || [])[1]);
      const l = LISTINGS.find((x) => x.id === id);
      return { bsp: ebIstBeispiel(l), label: !!k.querySelector('.listing-beispiel') };
    }));
    expect(leiste.filter((x) => x.bsp !== x.label), 'Kartenleiste oben: Label stimmt nicht').toEqual([]);
    await expect(page.locator('#browseStartHinweis')).toBeVisible();
    await expect(page.locator('#browseStartHinweis')).toContainText('Eventbörse startet gerade');
  });

  test('ohne Beispiele kein Label und kein Starthinweis', async ({ page }) => {
    await mitBeispielen(page, false);
    await page.evaluate(() => navigateTo('browse'));
    await page.waitForTimeout(300);
    await expect(page.locator('#browseGrid .listing-beispiel')).toHaveCount(0);
    await expect(page.locator('#browseStartHinweis')).toBeHidden();
  });

  test('Detailseite: Hinweis oben, Bewertungsbereich ohne erfundene Texte', async ({ page }) => {
    await mitBeispielen(page, true);
    const id = await page.evaluate(ERSTES_BEISPIEL);
    await page.evaluate((i) => navigateTo('detail', i), id);
    await expect(page.locator('#detailBeispiel')).toBeVisible();
    await expect(page.locator('#detailReviews')).toContainText('Beispiel-Inserat');
    await expect(page.locator('#detailReviews .review-card, #detailReviews .review-item')).toHaveCount(0);
  });

  test('Feed: Beispiel-Beiträge sind markiert und tragen keine erfundenen Likes', async ({ page }) => {
    await mitBeispielen(page, true);
    await page.evaluate(() => navigateTo('aktuelles', 'newest'));
    await page.waitForTimeout(800);
    const r = await page.evaluate(() => {
      const demo = (typeof _socialPosts !== 'undefined' ? _socialPosts : []).filter((p) => p && p._isDemo);
      const html = demo.slice(0, 3).map((p) => renderSocialPostCard(p));
      return { n: demo.length, alleMarkiert: html.every((h) => h.includes('listing-beispiel')),
        likes: html.map((h) => (h.match(/class="like-count">(\d+)</) || [])[1]) };
    });
    expect(r.n, 'keine Beispiel-Beiträge geladen — der Test misst nichts').toBeGreaterThan(0);
    expect(r.alleMarkiert).toBe(true);
    expect(r.likes.every((x) => x === '0')).toBe(true);
  });
});

test.describe('Nicht buchbar', () => {
  test('buchen, anfragen, bewerten und aufs Board legen sind gesperrt und sagen warum', async ({ page }) => {
    await mitBeispielen(page, true);
    const id = await page.evaluate(ERSTES_BEISPIEL);
    await page.evaluate((i) => {
      currentUser = { id: 9, name: 'Anna', role: 'Event-Planer' }; isLoggedIn = true;
      navigateTo('detail', i);
    }, id);
    // Die Detailseite setzt currentListing beim Zeichnen, nicht im Aufruf.
    await expect(page.locator('#detailBeispiel')).toBeVisible();
    await page.waitForFunction((i) => typeof currentListing !== 'undefined' && currentListing && currentListing.id === i, id);
    const r = await page.evaluate((i) => {
      const toasts = [];
      const orig = window.showToast;
      window.showToast = (m) => { toasts.push(m); };
      const modalVorher = document.querySelectorAll('.modal.active, .modal-overlay.active').length;
      bookListing(); startChat(); openReviewModal(); addCurrentListingToBoard(i);
      window.showToast = orig;
      return { toasts, modalNeu: document.querySelectorAll('.modal.active, .modal-overlay.active').length - modalVorher };
    }, id);
    expect(r.toasts).toHaveLength(4);
    expect(r.toasts.every((t) => /Beispiel-Inserat/.test(t))).toBe(true);
    expect(r.modalNeu, 'es öffnete sich trotzdem ein Dialog').toBe(0);
  });
});

test('abgemeldet zeigt der Chat keine erfundenen Gespräche', async ({ page }) => {
  await mitBeispielen(page, true);
  // /messages leitet Abgemeldete zur Anmeldung; die Liste selbst ist die
  // Stelle, an der früher die erfundenen Chats standen.
  await page.evaluate(() => { isLoggedIn = false; renderChatList(); });
  await expect(page.locator('#chatList')).toContainText('Melde dich an');
  await expect(page.locator('#chatList .chat-item')).toHaveCount(0);
});
