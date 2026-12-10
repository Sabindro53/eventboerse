// Design-Sperre (scripts/design-sperre.mjs): der Bestand an Farben,
// Schriftgrößen, Radien, z-index und !important darf nur schrumpfen.
const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..', '..');
const mod = () => import(path.join(ROOT, 'scripts', 'design-sperre.mjs'));

test.describe('Design-Sperre', () => {
  test('der festgeschriebene Stand passt zu styles.css', async () => {
    const { messen, pruefen, STAND } = await mod();
    const ist = messen(fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8'));
    expect(pruefen(ist, JSON.parse(fs.readFileSync(STAND, 'utf8')))).toEqual([]);
  });

  test('ein neuer Farbwert, eine neue Größe und mehr !important werden abgewiesen', async () => {
    const { messen, pruefen } = await mod();
    const soll = messen('.a{color:#fff;font-size:14px;border-radius:8px;z-index:2}');
    const ist = messen('.a{color:#FFF;font-size:14px;border-radius:8px;z-index:2}.b{color:#ff385c;font-size:13px!important}');
    const f = pruefen(ist, soll).join(' | ');
    expect(f).toContain('#ff385c');
    expect(f).toContain('13px');
    expect(f).toContain('!important');
    expect(f).not.toContain('#fff');
  });

  test('Werte in Kommentaren zählen nicht', async () => {
    const { messen } = await mod();
    expect(messen('/* #123456 font-size: 9px !important */ .a{color:#000}').farben).toEqual(['#000']);
  });
});
