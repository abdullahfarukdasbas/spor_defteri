# Spor Defteri

[![CI](https://github.com/abdullahfarukdasbas/spor_defteri/actions/workflows/ci.yml/badge.svg)](https://github.com/abdullahfarukdasbas/spor_defteri/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![Zero Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)
![PWA](https://img.shields.io/badge/PWA-Offline--First-4f8cff)

A mobile-first, offline-capable workout tracker **Progressive Web App (PWA)** built with **zero dependencies** (vanilla JavaScript, HTML, and CSS), featuring an exercise library, smart set suggestions, JSON backups, and optional bidirectional cloud sync over raw Supabase REST APIs.

**Live App:** [abdullahfarukdasbas.github.io/spor_defteri](https://abdullahfarukdasbas.github.io/spor_defteri/)

| Active Workout | Exercise Library | Workout History |
| :---: | :---: | :---: |
| ![Active workout logging](docs/img/01-workout.png) | ![Exercise library with 138 exercises](docs/img/02-exercises.png) | ![Workout history cards](docs/img/03-history.png) |

> **Language note:** The application UI is currently in **Turkish** (`Spor Defteri` = *Workout Log*). Documentation below is provided in both English and [Turkish](#türkçe).  
> **Development note:** Designed, tested, and shipped using AI-assisted development workflows.

---

## Features

- **Fast Workout Logging:** Live elapsed workout timer, real-time completed sets & total volume (kg) summary, per-exercise rest tracking, and per-set / workout notes.
- **Smart Set Suggestions:** Displays your previous session's performance inline for every set and auto-fills empty fields from the previous set or last workout when marking a set done.
- **138 Built-in Exercises:** Organized across 13 muscle & activity groups (Chest, Back, Shoulders, Biceps, Triceps, Forearms, Quads, Hamstrings, Glutes, Calves, Abs, Cardio, Full Body), plus custom exercise creation and editing.
- **3 Tracking Modes:**
  - **Weight × Reps + RIR** (Reps in Reserve: `0`–`5+`)
  - **Duration** (seconds + optional added weight, e.g. Plank, Dead Hang, Farmer's Walk)
  - **Cardio** (duration in minutes + distance in km)
- **History & Editing:** Browse completed workouts with duration, set count, volume, and top weights; reopen and edit past workouts anytime.
- **Offline-First & Installable PWA:** Works without an internet connection, supports "Add to Home Screen" in dark standalone mode, requests persistent browser storage, and supports full **JSON export/import** backups.
- **Optional Cloud Sync:** Syncs workouts and exercises across devices automatically when online while keeping local storage as the immediate source of truth.

---

## Architecture & Technical Highlights

| Area | Implementation |
| --- | --- |
| **Stack** | Vanilla JavaScript (ES6+), HTML5, CSS3 — no frameworks, no bundler, no runtime dependencies |
| **Offline Caching (`sw.js`)** | Custom Service Worker using a **stale-while-revalidate** strategy for instant startup on weak or offline gym connections |
| **Local Storage (`app.js`)** | `localStorage`-backed JSON store with ISO `updatedAt` timestamps and soft-delete tombstones (`deleted: true`) |
| **Cloud Sync (`sync.js`)** | Direct `fetch` integration with Supabase Auth (JWT + automatic refresh token rotation) and PostgREST (`on_conflict=id` batch upserts) — no external SDK |
| **Conflict Resolution** | Cursorless **Last-Write-Wins (LWW)** sync: fetches lightweight `(id, updated_at)` metadata first, pulls only newer remote records in batches, pushes pending local diffs, and guards against hung requests with 20-second `AbortController` timeouts |
| **Library Deduplication** | Built-in exercises generate deterministic slug IDs (`lib-*`) so synced devices never duplicate default library entries |

---

## Project Structure

```text
spor_defteri/
├── index.html                   # App shell, semantic views, bottom tab navigation
├── styles.css                   # Mobile-first dark UI, safe-area insets, bottom sheets
├── app.js                       # State management, workout tracking, history, JSON backup
├── exercises.js                 # 138 preloaded exercises across 13 groups + tracking types
├── sync.js                      # Bidirectional Supabase REST & Auth sync engine
├── config.js                    # Cloud endpoint & publishable (anon) key configuration
├── config.example.js            # Template for self-hosting or offline-only setup
├── sw.js                        # Service Worker (stale-while-revalidate asset cache)
├── manifest.webmanifest         # PWA manifest (standalone portrait mode & icons)
├── icon.{svg,png}               # App icons (SVG, 192×192, 512×512 maskable)
├── test/spor_defteri.test.mjs   # Zero-dependency Node unit tests (core logic & LWW sync)
├── docs/img/                    # Mobile UI screenshots
└── .github/workflows/ci.yml     # GitHub Actions CI running unit tests
```

---

## Running & Testing Locally

Because there is no build step, you only need a static file server (a local HTTP server is recommended so the Service Worker registers properly):

```bash
git clone https://github.com/abdullahfarukdasbas/spor_defteri.git
cd spor_defteri

# Run unit tests (Node.js 20+, zero dependencies to install)
npm test

# Option 1: Python
python -m http.server 8000

# Option 2: Node.js
npx serve .
```

Then open `http://localhost:8000` in your browser (or open DevTools device emulation for the mobile layout).

### Offline-Only Mode & Self-Hosting Cloud Sync

- **Offline-only:** Leave `CLOUD.url` and `CLOUD.key` empty in `config.js` (see [`config.example.js`](config.example.js)). All workout logging, history, and JSON backup features work without any backend.
- **Self-hosting with Supabase:**
  1. Create a Supabase project and enable Email/Password authentication.
  2. Create `exercises` and `workouts` tables containing `id` (text primary key), `user_id` (uuid, default `auth.uid()`), `data` (jsonb), `deleted` (boolean), and `updated_at` (timestamptz), protected by **Row-Level Security (RLS)** policies scoped to `auth.uid() = user_id`.
  3. Put your project URL and **publishable (`anon`)** key in `config.js`. Never place a `service_role` / secret key in client-side code.

---

## Türkçe

**Spor Defteri**, sıfır bağımlılıkla (saf JavaScript, HTML ve CSS) geliştirilmiş, internetsiz çalışabilen mobil odaklı bir **antrenman takip uygulamasıdır (PWA)**.

**Canlı Uygulama:** [abdullahfarukdasbas.github.io/spor_defteri](https://abdullahfarukdasbas.github.io/spor_defteri/)

### Öne Çıkan Özellikler

- **Hızlı Antrenman Kaydı:** Canlı antrenman süresi, anlık toplam set ve hacim (kg) özeti, hareket bazlı dinlenme süresi, set ve antrenman notları.
- **Akıllı Değer Önerisi:** Her sette bir önceki antrenmandaki değerleri gösterir; boş bırakılan hücreleri seti tamamlarken önceki setten veya son antrenmandan otomatik doldurur.
- **138 Hazır Hareket:** 13 kas/aktivite grubunda hazır hareket kütüphanesi ve sınırsız özel hareket ekleme/düzenleme.
- **3 Farklı Takip Türü:** Ağırlık × Tekrar (RIR `0`–`5+`), Süre (+ isteğe bağlı ek ağırlık) ve Kardiyo (dakika + km).
- **İnternetsiz Kullanım & Yedekleme:** Service Worker (`stale-while-revalidate`) ile zayıf/kopuk bağlantıda anında açılış, telefonda ana ekrana eklenebilme ve JSON olarak tam yedek indirip geri yükleme.
- **İsteğe Bağlı Bulut Eşitleme:** Harici SDK kullanmadan doğrudan Supabase REST API üzerinden cihazlar arası iki yönlü (last-write-wins) eşitleme.

### Yerelde Çalıştırma

Herhangi bir derleme adımı gerektirmez; statik bir yerel sunucu ile doğrudan çalıştırabilirsiniz:

```bash
git clone https://github.com/abdullahfarukdasbas/spor_defteri.git
cd spor_defteri
python -m http.server 8000
```

Ardından tarayıcıda `http://localhost:8000` adresini açın. Bulut eşitlemesi olmadan tamamen çevrimdışı kullanmak için `config.js` içindeki `url` ve `key` alanlarını boş bırakabilirsiniz.

*Not: Bu proje yapay zekâ destekli geliştirme süreciyle tasarlanmış ve otomatik birim testleriyle doğrulanmıştır.*

---

## License

This project is licensed under the [MIT License](LICENSE).
