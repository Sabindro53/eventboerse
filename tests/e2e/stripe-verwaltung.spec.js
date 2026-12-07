// Stripe-Verwaltung in der App (Inhaber, 07.12.2026).
//
// Anbieter sehen Kontostand, Auszahlungen, Zahlungen und Kontodaten als
// Stripes „Connect embedded components" in einem Fenster der App statt im
// Express-Dashboard. Geprüft wird ohne Netz: Server und connect.js werden
// abgefangen, die App selbst läuft echt.
const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const { openApp } = require('./helpers');

const ROOT = path.join(__dirname, '..', '..');
const FUNCTIONS = fs.readFileSync(path.join(ROOT, 'functions.php'), 'utf8');

/** Die Funktion samt Rumpf (Klammern zählen). */
function rumpf(name) {
  const start = FUNCTIONS.indexOf(`function ${name}(`);
  let i = FUNCTIONS.indexOf('{', start), t = 0, j = i;
  for (; j < FUNCTIONS.length; j++) {
    if (FUNCTIONS[j] === '{') t++;
    else if (FUNCTIONS[j] === '}' && !--t) break;
  }
  return FUNCTIONS.slice(start, j + 1);
}

// Eine Attrappe von connect.js: merkt sich init und jedes create.
const ATTRAPPE = `
  window.__sc = { init: null, erzeugt: [], secrets: [] };
  window.StripeConnect = { init: function (opt) {
    window.__sc.init = { publishableKey: opt.publishableKey, locale: opt.locale };
    opt.fetchClientSecret().then(function (s) { window.__sc.secrets.push(s); });
    return { create: function (teil) {
      window.__sc.erzeugt.push(teil);
      var el = document.createElement('stripe-connect-' + teil);
      el.textContent = teil; return el;
    } };
  } };`;

async function aufbauen(page, sitzung) {
  const anfragen = { connectJs: 0, sitzung: 0 };
  await page.route('**/stripe/connect/session*', (route) => {
    anfragen.sitzung++;
    route.fulfill(sitzung);
  });
  await page.route('https://connect-js.stripe.com/**', (route) => {
    anfragen.connectJs++;
    route.fulfill({ status: 200, contentType: 'application/javascript', body: ATTRAPPE });
  });
  await openApp(page);
  return anfragen;
}

const OK = { status: 200, contentType: 'application/json',
  body: JSON.stringify({ client_secret: 'accs_secret_test', publishable_key: 'pk_test_x' }) };

test.describe('Stripe-Verwaltung: das Fenster', () => {
  test('öffnet mit Übersicht: Hinweisleiste, Kontostand, Auszahlungen', async ({ page }) => {
    const anfragen = await aufbauen(page, OK);
    await page.evaluate(() => openStripeVerwaltung());
    await page.waitForFunction(() => window.__sc && window.__sc.erzeugt.length >= 3);
    const sc = await page.evaluate(() => window.__sc);
    expect(sc.erzeugt).toEqual(['notification-banner', 'balances', 'payouts']);
    expect(sc.init).toEqual({ publishableKey: 'pk_test_x', locale: 'de-DE' });
    expect(sc.secrets).toEqual(['accs_secret_test']);
    expect(anfragen.connectJs).toBe(1);
    await expect(page.locator('#ebStripeVerwaltung')).toBeVisible();
    await expect(page.locator('#ebStripePanel-uebersicht stripe-connect-payouts')).toHaveCount(1);
  });

  test('Zahlungen und Konto entstehen erst beim Öffnen ihres Reiters — und nur einmal', async ({ page }) => {
    await aufbauen(page, OK);
    await page.evaluate(() => openStripeVerwaltung());
    await page.waitForFunction(() => window.__sc && window.__sc.erzeugt.length === 3);
    await page.click('#ebStripeTab-zahlungen');
    await page.click('#ebStripeTab-konto');
    await page.click('#ebStripeTab-zahlungen');
    const erzeugt = await page.evaluate(() => window.__sc.erzeugt);
    expect(erzeugt).toEqual(['notification-banner', 'balances', 'payouts', 'payments', 'account-management']);
    await expect(page.locator('#ebStripeTab-zahlungen')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#ebStripePanel-uebersicht')).toBeHidden();
  });

  test('Escape schließt und gibt den Fokus zurück', async ({ page }) => {
    await aufbauen(page, OK);
    await page.evaluate(() => {
      const b = document.createElement('button'); b.id = 'ausloeser'; b.textContent = 'x';
      document.body.appendChild(b); b.focus(); openStripeVerwaltung();
    });
    await expect(page.locator('#ebStripeVerwaltung')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#ebStripeVerwaltung')).toBeHidden();
    expect(await page.evaluate(() => document.activeElement && document.activeElement.id)).toBe('ausloeser');
  });

  test('ohne Auszahlungskonto: klare Ansage, und connect.js wird NICHT geladen', async ({ page }) => {
    // Erst die Sitzung, dann das fremde Skript: wer kein Konto hat, lädt
    // nichts von Stripe in die Seite.
    const anfragen = await aufbauen(page, { status: 409, contentType: 'application/json',
      body: JSON.stringify({ message: 'Noch kein Auszahlungskonto verbunden.', code: 'kein_konto' }) });
    await page.evaluate(() => openStripeVerwaltung());
    await expect(page.locator('#ebStripeVwStatus')).toContainText('Verbinde zuerst dein Auszahlungskonto');
    expect(anfragen.connectJs).toBe(0);
  });

  test('fällt Stripe aus, bleibt der Weg ins Dashboard', async ({ page }) => {
    await aufbauen(page, { status: 502, contentType: 'application/json', body: '{"message":"x"}' });
    await page.evaluate(() => openStripeVerwaltung());
    await expect(page.locator('#ebStripeVwStatus')).toContainText('Im Stripe-Dashboard öffnen');
    await expect(page.locator('.eb-stripe-vw-link')).toBeVisible();
  });
});

test.describe('Stripe-Verwaltung: der Server', () => {
  const s = rumpf('eb_stripe_connect_session');

  test('die Konto-ID kommt aus dem eigenen User-Meta, nie aus der Anfrage', () => {
    expect(s).toMatch(/get_user_meta\(\s*\$user->ID,\s*'eb_stripe_connect_id'/);
    expect(s, 'ein Anfrage-Parameter bestimmt das Konto').not.toMatch(/get_param|\$_(GET|POST|REQUEST)/);
  });

  test('Erstattungen und Streitfälle bleiben auf unserem eigenen Weg', () => {
    expect(s).toMatch(/'refund_management'\s*=>\s*'false'/);
    expect(s).toMatch(/'dispute_management'\s*=>\s*'false'/);
  });

  test('die Hinweisleiste ist dabei (Stripe: Pflicht für gesunde Konten)', () => {
    expect(s).toMatch(/'notification_banner'\s*=>\s*array\(\s*'enabled'\s*=>\s*'true'/);
  });

  test('das Geheimnis wird nicht zwischengespeichert, die Route braucht Anmeldung', () => {
    expect(s).toMatch(/Cache-Control',\s*'no-store'/);
    expect(FUNCTIONS).toMatch(/'\/stripe\/connect\/session',\s*array\([\s\S]{0,160}'permission_callback'\s*=>\s*'is_user_logged_in'/);
  });

  test('die CSP erlaubt connect.js als Skript und Frame, Stripe-Bilder', () => {
    expect(FUNCTIONS).toMatch(/"script-src 'self' 'unsafe-inline' https:\/\/js\.stripe\.com https:\/\/connect-js\.stripe\.com"/);
    expect(FUNCTIONS).toMatch(/"frame-src [^"]*https:\/\/connect-js\.stripe\.com/);
    expect(FUNCTIONS).toMatch(/"img-src [^"]*https:\/\/\*\.stripe\.com/);
  });
});
