# CalTrack Local

Eine datenschutzfreundliche **Local-First Progressive Web App (PWA)** für Kalorien-, Makro- (Protein, Kohlenhydrate, Fett) und Gewichtstracking auf iOS Safari und Android Chrome.

**Live-App (GitHub Pages):** https://werne78.github.io/CalTrack/

- **100 % lokal:** Alle Daten liegen ausschließlich in IndexedDB (Dexie).
- **Privacy by Design:** Kein Backend, kein Login, keine Analytics-/Werbe-SDKs.
- **Offline-fähig:** Service Worker (Workbox) + lokaler Lebensmittel-Cache & 1-Tap-Vorlagen.
- **Open Food Facts Integration:** Lebensmittelsuche mit `AbortController`, Timeout, Plausibilitätsprüfung, Auto-Cache und ODbL-Attribution (ohne Barcode-Scanner in v1).

## Tech-Stack

- **Frontend:** Vite 6 + React 19 + TypeScript (Strict Mode) + Tailwind CSS
- **Lokale Datenbank:** Dexie 4 (IndexedDB) + `dexie-react-hooks`
- **Validierung:** Zod (JSON-Backup-Import)
- **PWA:** `vite-plugin-pwa` (Workbox)
- **Tests:** Vitest + `@testing-library/react` + `fake-indexeddb` + Playwright (Mobile-Viewport)

## Setup & Entwicklung

```bash
npm install
npm run dev
```

## Skripte

| Befehl | Beschreibung |
|---|---|
| `npm run dev` | Startet den Vite Dev-Server |
| `npm run build` | Generiert Icons + TypeScript-Build + Produktions-Bundle inkl. Service Worker |
| `npm run preview` | Lokale Vorschau des Produktions-Builds |
| `npm run lint` | ESLint-Prüfung |
| `npm run typecheck` | Strikte TypeScript-Prüfung (`tsc --noEmit`) |
| `npm run test` | Unit-, Repository- (`fake-indexeddb`) & Komponenten-Tests (Vitest) |
| `npm run test:e2e` | Playwright E2E-Tests (Mobile Chromium) |

## Weiterführende Dokumentation

- [Architektur & Datenfluss](docs/architecture.md)
- [Datenschutz & Open Food Facts (ODbL)](docs/privacy.md)
- [Benutzerhandbuch (iOS/Android-Installation & Backups)](docs/user-guide.md)
