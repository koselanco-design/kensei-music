/* KENSEI MUSIC — Theme engine + persistence */

export interface KenseiTheme {
  name: string;
  bg: string;
  accent: string;
  text: string;
  textSecondary: string;
  glassBorderOpacity: number;   // 0–1
  glassFillOpacity: number;     // 0–1
  blurIntensity: number;        // px
  reflectionOpacity: number;    // 0–1
  shadowIntensity: number;      // 0–1
  cornerRadius: number;         // px
  dynamicBackground: boolean;   // artwork-driven ambient
}

export interface Settings {
  theme: KenseiTheme;
  performance: 'LOW' | 'BALANCED' | 'ULTRA';
  volume: number;
  shuffle: boolean;
  repeat: 'off' | 'all' | 'one';
  savedThemes: KenseiTheme[];
}

export const DEFAULT_THEME: KenseiTheme = {
  name: 'Pure Black Glass',
  bg: '#000000',
  accent: '#8B5CF6',
  text: '#FFFFFF',
  textSecondary: '#A1A1AA',
  glassBorderOpacity: 0.12,
  glassFillOpacity: 0.045,
  blurIntensity: 24,
  reflectionOpacity: 0.08,
  shadowIntensity: 0.55,
  cornerRadius: 20,
  dynamicBackground: true
};

export const PRESETS: KenseiTheme[] = [
  DEFAULT_THEME,
  { ...DEFAULT_THEME, name: 'AMOLED Purple', bg: '#000000', accent: '#A78BFA', glassFillOpacity: 0.06 },
  { ...DEFAULT_THEME, name: 'Midnight Blue', bg: '#050a14', accent: '#3B82F6', glassTint: '' } as KenseiTheme,
  { ...DEFAULT_THEME, name: 'Crystal White', bg: '#E8E8EC', accent: '#7C3AED', text: '#111111', textSecondary: '#4B4B55', glassBorderOpacity: 0.3, shadowIntensity: 0.12 },
  { ...DEFAULT_THEME, name: 'Cyber Red', bg: '#000000', accent: '#EF4444' },
  { ...DEFAULT_THEME, name: 'Neon Cyan', bg: '#000406', accent: '#06B6D4' },
  { ...DEFAULT_THEME, name: 'Emerald Glass', bg: '#010a06', accent: '#10B981' }
];

const SETTINGS_KEY = 'kensei.settings.v2';

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const v = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}

function rgba(hex: string, a: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const s = JSON.parse(raw) as Settings;
      // migrate missing fields
      return { ...defaultSettings(), ...s, theme: { ...DEFAULT_THEME, ...s.theme } };
    }
  } catch { /* corrupted storage — reset */ }
  return defaultSettings();
}

function defaultSettings(): Settings {
  return {
    theme: DEFAULT_THEME,
    performance: 'BALANCED',
    volume: 0.8,
    shuffle: false,
    repeat: 'off',
    savedThemes: []
  };
}

export function saveSettings(s: Settings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* quota */ }
}

/** Apply a theme to CSS custom properties (live preview works instantly). */
export function applyTheme(theme: KenseiTheme, performance: Settings['performance'], ambientColor?: [number, number, number]) {
  const root = document.documentElement.style;
  root.setProperty('--k-bg', theme.bg);
  root.setProperty('--k-glass-border', rgba('#ffffff', theme.glassBorderOpacity));
  root.setProperty('--k-glass-fill', rgba('#ffffff', theme.glassFillOpacity));
  root.setProperty('--k-glass-highlight', rgba('#ffffff', theme.reflectionOpacity));
  root.setProperty('--k-glass-blur', `${theme.blurIntensity}px`);
  root.setProperty('--k-glass-radius', `${theme.cornerRadius}px`);
  root.setProperty('--k-glass-shadow', `0 8px 32px rgba(0,0,0,${theme.shadowIntensity})`);
  root.setProperty('--k-text', theme.text);
  root.setProperty('--k-text-secondary', theme.textSecondary);
  root.setProperty('--k-accent', theme.accent);

  const body = document.body;
  body.classList.remove('perf-low', 'perf-balanced', 'perf-ultra');
  body.classList.add(`perf-${performance.toLowerCase()}`);

  if (theme.dynamicBackground && ambientColor) {
    const [r, g, b] = ambientColor;
    const ambient = document.querySelector('.ambient-bg') as HTMLElement | null;
    if (ambient) {
      ambient.style.background =
        `radial-gradient(ellipse at 20% 20%, rgba(${r},${g},${b},0.18), transparent 60%),` +
        `radial-gradient(ellipse at 80% 80%, rgba(${r},${g},${b},0.12), transparent 60%),` +
        theme.bg;
    }
  } else {
    const ambient = document.querySelector('.ambient-bg') as HTMLElement | null;
    if (ambient) ambient.style.background = theme.bg;
  }
}

/** Extract dominant color from artwork via canvas (throws if tainted). */
export function extractDominantColor(img: HTMLImageElement): [number, number, number] | undefined {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 16;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, 16, 16);
    const { data } = ctx.getImageData(0, 0, 16, 16);
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) {
      r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
    }
    if (!n) return;
    return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
  } catch {
    return; // CORS-tainted canvas — graceful skip
  }
}

export function exportTheme(t: KenseiTheme): string {
  return JSON.stringify({ kenseiTheme: t, version: '2.0.0' }, null, 2);
}

export function importTheme(json: string): KenseiTheme | undefined {
  try {
    const parsed = JSON.parse(json);
    if (parsed.kenseiTheme) return { ...DEFAULT_THEME, ...parsed.kenseiTheme };
  } catch { /* invalid */ }
  return;
}
