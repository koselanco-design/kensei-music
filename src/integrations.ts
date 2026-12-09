/* KENSEI MUSIC — Official platform integrations.
   Spotify Web API (OAuth PKCE) and YouTube Data API v3 + IFrame embeds.
   No audio extraction or scraping — official APIs only. */

/* ================= SPOTIFY (Authorization Code + PKCE) ================= */

const SPOTIFY_KEY = 'kensei.spotify';

function base64UrlEncode(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256(input: string): Promise<Uint8Array> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return new Uint8Array(digest);
}

export interface SpotifyConfig { clientId: string; redirectUri: string; }

export function spotifyStartAuth(cfg: SpotifyConfig) {
  const verifier = base64UrlEncode(crypto.getRandomValues(new Uint8Array(32)));
  sessionStorage.setItem('kensei.spotify.verifier', verifier);
  sha256(verifier).then(challengeBytes => {
    const challenge = base64UrlEncode(challengeBytes);
    const params = new URLSearchParams({
      client_id: cfg.clientId,
      response_type: 'code',
      redirect_uri: cfg.redirectUri,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      scope: 'user-read-private user-read-email user-read-playback-state user-modify-playback-state user-library-read playlist-read-private'
    });
    window.location.href = `https://accounts.spotify.com/authorize?${params}`;
  });
}

export async function spotifyHandleCallback(cfg: SpotifyConfig, code: string): Promise<boolean> {
  const verifier = sessionStorage.getItem('kensei.spotify.verifier');
  if (!verifier) return false;
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      grant_type: 'authorization_code',
      code,
      redirect_uri: cfg.redirectUri,
      code_verifier: verifier
    })
  });
  if (!res.ok) return false;
  const token = await res.json();
  sessionStorage.setItem(SPOTIFY_KEY, JSON.stringify({ ...token, at: Date.now() }));
  return true;
}

export function spotifyToken(): string | null {
  try {
    const raw = sessionStorage.getItem(SPOTIFY_KEY);
    if (!raw) return null;
    const t = JSON.parse(raw);
    if (Date.now() - t.at > (t.expires_in - 60) * 1000) return null;
    return t.access_token;
  } catch { return null; }
}

export function spotifyDisconnect() { sessionStorage.removeItem(SPOTIFY_KEY); }

async function spotifyApi<T>(path: string): Promise<T | null> {
  const token = spotifyToken();
  if (!token) return null;
  const res = await fetch(`https://api.spotify.com/v1${path}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) return null;
  return res.json() as Promise<T>;
}

export interface SpotifySearchResults {
  tracks: { id: string; name: string; artists: string; album: string; image: string; uri: string }[];
}

export async function spotifySearch(q: string): Promise<SpotifySearchResults | null> {
  const data = await spotifyApi<any>(`/search?q=${encodeURIComponent(q)}&type=track,album,artist&limit=12`);
  if (!data) return null;
  return {
    tracks: (data.tracks?.items ?? []).map((t: any) => ({
      id: t.id,
      name: t.name,
      artists: (t.artists ?? []).map((a: any) => a.name).join(', '),
      album: t.album?.name ?? '',
      image: t.album?.images?.[0]?.url ?? '',
      uri: t.uri
    }))
  };
}

export async function spotifyMe(): Promise<any | null> { return spotifyApi('/me'); }
export async function spotifyPlaylists(): Promise<any[] | null> {
  const data = await spotifyApi<any>('/me/playlists?limit=20');
  return data?.items ?? null;
}
export async function spotifyCurrentlyPlaying(): Promise<any | null> {
  return spotifyApi('/me/player/currently-playing');
}

/* ================= YOUTUBE (Data API v3 + IFrame embed) ================= */

export interface YouTubeConfig { apiKey: string; }

export interface YouTubeResult {
  videoId: string;
  title: string;
  channel: string;
  thumbnail: string;
}

export async function youtubeSearch(cfg: YouTubeConfig, q: string): Promise<YouTubeResult[]> {
  const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=12&videoCategoryId=10&q=${encodeURIComponent(q)}&key=${cfg.apiKey}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`YouTube API error ${res.status}`);
  const data = await res.json();
  return (data.items ?? []).map((it: any) => ({
    videoId: it.id.videoId,
    title: it.snippet.title,
    channel: it.snippet.channelTitle,
    thumbnail: it.snippet.thumbnails?.medium?.url ?? ''
  }));
}

export function youtubeEmbedUrl(videoId: string): string {
  return `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1`;
}

export function youtubeMusicLink(videoId: string): string {
  return `https://music.youtube.com/watch?v=${videoId}`;
}
