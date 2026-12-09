/* KENSEI MUSIC — Local music library: File import via File System Access,
   IndexedDB persistence, playlists, search, favorites. */

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number; // seconds (0 if unknown until played)
  source: 'local' | 'url';
  fileKey?: string;   // IndexedDB key for local files
  url?: string;       // for URL tracks / artwork-backed demo tracks
  cover?: string;
  favorite?: boolean;
  addedAt: number;
}

export interface Playlist {
  id: string;
  name: string;
  trackIds: string[];
  createdAt: number;
}

const DB_NAME = 'kensei-music';
const DB_VERSION = 1;
const STORE_FILES = 'files';
const STORE_META = 'meta';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_FILES)) db.createObjectStore(STORE_FILES);
      if (!db.objectStoreNames.contains(STORE_META)) db.createObjectStore(STORE_META);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function put(store: string, key: string, value: unknown) {
  const db = await openDB();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function get<T>(store: string, key: string): Promise<T | undefined> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).get(key);
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}

export async function saveTrackFile(id: string, file: File) {
  await put(STORE_FILES, id, file);
}

export async function getTrackFile(id: string): Promise<File | undefined> {
  return get<File>(STORE_FILES, id);
}

export async function deleteTrackFile(id: string) {
  const db = await openDB();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_FILES, 'readwrite');
    tx.objectStore(STORE_FILES).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveTracks(tracks: Track[]) {
  await put(STORE_META, 'tracks', tracks);
}

export async function loadTracks(): Promise<Track[]> {
  return (await get<Track[]>(STORE_META, 'tracks')) ?? [];
}

export async function savePlaylists(playlists: Playlist[]) {
  await put(STORE_META, 'playlists', playlists);
}

export async function loadPlaylists(): Promise<Playlist[]> {
  return (await get<Playlist[]>(STORE_META, 'playlists')) ?? [];
}

/* ---------- Import local files ---------- */

export async function importLocalFiles(files: FileList): Promise<Track[]> {
  const audioFiles = Array.from(files).filter(f =>
    f.type.startsWith('audio/') || /\.(mp3|m4a|flac|wav|ogg|aac|opus)$/i.test(f.name)
  );
  const imported: Track[] = [];
  for (const file of audioFiles) {
    const id = `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    await saveTrackFile(id, file);
    // Parse "Artist - Title" from filename as a sensible default
    const base = file.name.replace(/\.[^.]+$/, '');
    const dash = base.indexOf(' - ');
    const artist = dash > 0 ? base.slice(0, dash) : 'Unknown Artist';
    const title = dash > 0 ? base.slice(dash + 3) : base;
    imported.push({
      id, title, artist, album: 'Local Music',
      duration: 0, source: 'local', fileKey: id, addedAt: Date.now()
    });
  }
  return imported;
}

/* ---------- Playback: resolve a track to a playable URL ---------- */

export async function resolveTrackUrl(track: Track): Promise<string | undefined> {
  if (track.source === 'url') return track.url;
  if (track.fileKey) {
    const file = await getTrackFile(track.fileKey);
    if (file) return URL.createObjectURL(file);
  }
  return;
}

/* ---------- Search ---------- */

export function searchTracks(tracks: Track[], q: string): Track[] {
  const query = q.trim().toLowerCase();
  if (!query) return tracks;
  return tracks.filter(t =>
    t.title.toLowerCase().includes(query) ||
    t.artist.toLowerCase().includes(query) ||
    t.album.toLowerCase().includes(query)
  );
}
