// Beiträge im Feed auf dem Server (07.12.2026).
//
// Vorher lagen Beiträge, Likes und Kommentare nur im localStorage des
// Verfassers — niemand sonst sah sie. Der Prüfstand beitraege.php führt die
// ECHTEN Handler gegen SQLite aus; die Tabellen kommen aus demselben SQL wie
// im Betrieb.
const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..', '..');
let STAND = null;
const s = () => STAND || (STAND = JSON.parse(execFileSync('php',
  [path.join(__dirname, 'beitraege.php')], { cwd: ROOT, encoding: 'utf8' })));

test.describe('Beiträge: Server', () => {
  test('Lesen ist öffentlich, jedes Schreiben verlangt eine Anmeldung', () => {
    const r = s().routen;
    expect(r).toContain('GET /beitraege __return_true');
    expect(r).toContain('GET /beitraege/(?P<id>\\d+)/kommentare __return_true');
    for (const z of r.filter((x) => !x.startsWith('GET '))) {
      expect(z, z).toMatch(/ is_user_logged_in$/);
    }
    expect(r).toHaveLength(10);
  });

  test('ein Beitrag wird angelegt, HTML wird entfernt, das Bild kommt vom Server', () => {
    const b = s().anlegen.daten.beitrag;
    expect(s().anlegen.status).toBe(201);
    expect(b.inhalt).toBe('Hallo Welt #hochzeit');
    expect(b.bild).toMatch(/^https:\/\/example\.test\/wp-content\/uploads\//);
    expect(b.autor).toEqual(expect.objectContaining({ id: 1, name: 'Anna' }));
    expect(b.zeit).toMatch(/Z$/);
    // Keine E-Mail, kein Login in der Karte.
    expect(JSON.stringify(b.autor)).not.toMatch(/@|email|login/i);
  });

  test('nur eigene Bilder: ein fremder Anhang wird abgelehnt', () => {
    expect(s().fremdesBild.status).toBe(400);
  });

  test('unbekannte Art, leerer und zu langer Text werden abgelehnt', () => {
    expect(s().falscherTyp.status).toBe(400);
    expect(s().leer.status).toBe(400);
    expect(s().zuLang.status).toBe(400);
    expect(s().schlechtesDatum.daten.beitrag.datum).toBe('');
    expect(s().suche.daten.beitrag).toMatchObject({ titel: 'DJ', datum: '2027-05-01', budget: '800€' });
  });

  test('höchstens 10 Beiträge pro Stunde', () => {
    expect(s().grenze.status).toBe(429);
  });

  test('Gäste sehen den Feed, neueste zuerst, mit Seitenweise-Laden', () => {
    const g = s().gast.daten.beitraege;
    expect(g).toHaveLength(10);
    expect(g.map((b) => b.id)).toEqual([...g.map((b) => b.id)].sort((a, b) => b - a));
    expect(s().seite2.daten.beitraege.every((b) => b.id < g[4].id)).toBe(true);
    expect(s().nurTyp.daten.beitraege.map((b) => b.typ)).toEqual(['suche-dienstleister']);
    expect(s().gast.kopf['Cache-Control']).toMatch(/public/);
  });

  test('Likes werden gezählt, nicht gerechnet, und schalten um', () => {
    expect(s().like1.daten).toEqual({ geliked: true, likes: 1 });
    expect(s().like2.daten).toEqual({ geliked: true, likes: 2 });
    expect(s().unlike.daten).toEqual({ geliked: false, likes: 1 });
    expect(s().listeBen.daten.beitraege.find((b) => b.id === 1)).toMatchObject({ geliked: true, likes: 1, eigener: false });
  });

  test('Kommentare: ohne HTML, löschen darf Verfasser oder Beitragsautorin, sonst niemand', () => {
    expect(s().kommentar.daten.kommentar.inhalt).toBe('Toll x');
    expect(s().fremdLoeschen.status).toBe(403);
    expect(s().autorinLoescht.daten).toEqual({ success: true, kommentare: 1 });
    expect(s().kommentareGast.daten.kommentare.map((k) => k.inhalt)).toEqual(['Ich auch']);
  });

  test('eine Sperre wirkt in beide Richtungen und verrät nichts', () => {
    expect(s().gesperrtListe.daten.beitraege).toHaveLength(0);
    expect(s().gesperrtLike.status).toBe(404);
    expect(s().gesperrtKomm.status).toBe(404);
    expect(s().annaKommentare.daten.kommentare).toHaveLength(0);
  });

  test('Melden landet in eb_content_reports und beim Betrieb', () => {
    expect(s().melden.status).toBe(201);
    expect(s().meldenOhne.status).toBe(400);
    expect(s().meldung).toEqual({ content_type: 'post', content_id: 1, reason: 'spam' });
    expect(s().mails[0]).toMatch(/^Beitragsmeldung EB-\d{8}-\d{6}: Spam/);
  });

  test('löschen darf nur Verfasserin oder Betrieb, und alles daran geht mit', () => {
    expect(s().fremdBeitrag.status).toBe(403);
    expect(s().betrieb.status).toBe(200);
    expect(s().eigenerWeg.status).toBe(200);
    expect(s().danachLike.status).toBe(404);
    expect([s().restLikes, s().restKommentare]).toEqual([0, 0]);
  });

  test('Konto gelöscht: Beiträge, Likes und Kommentare weg, Zähler stimmen', () => {
    expect(s().nachKontoLoeschen).toEqual({ likes: 0, kommentare: 0 });
    expect(s().annaRest).toBe(0);
  });

  test('Folgen: Gäste lesen die Zahl, Angemeldete schalten um, nie sich selbst, nie gesperrt', () => {
    expect(s().folgenGast.daten).toEqual({ folgt: false, folgende: 0 });
    expect(s().folgen.daten).toEqual({ folgt: true, folgende: 1 });
    expect(s().folgen2.daten).toEqual({ folgt: true, folgende: 2 });
    expect(s().folgenStand.daten).toEqual({ folgt: true, folgende: 2 });
    expect(s().entfolgen.daten).toEqual({ folgt: false, folgende: 1 });
    expect(s().selbst.status).toBe(400);
    expect(s().unbekannt.status).toBe(404);
    expect(s().gesperrtFolgen.status).toBe(404);
    expect(s().folgenNachLoeschen).toBe(0);
    expect(s().routen).toContain('GET /folgen/(?P<id>\\d+) __return_true');
  });

  test('„Folge ich": nur Leute, denen ich folge, und ich selbst; Gäste bekommen 401', () => {
    expect(s().folgeGast.status).toBe(401);
    expect(s().folgeLeer.daten.beitraege).toEqual([]);
    const ids = s().folgeListe.daten.beitraege.map((b) => b.id);
    expect(ids).toEqual([s().von3]);
    expect(s().folgeEigene.daten.beitraege.map((b) => b.id)).toEqual([s().von3]);
  });

  test('Like, Kommentar und Folgen benachrichtigen — nie sich selbst, Umschalten nur einmal', () => {
    const m = s().meldungen;
    // Cem liked, nimmt es zurück: genau EINE Meldung von Cem.
    expect(m.filter(([an, typ, text]) => an === 1 && typ === 'like' && text.startsWith('Cem'))).toHaveLength(1);
    expect(m.filter(([an, typ]) => an === 1 && typ === 'comment')).toHaveLength(3);
    expect(m).toContainEqual([3, 'follow', 'Ben folgt dir jetzt.']);
    // Anna (1) hat nie sich selbst benachrichtigt: alle Meldungen an 1 kommen von anderen.
    expect(m.filter(([an, , text]) => an === 1 && text.startsWith('Anna'))).toHaveLength(0);
  });

  test('die Tabellen hängen an eb_social_tabellen_sql() und die Schema-Version ist 3.3+', () => {
    const fg = fs.readFileSync(path.join(ROOT, 'includes/social/freunde-gruppen.php'), 'utf8');
    expect(fg).toMatch(/eb_beitrag_tabellen_sql\(\)\s*\);/);
    const fn = fs.readFileSync(path.join(ROOT, 'functions.php'), 'utf8');
    expect(fn).toMatch(/includes\/social\/beitraege-routen\.php/);
    expect(parseFloat(fn.match(/define\(\s*'EB_DB_VERSION',\s*'([\d.]+)'/)[1])).toBeGreaterThanOrEqual(3.3);
  });
});

// ── Im Browser: der Feed spricht mit dem Server ─────────────────────────
const { openApp, spaNavigate } = require('./helpers');

const DORA = { id: 77, handle: 'dora', name: 'Dora Deko', photoUrl: 'data:image/svg+xml;base64,AAAA' };
const BEITRAG = {
  id: 5, typ: 'ankuendigung', inhalt: 'Frisch vom Server #tischdeko', bild: '', titel: '', kategorie: '',
  ort: '', datum: '', budget: '', anlass: '', likes: 3, kommentare: 1, zeit: new Date().toISOString(),
  autor: DORA, geliked: false, eigener: false,
};

/** Stellt /beitraege nach und protokolliert jeden Aufruf. */
async function serverStellen(page, { ohneApi = false } = {}) {
  const rufe = [];
  await page.route('**/wp-json/eventboerse/v1/beitraege**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pfad = url.pathname.replace(/.*\/v1\//, '');
    const rumpf = req.postData() ? JSON.parse(req.postData()) : null;
    rufe.push({ methode: req.method(), pfad, rumpf });
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (ohneApi) return json(404, { code: 'rest_no_route', message: 'Keine Route' });
    if (pfad === 'beitraege' && req.method() === 'GET') return json(200, { beitraege: [BEITRAG], weiter: 0 });
    if (pfad === 'beitraege' && req.method() === 'POST') {
      return json(201, { beitrag: { ...BEITRAG, id: 6, typ: rumpf.typ, inhalt: rumpf.inhalt, likes: 0, kommentare: 0,
        autor: { id: 4242, handle: 'planer', name: 'Planer', photoUrl: DORA.photoUrl }, eigener: true } });
    }
    if (pfad === 'beitraege/5/like') return json(200, { geliked: true, likes: 4 });
    if (pfad === 'beitraege/5/kommentare' && req.method() === 'GET') {
      return json(200, { kommentare: [{ id: 9, inhalt: 'Sieht super aus', zeit: BEITRAG.zeit, autor: DORA, loeschbar: false }] });
    }
    if (pfad === 'beitraege/5/kommentare' && req.method() === 'POST') {
      return json(201, { kommentar: { id: 10, inhalt: rumpf.inhalt, zeit: new Date().toISOString(),
        autor: { id: 4242, handle: 'planer', name: 'Planer', photoUrl: DORA.photoUrl }, loeschbar: true }, kommentare: 2 });
    }
    return json(404, { error: 'nicht_gefunden', message: 'Beitrag nicht gefunden.' });
  });
  return rufe;
}

async function anmelden(page) {
  await page.evaluate(() => {
    isLoggedIn = true;
    currentUser = { id: 4242, name: 'Planer', role: 'Eventplaner', baseRole: 'Eventplaner' };
  });
}

const KARTE = '.feed-post-card[data-post-id="b5"]';

test.describe('Beiträge: Feed im Browser', () => {
  test('ein Beitrag vom Server erscheint im Feed', async ({ page }) => {
    await serverStellen(page);
    const fehler = await openApp(page);
    await spaNavigate(page, 'aktuelles');
    await expect(page.locator(KARTE)).toBeVisible({ timeout: 10000 });
    await expect(page.locator(KARTE)).toContainText('Frisch vom Server');
    await expect(page.locator(KARTE)).toContainText('Dora Deko');
    expect(fehler).toEqual([]);
  });

  test('Gäste können nicht liken: kein Aufruf an den Server', async ({ page }) => {
    const rufe = await serverStellen(page);
    await openApp(page);
    await spaNavigate(page, 'aktuelles');
    await page.locator(KARTE + ' .feed-action-btn').first().click();
    expect(rufe.filter((r) => r.pfad.endsWith('/like'))).toHaveLength(0);
  });

  test('angemeldet: Like geht an den Server, die Zahl kommt vom Server', async ({ page }) => {
    const rufe = await serverStellen(page);
    await openApp(page);
    await anmelden(page);
    await spaNavigate(page, 'aktuelles');
    const knopf = page.locator(KARTE + ' .feed-action-btn').first();
    await knopf.click();
    await expect(knopf.locator('.like-count')).toHaveText('4');
    await expect(knopf).toHaveClass(/liked/);
    expect(rufe.filter((r) => r.methode === 'POST' && r.pfad === 'beitraege/5/like')).toHaveLength(1);
  });

  test('Kommentare werden geladen und neue gehen an den Server', async ({ page }) => {
    const rufe = await serverStellen(page);
    await openApp(page);
    await anmelden(page);
    await spaNavigate(page, 'aktuelles');
    await page.evaluate(() => openPostComments('b5'));
    await expect(page.locator(KARTE + ' .fc-list')).toContainText('Sieht super aus');
    await page.locator(KARTE + ' .fc-input').fill('Wo gibt es die Vasen?');
    await page.locator(KARTE + ' .fc-post-btn').click();
    await expect(page.locator(KARTE + ' .fc-list')).toContainText('Wo gibt es die Vasen?');
    await expect(page.locator(KARTE + ' .comment-count')).toHaveText('2');
    await expect(page.locator(KARTE + ' .fc-loeschen')).toHaveCount(1);
    expect(rufe.find((r) => r.methode === 'POST' && r.pfad === 'beitraege/5/kommentare').rumpf)
      .toEqual({ inhalt: 'Wo gibt es die Vasen?' });
  });

  test('Veröffentlichen schreibt auf den Server, nicht in den Browser', async ({ page }) => {
    const rufe = await serverStellen(page);
    await openApp(page);
    await anmelden(page);
    await spaNavigate(page, 'aktuelles');
    await page.evaluate(() => openCreatePostModal());
    await page.locator('#postTypeGrid [data-type="ankuendigung"]').click();
    await page.locator('#postContent').fill('Neue Lichterketten im Verleih');
    await page.locator('#createPostModal [type="submit"]').click();
    await expect(page.locator('#createPostModal')).toHaveCount(0);
    const post = rufe.find((r) => r.methode === 'POST' && r.pfad === 'beitraege');
    expect(post.rumpf).toMatchObject({ typ: 'ankuendigung', inhalt: 'Neue Lichterketten im Verleih', bildId: 0 });
    const lokal = await page.evaluate(() => JSON.parse(localStorage.getItem('eb_social_posts') || '[]')
      .filter((p) => !p._isDemo).length);
    expect(lokal).toBe(0);
  });

  test('ohne Server-API (statische Vorschau) bleibt es lokal und der Toast sagt es', async ({ page }) => {
    await serverStellen(page, { ohneApi: true });
    await openApp(page);
    await anmelden(page);
    await spaNavigate(page, 'aktuelles');
    await page.evaluate(() => openCreatePostModal());
    await page.locator('#postTypeGrid [data-type="ankuendigung"]').click();
    await page.locator('#postContent').fill('Nur lokal');
    await page.locator('#createPostModal [type="submit"]').click();
    await expect(page.locator('#createPostModal')).toHaveCount(0);
    await expect(page.locator('body')).toContainText('Nur in diesem Browser gespeichert');
  });
});

test.describe('Beiträge: Profil', () => {
  test('hat die Person Beiträge, zeigt das Profil den Reiter „Beiträge" mit ihnen', async ({ page }) => {
    const rufe = await serverStellen(page);
    const fehler = await openApp(page);
    await spaNavigate(page, 'provider', 90001);
    const reiter = page.locator('#providerTabBeitraege');
    await expect(reiter).toBeVisible({ timeout: 10000 });
    await reiter.click();
    await expect(page.locator('#providerBeitraege .feed-post-card[data-post-id="b5"]')).toContainText('Frisch vom Server');
    expect(rufe.some((r) => r.methode === 'GET' && r.pfad === 'beitraege')).toBe(true);
    expect(fehler).toEqual([]);
  });

  test('ohne Beiträge bleibt der Reiter verborgen', async ({ page }) => {
    await page.route('**/wp-json/eventboerse/v1/beitraege**', (route) => route.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify({ beitraege: [], weiter: 0 }) }));
    await openApp(page);
    await spaNavigate(page, 'provider', 90001);
    await page.waitForTimeout(500);
    await expect(page.locator('#providerTabBeitraege')).toBeHidden();
  });
});

test.describe('Folgen: Profil', () => {
  async function profilStellen(page, folgt) {
    const rufe = [];
    await page.route('**/wp-json/eventboerse/v1/provider/11?**', (route) => route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ id: 11, name: 'Maria Heilig', role: 'Eventplaner', since: '2026', tagline: '',
        location: '', bio: '', photoUrl: '', gallery: [], listings: [], reviews: [], collaborations: [] }) }));
    await page.route('**/wp-json/eventboerse/v1/folgen/11', (route) => {
      rufe.push(route.request().method());
      if (route.request().method() === 'POST') folgt = !folgt;
      return route.fulfill({ status: 200, contentType: 'application/json',
        body: JSON.stringify({ folgt, folgende: folgt ? 1 : 0 }) });
    });
    return rufe;
  }

  test('der Knopf zeigt den Stand vom Server und schaltet über den Server um', async ({ page }) => {
    const rufe = await profilStellen(page, true);
    await openApp(page);
    await anmelden(page);
    await spaNavigate(page, 'provider', 11);
    await expect(page.locator('#followLabel')).toHaveText('Entfolgen', { timeout: 10000 });
    await page.locator('#followLabel').click();
    await expect(page.locator('#followLabel')).toHaveText('Folgen');
    expect(rufe).toEqual(['GET', 'POST']);
  });

  test('Gäste werden zur Anmeldung geschickt, nichts wird gesendet', async ({ page }) => {
    const rufe = await profilStellen(page, false);
    await openApp(page);
    await spaNavigate(page, 'provider', 11);
    await expect(page.locator('#followLabel')).toHaveText('Folgen', { timeout: 10000 });
    await page.locator('#followLabel').click();
    expect(rufe.filter((m) => m === 'POST')).toHaveLength(0);
  });
});

// ── „Folge ich" ─────────────────────────────────────────────────────────
test.describe('Beiträge: Reiter „Folge ich"', () => {
  /** /beitraege mit ?folge=1 getrennt nachstellen; `folge` ist die Antwort darauf. */
  async function folgeStellen(page, folge) {
    const rufe = [];
    await page.route('**/wp-json/eventboerse/v1/beitraege**', async (route) => {
      const url = new URL(route.request().url());
      rufe.push(url.search);
      const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (url.searchParams.get('folge') === '1') return typeof folge === 'number' ? json(folge, { error: 'x' }) : json(200, { beitraege: folge, weiter: 0 });
      return json(200, { beitraege: [BEITRAG], weiter: 0 });
    });
    return rufe;
  }
  const REITER = '#page-aktuelles .feed-tab[data-feed="folge"]';

  test('Gäste sehen die Einladung zur Anmeldung, nichts geht an den Server', async ({ page }) => {
    const rufe = await folgeStellen(page, []);
    await openApp(page);
    await spaNavigate(page, 'aktuelles');
    await page.locator(REITER).click();
    await expect(page.locator('#feedList .feed-folge-leer')).toContainText('Melde dich an');
    expect(rufe.filter((s) => s.includes('folge=1'))).toHaveLength(0);
  });

  test('angemeldet: nur die Beiträge aus ?folge=1, nicht der allgemeine Feed', async ({ page }) => {
    const GEFOLGT = { ...BEITRAG, id: 8, inhalt: 'Nur für Folgende sichtbar', geliked: true };
    const rufe = await folgeStellen(page, [GEFOLGT]);
    await openApp(page);
    await anmelden(page);
    await spaNavigate(page, 'aktuelles');
    await page.locator(REITER).click();
    await expect(page.locator('#feedList .feed-post-card[data-post-id="b8"]')).toContainText('Nur für Folgende');
    await expect(page.locator('#feedList ' + KARTE)).toHaveCount(0);
    await expect(page.locator(REITER)).toHaveClass(/active/);
    expect(rufe.filter((s) => s.includes('folge=1'))).toHaveLength(1);
  });

  test('folgt man niemandem, zeigt der Reiter den Weg zu neuen Leuten', async ({ page }) => {
    await folgeStellen(page, []);
    await openApp(page);
    await anmelden(page);
    await spaNavigate(page, 'aktuelles', 'folge');
    await expect(page.locator('#feedList .feed-folge-leer')).toContainText('Du folgst noch niemandem');
    await expect(page.locator('#feedList .feed-folge-leer button')).toContainText('Leute entdecken');
  });

  test('eine späte Antwort überschreibt keinen anderen Reiter', async ({ page }) => {
    let freigeben;
    const gate = new Promise((r) => { freigeben = r; });
    await page.route('**/wp-json/eventboerse/v1/beitraege**', async (route) => {
      const url = new URL(route.request().url());
      if (url.searchParams.get('folge') === '1') await gate;
      await route.fulfill({ status: 200, contentType: 'application/json',
        body: JSON.stringify({ beitraege: url.searchParams.get('folge') ? [{ ...BEITRAG, id: 8 }] : [BEITRAG], weiter: 0 }) });
    });
    await openApp(page);
    await anmelden(page);
    await spaNavigate(page, 'aktuelles', 'folge');
    await page.locator('#page-aktuelles .feed-tab[data-feed="gesuche"]').click();
    freigeben();
    await page.waitForTimeout(400);
    await expect(page.locator('#feedList .feed-post-card[data-post-id="b8"]')).toHaveCount(0);
  });
});
