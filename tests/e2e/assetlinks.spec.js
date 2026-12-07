// Googles Zuordnungsdatei — ohne sie keine App Links und keine Passkeys in
// der Android-App. Gegenstück zu aasa.spec.js.
//
// Android prüft `/.well-known/assetlinks.json` beim Installieren (autoVerify)
// und merkt sich das Ergebnis. Deshalb gilt dieselbe Regel wie bei Apple:
// ohne gültigen Fingerabdruck wird NICHTS ausgeliefert.
const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..', '..');
const lies = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const FUNCTIONS = lies('functions.php');
const A = Array(32).fill('AB').join(':');
const B = Array(32).fill('0F').join(':');

let cache = null;
const stand = () => cache || (cache = JSON.parse(execFileSync('php',
  [path.join(__dirname, 'assetlinks.php')], { cwd: ROOT, encoding: 'utf8' })));

test.describe('Ohne gültigen Fingerabdruck wird nichts ausgeliefert', () => {
  for (const fall of ['ohne', 'platzhalter', 'zuKurz', 'einerKaputt', 'boesesPaket']) {
    test(`Fall „${fall}" liefert 404`, () => {
      const r = stand()[fall];
      expect(r.status, `${fall}: es wird trotzdem ein Status gesetzt`).toBeNull();
      expect(r.rumpf, `${fall}: es kommt ein Rumpf zurück`).toBe('');
    });
  }
});

test.describe('Mit Fingerabdruck stimmt die Datei', () => {
  test('Status 200, Inhaltstyp application/json, nosniff', () => {
    const r = stand().einer;
    expect(r.status).toBe(200);
    expect(r.kopf).toContain('Content-Type: application/json');
    expect(r.kopf.join(' ')).toMatch(/X-Content-Type-Options: nosniff/);
  });

  test('App Links UND Anmeldedaten sind freigegeben', () => {
    // get_login_creds fehlt am schnellsten — wie webcredentials bei Apple
    // merkt es niemand, bis sich jemand in der App anmelden will.
    const d = JSON.parse(stand().einer.rumpf);
    expect(d[0].relation).toContain('delegate_permission/common.handle_all_urls');
    expect(d[0].relation).toContain('delegate_permission/common.get_login_creds');
    expect(d[0].target).toEqual({
      namespace: 'android_app',
      package_name: 'de.eventboerse.app',
      sha256_cert_fingerprints: [A],
    });
  });

  test('mehrere Abdrücke (Play-Signatur + Upload) werden alle eingetragen, groß geschrieben', () => {
    const d = JSON.parse(stand().zwei.rumpf);
    expect(d[0].target.sha256_cert_fingerprints).toEqual([A, B]);
  });

  test('das HQ ist ausgeschlossen, VOR dem Auffangmuster', () => {
    const d = JSON.parse(stand().einer.rumpf);
    const teile = d[0].relation_extensions['delegate_permission/common.handle_all_urls']
      .dynamic_app_link_components;
    const hq = teile.findIndex((c) => c['/'] === '/hq/*' && c.exclude === true);
    const alle = teile.findIndex((c) => c['/'] === '/*');
    expect(hq).toBeGreaterThanOrEqual(0);
    expect(hq, 'der HQ-Ausschluss steht nach dem Auffangmuster').toBeLessThan(alle);
  });
});

test.describe('Route und Konfiguration passen zusammen', () => {
  test('genau der Pfad, den Android verlangt — MIT .json', () => {
    expect(FUNCTIONS).toMatch(/'\/\.well-known\/assetlinks\.json'\s*===\s*\$path/);
  });

  test('der Paketname stimmt mit der Capacitor-Konfiguration überein', () => {
    const cap = JSON.parse(lies('native', 'capacitor.config.json'));
    const m = FUNCTIONS.match(/EB_ANDROID_PACKAGE[\s\S]{0,120}?:\s*'([a-z0-9._]+)'/i);
    expect(m, 'Standard-Paketname nicht auffindbar').toBeTruthy();
    expect(m[1]).toBe(cap.appId);
  });

  test('der Fingerabdruck steht nicht im Repo', () => {
    expect(FUNCTIONS).toMatch(/defined\(\s*'EB_ANDROID_CERT_SHA256'\s*\)/);
    expect(FUNCTIONS).not.toMatch(/([0-9A-F]{2}:){31}[0-9A-F]{2}/);
  });

  test('das Einrichtungsskript prüft am Ende das erzeugte Manifest', () => {
    const s = lies('native', 'android-einrichten.sh');
    expect(s).toMatch(/autoVerify/);
    expect(s).toMatch(/xn--eventbrse-57a\.de/);
    // Nachlesen, nicht behaupten: das Skript liest das Manifest zurück.
    expect(s).toMatch(/AndroidManifest\.xml/);
  });
});

test.describe('Der Deploy trägt den Fingerabdruck ein', () => {
  const DEPLOY = lies('.github', 'workflows', 'ionos-deploy.yml');
  const schritt = () => {
    const i = DEPLOY.indexOf('Inject Android certificate fingerprint into wp-config.php');
    if (i < 0) return null;
    const j = DEPLOY.indexOf('\n      - name:', i + 10);
    return DEPLOY.slice(i, j < 0 ? DEPLOY.length : j);
  };

  test('es gibt einen Schritt, der das Secret liest', () => {
    expect(schritt()).toBeTruthy();
    expect(schritt()).toMatch(/secrets\.EB_ANDROID_CERT_SHA256/);
  });

  test('ohne Secret bleibt wp-config.php unangetastet', () => {
    expect(schritt()).toMatch(/if \[ -z "\$ANDROID_SHA256" \][\s\S]{0,400}exit 0/);
  });

  test('das Format wird VOR dem Schreiben geprüft', () => {
    expect(schritt()).toMatch(/\(\[0-9A-Fa-f\]\{2\}:\)\{31\}/);
  });
});
