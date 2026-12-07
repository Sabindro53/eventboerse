// Der Stripe-Testlauf (scripts/stripe-testlauf.mjs) legt bei Stripe echte
// Objekte an: Zahlungen, Erstattungen, Chargebacks. Mit einem Live-Schlüssel
// wären das echte Buchungen auf echte Konten. Diese Suite prüft die Sperren,
// die das verhindern — der Lauf selbst braucht Docker und Stripe und läuft
// deshalb nicht hier, sondern per Hand (Workflow „Stripe-Testlauf").
const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..', '..');
const SKRIPT = path.join(ROOT, 'scripts', 'stripe-testlauf.mjs');
const COMPOSE = fs.readFileSync(path.join(ROOT, 'scripts', 'stripe-testlauf', 'docker-compose.yml'), 'utf8');
const WF = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'stripe-testlauf.yml'), 'utf8');

// Schlüsselförmige Platzhalter erst zur Laufzeit zusammensetzen (Push
// Protection, geheimnisse.mjs).
const k = (art, modus) => `${art}_${modus}_${'x'.repeat(24)}`;

async function vorpruefung(env) {
  const { pruefeSchluessel } = await import(SKRIPT);
  return pruefeSchluessel(env);
}

test.describe('Stripe-Testlauf: nur Testmodus', () => {
  test('Test-Schlüssel werden angenommen', async () => {
    expect(await vorpruefung({ EB_STRIPE_TEST_SECRET_KEY: k('sk', 'test'), EB_STRIPE_TEST_PUBLIC_KEY: k('pk', 'test') }))
      .toEqual([]);
    expect(await vorpruefung({ EB_STRIPE_TEST_SECRET_KEY: k('rk', 'test'), EB_STRIPE_TEST_PUBLIC_KEY: k('pk', 'test') }))
      .toEqual([]);
  });

  test('ein Live-Schlüssel wird abgewiesen — geheim wie öffentlich', async () => {
    const geheim = await vorpruefung({ EB_STRIPE_TEST_SECRET_KEY: k('sk', 'live'), EB_STRIPE_TEST_PUBLIC_KEY: k('pk', 'test') });
    expect(geheim.join(' ')).toMatch(/kein Test-Schlüssel/);
    const eingeschraenkt = await vorpruefung({ EB_STRIPE_TEST_SECRET_KEY: k('rk', 'live'), EB_STRIPE_TEST_PUBLIC_KEY: k('pk', 'test') });
    expect(eingeschraenkt.join(' ')).toMatch(/kein Test-Schlüssel/);
    const oeffentlich = await vorpruefung({ EB_STRIPE_TEST_SECRET_KEY: k('sk', 'test'), EB_STRIPE_TEST_PUBLIC_KEY: k('pk', 'live') });
    expect(oeffentlich.join(' ')).toMatch(/kein Test-Schlüssel/);
  });

  test('fehlende Schlüssel sind kein Bestehen', async () => {
    expect((await vorpruefung({})).length).toBe(2);
  });

  test('ohne Schlüssel startet der Lauf nichts und endet rot', () => {
    // Echt ausgeführt, mit leerer Umgebung: Exit 1, bevor Docker gefragt wird.
    let code = 0; let ausgabe = '';
    try {
      execFileSync(process.execPath, [SKRIPT], { env: { PATH: '' }, encoding: 'utf8', timeout: 20000 });
    } catch (e) { code = e.status; ausgabe = e.stdout; }
    expect(code, 'ohne Schlüssel grün — „nicht geprüft" sähe aus wie „bestanden"').toBe(1);
    expect(ausgabe).toMatch(/nichts gestartet/);
  });

  test('das Theme läuft schreibgeschützt und fest im Testmodus', () => {
    expect(COMPOSE).toMatch(/\.\.\/\.\.:\/var\/www\/html\/wp-content\/themes\/eventboerse:ro/);
    expect(COMPOSE).toMatch(/define\( 'EB_STRIPE_MODE', 'test' \)/);
    // Keine Live-Konstante: das Theme fiele sonst im Zweifel auf sie zurück.
    expect(COMPOSE).not.toMatch(/EB_STRIPE_(LIVE_)?(SECRET|PUBLIC)_KEY'/);
  });

  test('Webhooks wie live: dieselben Ereignisse, keine Connect-Ereignisse', () => {
    expect(COMPOSE).toMatch(/- --events\n\s+- \$\{EB_TESTLAUF_EVENTS:-\}/);
    expect(COMPOSE).not.toMatch(/forward-connect-to/);
    // Der Schlüssel geht als Umgebung an die CLI, nicht als Argument.
    expect(COMPOSE).not.toMatch(/--api-key/);
    expect(COMPOSE).toMatch(/STRIPE_API_KEY: \$\{EB_STRIPE_TEST_SECRET_KEY:-\}/);
  });

  test('der Workflow läuft nur von Hand und nur mit Test-Secrets', () => {
    expect(WF).toMatch(/^on:\n {2}workflow_dispatch:\n\n/m);
    expect(WF).not.toMatch(/secrets\.EB_STRIPE_(SECRET|PUBLIC)_KEY/);
    expect(WF).toMatch(/EB_STRIPE_TEST_SECRET_KEY: \$\{\{ secrets\.EB_STRIPE_TEST_SECRET_KEY \}\}/);
  });
});
