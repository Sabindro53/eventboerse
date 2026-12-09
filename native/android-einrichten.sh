#!/usr/bin/env bash
# Richtet das Android-Projekt ein. Gegenstück zu ios-einrichten.sh.
#
#   cd <repo> && ./native/android-einrichten.sh
#
# Braucht: Node/npm, JDK 17+ und das Android-SDK (ANDROID_HOME), also in der
# Praxis Android Studio. Läuft auf macOS, Linux und Windows (Git Bash).
#
# Wiederholbar: jeder Schritt prüft erst, ob er schon getan ist. Am Ende
# liest das Skript aus dem ERZEUGTEN AndroidManifest.xml zurück, was wirklich
# darin steht — ein Einrichtungsskript, das seinen Erfolg nur behauptet, ist
# der Prüfer, der grün meldet, ohne geprüft zu haben.
set -euo pipefail

cd "$(dirname "$0")/.."
HOST="xn--eventbrse-57a.de"     # Punycode — Android vergleicht den Host zeichenweise
MANIFEST="android/app/src/main/AndroidManifest.xml"

blau()  { printf '\033[1;34m▸ %s\033[0m\n' "$*"; }
gruen() { printf '\033[1;32m✓ %s\033[0m\n' "$*"; }
rot()   { printf '\033[1;31m✗ %s\033[0m\n' "$*" >&2; }

command -v npx >/dev/null 2>&1 || { rot "Node/npm fehlt."; exit 1; }
if ! java -version >/dev/null 2>&1; then
  rot "Kein JDK gefunden. Android Studio mitbringt eines; sonst JDK 17 installieren."
  exit 1
fi
[ -n "${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}" ] || {
  rot "ANDROID_HOME ist nicht gesetzt (Android Studio → Settings → Android SDK → Pfad)."
  exit 1
}

# ── 1. Capacitor ──────────────────────────────────────────────────────────
blau "Capacitor installieren"
if [ ! -d node_modules/@capacitor/android ]; then
  npm install --save-dev --save-exact @capacitor/core@8.6.3 @capacitor/cli@8.6.3 @capacitor/android@8.6.3
else
  gruen "schon da"
fi

# ── 2. Android-Projekt ────────────────────────────────────────────────────
# Wie bei iOS: die Konfiguration liegt in native/, Capacitor erwartet sie im
# Wurzelverzeichnis — für den Lauf verlinken, danach wieder entfernen.
blau "Android-Projekt anlegen"
AUFGERAEUMT=nein
if [ ! -e capacitor.config.json ]; then
  ln -s native/capacitor.config.json capacitor.config.json
  AUFGERAEUMT=ja
fi
if [ ! -d android ]; then
  npx cap add android
else
  gruen "android/ besteht bereits"
fi
npx cap sync android
[ "$AUFGERAEUMT" = ja ] && rm -f capacitor.config.json
[ -f "$MANIFEST" ] || { rot "$MANIFEST fehlt — cap add android ist nicht durchgelaufen."; exit 1; }

# ── 3. App Links ──────────────────────────────────────────────────────────
# autoVerify: Android holt beim Installieren /.well-known/assetlinks.json und
# öffnet Links auf die Domain danach ohne Rückfrage in der App. Die Datei
# liefert der Server erst, wenn EB_ANDROID_CERT_SHA256 gesetzt ist.
blau "App Links ins Manifest eintragen"
if grep -q "android:host=\"$HOST\"" "$MANIFEST"; then
  gruen "schon eingetragen"
else
  FILTER="            <intent-filter android:autoVerify=\"true\">\n\
                <action android:name=\"android.intent.action.VIEW\" />\n\
                <category android:name=\"android.intent.category.DEFAULT\" />\n\
                <category android:name=\"android.intent.category.BROWSABLE\" />\n\
                <data android:scheme=\"https\" android:host=\"$HOST\" />\n\
            </intent-filter>"
  # Direkt hinter den LAUNCHER-Filter der Hauptaktivität.
  node -e '
    const fs = require("fs");
    const [datei, filter] = process.argv.slice(1);
    let s = fs.readFileSync(datei, "utf8");
    const i = s.indexOf("android.intent.category.LAUNCHER");
    if (i < 0) { console.error("LAUNCHER-Filter nicht gefunden"); process.exit(1); }
    const ende = s.indexOf("</intent-filter>", i) + "</intent-filter>".length;
    s = s.slice(0, ende) + "\n" + filter.replace(/\\n/g, "\n") + s.slice(ende);
    fs.writeFileSync(datei, s);
  ' "$MANIFEST" "$FILTER"
  gruen "eingetragen"
fi

# ── 3b. Dunkler Fensterhintergrund ────────────────────────────────────────
# Wo Capacitor die Systemleisten als Polsterung um die WebView legt (ältere
# WebView), scheint der Fensterhintergrund durch. Ohne diese Zeile sind
# Status- und Navigationsleiste weiß über einer dunklen Seite. Gleiche Farbe
# wie ios.backgroundColor in native/capacitor.config.json.
STYLES="android/app/src/main/res/values/styles.xml"
blau "Dunklen Fensterhintergrund setzen"
if grep -q 'android:windowBackground">#121212' "$STYLES"; then
  gruen "schon gesetzt"
else
  node -e '
    const fs = require("fs");
    const datei = process.argv[1];
    let s = fs.readFileSync(datei, "utf8");
    const marke = "<style name=\"AppTheme.NoActionBar\"";
    const i = s.indexOf(marke);
    if (i < 0) { console.error("AppTheme.NoActionBar nicht gefunden"); process.exit(1); }
    const ende = s.indexOf(">", i) + 1;
    s = s.slice(0, ende) + "\n        <item name=\"android:windowBackground\">#121212</item>" + s.slice(ende);
    fs.writeFileSync(datei, s);
  ' "$STYLES"
  gruen "gesetzt"
fi

# ── 4. Nachlesen, nicht behaupten ─────────────────────────────────────────
blau "Nachlesen, was wirklich im AndroidManifest.xml steht"
FEHLT=0
grep -q 'android:autoVerify="true"' "$MANIFEST" || { rot "autoVerify fehlt"; FEHLT=$((FEHLT+1)); }
grep -q "android:host=\"$HOST\"" "$MANIFEST"     || { rot "Host $HOST fehlt"; FEHLT=$((FEHLT+1)); }
grep -q 'android.permission.INTERNET' "$MANIFEST" || { rot "INTERNET-Berechtigung fehlt"; FEHLT=$((FEHLT+1)); }
grep -q 'android:windowBackground">#121212' "$STYLES" || { rot "dunkler Fensterhintergrund fehlt"; FEHLT=$((FEHLT+1)); }
# Gegenprobe wie bei iOS: eine erbetene, nie genutzte Berechtigung steht im
# Play-Store-Eintrag und im Datensicherheits-Formular — sie ist nicht neutral.
for p in RECORD_AUDIO ACCESS_BACKGROUND_LOCATION READ_CONTACTS READ_CALL_LOG; do
  if grep -q "android.permission.$p" "$MANIFEST"; then
    rot "android.permission.$p steht im Manifest und gehört dort nicht hin"
    FEHLT=$((FEHLT+1))
  fi
done
echo
if [ "$FEHLT" -gt 0 ]; then
  rot "$FEHLT Abweichung(en) — nicht hochladen, bevor die geklärt sind."
  exit 1
fi
gruen "AndroidManifest.xml stimmt."

cat <<ENDE

Was jetzt noch von Hand kommt:

  1. Testbau:            cd android && ./gradlew assembleDebug
     Auf ein Gerät:      npx cap run android
  2. Play Console:       App anlegen (Paket de.eventboerse.app), Play App Signing an
  3. Fingerabdrücke:     Play Console → App-Integrität → SHA-256 des App-Signatur-
                         UND des Upload-Zertifikats kopieren
  4. GitHub-Secret:      EB_ANDROID_CERT_SHA256 = beide, durch Komma getrennt
                         → der nächste Deploy schreibt sie in wp-config.php
  5. Prüfen:             curl -sS https://$HOST/.well-known/assetlinks.json
                         adb shell pm get-app-links de.eventboerse.app   (→ verified)
  6. Release-Bundle:     cd android && ./gradlew bundleRelease → in die Play Console

Bezahlt wird wie im Web über Stripe: Leistungen, die außerhalb der App
erbracht werden, fallen nicht unter Googles Abrechnungspflicht.
ENDE
