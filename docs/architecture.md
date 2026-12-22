# Architektur – CalTrack Local

## 1. Überblick & Leitprinzipien

**CalTrack Local** ist eine **Local-First Progressive Web App (PWA)** auf Basis von Vite, React, TypeScript (Strict Mode), Tailwind CSS und Dexie (IndexedDB).

- **Kein Backend / Kein Login:** Die gesamte Anwendungslogik und Datenhaltung läuft vollständig clientseitig im Browser.
- **Offline-First:** Alle persönlichen Daten (Tageslog, Gewicht, Favoriten, Vorlagen, Ziele) funktionieren ohne Internetverbindung.
- **Einzige externe Schnittstelle:** Die Lebensmittelsuche ruft bei aktiver Suche die öffentliche API von **Open Food Facts** ab (`https://world.openfoodfacts.org/cgi/search.pl`).

## 2. Datenfluss

```text
[React UI (Today / Search / Weight / Settings)]
        │                           │
        │ liveQuery / CRUD          │ Debounced Suche (AbortController + Timeout)
        ▼                           ▼
[Dexie Repositories]       [Open Food Facts Client]
  (src/db/repositories.ts)   (src/services/openFoodFacts.ts)
        │                           │ Normalisierung & Plausibilitätsprüfung
        ▼                           ▼
[IndexedDB: CalTrackLocalDB] ◄── Auto-Cache (cachedFoods)
```

## 3. Datenbankschema & Migrationen (`src/db/db.ts`)

Dexie verwaltet die IndexedDB `CalTrackLocalDB` mit expliziter Schema-Versionierung (`CURRENT_SCHEMA_VERSION = 1`):

| Tabelle | Primärschlüssel & Indizes | Zweck |
|---|---|---|
| `profileSettings` | `id` (`'default'`) | Tagesziele (Kalorien, Protein), Startgewicht, optionale lokale Rechenhilfe |
| `foodEntries` | `id, date, meal, [date+meal], createdAt` | Erfasste Mahlzeiten pro lokalem Datum (`YYYY-MM-DD`) |
| `cachedFoods` | `id, name, isFavorite, lastUsedAt` | Lokaler Cache aus OFF-Treffern & manuellen Einträgen inkl. Favoriten |
| `mealTemplates` | `id, name, meal` | 1-Tap-Mahlzeiten-Vorlagen |
| `weightEntries` | `id, &date` | Gewichtseinträge (eindeutig pro Datum) |

### Migrationsstrategie
Bei zukünftigen Schemaänderungen wird `CURRENT_SCHEMA_VERSION` erhöht und ein neuer `this.version(N).stores(...).upgrade(...)`-Block in `src/db/db.ts` ergänzt. JSON-Backups enthalten `schemaVersion`, sodass ältere Snapshots beim Import gezielt migriert werden können.

## 4. Caching- & Offline-Strategie (`vite.config.ts`)

`vite-plugin-pwa` generiert einen Workbox-Service-Worker:
- **App-Shell & statische Assets:** Precache beim Installieren (`js, css, html, png, svg, webmanifest`) mit `navigateFallback: 'index.html'`.
- **Open Food Facts API:** `NetworkFirst` mit 5 Sekunden Netzwerk-Timeout und Fallback auf den Workbox-Runtime-Cache (`off-api-cache`, max. 100 Einträge, 7 Tage).
- **Ausgewählte Lebensmittel:** Werden zusätzlich dauerhaft in IndexedDB (`cachedFoods`) abgelegt, damit sie unabhängig vom HTTP-Cache offline durchsuchbar und als Favoriten nutzbar bleiben.
