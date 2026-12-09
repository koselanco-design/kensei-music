import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Track, Playlist, loadTracks, saveTracks, loadPlaylists, savePlaylists,
  importLocalFiles, resolveTrackUrl, searchTracks
} from './library';
import {
  Settings, loadSettings, saveSettings, applyTheme, DEFAULT_THEME, PRESETS,
  extractDominantColor, exportTheme, importTheme, KenseiTheme
} from './theme';
import {
  spotifyStartAuth, spotifyHandleCallback, spotifyToken, spotifySearch,
  spotifyMe, spotifyDisconnect, youtubeSearch, youtubeEmbedUrl, youtubeMusicLink
} from './integrations';

/* ---------------- Env placeholders (see .env.example) ---------------- */
const SPOTIFY_CLIENT_ID = (import.meta as any).env?.VITE_SPOTIFY_CLIENT_ID ?? '';
const YT_API_KEY = (import.meta as any).env?.VITE_YOUTUBE_API_KEY ?? '';

type View = 'home' | 'library' | 'playlists' | 'search' | 'settings' | 'favorites';

/* ---------------- KENSEI AI (rule-based local assistant) ---------------- */
interface AiMessage { role: 'user' | 'ai'; text: string; }

function kenseiAiReply(input: string, tracks: Track[]): string {
  const q = input.toLowerCase();
  if (q.includes('playlist') && q.includes('name')) {
    const seed = tracks[Math.floor(Math.random() * Math.max(tracks.length, 1))];
    return `How about "${seed?.artist ?? 'Chill'} Mosaic" or "${seed?.artist ?? 'Late Night'} Frequencies"?`;
  }
  if (q.includes('mood') || q.includes('recommend')) {
    if (!tracks.length) return 'Import some local music first (Library → Import) and I will recommend tracks from your collection.';
    const picks = [...tracks].sort(() => Math.random() - 0.5).slice(0, 3);
    return `Based on your library, try: ${picks.map(t => `${t.title} — ${t.artist}`).join(' • ')}`;
  }
  if (q.includes('organize') || q.includes('library')) {
    const artists = new Set(tracks.map(t => t.artist));
    return `Your library has ${tracks.length} tracks across ${artists.size} artists. Use Library view to group by artist, and Playlists to build collections.`;
  }
  if (q.includes('help')) {
    return 'I can: recommend tracks from your library, suggest playlist names, help organize by artist, and explain how themes/integrations work. Try "recommend music".';
  }
  return 'I can recommend music from your local library, name playlists, or help organize your collection. Try "recommend music" or "name a playlist".';
}

/* ============================ APP ============================ */

export default function App() {
  const [view, setView] = useState<View>('home');
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [tracks, setTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [queue, setQueue] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [spotifyResults, setSpotifyResults] = useState<any[] | null>(null);
  const [ytResults, setYtResults] = useState<any[] | null>(null);
  const [ytEmbed, setYtEmbed] = useState<string | null>(null);
  const [ytError, setYtError] = useState('');
  const [aiOpen, setAiOpen] = useState(false);
  const [aiMessages, setAiMessages] = useState<AiMessage[]>([
    { role: 'ai', text: "KENSEI AI online. Try 'recommend music'." }
  ]);
  const [aiInput, setAiInput] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const currentTrack = tracks.find(t => t.id === queue[currentIndex]);

  /* ---- init: load persisted data + handle Spotify OAuth callback ---- */
  useEffect(() => {
    (async () => {
      setTracks(await loadTracks());
      setPlaylists(await loadPlaylists());
      const params = new URLSearchParams(window.location.search);
      const code = params.get('code');
      if (code && SPOTIFY_CLIENT_ID) {
        const ok = await spotifyHandleCallback(
          { clientId: SPOTIFY_CLIENT_ID, redirectUri: window.location.origin + window.location.pathname },
          code
        );
        if (ok) { window.history.replaceState({}, '', window.location.pathname); setView('search'); }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---- theme application + autosave ---- */
  useEffect(() => {
    applyTheme(settings.theme, settings.performance);
    saveSettings(settings);
  }, [settings]);

  /* ---- audio element setup ---- */
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = settings.volume;
  }, [settings.volume]);

  const playTrack = useCallback(async (index: number, queueIds: string[]) => {
    const track = tracks.find(t => t.id === queueIds[index]);
    if (!track || !audioRef.current) return;
    const url = await resolveTrackUrl(track);
    if (!url) return;
    audioRef.current.src = url;
    audioRef.current.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    setQueue(queueIds);
    setCurrentIndex(index);
    // Dynamic artwork background
    if (settings.theme.dynamicBackground) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = track.cover ?? '';
      img.onload = () => {
        const color = extractDominantColor(img);
        if (color) applyTheme(settings.theme, settings.performance, color);
      };
    }
  }, [tracks, settings]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    if (audio.paused) audio.play().then(() => setPlaying(true)).catch(() => {});
    else { audio.pause(); setPlaying(false); }
  };

  const next = useCallback(() => {
    if (!queue.length) return;
    if (settings.repeat === 'one') { if (audioRef.current) { audioRef.current.currentTime = 0; audioRef.current.play(); } return; }
    let i = currentIndex + 1;
    if (settings.shuffle) i = Math.floor(Math.random() * queue.length);
    else if (i >= queue.length) {
      if (settings.repeat === 'all') i = 0;
      else { setPlaying(false); return; }
    }
    playTrack(i, queue);
  }, [queue, currentIndex, settings, playTrack]);

  const prev = () => {
    if (!queue.length) return;
    const i = currentIndex - 1 < 0 ? queue.length - 1 : currentIndex - 1;
    playTrack(i, queue);
  };

  /* ---- keyboard shortcuts ---- */
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
      if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
      if (e.code === 'ArrowRight' && e.shiftKey) next();
      if (e.code === 'ArrowLeft' && e.shiftKey) prev();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  });

  /* ---- actions ---- */
  const onImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;
    const imported = await importLocalFiles(e.target.files);
    const all = [...tracks, ...imported];
    setTracks(all);
    await saveTracks(all);
  };

  const toggleFavorite = async (id: string) => {
    const all = tracks.map(t => t.id === id ? { ...t, favorite: !t.favorite } : t);
    setTracks(all);
    await saveTracks(all);
  };

  const createPlaylist = async (name: string, trackIds: string[] = []) => {
    const pl: Playlist = { id: `pl-${Date.now()}`, name, trackIds, createdAt: Date.now() };
    const all = [...playlists, pl];
    setPlaylists(all);
    await savePlaylists(all);
  };

  const deletePlaylist = async (id: string) => {
    const all = playlists.filter(p => p.id !== id);
    setPlaylists(all);
    await savePlaylists(all);
  };

  const addToPlaylist = async (playlistId: string, trackId: string) => {
    const all = playlists.map(p => p.id === playlistId && !p.trackIds.includes(trackId)
      ? { ...p, trackIds: [...p.trackIds, trackId] } : p);
    setPlaylists(all);
    await savePlaylists(all);
  };

  const deleteTrack = async (id: string) => {
    const all = tracks.filter(t => t.id !== id);
    setTracks(all);
    await saveTracks(all);
    setQueue(q => q.filter(qid => qid !== id));
  };

  /* ---- search across Spotify + YouTube ---- */
  const doSearch = async (q: string) => {
    setSearchQuery(q);
    if (!q.trim()) { setSpotifyResults(null); setYtResults(null); return; }
    if (spotifyToken()) setSpotifyResults((await spotifySearch(q))?.tracks ?? []);
    if (YT_API_KEY) {
      try { setYtResults(await youtubeSearch({ apiKey: YT_API_KEY }, q)); setYtError(''); }
      catch { setYtError('YouTube API unavailable — check VITE_YOUTUBE_API_KEY in .env'); }
    }
  };

  const toggleThemeDynamic = () =>
    setSettings(s => ({ ...s, theme: { ...s.theme, dynamicBackground: !s.theme.dynamicBackground } }));

  const updateTheme = (patch: Partial<KenseiTheme>) =>
    setSettings(s => ({ ...s, theme: { ...s.theme, ...patch } }));

  /* ============================ RENDER ============================ */

  const navItems: { id: View; label: string; icon: string }[] = [
    { id: 'home', label: 'Home', icon: '⌂' },
    { id: 'search', label: 'Search', icon: '⌕' },
    { id: 'library', label: 'My Library', icon: '☰' },
    { id: 'playlists', label: 'Playlists', icon: '♪' },
    { id: 'favorites', label: 'Favorites', icon: '♥' },
    { id: 'settings', label: 'Settings', icon: '⚙' }
  ];

  const filtered = searchTracks(tracks, searchQuery);
  const favorites = tracks.filter(t => t.favorite);

  return (
    <div className="app-shell">
      <audio ref={audioRef}
        onTimeUpdate={e => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={e => setDuration(e.currentTarget.duration)}
        onEnded={next}
      />

      {/* ---------- Sidebar (desktop) ---------- */}
      <nav className="sidebar glass">
        <div style={{ padding: '8px 14px 18px' }}>
          <div style={{ fontWeight: 800, letterSpacing: 2 }}>KENSEI MUSIC</div>
          <div style={{ fontSize: 11, color: 'var(--k-text-secondary)' }}>Your Music. Your World.</div>
        </div>
        {navItems.map(n => (
          <button key={n.id} className={`nav-item ${view === n.id ? 'active' : ''}`} onClick={() => setView(n.id)}>
            <span>{n.icon}</span><span>{n.label}</span>
          </button>
        ))}
        <div style={{ marginTop: 'auto', padding: '10px 14px', fontSize: 10, color: 'var(--k-text-secondary)' }}>
          v2.0.0 · Liquid Glass
        </div>
      </nav>

      {/* ---------- Main content ---------- */}
      <main className="main-area">
        {view === 'home' && (
          <>
            <h1>Home</h1>
            <div className="card-grid">
              <div className="glass glass-card">
                <strong>Recently Played</strong>
                <span style={{ color: 'var(--k-text-secondary)', fontSize: 13 }}>
                  {currentTrack ? `${currentTrack.title} — ${currentTrack.artist}` : 'Nothing yet'}
                </span>
              </div>
              <div className="glass glass-card">
                <strong>Your Library</strong>
                <span style={{ color: 'var(--k-text-secondary)', fontSize: 13 }}>{tracks.length} tracks · {playlists.length} playlists</span>
              </div>
              <div className="glass glass-card">
                <strong>Local Music</strong>
                <label style={{ cursor: 'pointer', color: 'var(--k-accent)', fontSize: 13 }}>
                  Import audio files
                  <input type="file" accept="audio/*" multiple hidden onChange={onImport} />
                </label>
              </div>
            </div>
          </>
        )}

        {view === 'library' && (
          <>
            <h1>My Library</h1>
            <label className="glass glass-card" style={{ cursor: 'pointer', marginBottom: 16, display: 'inline-flex' }}>
              + Import local music
              <input type="file" accept="audio/*" multiple hidden onChange={onImport} />
            </label>
            <div className="card-grid">
              {tracks.map((t, i) => (
                <div key={t.id} className="glass glass-card glass-floating">
                  <strong>{t.title}</strong>
                  <span style={{ color: 'var(--k-text-secondary)', fontSize: 12 }}>{t.artist} · {t.album}</span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button className="ctrl-btn" title="Play" onClick={() => playTrack(i, tracks.map(x => x.id))}>▶</button>
                    <button className="ctrl-btn" title="Favorite" onClick={() => toggleFavorite(t.id)}>{t.favorite ? '♥' : '♡'}</button>
                    <button className="ctrl-btn" title="Delete" onClick={() => deleteTrack(t.id)}>✕</button>
                  </div>
                </div>
              ))}
              {!tracks.length && <p style={{ color: 'var(--k-text-secondary)' }}>No tracks yet — import local audio files to get started.</p>}
            </div>
          </>
        )}

        {view === 'playlists' && (
          <>
            <h1>Playlists</h1>
            <button className="glass glass-card" style={{ marginBottom: 16 }} onClick={() => {
              const name = prompt('Playlist name');
              if (name) createPlaylist(name);
            }}>+ New playlist</button>
            <div className="card-grid">
              {playlists.map(p => (
                <div key={p.id} className="glass glass-card glass-floating">
                  <strong>{p.name}</strong>
                  <span style={{ color: 'var(--k-text-secondary)', fontSize: 12 }}>{p.trackIds.length} tracks</span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button className="ctrl-btn" title="Play playlist" onClick={() => playTrack(0, p.trackIds)}>▶</button>
                    <button className="ctrl-btn" title="Delete playlist" onClick={() => deletePlaylist(p.id)}>✕</button>
                  </div>
                </div>
              ))}
            </div>
            {tracks.length > 0 && playlists.length > 0 && (
              <div style={{ marginTop: 24 }}>
                <h3>Add track to playlist</h3>
                {playlists.map(p => (
                  <select key={p.id} className="glass" style={{ margin: '6px 8px 6px 0', padding: 8, background: 'transparent', color: 'var(--k-text)' }}
                    defaultValue="" onChange={e => { if (e.target.value) { addToPlaylist(p.id, e.target.value); e.target.value = ''; } }}>
                    <option value="">Add to {p.name}…</option>
                    {tracks.map(t => <option key={t.id} value={t.id} style={{ color: '#000' }}>{t.title}</option>)}
                  </select>
                ))}
              </div>
            )}
          </>
        )}

        {view === 'favorites' && (
          <>
            <h1>Favorites</h1>
            <div className="card-grid">
              {favorites.map((t, i) => (
                <div key={t.id} className="glass glass-card glass-floating">
                  <strong>{t.title}</strong>
                  <span style={{ color: 'var(--k-text-secondary)', fontSize: 12 }}>{t.artist}</span>
                  <button className="ctrl-btn" style={{ width: 'fit-content' }} onClick={() => playTrack(tracks.indexOf(t), tracks.map(x => x.id))}>▶</button>
                </div>
              ))}
              {!favorites.length && <p style={{ color: 'var(--k-text-secondary)' }}>No favorites yet — tap ♡ on any track.</p>}
            </div>
          </>
        )}

        {view === 'search' && (
          <>
            <h1>Search</h1>
            <input className="glass" placeholder="Search tracks, artists, Spotify, YouTube…"
              style={{ width: '100%', padding: '12px 16px', background: 'transparent', color: 'var(--k-text)', marginBottom: 20, outline: 'none' }}
              value={searchQuery} onChange={e => doSearch(e.target.value)} />

            <h3>Local library</h3>
            {filtered.map(t => (
              <div key={t.id} className="glass glass-card" style={{ marginBottom: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>{t.title} — {t.artist}</span>
                <button className="ctrl-btn" onClick={() => playTrack(tracks.indexOf(t), tracks.map(x => x.id))}>▶</button>
              </div>
            ))}

            <h3 style={{ marginTop: 24 }}>Spotify</h3>
            {!SPOTIFY_CLIENT_ID && <p style={{ color: 'var(--k-text-secondary)', fontSize: 13 }}>Set VITE_SPOTIFY_CLIENT_ID in .env to enable Spotify search.</p>}
            {SPOTIFY_CLIENT_ID && !spotifyToken() && (
              <button className="glass glass-card" onClick={() => spotifyStartAuth({ clientId: SPOTIFY_CLIENT_ID, redirectUri: window.location.origin + window.location.pathname })}>
                Connect Spotify
              </button>
            )}
            {spotifyToken() && (
              <>
                <button className="ctrl-btn" style={{ marginBottom: 10 }} onClick={() => { spotifyDisconnect(); setSpotifyResults(null); }}>Disconnect Spotify</button>
                {(spotifyResults ?? []).map(t => (
                  <div key={t.id} className="glass glass-card" style={{ marginBottom: 8, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                    {t.image && <img src={t.image} alt="" width={40} height={40} style={{ borderRadius: 8 }} loading="lazy" />}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="track-title">{t.name}</div>
                      <div className="track-artist">{t.artists}</div>
                    </div>
                    <a className="ctrl-btn" href={`https://open.spotify.com/track/${t.id}`} target="_blank" rel="noreferrer">↗</a>
                  </div>
                ))}
              </>
            )}

            <h3 style={{ marginTop: 24 }}>YouTube Music</h3>
            {!YT_API_KEY && <p style={{ color: 'var(--k-text-secondary)', fontSize: 13 }}>Set VITE_YOUTUBE_API_KEY in .env to enable YouTube discovery.</p>}
            {ytError && <p style={{ color: '#f87171', fontSize: 13 }}>{ytError}</p>}
            {(ytResults ?? []).map(r => (
              <div key={r.videoId} className="glass glass-card" style={{ marginBottom: 8, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                <img src={r.thumbnail} alt="" width={64} height={36} style={{ borderRadius: 6 }} loading="lazy" />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="track-title">{r.title}</div>
                  <div className="track-artist">{r.channel}</div>
                </div>
                <button className="ctrl-btn" onClick={() => setYtEmbed(youtubeEmbedUrl(r.videoId))}>▶</button>
                <a className="ctrl-btn" href={youtubeMusicLink(r.videoId)} target="_blank" rel="noreferrer">↗</a>
              </div>
            ))}
            {ytEmbed && (
              <div className="glass" style={{ aspectRatio: '16/9', marginTop: 16 }}>
                <iframe src={ytEmbed} title="YouTube player" style={{ width: '100%', height: '100%', border: 0, borderRadius: 'inherit' }}
                  allow="autoplay; encrypted-media" allowFullScreen />
              </div>
            )}
          </>
        )}

        {view === 'settings' && (
          <>
            <h1>Settings</h1>

            <h3>Performance profile</h3>
            {(['LOW', 'BALANCED', 'ULTRA'] as const).map(p => (
              <button key={p} className={`nav-item ${settings.performance === p ? 'active' : ''}`}
                style={{ width: 'fit-content', marginBottom: 6 }}
                onClick={() => setSettings(s => ({ ...s, performance: p }))}>
                {p}
              </button>
            ))}

            <h3 style={{ marginTop: 20 }}>Theme customizer — {settings.theme.name}</h3>
            <div className="glass glass-card" style={{ maxWidth: 480, gap: 14 }}>
              {([
                ['Accent color', 'accent', 'color'],
                ['Background', 'bg', 'color'],
                ['Text color', 'text', 'color']
              ] as const).map(([label, key, type]) => (
                <label key={key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  {label}
                  <input type={type} value={(settings.theme as any)[key]}
                    onChange={e => updateTheme({ [key]: e.target.value } as Partial<KenseiTheme>)} />
                </label>
              ))}
              {([
                ['Glass transparency', 'glassFillOpacity'],
                ['Border opacity', 'glassBorderOpacity'],
                ['Blur intensity', 'blurIntensity'],
                ['Reflection intensity', 'reflectionOpacity'],
                ['Shadow intensity', 'shadowIntensity'],
                ['Corner radius', 'cornerRadius']
              ] as const).map(([label, key]) => (
                <label key={key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  {label}
                  <input type="range" className="k-range" style={{ width: 160 }}
                    min={0} max={key === 'blurIntensity' || key === 'cornerRadius' ? 40 : 1}
                    step={key === 'blurIntensity' || key === 'cornerRadius' ? 1 : 0.01}
                    value={(settings.theme as any)[key]}
                    onChange={e => updateTheme({ [key]: Number(e.target.value) } as Partial<KenseiTheme>)} />
                </label>
              ))}
              <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                Dynamic artwork background
                <input type="checkbox" checked={settings.theme.dynamicBackground} onChange={toggleThemeDynamic} />
              </label>
            </div>

            <h3 style={{ marginTop: 20 }}>Presets</h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {PRESETS.map(p => (
                <button key={p.name} className="nav-item" style={{ width: 'fit-content' }}
                  onClick={() => setSettings(s => ({ ...s, theme: p }))}>{p.name}</button>
              ))}
            </div>

            <h3 style={{ marginTop: 20 }}>Saved themes</h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button className="nav-item" style={{ width: 'fit-content' }} onClick={() => {
                const name = prompt('Save current theme as…', settings.theme.name);
                if (name) setSettings(s => ({ ...s, theme: { ...s.theme, name }, savedThemes: [...s.savedThemes, { ...s.theme, name }] }));
              }}>Save current</button>
              {settings.savedThemes.map((t, i) => (
                <React.Fragment key={i}>
                  <button className="nav-item" style={{ width: 'fit-content' }} onClick={() => setSettings(s => ({ ...s, theme: t }))}>{t.name}</button>
                  <button className="ctrl-btn" title="Delete theme" onClick={() => setSettings(s => ({ ...s, savedThemes: s.savedThemes.filter((_, j) => j !== i) }))}>✕</button>
                </React.Fragment>
              ))}
              <button className="nav-item" style={{ width: 'fit-content' }} onClick={() => {
                const blob = new Blob([exportTheme(settings.theme)], { type: 'application/json' });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = `${settings.theme.name.replace(/\s+/g, '-').toLowerCase()}.kensei-theme.json`;
                a.click();
              }}>Export theme</button>
              <label className="nav-item" style={{ width: 'fit-content', cursor: 'pointer' }}>
                Import theme
                <input type="file" accept=".json" hidden onChange={async e => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const t = importTheme(await f.text());
                  if (t) setSettings(s => ({ ...s, theme: t }));
                }} />
              </label>
              <button className="nav-item" style={{ width: 'fit-content' }} onClick={() => setSettings(s => ({ ...s, theme: DEFAULT_THEME }))}>Restore defaults</button>
            </div>

            <h3 style={{ marginTop: 20 }}>Connected platforms</h3>
            <p style={{ color: 'var(--k-text-secondary)', fontSize: 13 }}>
              Spotify: {spotifyToken() ? 'Connected' : 'Not connected'} · Configure keys in .env (see .env.example)
            </p>
          </>
        )}
      </main>

      {/* ---------- Mobile bottom nav ---------- */}
      <nav className="bottom-nav glass">
        {navItems.slice(0, 5).map(n => (
          <button key={n.id} className={`nav-item ${view === n.id ? 'active' : ''}`} onClick={() => setView(n.id)}>
            <span>{n.icon}</span>
          </button>
        ))}
      </nav>

      {/* ---------- Player bar ---------- */}
      <div className="player-bar glass">
        {currentTrack?.cover && <img className="artwork" src={currentTrack.cover} alt="" />}
        <div className="track-meta">
          <div className="track-title">{currentTrack?.title ?? 'No track selected'}</div>
          <div className="track-artist">{currentTrack?.artist ?? '—'}</div>
        </div>
        <button className="ctrl-btn" title="Shuffle"
          style={settings.shuffle ? { color: 'var(--k-accent)', borderColor: 'var(--k-accent)' } : undefined}
          onClick={() => setSettings(s => ({ ...s, shuffle: !s.shuffle }))}>⤨</button>
        <button className="ctrl-btn" title="Previous" onClick={prev}>⏮</button>
        <button className="play-btn" title="Play/Pause" onClick={togglePlay}>{playing ? '⏸' : '▶'}</button>
        <button className="ctrl-btn" title="Next" onClick={next}>⏭</button>
        <button className="ctrl-btn" title="Repeat"
          style={settings.repeat !== 'off' ? { color: 'var(--k-accent)', borderColor: 'var(--k-accent)' } : undefined}
          onClick={() => setSettings(s => ({
            ...s, repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off'
          }))}>↻</button>
        {currentTrack && (
          <button className="ctrl-btn" title="Favorite" onClick={() => toggleFavorite(currentTrack.id)}>
            {currentTrack.favorite ? '♥' : '♡'}
          </button>
        )}
        <div className="progress-wrap">
          <span className="time-label">{formatTime(currentTime)}</span>
          <input type="range" className="k-range" min={0} max={duration || 0} step={0.1}
            value={currentTime}
            onChange={e => { if (audioRef.current) { audioRef.current.currentTime = Number(e.target.value); setCurrentTime(Number(e.target.value)); } }} />
          <span className="time-label">{formatTime(duration)}</span>
        </div>
        <div className="vol-wrap">
          <span style={{ fontSize: 13 }}>🔊</span>
          <input type="range" className="k-range" min={0} max={1} step={0.01} value={settings.volume}
            onChange={e => setSettings(s => ({ ...s, volume: Number(e.target.value) }))} />
        </div>
      </div>

      {/* ---------- KENSEI AI floating panel ---------- */}
      {aiOpen && (
        <div className="glass" style={{ position: 'fixed', right: 20, bottom: 100, width: 320, height: 420, padding: 16, display: 'flex', flexDirection: 'column', zIndex: 70 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
            <strong>KENSEI AI</strong>
            <button className="ctrl-btn" onClick={() => setAiOpen(false)}>✕</button>
          </div>
          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
            {aiMessages.map((m, i) => (
              <div key={i} style={{
                alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                background: m.role === 'user' ? 'rgba(139,92,246,0.2)' : 'rgba(255,255,255,0.06)',
                padding: '8px 12px', borderRadius: 12, maxWidth: '85%'
              }}>{m.text}</div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <input style={{ flex: 1, background: 'transparent', border: '1px solid var(--k-glass-border)', borderRadius: 10, color: 'var(--k-text)', padding: 8 }}
              value={aiInput} placeholder="Ask KENSEI AI…"
              onChange={e => setAiInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && aiInput.trim()) {
                  setAiMessages(m => [...m, { role: 'user', text: aiInput }, { role: 'ai', text: kenseiAiReply(aiInput, tracks) }]);
                  setAiInput('');
                }
              }} />
          </div>
        </div>
      )}
      <button className="play-btn" title="KENSEI AI" style={{ position: 'fixed', right: 20, bottom: 92, zIndex: 69, width: 44, height: 44 }}
        onClick={() => setAiOpen(o => !o)}>✦</button>
    </div>
  );
}

function formatTime(s: number): string {
  if (!isFinite(s)) return '0:00';
  const m = Math.floor(s / 60);
  return `${m}:${Math.floor(s % 60).toString().padStart(2, '0')}`;
}
