#!/usr/bin/env node
// Stripe-Testlauf: der echte Zahlungsweg von Anfang bis Ende, nur Testmodus.
//
//   node scripts/stripe-testlauf.mjs              # frischer Stack, Lauf, Aufräumen
//   node scripts/stripe-testlauf.mjs --behalten   # Stack danach stehen lassen
//
// Braucht: Docker, EB_STRIPE_TEST_SECRET_KEY (sk_test_/rk_test_),
// EB_STRIPE_TEST_PUBLIC_KEY (pk_test_). Optional EB_STRIPE_TEST_CONNECT_ID
// (acct_…): ein im Testmodus fertig eingerichtetes Auszahlungskonto. Fehlt es,
// legt der Lauf eins an und wartet, bis das Test-Onboarding im Browser
// durchgeklickt ist — einmal, danach die ausgegebene ID speichern.
//
// Was geprüft wird, jeweils gegen den Code im Repo (Theme schreibgeschützt in
// WordPress + MariaDB, Stripe CLI leitet die Webhooks weiter):
//   Connect aktiv → PaymentIntent mit Ziel und Provision → Zahlung →
//   Webhook bucht sie (OHNE verify-payment) → Gebührenabgleich → Planer darf
//   nicht erstatten → Anbieter erstattet, Transfer wird zurückgeholt →
//   Chargeback wird festgehalten.
//
// Der Buchungs-Chat selbst (Anfrage, Angebot, Annahme) wird NICHT durchlaufen:
// Inserat und angenommenes Angebot werden direkt in die Datenbank gelegt. Der
// Lauf prüft den Geldweg, nicht den Chat.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HIER = dirname(fileURLToPath(import.meta.url));
const COMPOSE = join(HIER, 'stripe-testlauf', 'docker-compose.yml');
const PORT = process.env.EB_TESTLAUF_PORT || '8089';
const BASIS = `http://localhost:${PORT}`;

/**
 * Nur Test-Schlüssel. Ein Live-Schlüssel hier hieße echte Zahlungen,
 * Erstattungen und Chargeback-Versuche auf echte Konten — der Lauf bricht ab,
 * bevor irgendetwas gestartet ist.
 */
export function pruefeSchluessel(env = process.env) {
  const fehler = [];
  const sk = env.EB_STRIPE_TEST_SECRET_KEY || '';
  const pk = env.EB_STRIPE_TEST_PUBLIC_KEY || '';
  const acct = env.EB_STRIPE_TEST_CONNECT_ID || '';
  if (!sk) fehler.push('EB_STRIPE_TEST_SECRET_KEY fehlt');
  else if (!/^(sk|rk)_test_/.test(sk)) fehler.push('EB_STRIPE_TEST_SECRET_KEY ist kein Test-Schlüssel (sk_test_/rk_test_)');
  if (!pk) fehler.push('EB_STRIPE_TEST_PUBLIC_KEY fehlt');
  else if (!/^pk_test_/.test(pk)) fehler.push('EB_STRIPE_TEST_PUBLIC_KEY ist kein Test-Schlüssel (pk_test_)');
  if (acct && !/^acct_[A-Za-z0-9]+$/.test(acct)) fehler.push('EB_STRIPE_TEST_CONNECT_ID ist keine Konto-ID (acct_…)');
  return fehler;
}

// ── Werkzeuge ──────────────────────────────────────────────────────────────

const warte = (ms) => new Promise((r) => setTimeout(r, ms));

// Eine Umgebung für ALLE Compose-Aufrufe. Bekäme `run cli` (wp) eine andere,
// sähe Compose eine geänderte WordPress-Konfiguration und baute den Container
// mit leerem Webhook-Geheimnis neu — jeder Webhook liefe dann auf 500.
const STACK_ENV = {};

function dc(args, env = STACK_ENV) {
  return execFileSync('docker', ['compose', '-f', COMPOSE, ...args], {
    env: { ...process.env, ...STACK_ENV, ...env }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  });
}
const wp = (...args) => dc(['run', '--rm', '-T', 'cli', 'wp', ...args]).trim();
const wpJson = (php) => JSON.parse(wp('eval', php) || 'null');

async function bisWahr(fn, { sekunden = 60, takt = 2000 } = {}) {
  const ende = Date.now() + sekunden * 1000;
  for (;;) {
    const wert = await fn();
    if (wert) return wert;
    if (Date.now() > ende) return null;
    await warte(takt);
  }
}

function pruefe(bedingung, meldung) {
  if (!bedingung) throw new Error(meldung);
}

/** REST-Aufruf an das Theme, angemeldet per Anwendungspasswort. */
async function rest(konto, methode, pfad, body, versuch = 1) {
  let res;
  try {
    res = await fetch(`${BASIS}/wp-json/eventboerse/v1${pfad}`, {
      method: methode,
      headers: {
        Authorization: `Basic ${Buffer.from(`${konto.login}:${konto.passwort}`).toString('base64')}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    // Lokal einmal gesehen: „fetch failed“ auf einer wiederverwendeten
    // Keep-Alive-Verbindung, während WordPress normal weiterlief. Ein GET darf
    // einmal wiederholt werden; ein POST nicht, er könnte schon gewirkt haben.
    if (methode === 'GET' && versuch === 1) return rest(konto, methode, pfad, body, 2);
    throw e;
  }
  return { status: res.status, daten: await res.json().catch(() => ({})) };
}

/** Direkt an Stripe — nur für das, was sonst Browser oder Bank täten. */
async function stripe(methode, pfad, felder) {
  const res = await fetch(`https://api.stripe.com/v1/${pfad}`, {
    method: methode,
    headers: { Authorization: `Bearer ${process.env.EB_STRIPE_TEST_SECRET_KEY}` },
    body: felder ? new URLSearchParams(felder) : undefined,
  });
  const daten = await res.json();
  if (res.status >= 400) throw new Error(`Stripe ${methode} ${pfad}: ${daten.error?.message || res.status}`);
  return daten;
}

// ── Aufbau ─────────────────────────────────────────────────────────────────

async function ereignisse() {
  // Dieselbe Quelle wie das Webhook-Tor: behandelt minus bewusst nicht abonniert.
  const { behandelteEreignisseAusDatei, OHNE_ABO } = await import('./stripe-webhook.mjs');
  const liste = behandelteEreignisseAusDatei().filter((e) => !(e in OHNE_ABO));
  pruefe(liste.length > 3, `nur ${liste.length} Webhook-Ereignisse abgeleitet — stimmt die Quelle?`);
  return liste;
}

function stackAufbauen(env) {
  dc(['--profile', 'webhooks', '--profile', 'werkzeug', 'down', '-v', '--remove-orphans'], env);
  dc(['up', '-d', '--wait', 'db', 'wordpress'], env);
  wp('core', 'install', `--url=${BASIS}`, '--title=Stripe-Testlauf', '--admin_user=admin',
    '--admin_password=testlauf-admin', '--admin_email=admin@example.test', '--skip-email');
  wp('theme', 'activate', 'eventboerse');
  wp('rewrite', 'structure', '/%postname%/');
  // Das Theme schickt `Idempotency-Key: booking_offer_<id>`. Eine frische DB
  // fängt wieder bei 1 an — Stripe gäbe 24 h lang den PaymentIntent eines
  // früheren Laufs zurück. Darum starten die IDs je Lauf woanders.
  wp('db', 'query', `ALTER TABLE wp_eb_messages AUTO_INCREMENT = ${Date.now() % 1e9}`);
}

function konto(login, rolle) {
  wp('user', 'create', login, `${login}@example.test`, `--role=${rolle}`, '--user_pass=testlauf');
  const id = Number(wp('user', 'get', login, '--field=ID'));
  const passwort = wp('user', 'application-password', 'create', login, 'testlauf', '--porcelain');
  return { login, id, passwort };
}

/** Inserat + angenommenes Angebot direkt in die DB — der Chat ist nicht Gegenstand. */
function angebot(planer, anbieter, betrag, inserat = 0) {
  return wpJson(`
    global $wpdb; $p = $wpdb->prefix; $jetzt = current_time('mysql');
    $l = ${Number(inserat)};
    if ( ! $l ) {
      $wpdb->insert("{$p}eb_listings", array('user_id' => ${anbieter.id}, 'title' => 'Testlauf: DJ',
        'category' => 'dj', 'description' => 'Stripe-Testlauf', 'price' => ${Math.round(betrag)},
        'status' => 'active', 'created_at' => $jetzt, 'updated_at' => $jetzt));
      $l = $wpdb->insert_id;
    }
    $wpdb->insert("{$p}eb_conversations", array('user_a' => ${planer.id}, 'user_b' => ${anbieter.id},
      'listing_id' => $l, 'updated_at' => $jetzt));
    $c = $wpdb->insert_id;
    $wpdb->insert("{$p}eb_messages", array('conversation_id' => $c, 'sender_id' => ${anbieter.id},
      'body' => 'Angebot', 'msg_type' => 'offer', 'offer_amount' => ${betrag.toFixed(2)},
      'offer_status' => 'accepted', 'created_at' => $jetzt));
    echo wp_json_encode(array('listing_id' => (int) $l, 'offer_id' => (int) $wpdb->insert_id));
  `);
}

const option = (name, pi) =>
  wpJson(`echo wp_json_encode(get_option('${name}' . sanitize_key('${pi}'), null));`);

// ── Lauf ───────────────────────────────────────────────────────────────────

const ergebnis = [];
async function schritt(name, fn) {
  const start = Date.now();
  try {
    const info = await fn();
    ergebnis.push({ name, ok: true, info: info || '', ms: Date.now() - start });
    console.log(`✓ ${name}${info ? ` — ${info}` : ''}`);
  } catch (e) {
    ergebnis.push({ name, ok: false, info: e.message, ms: Date.now() - start });
    console.log(`✗ ${name} — ${e.message}`);
    throw e;
  }
}

async function bezahlen(planer, a, betrag, karte) {
  const r = await rest(planer, 'POST', '/stripe/create-payment-intent',
    { listing_id: a.listing_id, offer_id: a.offer_id, amount: betrag, currency: 'eur' });
  pruefe(r.status === 200 && r.daten.payment_intent, `create-payment-intent: ${r.status} ${r.daten.message || r.daten.code || ''}`);
  pruefe(r.daten.mode === 'test', `Theme meldet Modus „${r.daten.mode}"`);
  const pi = await stripe('POST', `payment_intents/${r.daten.payment_intent}/confirm`,
    { payment_method: karte, return_url: `${BASIS}/` });
  pruefe(pi.status === 'succeeded', `Zahlung steht auf ${pi.status}`);
  return { pi, quote: r.daten.fee_quote };
}

async function lauf() {
  const fehler = pruefeSchluessel();
  if (fehler.length) {
    console.log('✗ Vorprüfung — nichts gestartet:');
    for (const f of fehler) console.log(`  · ${f}`);
    console.log('Nicht geprüft ist kein Bestehen.');
    return 1;
  }

  const events = (await ereignisse()).join(',');
  const env = Object.assign(STACK_ENV, {
    EB_TESTLAUF_PORT: PORT,
    EB_TESTLAUF_EVENTS: events,
    EB_STRIPE_TEST_WEBHOOK_SECRET: '',
  });
  let planer; let anbieter; let connectId = process.env.EB_STRIPE_TEST_CONNECT_ID || '';
  let zahlung; let a1;

  try {
    await schritt('Webhook-Geheimnis der Stripe CLI', async () => {
      const s = dc(['run', '--rm', '-T', 'stripe', 'listen', '--print-secret'], env).trim();
      pruefe(/^whsec_/.test(s), 'Stripe CLI lieferte kein whsec_');
      env.EB_STRIPE_TEST_WEBHOOK_SECRET = s;
    });

    await schritt('WordPress frisch aufsetzen (Theme, MariaDB)', async () => {
      stackAufbauen(env);
      const tabellen = wp('db', 'query', "SHOW TABLES LIKE 'wp_eb_listings'", '--skip-column-names');
      pruefe(tabellen.includes('wp_eb_listings'), 'eb_listings wurde auf frischer Installation nicht angelegt');
      planer = konto('planer', 'subscriber');
      anbieter = konto('anbieter', 'dienstleister');
      const pk = await (await fetch(`${BASIS}/wp-json/eventboerse/v1/stripe/public-key`)).json();
      pruefe(pk.mode === 'test' && /^pk_test_/.test(pk.publishable_key || ''), 'Theme läuft nicht im Testmodus');
      return `${events.split(',').length} Webhook-Ereignisse wie live`;
    });

    await schritt('Stripe CLI leitet Webhooks weiter', async () => {
      dc(['--profile', 'webhooks', 'up', '-d', 'stripe'], env);
      const bereit = await bisWahr(() => /Ready!/.test(dc(['--profile', 'webhooks', 'logs', 'stripe'], env)), { sekunden: 60 });
      pruefe(bereit, 'Stripe CLI meldet nach 60 s kein „Ready!"');
    });

    await schritt('Auszahlungskonto des Anbieters ist aktiv', async () => {
      if (connectId) {
        wp('user', 'meta', 'update', String(anbieter.id), 'eb_stripe_connect_id', connectId);
      } else {
        pruefe(!process.env.CI, 'EB_STRIPE_TEST_CONNECT_ID fehlt — in CI kann niemand das Onboarding durchklicken');
        const r = await rest(anbieter, 'POST', '/stripe/connect/onboard', { business_type: 'individual' });
        pruefe(r.status === 200 && r.daten.onboarding_url, `connect/onboard: ${r.status} ${r.daten.message || ''}`);
        connectId = r.daten.connect_id;
        console.log(`\n  Test-Onboarding im Browser durchklicken (Testdaten, 15 Min.):\n  ${r.daten.onboarding_url}\n`);
        const aktiv = await bisWahr(async () => (await rest(anbieter, 'GET', '/stripe/connect/status')).daten.active,
          { sekunden: 15 * 60, takt: 10000 });
        pruefe(aktiv, 'Onboarding nach 15 Minuten nicht abgeschlossen');
        console.log(`  Für künftige Läufe speichern: EB_STRIPE_TEST_CONNECT_ID=${connectId}`);
      }
      const s = (await rest(anbieter, 'GET', '/stripe/connect/status')).daten;
      pruefe(s.active, `Konto ${connectId} ist ${s.status || 'unbekannt'} (${s.disabled_reason || 'ohne Grund'})`);
      return connectId;
    });

    await schritt('Verwaltung in der App: Stripe nimmt die Sitzung an', async () => {
      // POST /stripe/connect/session gegen die echte Stripe-API: lehnt Stripe
      // eine der Komponenten oder Einstellungen ab, kommt hier 502 statt
      // eines client_secret. Der Planer hat kein Konto und bekommt 409.
      const r = await rest(anbieter, 'POST', '/stripe/connect/session');
      pruefe(r.status === 200 && /^accs_/.test(r.daten.client_secret || ''),
        `connect/session: ${r.status} ${r.daten.message || ''}`);
      pruefe(/^pk_test_/.test(r.daten.publishable_key || ''), 'kein Test-Publishable-Key in der Antwort');
      const p = await rest(planer, 'POST', '/stripe/connect/session');
      pruefe(p.status === 409 && p.daten.code === 'kein_konto', `Planer ohne Konto: ${p.status} statt 409`);
      return 'client_secret accs_…, Planer ohne Konto 409';
    });

    // Die ganze Reise eines Kunden, nur über die REST-API — so, wie die App
    // sie geht: Anfrage aus dem Inserat, Angebot im Chat, Annahme, Zahlung,
    // Webhook. Die übrigen Schritte setzen das Angebot direkt in die DB;
    // dieser hier prüft, dass der Weg dorthin auch wirklich trägt
    // (Diagnose 09.12.2026: nie Ende zu Ende ausprobiert).
    await schritt('Reise: Anfrage → Angebot → Annahme → Zahlung über die REST-API', async () => {
      const inserat = wpJson(`
        global $wpdb; $p = $wpdb->prefix; $jetzt = current_time('mysql');
        $wpdb->insert("{$p}eb_listings", array('user_id' => ${anbieter.id}, 'title' => 'Testlauf: Fotograf',
          'category' => 'fotografie', 'description' => 'Reise-Testlauf', 'price' => 60, 'negotiable' => 1,
          'status' => 'active', 'created_at' => $jetzt, 'updated_at' => $jetzt));
        echo wp_json_encode((int) $wpdb->insert_id);`);
      pruefe(inserat > 0, 'Inserat wurde nicht angelegt');

      const konv = await rest(planer, 'POST', '/conversations', { other_user_id: anbieter.id, listing_id: inserat });
      pruefe([200, 201].includes(konv.status) && konv.daten.id, `Unterhaltung: ${konv.status} ${konv.daten.message || ''}`);
      const anfrage = JSON.stringify({ kind: 'inquiry', source: 'listing', listing: 'Testlauf: Fotograf',
        date: '2027-06-12', eventType: 'Hochzeit', guests: '80', message: 'Trauung und Feier, bitte mit Preis.' });
      const a = await rest(planer, 'POST', `/conversations/${konv.daten.id}/messages`, { content: anfrage, type: 'message' });
      pruefe(a.status === 201, `Anfrage: ${a.status} ${a.daten.message || ''}`);

      const liste = (await rest(anbieter, 'GET', '/conversations')).daten;
      const eingang = (Array.isArray(liste) ? liste : liste.conversations || []).some((c) => Number(c.id) === Number(konv.daten.id));
      pruefe(eingang, 'Anbieter sieht die Anfrage nicht in seinen Unterhaltungen');
      const hinweise = wpJson(`echo wp_json_encode(get_user_meta(${anbieter.id}, 'eb_notifications_v1', true) ?: array());`);
      pruefe((hinweise || []).some((h) => h && h.type === 'message'), 'Anbieter bekam keine Benachrichtigung zur Anfrage');

      const o = await rest(anbieter, 'POST', `/conversations/${konv.daten.id}/messages`, { type: 'offer', amount: 55, content: 'Angebot: Trauung und Feier' });
      pruefe(o.status === 201 && o.daten.id, `Angebot: ${o.status} ${o.daten.message || ''}`);
      const selbst = await rest(anbieter, 'POST', `/messages/${o.daten.id}/offer-status`, { status: 'accepted' });
      pruefe(selbst.status === 400, `Anbieter nimmt eigenes Angebot an: ${selbst.status} statt 400`);
      const an = await rest(planer, 'POST', `/messages/${o.daten.id}/offer-status`, { status: 'accepted' });
      pruefe(an.status === 200, `Annahme: ${an.status} ${an.daten.message || ''}`);

      const reise = await bezahlen(planer, { listing_id: inserat, offer_id: Number(o.daten.id) }, 55, 'pm_card_de');
      pruefe(reise.pi.amount === 5500, `Betrag ${reise.pi.amount} statt 5500`);
      const gebucht = await bisWahr(() => option('eb_booking_payment_', reise.pi.id), { sekunden: 60 });
      pruefe(gebucht && gebucht.offer_id === Number(o.daten.id) && gebucht.provider_id === anbieter.id,
        'Webhook hat die Zahlung der Reise nicht dem angenommenen Angebot zugeordnet');
      return `Unterhaltung ${konv.daten.id}, Angebot ${o.daten.id}, ${reise.pi.id}`;
    });

    await schritt('Zahlung 49,00 € mit Ziel und Provision', async () => {
      a1 = angebot(planer, anbieter, 49);
      // Deutsche Karte: so zahlen die echten Kunden. pm_card_visa (4242) ist
      // eine US-Karte — Stripe rechnet sie zum Satz für internationale Karten
      // ab, die Schätzung (EWR: 1,5 % + 0,25 €) läge dann absichtlich daneben.
      zahlung = await bezahlen(planer, a1, 49, 'pm_card_de');
      const { pi, quote } = zahlung;
      pruefe(pi.amount === 4900, `Betrag ${pi.amount} statt 4900`);
      pruefe(pi.transfer_data?.destination === connectId, `Ziel ${pi.transfer_data?.destination} statt ${connectId}`);
      pruefe(pi.application_fee_amount === quote.application_fee_cents,
        `Application Fee ${pi.application_fee_amount} statt ${quote.application_fee_cents}`);
      return `${pi.id}, Application Fee ${pi.application_fee_amount} ct`;
    });

    await schritt('Webhook bucht die Zahlung (ohne verify-payment)', async () => {
      const eintrag = await bisWahr(() => option('eb_booking_payment_', zahlung.pi.id), { sekunden: 60 });
      pruefe(eintrag, 'nach 60 s kein Buchungseintrag — der Webhook kam nicht an oder wurde abgewiesen');
      pruefe(eintrag.offer_id === a1.offer_id && eintrag.provider_id === anbieter.id, 'Buchung falsch zugeordnet');
      const offen = (await rest(planer, 'GET', '/stripe/reconcile')).daten.items || [];
      pruefe(offen.some((i) => i.pi === zahlung.pi.id), 'Zahlung fehlt in /stripe/reconcile des Planers');
    });

    await schritt('Gebührenabgleich gegen die echte Stripe-Abrechnung', async () => {
      const l = await bisWahr(() => {
        const e = wpJson(`echo wp_json_encode((get_option('eb_payment_ledger', array()))['${zahlung.pi.id}'] ?? null);`);
        return e && e.reconciled ? e : null;
      }, { sekunden: 90 });
      pruefe(l, 'Ledger-Eintrag nach 90 s nicht abgeglichen');
      pruefe(l.gross_cents === 4900, `Brutto ${l.gross_cents}`);
      pruefe(l.platform_fee_cents === zahlung.quote.platform_fee_cents, `Provision ${l.platform_fee_cents} statt ${zahlung.quote.platform_fee_cents}`);
      // Bei einer EWR-Karte muss die Schätzung stimmen — sonst sieht jeder
      // Anbieter vorab eine falsche Auszahlung.
      pruefe(l.stripe_fee_actual_cents === l.stripe_fee_est_cents,
        `Stripe-Gebühr für deutsche Karte: geschätzt ${l.stripe_fee_est_cents} ct, tatsächlich ${l.stripe_fee_actual_cents} ct`);
      return `Stripe-Gebühr geschätzt ${l.stripe_fee_est_cents} ct, tatsächlich ${l.stripe_fee_actual_cents} ct, Ausgleich ${l.adjustment?.type}`;
    });

    await schritt('Planer kann nicht selbst erstatten', async () => {
      const r = await rest(planer, 'POST', '/stripe/refund',
        { payment_intent: zahlung.pi.id, cancellation_reason: 'Testlauf: unberechtigter Versuch' });
      pruefe(r.status === 403, `Antwort ${r.status} statt 403`);
    });

    await schritt('Anbieter erstattet, Transfer wird zurückgeholt', async () => {
      const r = await rest(anbieter, 'POST', '/stripe/refund',
        { payment_intent: zahlung.pi.id, cancellation_reason: 'Testlauf: Termin entfällt' });
      pruefe(r.status === 200, `refund: ${r.status} ${r.daten.message || ''}`);
      const erstattet = await bisWahr(() => {
        const e = option('eb_booking_refund_', zahlung.pi.id) || {};
        return Object.values(e).find((x) => x.status === 'succeeded');
      }, { sekunden: 60 });
      pruefe(erstattet && erstattet.amount === 4900, 'Erstattung nach 60 s nicht als erfolgreich festgehalten');
      const pi = await stripe('GET', `payment_intents/${zahlung.pi.id}?expand[]=latest_charge.transfer`);
      pruefe(pi.latest_charge.amount_refunded === 4900, `erstattet ${pi.latest_charge.amount_refunded} ct`);
      pruefe(pi.latest_charge.transfer?.amount_reversed > 0, 'Transfer an den Anbieter wurde nicht zurückgeholt');
      return `Transfer ${pi.latest_charge.transfer.amount_reversed} ct zurück`;
    });

    await schritt('Chargeback wird festgehalten', async () => {
      const a2 = angebot(planer, anbieter, 25, a1.listing_id);
      const { pi } = await bezahlen(planer, a2, 25, 'pm_card_createDispute');
      const d = await bisWahr(() => {
        const e = option('eb_booking_dispute_', pi.id);
        return e ? Object.values(e)[0] : null;
      }, { sekunden: 120 });
      pruefe(d, 'nach 120 s kein Dispute festgehalten — charge.dispute.created kam nicht an');
      pruefe(d.amount === 2500 && d.due_by > 0, `Dispute unvollständig: ${JSON.stringify(d)}`);
      return `${d.status}, Frist ${new Date(d.due_by * 1000).toISOString().slice(0, 10)}`
        + `; Mail-Meldung ${d.gemeldet_at ? 'versandt' : 'NICHT geprüft (kein Mailserver im Container)'}`;
    });
    return 0;
  } catch {
    return 1;
  } finally {
    const log = dc(['--profile', 'webhooks', 'logs', 'stripe'], env).split('\n')
      .filter((z) => /\[(4|5)\d\d\]/.test(z));
    if (log.length) console.log(`\nWebhook-Lieferungen mit Fehlerstatus:\n${log.join('\n')}`);
    if (!process.argv.includes('--behalten')) {
      dc(['--profile', 'webhooks', '--profile', 'werkzeug', 'down', '-v', '--remove-orphans'], env);
    }
  }
}

function bericht(code) {
  const zeilen = ['### Stripe-Testlauf', '', '| | Schritt | Ergebnis |', '|---|---|---|',
    ...ergebnis.map((s) => `| ${s.ok ? '✓' : '✗'} | ${s.name} | ${s.info.replace(/\|/g, '/')} |`),
    '', code === 0 ? '**Alle Schritte bestanden.**' : '**Abgebrochen** — die übrigen Schritte liefen nicht.'];
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${zeilen.join('\n')}\n`);
  console.log(`\n${code === 0 ? '✓ Alle Schritte bestanden.' : '✗ Testlauf abgebrochen.'}`);
}

if (process.argv[1] && process.argv[1].endsWith('stripe-testlauf.mjs')) {
  const code = await lauf();
  bericht(code);
  process.exit(code);
}
