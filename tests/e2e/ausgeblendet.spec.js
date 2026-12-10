// @ts-check
/**
 * Ausgeblendete Bereiche — Entscheidung des Inhabers vom 10.12.2026.
 *
 * Freunde & Gruppen, die Assistenten-Figur, die Sprachsteuerung und der
 * Planungs-Guide sind ausgeblendet, nicht gelöscht (EB_AUSGEBLENDET in
 * core/00-basis.js). Das Business-Cockpit hat keinen Menüeintrag mehr; seine
 * Zahlen stehen oben auf „Aufträge".
 *
 * Geprüft wird beides: dass die Einstiege wirklich weg sind, und dass nichts
 * ins Leere führt — alte Links landen weiter, und ein eingeschalteter
 * Bereich ist vollständig zurück.
 */
const { test, expect } = require('@playwright/test');
const { openApp, warteAufAppBereit, funktionenAn } = require('./helpers');

const ANBIETER = { id: 5, name: 'DJ Julian', role: 'Dienstleister' };

async function alsAnbieter(page) {
  await openApp(page);
  await warteAufAppBereit(page);
  await page.evaluate((u) => {
    currentUser = u; isLoggedIn = true;
    document.getElementById('loggedOutMenu').style.display = 'none';
    document.getElementById('loggedInMenu').style.display = '';
    _applyRoleNav();
    const banner = document.getElementById('betaBanner');
    if (banner) banner.hidden = true;
  }, ANBIETER);
}

const sichtbar = (page, sel) => page.evaluate((s) =>
  [...document.querySelectorAll(s)].filter((e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed' && getComputedStyle(e).display !== 'none').length, sel);

test.describe('Standard: ausgeblendet', () => {
  test('kein Einstieg zu Freunde & Gruppen, weder Kopf noch Menü noch „Mein Bereich"', async ({ page }) => {
    await alsAnbieter(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    expect(await sichtbar(page, '.journey-friends-nav')).toBe(0);
    await page.click('#avatarBtn');
    await expect(page.locator('#userMenu').getByRole('button', { name: /Freunde/ })).toBeHidden();
    await expect(page.locator('#userMenu').getByRole('button', { name: /Business-Cockpit/ })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.evaluate(() => navigateTo('profile'));
    await expect(page.locator('#ownProfileHub')).toBeVisible();
    await expect(page.locator('#ownProfileHub')).not.toContainText('Freunde');
    await expect(page.locator('#ownProfileHub')).not.toContainText('Einnahmen');
  });

  test('der alte Link /freunde landet weiter auf seiner Seite', async ({ page }) => {
    await alsAnbieter(page);
    await page.evaluate(() => navigateTo('freunde'));
    await expect(page.locator('#page-freunde')).toHaveClass(/active/);
  });

  test('der Assistent öffnet über einen schlichten Knopf, ohne Figur und ohne Figurenwahl', async ({ page }) => {
    await openApp(page);
    await warteAufAppBereit(page);
    const knopf = page.locator('#qaLauncher');
    await expect(knopf).toBeVisible();
    await expect(page.locator('#qaLauncher .eb-qa-launcher-symbol')).toBeVisible();
    await expect(page.locator('#qaLauncher .eb-qa-launcher-icon')).toBeHidden();
    const box = await knopf.boundingBox();
    expect(box && box.width, 'der Knopf ist nicht fingergroß').toBeGreaterThanOrEqual(44);
    await knopf.click();
    await expect(page.locator('#qaPanel')).toBeVisible();
    await expect(page.locator('#qaFigurWahl'), 'die Figurenwahl erscheint trotzdem').toBeHidden();
    await expect(page.locator('#qaFigurWechseln')).toBeHidden();
    await expect(page.locator('#qaInput')).toBeFocused();
  });

  test('der Planungs-Assistent hat weder Mikrofon noch Sprachausgabe', async ({ page }) => {
    await openApp(page);
    await warteAufAppBereit(page);
    await page.evaluate(() => navigateTo('board'));
    await page.evaluate(() => { _planningWorkspaceMode = 'assistant'; renderBoardPage(); });
    await expect(page.locator('#baiInput')).toBeVisible();
    await expect(page.locator('#baiMic')).toBeHidden();
    await expect(page.locator('#baiVoiceToggle')).toBeHidden();
  });

  test('die Checkliste steht ohne den Guide darüber', async ({ page }) => {
    await openApp(page);
    await warteAufAppBereit(page);
    const html = await page.evaluate(() => _renderBoardGuide({ id: 1, name: 'Test', eventType: 'hochzeit', date: '2027-08-01', cards: [], checklist: [] }));
    expect(html).toBe('');
  });
});

test.describe('Aufträge trägt die Zahlen des Business-Cockpits', () => {
  test('Kennzahlen oben, die volle Seite ist verlinkt', async ({ page }) => {
    await page.route('**/board-bookings**', (r) => r.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ bookings: [
        { card: { id: 'c1', price: 800, stage: 'angebot' }, project_id: 1, project_name: 'Hochzeit A', project_date: '2027-06-01', customer_name: 'Anna' },
        { card: { id: 'c2', price: '1.200 €', stage: 'abgeschlossen', paidAt: '2026-11-01', paymentIntentId: 'pi_test' }, project_id: 2, project_name: 'Firmenfeier', project_date: '2026-11-20', customer_name: 'Ben' },
      ] }) }));
    await alsAnbieter(page);
    await page.evaluate(() => navigateTo('auftraege'));
    const leiste = page.locator('#auftraegeContent .auftraege-kennzahlen');
    await expect(leiste).toBeVisible();
    await expect(leiste.locator('.business-kpi')).toHaveCount(3);
    await expect(leiste).toContainText('2.000,00');
    await expect(leiste).toContainText('Offene Aufträge');
    await leiste.getByRole('button', { name: /Umsatz, Steuern/ }).click();
    await expect(page.locator('#page-business')).toHaveClass(/active/);
  });

  test('auf dem Handy stehen die Kennzahlen untereinander, ohne Überlauf', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await alsAnbieter(page);
    await page.evaluate(() => navigateTo('auftraege'));
    await expect(page.locator('.auftraege-kennzahlen')).toBeVisible();
    const r = await page.evaluate(() => ({
      breit: document.documentElement.scrollWidth,
      spalten: getComputedStyle(document.querySelector('.auftraege-kennzahlen .business-kpis')).gridTemplateColumns.split(' ').length,
    }));
    expect(r.breit).toBeLessThanOrEqual(390);
    expect(r.spalten).toBe(1);
  });
});

test.describe('Eingeschaltet ist alles zurück', () => {
  test('mit EB_FUNKTIONEN_AN kehren Figur, Stimme und Gruppen zurück', async ({ page }) => {
    await funktionenAn(page, ['gruppen', 'figur', 'stimme', 'guide']);
    await alsAnbieter(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    expect(await page.evaluate(() => EB_AUSGEBLENDET.length)).toBe(0);
    await expect(page.locator('.journey-friends-nav')).toBeVisible();
    await expect(page.locator('#qaLauncher .eb-qa-launcher-icon')).toBeVisible();
    await expect(page.locator('#qaLauncher .eb-qa-launcher-symbol')).toBeHidden();
  });
});
