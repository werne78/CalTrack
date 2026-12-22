# Datenschutz – CalTrack Local

## Privacy by Design

CalTrack Local wurde so entworfen, dass persönliche Gesundheits- und Ernährungsdaten das eigene Endgerät niemals verlassen.

### 1. Lokale Datenspeicherung
Sämtliche folgenden Daten werden **ausschließlich lokal in der IndexedDB deines Browsers** gespeichert:
- Mahlzeiten, Kalorien- und Makronährwerte
- Gewichtseinträge und Notizen
- Persönliche Ziele sowie optionale Angaben für die lokale Rechenhilfe (Größe, Alter, Geschlecht, Aktivitätslevel)
- Favoriten, Verlauf und Mahlzeiten-Vorlagen

### 2. Kein Tracking, kein Backend, keine Cookies
- Kein eigenes Backend und keine Cloud-Synchronisation.
- Keine Benutzerkonten und kein Login.
- Keine Analytics-, Telemetrie-, Crash-Reporting- oder Werbe-SDKs.
- Keine Drittanbieter-Cookies.

### 3. Einziger externer Netzwerkzugriff: Open Food Facts
Ausschließlich wenn du im Tab **Suche (OFF)** aktiv nach einem Lebensmittel suchst, sendet dein Browser eine HTTP-GET-Anfrage mit dem Suchbegriff an:
- `https://world.openfoodfacts.org/cgi/search.pl`

Es werden dabei **keine** persönlichen Profil-, Gewichts- oder Tagebuchdaten übertragen. Ausgewählte Produkte werden lokal zwischengespeichert, sodass wiederkehrende Lebensmittel offline genutzt werden können.

### 4. Datenkontrolle & Löschung
- **Export:** Unter *Mehr → Daten* kannst du jederzeit ein vollständiges JSON-Backup sowie CSV-Dateien (Mahlzeiten & Gewicht) exportieren.
- **Löschung:** Unter *Mehr → Daten → Gefahrenzone* kannst du alle lokalen Daten nach doppelter Bestätigung vollständig aus der IndexedDB entfernen.

### 5. Lizenzhinweis (ODbL)
Die über die Suche abgerufenen Produkt- und Nährwertdaten stammen von [Open Food Facts](https://world.openfoodfacts.org/) und stehen unter der [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/1-0/).
