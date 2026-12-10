// Meine Buchungen (board/47) — Rundgang vom 09.12.2026, angemeldet.
//
// Befund: Ein Eventsuchender hatte keinen Ort für seine Buchungen. Eine
// Anfrage stand nur im Chat; keine Karte, kein Datum, kein Status. Diese
// Tests prüfen den ganzen Weg: anfragen → Karte entsteht → die Seite
// zeigt sie mit Datum, Chat und Kalender; dazu Ordnung, Zahlung und
// die Kalenderdatei.
const { test, expect } = require('@playwright/test');
const { openApp } = require('./helpers');

async function angemeldet(page) {
  const posts = [];
  await page.route('**/wp-json/eventboerse/v1/**', async (route) => {
    const req = route.request();
    const pfad = new URL(req.url()).pathname.replace(/.*\/eventboerse\/v1\//, '');
    if (req.method() !== 'GET') posts.push({ pfad, daten: req.postData() });
    let body = req.method() === 'GET' ? [] : { success: true };
    if (req.method() === 'POST' && pfad === 'conversations') body = { id: 77 };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await openApp(page);
  await page.evaluate(() => {
    currentUser = { id: 4242, name: 'Paula Planer', role: 'Eventplaner', baseRole: 'Eventplaner' };
    isLoggedIn = true;
    _boardProjects = [];
  });
  return posts;
}

test.describe('Meine Buchungen', () => {
  test('eine Anfrage wird eine Buchung mit Datum und Chat — und steht auf der Seite', async ({ page }) => {
    const posts = await angemeldet(page);
    // Ein echtes Inserat: Beispiele sind seit 10.12.2026 nicht buchbar
    // (beispiele.spec.js). Lokal gibt es nur Beispiele, also eine Kopie
    // als Datensatz aus der Datenbank.
    const id = await page.evaluate(() => {
      const vorlage = getHeroListings().find((l) => !ebIstGesuch(l) && l.providerId && l.providerId !== 4242);
      const echt = Object.assign({}, vorlage, { id: 20001, _fromDb: true, isDemo: false, providerId: 777 });
      LISTINGS.push(echt);
      return echt.id;
    });
    await page.evaluate((id) => navigateTo('detail', id), id);
    await page.evaluate(() => {
      document.getElementById('bookingDate').value = '2027-06-12';
      document.getElementById('bookingGuests').value = '80';
      bookListing();
    });
    await expect.poll(() => posts.some((p) => /^conversations\/77\/messages$/.test(p.pfad))).toBe(true);
    const karte = await page.evaluate(() => {
      const j = ebMeineBuchungen(_boardProjects)[0];
      return j && { stage: j.card.stage, datum: j.card.eventDate, chat: j.card.conversationId };
    });
    expect(karte).toEqual({ stage: 'kontaktiert', datum: '2027-06-12', chat: 77 });

    await page.evaluate(() => navigateTo('buchungen'));
    const liste = page.locator('#meineBuchungenListe');
    await expect(liste.locator('.eb-buchung')).toHaveCount(1);
    await expect(liste).toContainText('Kontaktiert');
    await expect(liste.locator('.eb-buchungen-tag')).toContainText('12.06.2027');
    await expect(liste.getByRole('button', { name: 'Chat' })).toBeVisible();
    await expect(liste.getByRole('button', { name: 'In Kalender' })).toBeVisible();
  });

  test('Ordnung: Kommendes nach Datum, ohne Datum danach, Vergangenes mit „Bewerten" zuletzt; Ideen fehlen', async ({ page }) => {
    await angemeldet(page);
    await page.evaluate(() => {
      const k = (o) => Object.assign({ id: 'c1', name: 'DJ Max', category: 'DJ & Musik', listingTitle: 'DJ für Hochzeiten', listingId: 10001, providerId: 1, price: 450, stage: 'angebot' }, o);
      _boardProjects = [
        { id: 'p1', name: 'Hochzeit', date: '2099-08-01', cards: [k({ id: 'a' }), k({ id: 'idee', stage: 'geplant' })] },
        { id: 'p2', name: 'Firmenfeier', date: '', cards: [k({ id: 'b', name: 'Catering Süd', eventDate: '2099-05-03' }), k({ id: 'c', name: 'Fotograf Nord' })] },
        { id: 'p3', name: 'Geburtstag', date: '2001-01-01', cards: [k({ id: 'd', name: 'Deko Alt', stage: 'abgeschlossen', paymentIntentId: 'pi_test123' })] },
      ];
      navigateTo('buchungen');
    });
    const namen = await page.locator('#meineBuchungenListe .eb-buchung h3').allTextContents();
    expect(namen).toEqual(['Catering Süd', 'DJ Max', 'Fotograf Nord', 'Deko Alt']);
    const gruppen = await page.locator('.eb-buchungen-tag').allTextContents();
    expect(gruppen[2]).toBe('Ohne Datum');
    expect(gruppen[3]).toBe('Vergangen');
    const alt = page.locator('.eb-buchungen-gruppe.is-vergangen .eb-buchung');
    await expect(alt).toContainText('bezahlt');
    await expect(alt.getByRole('button', { name: 'Bewerten' })).toBeVisible();
    await expect(alt.getByRole('button', { name: 'Zahlung' })).toBeVisible();
    await expect(page.locator('#meineBuchungenZahl')).toHaveText('4 Buchungen · 3 noch nicht bezahlt');
  });

  test('Kalenderdatei: ganztägig ohne Uhrzeit, Sonderzeichen maskiert', async ({ page }) => {
    await angemeldet(page);
    const ics = await page.evaluate(() => ebBuchungIcs({
      project: { id: 'p', name: 'Hochzeit; am See', date: '' },
      card: { id: 'x', name: 'DJ Max, Köln', category: 'DJ & Musik', eventDate: '2027-12-31' },
    }, new Date('2027-01-01T00:00:00Z')));
    expect(ics).toContain('DTSTART;VALUE=DATE:20271231');
    expect(ics).toContain('DTEND;VALUE=DATE:20280101');
    expect(ics).toContain('SUMMARY:DJ & Musik: DJ Max\\, Köln');
    expect(ics).toContain('Event: Hochzeit\\; am See');
    expect(ics.split('\r\n')[0]).toBe('BEGIN:VCALENDAR');
  });

  test('leer: erklärt, was hier erscheint, und führt zur Suche', async ({ page }) => {
    await angemeldet(page);
    await page.evaluate(() => navigateTo('buchungen'));
    await expect(page.locator('.eb-buchungen-leer')).toContainText('Noch keine Buchungen');
    await page.getByRole('button', { name: 'Dienstleister finden' }).click();
    await expect(page.locator('#page-browse')).toHaveClass(/active/);
  });

  test('Gäste werden zur Anmeldung geführt', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => navigateTo('buchungen'));
    await expect(page.locator('#loginModal')).toBeVisible();
    await expect(page.locator('#page-buchungen')).not.toHaveClass(/active/);
  });

  test('das Anfragedatum gilt auch in den Dienstleister-Terminen vor dem Projektdatum', async ({ page }) => {
    await angemeldet(page);
    const d = await page.evaluate(() => [
      ebAuftragDatum({ project: { date: '2027-01-01' }, card: { eventDate: '2027-06-12' } }),
      ebAuftragDatum({ project: { date: '2027-01-01' }, card: {} }),
      ebAuftragDatum({ project: { date: '2027-01-01' }, card: { eventDate: 'kaputt' } }),
    ]);
    expect(d).toEqual(['2027-06-12', '2027-01-01', '2027-01-01']);
  });
});
