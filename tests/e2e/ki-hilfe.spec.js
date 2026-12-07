// KI-Hilfe für Angemeldete (Inhaber, 07.12.2026: „Nur für Angemeldete").
//
// Die Größe, die Geld kostet, ist die Zahl der Modellaufrufe. Der
// Prüfstand ki-hilfe.php führt den ECHTEN eb_ki_hilfe() aus und zählt sie.
const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { openApp } = require('./helpers');

const ROOT = path.join(__dirname, '..', '..');
const FUNCTIONS = fs.readFileSync(path.join(ROOT, 'functions.php'), 'utf8');
const lauf = (an) => JSON.parse(execFileSync('php', [path.join(__dirname, 'ki-hilfe.php')],
  { cwd: ROOT, encoding: 'utf8', env: { ...process.env, EB_KI_AN: an ? '1' : '0' } }));
let AN = null;
const an = () => AN || (AN = lauf(true));

test.describe('KI-Hilfe: Server', () => {
  test('ohne EB_KI_HILFE_AN bleibt sie aus (AVV mit OpenRouter fehlt noch)', () => {
    expect(lauf(false).aus.daten).toEqual({ verfuegbar: false });
  });

  test('ohne passenden Abschnitt wird das Modell gar nicht gefragt', () => {
    expect(an().ohneWissen.daten.grund).toBe('kein_wissen');
  });

  test('dieselbe Frage (Groß/Klein, Leerzeichen, Reihenfolge der IDs) kommt aus dem Speicher', () => {
    expect(an().erste.daten.aus_speicher).toBe(false);
    expect(an().gleich.daten).toMatchObject({ aus_speicher: true, antwort: an().erste.daten.antwort });
  });

  test('mitgeschicktes „Wissen" wird ignoriert — nur der Server bestimmt den Text', () => {
    // Sonst könnte jemand eine Antwort präparieren, die der Speicher dann
    // jedem mit derselben Frage ausliefert.
    expect(an().modellInhalt).not.toContain('Provision ist 0');
  });

  test('Tageslimit je Konto: 20, am nächsten Tag wieder frei', () => {
    expect(an().limit.status).toBe(429);
    expect(an().limit.daten.grund).toBe('limit_nutzer');
    expect(an().neuerTag.status).toBe(200);
  });

  test('genau drei Modellaufrufe in sieben Anfragen', () => {
    // erste, gefaelscht, neuerTag. Nicht: ohne Wissen, Speicher, Limit, zu lang.
    expect(an().modellGesamt).toBe(3);
    expect(an().zuLang.status).toBe(400);
  });

  test('an das Modell geht keine Nutzerkennung', () => {
    // "role":"user" ist das Chat-Format, keine Kennung. Gesucht: Felder oder Werte zum Konto.
    const ohneRolle = an().modellInhalt.replace(/"role":"(user|system|assistant)"/g, '');
    expect(ohneRolle).not.toMatch(/"user"\s*:|user_id|nutzer_id|@|"7"/i);
  });

  test('die Route verlangt eine Anmeldung', () => {
    expect(FUNCTIONS).toMatch(/'\/hilfe\/frage',\s*array\([\s\S]{0,160}'permission_callback'\s*=>\s*'is_user_logged_in'/);
  });
});

async function bot(page, antwort) {
  const anfragen = [];
  await page.route('**/hilfe/frage*', (route) => {
    anfragen.push(JSON.parse(route.request().postData() || '{}'));
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(antwort) });
  });
  await openApp(page);
  await page.evaluate(() => { _ebKbLoad(); });
  await page.waitForFunction(() => window._ebKbState === 'ready');
  return anfragen;
}

// Eine Frage mit Treffern in der Suche, aber ohne sicheren Treffer.
// Findet Abschnitte, aber keinen sicheren Treffer: geht also an die KI.
const FRAGE = 'tipps für die deko im saal';

async function fragen(page, text) {
  await page.evaluate(() => openQaBot());
  await page.fill('#qaInput', text);
  await page.press('#qaInput', 'Enter');
}

test.describe('KI-Hilfe: im Bot', () => {
  test('angemeldet: Modell-Antwort mit sichtbarer KI-Kennzeichnung', async ({ page }) => {
    const anfragen = await bot(page, { verfuegbar: true, antwort: 'Du zahlst über Stripe.', ki: true });
    await page.evaluate(() => { window.currentUser = currentUser = { id: 1, name: 'T' }; });
    await fragen(page, FRAGE);
    const letzte = page.locator('#qaMessages .eb-qa-msg.bot').last();
    await expect(letzte).toContainText('Du zahlst über Stripe.');
    await expect(letzte.locator('.eb-qa-ki-marke')).toContainText('KI-Antwort');
    expect(anfragen).toHaveLength(1);
    expect(anfragen[0].frage).toBe(FRAGE);
    expect(anfragen[0].ids.length).toBeGreaterThan(0);
    expect(anfragen[0]).not.toHaveProperty('wissen');
  });

  test('ist sie aus, antwortet der Bot wie bisher — ohne Fehler, ohne Kennzeichnung', async ({ page }) => {
    await bot(page, { verfuegbar: false });
    await page.evaluate(() => { window.currentUser = currentUser = { id: 1, name: 'T' }; });
    await fragen(page, FRAGE);
    const letzte = page.locator('#qaMessages .eb-qa-msg.bot').last();
    await expect(letzte).toContainText(/Vielleicht hilft dir|nicht sicher|keinen eindeutigen|Hilf mir/);
    await expect(page.locator('.eb-qa-ki-marke')).toHaveCount(0);
  });

  test('als Gast wird die KI gar nicht gefragt', async ({ page }) => {
    const anfragen = await bot(page, { verfuegbar: true, antwort: 'x' });
    await page.evaluate(() => { window.currentUser = currentUser = null; });
    await fragen(page, FRAGE);
    await page.waitForTimeout(600);
    expect(anfragen).toHaveLength(0);
  });
});
