---
status: entwurf
erstellt: 2026-12-07
freigabe: offen (Inhaber)
---

# Entwurf: Datenschutzhinweis zur KI-Hilfe

**Noch nicht live.** Die KI-Hilfe (`POST /hilfe/frage`) bleibt aus, bis zwei Dinge erledigt sind:

1. Ein Auftragsverarbeitungsvertrag (AVV/DPA) mit OpenRouter ist abgeschlossen und in [[Auftragsverarbeiter]] eingetragen.
2. Der Inhaber hat den Text unten freigegeben (oder angepasst) und er steht in der Datenschutzerklärung.

Erst danach wird `define( 'EB_KI_HILFE_AN', true );` in der wp-config.php gesetzt.

## Was technisch passiert (Grundlage für den Text)

- Nur angemeldete Nutzer, und nur wenn die eigene Wissenssuche keine sichere Antwort findet.
- An OpenRouter gehen: der Text der Frage und bis zu vier Abschnitte aus unserer öffentlichen Hilfe. Es gehen **kein** Name, **keine** E-Mail-Adresse, **keine** Nutzer-ID und **keine** IP-Adresse des Nutzers mit (der Aufruf kommt von unserem Server).
- Antworten werden 7 Tage serverseitig zwischengespeichert, verknüpft nur mit der Frage, nicht mit der Person.
- Pro Nutzer wird ein Tageszähler gespeichert (Datum und Anzahl), um Missbrauch zu begrenzen.
- Anbieter: OpenRouter, Inc., USA. Das verwendete Modell kann je nach Routing bei weiteren Unterauftragnehmern laufen; das muss der AVV abdecken.

## Textvorschlag für die Datenschutzerklärung

> **KI-gestützte Hilfe**
>
> Wenn Sie angemeldet sind und unser Hilfe-Assistent eine Frage nicht direkt aus unseren Hilfetexten beantworten kann, formuliert ein Sprachmodell eine Antwort. Dazu übermitteln wir den Text Ihrer Frage und passende Ausschnitte aus unseren Hilfetexten an die OpenRouter, Inc. (USA), die das Modell bereitstellt. Ihren Namen, Ihre E-Mail-Adresse, Ihre Nutzerkennung oder Ihre IP-Adresse übermitteln wir dabei nicht. Bitte geben Sie in Ihre Frage keine personenbezogenen Daten ein.
>
> Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (Bereitstellung der Plattformfunktionen) sowie unser berechtigtes Interesse an einer schnellen Hilfe (Art. 6 Abs. 1 lit. f DSGVO). Mit OpenRouter besteht ein Vertrag zur Auftragsverarbeitung. Die Übermittlung in die USA stützt sich auf [EU-Standardvertragsklauseln / Zertifizierung nach dem EU-US Data Privacy Framework — vom Inhaber nach Prüfung des AVV einsetzen].
>
> Antworten speichern wir bis zu 7 Tage ohne Bezug zu Ihrer Person, damit dieselbe Frage nicht erneut an das Modell geht. Um Missbrauch zu verhindern, zählen wir pro Konto, wie viele KI-Antworten am Tag abgerufen wurden; dieser Zähler wird täglich überschrieben. KI-Antworten sind als solche gekennzeichnet und können Fehler enthalten.

## Offene Punkte für den Inhaber

- Rechtsgrundlage der USA-Übermittlung (SCC oder DPF) nach dem AVV eintragen.
- Prüfen, ob OpenRouter Eingaben zum Training nutzt; falls ja, in den Kontoeinstellungen abschalten (Logging/Training aus) und das im Text erwähnen.
- Eintrag in [[Auftragsverarbeiter]] und im Verzeichnis der Verarbeitungstätigkeiten ergänzen.
