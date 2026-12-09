# KENSEI MUSIC v2.0.0 — ULTIMATE LIQUID GLASS EDITION

**Your Music. Your World.** · Created by Jomar John G. Andres

A premium, futuristic music player with a full **Liquid Glass** design system, **Pure Black** default theme, local music playback, official Spotify & YouTube integrations, a customizable theme engine, performance profiles, and a built-in KENSEI AI assistant.

---

## Features (v2.0.0)

- 🖤 **Pure Black Liquid Glass** — translucent floating panels, frosted/clear/dark/gradient glass materials, graceful fallbacks
- 🎨 **Theme Customizer** — accent/background/text colors, glass transparency, blur, reflection, border, shadow, corner radius; 8 presets; save / rename-style / delete / import / export themes; auto-saved
- 🎵 **Full player** — play/pause, next/prev with wrap-around, shuffle, repeat (off/all/one), two-way seekable progress bar, volume, favorites, queue
- 💾 **Local music** — import audio files, persisted in IndexedDB, works offline
- 📃 **Playlists** — create, add tracks, play, delete
- 🔍 **Search** — local library + official Spotify Web API + YouTube Data API v3
- 🟣 **Spotify integration** — OAuth PKCE (official), search, profile, no audio extraction
- ▶️ **YouTube integration** — official Data API search, IFrame embedding, YouTube Music links
- ✦ **KENSEI AI** — floating glass assistant for recommendations, playlist naming, library organization
- 📱 **Responsive** — floating glass sidebar on desktop, floating bottom nav on mobile with safe-area support
- ⚡ **Performance profiles** — LOW / BALANCED (default) / ULTRA blur+animation tiers; reduced-motion support

## Quick start

```bash
git clone https://github.com/koselanco-design/kensei-music.git
cd kensei-music
npm install
cp .env.example .env      # fill in your API keys (optional for local-only use)
npm run dev               # http://localhost:5173
```

## Spotify setup (official OAuth PKCE)

1. Create an app at https://developer.spotify.com/dashboard
2. Add Redirect URI: `http://localhost:5173/` (and your deployed URL)
3. Put the Client ID in `.env` as `VITE_SPOTIFY_CLIENT_ID`
4. In the app: Search → "Connect Spotify" → authorize

## YouTube setup

1. In Google Cloud Console, enable **YouTube Data API v3** and create an API key
2. Put it in `.env` as `VITE_YOUTUBE_API_KEY`

## Supabase (optional cloud auth)

Create a Supabase project, then set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
Suggested schema (`profiles` table, RLS enabled):

```sql
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text,
  created_at timestamptz default now()
);
alter table profiles enable row level security;
create policy "own profile" on profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);
```

---

## Packaging: APK (Android), iOS, macOS DMG

The app is Capacitor + Electron-ready.

### Android APK
```bash
npm i -D @capacitor/core @capacitor/cli @capacitor/android
npx cap init "KENSEI MUSIC" design.koselanco.kensei --web-dir=dist
npm run build && npx cap add android && npx cap sync
npx cap open android   # then Build > Build APK(s) in Android Studio
```

### iOS
```bash
npm i -D @capacitor/ios
npx cap add ios && npx cap sync
npx cap open ios       # build in Xcode (macOS required)
```

### macOS DMG
```bash
npm i -D electron electron-builder
# then:
npm run build && npm run electron:mac   # produces .dmg in dist_electron/
```

Binaries must be compiled on a machine with the relevant toolchains (Android Studio, Xcode, respectively).

## GitHub Pages hosting

```bash
npm run build
npx gh-pages -d dist   # or publish the dist/ folder to the gh-pages branch
```

## Performance

Three profiles in Settings: **LOW** (no blur), **BALANCED** (default, moderate blur), **ULTRA** (full effects). Honors `prefers-reduced-motion`.

## Versioning

- **2.0.0** — Liquid Glass release
- **2.0.1** — planned bug fixes
- **2.1.0** — planned features
- **3.0.0** — planned major upgrade

## License & notes

Uses only official Spotify and YouTube APIs. No audio downloading or extraction. All local data stays in your browser.
