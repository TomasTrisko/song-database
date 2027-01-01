const DEFAULT_SETTINGS = {
  lightweightMode: false, autoBackgroundLw: true, lwKeepCovers: false, lwStaticColors: false, lwVisualizer: "off", lwTextOnlyFs: false,
  lwKeepAnimations: false, lwKeepFsBlur: false, lwCompactList: false, lwLyricInterval: 250, lwAutoOnLag: "throttle",
  amoledBlack: false, uiDensity: "comfortable", showPlayTimeBadges: true, showBpmBadges: false,
  themeMode: "color-dynamic-dark", dynamicColor: true, visualizerMode: "background",
  visualizerStyle: "waves", visualizerFps: 30,
  customGradientMode: "auto", customGradient: null, songGradients: {},
  clipboardUrlPrompt: false, loudnessNormalize: false, eqPreset: "flat", smoothFadePause: false, autoPlayNext: true, volumeStep: 5,
  autoScrollLyrics: true, showLyricTimestamps: true, keepScreenAwake: true, fsAutoHideControls: false,
  mediaSession: true, defaultVolume: 40,
  rememberVolume: false, rememberAudioFx: true, rememberPlaybackModes: true, rememberPlaybackState: true,
  defaultTranslationMode: "both", lastVolume: 40, lastPitch: 0, lastReverb: 0,
  playerStyle: "classic", fsStyle: "lyrics", fsDefaultStyle: "lyrics", fsUpNextEnabled: true, fsUpNextLeadSec: 18,
  lastShuffle: false, lastRepeat: "off", leftCollapsed: false, rightCollapsed: false,
  doubleClickToPlay: true, lyricsFontSize: "md", skipSeconds: 5,
  checkDuplicates: true, confirmDelete: true, sortBy: "newest", viewMode: "grid",
  lastSongId: null, lastSongTime: 0, importConvertMp3: false, importConvertJpg: false,
  lyricCardPrefs: {
    style: "dynamic",
    ratio: "square",
    layout: "classic",
    font: "sans",
    align: "left",
    fontScale: "auto",
    bgTone: "balanced",
    grain: false,
    showCover: true,
    coverShape: "rounded",
    showQuotes: false,
    showWatermark: true,
    watermarkText: "PULSE",
    showMeta: false,
    langMode: "auto",
    translateTitle: true,
    focusLineMode: false,
  },
};

const SELECT_OPTIONS = {
  sortBy: [
    { value: "newest", label: "Nejnovější", sub: "Podle data přidání" },
    { value: "bpm-asc", label: "BPM: nejpomalejší → nejrychlejší", sub: "Od nejnižšího BPM po nejvyšší" },
    { value: "bpm-desc", label: "BPM: nejrychlejší → nejpomalejší", sub: "Od nejvyššího BPM po nejnižší" },
    { value: "title", label: "Název A–Z", sub: "Abecedně podle názvu" },
    { value: "artist", label: "Interpret A–Z", sub: "Abecedně podle interpreta" },
    { value: "lyrics", label: "S lyrics první", sub: "Skladby s textem nahoře" },
  ],
  translateLang: [
    { value: "cs", label: "Čeština" }, { value: "sk", label: "Slovenština" }, { value: "en", label: "Angličtina" },
    { value: "de", label: "Němčina" }, { value: "es", label: "Španělština" }, { value: "fr", label: "Francouzština" },
    { value: "it", label: "Italština" }, { value: "pl", label: "Polština" }, { value: "ja", label: "Japonština" },
    { value: "ko", label: "Korejština" }, { value: "custom", label: "Jiný jazyk...", sub: "Vlastní ISO kód" },
  ],
  themeMode: [
    { value: "color-dynamic-dark", label: "Color-Dynamic-Dark", sub: "Barvy podle obalu alba" },
    { value: "dark", label: "Dark", sub: "Čistý tmavý vzhled" },
  ],
  visualizerMode: [
    { value: "background", label: "Pozadí webu" }, { value: "player", label: "Spodní lišta" },
    { value: "both", label: "Obojí" }, { value: "off", label: "Vypnuto" },
  ],
  visualizerStyle: [
    { value: "horizon", label: "Rovné vlny (Horizont)", sub: "Čisté vodorovné symetrické vlny bez náklonu" },
    { value: "waves", label: "Plynulé vlny", sub: "Vícevrstvé plynulé vlny reagující na hudbu" },
    { value: "mirror", label: "Zrcadlový EQ", sub: "Symetrické zaoblené sloupce od rovné středové osy" },
    { value: "rings", label: "Pulzující kruhy", sub: "Soustředné světelné prstence šířící se ze středu" },
    { value: "particles", label: "Plovoucí částice", sub: "Jemné zářící bokeh body pulzující do rytmu" },
    { value: "bars", label: "Sloupce (EQ)", sub: "Klasický frekvenční ekvalizér" },
    { value: "both", label: "Vlny + Sloupce", sub: "Kombinace plynulých vln a EQ sloupců" },
    { value: "glow", label: "Jemná záře", sub: "Pulzující barevná aura" },
  ],
  visualizerFps: [
    { value: "15", label: "15 FPS", sub: "Úsporný režim" },
    { value: "30", label: "30 FPS", sub: "Vyvážený režim" },
    { value: "60", label: "60 FPS", sub: "Velmi plynulé animace" },
    { value: "120", label: "120 FPS", sub: "Nativní max obnovovací frekvence" },
  ],
  lyricsFontSize: [{ value: "sm", label: "Malé" }, { value: "md", label: "Střední" }, { value: "lg", label: "Velké" }],
  skipSeconds: [{ value: "5", label: "5 s" }, { value: "10", label: "10 s" }, { value: "15", label: "15 s" }, { value: "30", label: "30 s" }],
  fsDefaultStyle: [
    { value: "lyrics", label: "Lyrics", sub: "Klasický centrovaný text" },
    { value: "vinyl", label: "Vinyl", sub: "Lyrics vlevo + točící se deska vpravo" },
    { value: "poster", label: "Plakát", sub: "Lyrics vlevo + velký obal alba vpravo" },
    { value: "zen", label: "Zen", sub: "Minimalistický fokus na aktuální řádek" },
  ],
  fsUpNextLeadSec: [
    { value: "10", label: "10 s", sub: "Krátce před koncem" },
    { value: "18", label: "18 s", sub: "Vyvážený předstih (výchozí)" },
    { value: "30", label: "30 s", sub: "Delší předstih před koncem" },
  ],
  lwVisualizer: [
    { value: "off", label: "Úplně vypnout", sub: "Nulová GPU zátěž (výchozí)" },
    { value: "simple15", label: "Jednoduchý (15 FPS)", sub: "Úsporný plochý EQ bez efektů" },
  ],
  lwLyricInterval: [
    { value: "100", label: "Plynulá (100 ms)", sub: "Rychlejší zvýraznění řádků" },
    { value: "250", label: "Vyvážená (250 ms)", sub: "Ideální poměr plynulosti a CPU" },
    { value: "450", label: "Ultra úsporná (450 ms)", sub: "Minimum probuzení procesoru" },
  ],
  lwAutoOnLag: [
    { value: "off", label: "Vypnuto", sub: "Nikdy automaticky neomezovat" },
    { value: "throttle", label: "Zpomalit vlny", sub: "Při sekání sníží FPS animací (výchozí)" },
    { value: "auto-lw", label: "Automaticky zapnout LW", sub: "Při trvalém sekání rovnou přepne do Lightweight" },
  ],
  uiDensity: [
    { value: "comfortable", label: "Komfortní", sub: "Vzdušný výchozí vzhled" },
    { value: "compact", label: "Kompaktní", sub: "Menší rozestupy, více skladeb na obrazovce" },
  ],
  eqPreset: [
    { value: "flat", label: "Plochý (Výchozí)", sub: "Originální zvuk bez úprav (0 % CPU)" },
    { value: "bass", label: "Bass Boost", sub: "Výraznější basy (+5,5 dB)" },
    { value: "club", label: "Hluboké basy (Club)", sub: "Silný sub-bass a čisté výšky" },
    { value: "vocal", label: "Vokály & Lyrics", sub: "Vytáhne hlas do popředí" },
    { value: "bright", label: "Čisté výšky (Crisp)", sub: "Větší detail a jiskra ve výškách" },
    { value: "night", label: "Noční poslech", sub: "Měkký zvuk šetrný k uším v noci" },
  ],
  volumeStep: [
    { value: "2", label: "2 %", sub: "Jemné ladění hlasitosti" },
    { value: "5", label: "5 %", sub: "Vyvážený krok (výchozí)" },
    { value: "10", label: "10 %", sub: "Rychlé skoky hlasitosti" },
  ],
  defaultTranslationMode: [
    { value: "both", label: "Obojí", sub: "Originál i překlad pod sebou" },
    { value: "only", label: "Překlad", sub: "Pouze přeložený text" },
    { value: "original", label: "Originál", sub: "Pouze původní text" },
  ],
  smartSortBy: [
    { value: "newest", label: "Nejnovější", sub: "Podle data přidání" },
    { value: "bpm-asc", label: "BPM: nejpomalejší → nejrychlejší", sub: "Od nejnižšího BPM po nejvyšší" },
    { value: "bpm-desc", label: "BPM: nejrychlejší → nejpomalejší", sub: "Od nejvyššího BPM po nejnižší" },
    { value: "top", label: "Nejhranější první", sub: "Podle odposlouchaných minut" },
    { value: "recent", label: "Nedávno hrané", sub: "Naposledy přehrané nahoře" },
    { value: "title", label: "Název A–Z", sub: "Abecedně podle názvu" },
  ],
};

const PATCH_NOTES = [
  {
    version: "Pulse v3.0",
    date: "Aktuální verze",
    items: [
      "<strong>Vyhledávání na YouTube přímo v Pulse:</strong> V okně Přidat písničku najdeš skladbu přímo podle názvu bez kopírování odkazů — s náhledy a stažením na jeden klik.",
      "<strong>BPM a chytré playlisty:</strong> Přidávej skladbám BPM (včetně hromadného Auto-tagu v Nastavení) a vytvářej dynamické chytré playlisty podle BPM, interpreta, počtu přehrání nebo lyrics.",
      "<strong>Synchronizace PC ↔ Mobil (Wi-Fi i mobilní data):</strong> Chráněné sloučení skladeb, playlistů a statistik přes lokální Wi-Fi nebo jednoklikový šifrovaný tunel pro mobilní data.",
      "<strong>Rozšířené statistiky &amp; Pulse Wrapped:</strong> Graf denní a hodinové aktivity (7 / 30 dní), denní série (streak), žebříček Top interpretů a karta Pulse Wrapped.",
      "<strong>Stahování playlistů na pozadí + plovoucí progres v rohu:</strong> Okno stahování lze kdykoliv zavřít a normálně používat aplikaci — průběh vidíš v rohu obrazovky a stahování běží dál i při zavření karty.",
    ],
  },
  {
    version: "Pulse v2.3",
    date: "Předchozí verze",
    items: [
      "<strong>Rebrand na Pulse:</strong> Nové jméno, pulzní vektorová ikona (včetně dynamického faviconu sladěného s barvami skladby) a spouštěcí animace.",
      "<strong>Podpora stahování ze Spotify:</strong> Vlož odkaz na skladbu, celé album nebo veřejný playlist ze Spotify (`open.spotify.com` i `spotify.link`) — Pulse stáhne audio, oficiální čtvercový cover art a synchronizované lyrics.",
      "<strong>Nastavitelné vlny a framerate (15–120 FPS):</strong> V Nastavení lze zvolit styl animace pozadí i Fullscreen Lyrics (Plynulé vlny, Sloupce, Vlny + Sloupce, Jemná záře) a přesný framerate od 15 až po nativních 120 FPS.",
      "<strong>Vlastní gradient ze 2 barev cover artu:</strong> V Nastavení aplikace vytáhne 8 barev přímo z obalu skladby — vyber 2 barvy pro celou aplikaci nebo jen pro konkrétní skladbu (uloží se natrvalo, kdykoliv lze změnit nebo vrátit na Automaticky).",
      "<strong>Statistiky, Nejhranější / Nedávno hrané, AMOLED Pure Black &amp; kopírování řádku lyrics:</strong> Měření odposlouchaných minut u každé skladby, nové filtry v knihovně, čistě černý režim `#000000`, pravý klik na libovolný řádek lyrics pro zkopírování citace a volitelné vkládání URL ze schránky.",
    ],
  },
  {
    version: "Desktop v2.2",
    date: "Předchozí verze",
    items: [
      "<strong>Výkonová optimalizace frontendu i serveru:</strong> O(1) index skladeb, okamžitá aktualizace karet bez překreslování všech položek, mezipaměť Dynamic Colors, kešované gradienty a 30 FPS limit vizualizéru, <code>content-visibility: auto</code>, HTTP cache pro covery a <code>TCP_NODELAY</code> na lokálním serveru.",
      "<strong>Vylepšený Shuffle (80 % bez opakování + historie):</strong> Posledních 80 % skladeb v řadě se neopakuje a tlačítka Zpět/Další si pamatují přesnou historii přehraných skladeb v obou směrech.",
      "<strong>Opravy bugů:</strong> Opraveno zavírání custom selectu při posunu běžících lyrics a zasekávání uploadu na „Ukládám...“ během přehrávání hudby.",
    ],
  },
  {
    version: "Desktop v2.1",
    date: "Předchozí verze",
    items: [
      "<strong>Vylepšené Nastavení &amp; Lightweight režim:</strong> Přidány živé statistiky knihovny, přehled klávesových zkratek, obnovení výchozího nastavení a volby pro automatický Lightweight na pozadí i ponechání coverů v Lightweight režimu (Reverb vždy zůstává funkční).",
      "<strong>Nové QoL zkratky a ovládání:</strong> Klávesy <code>N</code>/<code>P</code> (další/předchozí), <code>S</code> (shuffle), <code>R</code> (repeat), <code>Alt+L</code> (Lightweight), <code>0</code> nebo dvojklik na posuvník pro reset Pitch/Reverb, kopírování lyrics jedním kliknutím a kliknutí na hrající skladbu v liště pro rychlý skok.",
      "<strong>Optimalizace a čistší kód:</strong> Zjednodušený a rychlejší kód HTML/CSS/JS s menším objemem bez ztráty jediné funkce.",
    ],
  },
  {
    version: "Desktop v2.0",
    date: "Předchozí verze",
    items: [
      "<strong>Stahování celých playlistů (YouTube / YT Music):</strong> Hromadný import na pozadí se čtvercovými covery 1:1, MP3 převodem a automatickými lyrics.",
      "<strong>Vlastní custom menu &amp; gradientní scrubber:</strong> Náhrada nativních rozbalovacích seznamů, plynulé animace, Launch splash, Screen Wake Lock u fullscreen lyrics a vektorové SVG ikony bez emoji.",
    ],
  },
];

const GRADIENTS = [
  "linear-gradient(135deg,#4c1d95,#1e1b4b)", "linear-gradient(135deg,#1e3a8a,#172554)",
  "linear-gradient(135deg,#701a75,#3b0764)", "linear-gradient(135deg,#0f766e,#134e4a)",
  "linear-gradient(135deg,#9f1239,#4c0519)", "linear-gradient(135deg,#3730a3,#0f172a)",
  "linear-gradient(135deg,#1d4ed8,#312e81)", "linear-gradient(135deg,#6d28d9,#0f172a)",
];

const ICON = {
  music: (s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`,
  play: (s = 15) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>`,
  pause: (s = 15) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>`,
  next: (s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19" stroke="currentColor" stroke-width="2.4"/></svg>`,
  plus: (s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
  close: (s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
  search: (s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`,
  edit: (s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>`,
  trash: (s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>`,
  check: (s = 15) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
  list: (s = 15) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>`,
  image: (s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`,
  sparkle: (s = 15) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
  heart: (s = 15) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`,
  heartFilled: (s = 15) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`,
  more: (s = 15) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>`,
};

const $ = (id) => document.getElementById(id);
const on = (id, ev, fn) => { const el = $(id); if (el) el.addEventListener(ev, fn); };
const onEnter = (id, fn) => on(id, "keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); fn(); } });
const audioEl = $("audioEl");
audioEl.volume = 0.4;

const loadRawLocalSettings = () => {
  try { const r = JSON.parse(localStorage.getItem("songdb_settings") || "null"); if (r && typeof r === "object") return r; } catch {}
  return {};
};

const state = {
  songs: [], playlists: [], activePlaylistId: null, artistView: false, playQueuePlaylistId: null, playQueueFilter: "all",
  editingPlaylistId: null, addToPlaylistSongId: null, search: "", searchFilter: "all",
  advFilters: { hasLyrics: false, noLyrics: false, instrumental: false, customTranslation: false, noCover: false, bpmMin: null, bpmMax: null },
  focusMode: false,
  selectedId: null, playingId: null, editingId: null, deletingId: null,
  pendingAudioFile: null, pendingCoverFile: null, removeCoverFlag: false, pendingInstrumentalFile: null, removeInstrumentalFlag: false, stagingToken: null,
  instrumentalMode: false,
  serverAvailable: false, parsedLyrics: null, renderedLyricsKey: "", activeLyricIdx: -1,
  syncMode: false, syncLines: [], syncCursor: -1, pitchSemitones: 0, reverbPercent: 0,
  shuffle: false, repeatMode: "off", loopA: null, loopB: null,
  settings: (() => {
    const raw = loadRawLocalSettings();
    const lc = raw.lyricCardPrefs && typeof raw.lyricCardPrefs === "object" ? raw.lyricCardPrefs : {};
    return { ...DEFAULT_SETTINGS, ...raw, lyricCardPrefs: { ...DEFAULT_SETTINGS.lyricCardPrefs, ...lc } };
  })(),
  selectedTranslateLang: "cs", translationCache: {}, titleTranslationCache: {}, activeTranslationLang: null,
  translationMode: "both", fsLyricsOpen: false, upNextQueue: [], shuffleHistory: [], shuffleCursor: -1, shuffleBags: {}, shufflePreview: [], queueDrawerOpen: false, draggingQueueIdx: null,
  stats: {},
  editingSmartPlaylistId: null,
  smartModalSortBy: "newest",
  statsActiveTab: "overview",
  statsChartDays: 7,
  draggingSongId: null, contextSongId: null,
};

let songMap = new Map(), songSearchMap = new Map();
const rebuildSongMap = () => {
  songMap = new Map();
  songSearchMap = new Map();
  for (let i = 0; i < state.songs.length; i++) {
    const s = state.songs[i];
    songMap.set(s.id, s);
    songSearchMap.set(s.id, `${s.title || ""}\n${s.artist || ""}\n${s.album || ""}\n${s.lyrics || ""}`.toLowerCase());
  }
};

// ===================== HELPERS =====================
const escapeHtml = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const optionLabel = (group, val) => (SELECT_OPTIONS[group] || []).find((o) => String(o.value) === String(val))?.label || String(val);
const getSong = (id) => songMap.get(id) || state.songs.find((s) => s.id === id) || null;
const showCovers = () => !state.settings.lightweightMode || Boolean(state.settings.lwKeepCovers);

function gradientFor(id) {
  let h = 0;
  for (let i = 0; i < String(id || "x").length; i++) h = (h * 31 + String(id).charCodeAt(i)) | 0;
  return GRADIENTS[Math.abs(h) % GRADIENTS.length];
}

function formatTime(sec) {
  if (!isFinite(sec) || sec < 0) return "0:00";
  return `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
}

function formatLrcTime(sec) {
  const s = Math.max(0, isFinite(sec) ? sec : 0);
  return `[${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}.${String(Math.floor((s % 1) * 100)).padStart(2, "0")}]`;
}

function formatListenMinutes(totalSec) {
  const sec = Math.max(0, Number(totalSec) || 0);
  if (sec < 60) return sec > 0 ? "<1 min" : "0 min";
  const mins = Math.round(sec / 60);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60), m = mins % 60;
  return m > 0 ? `${h} h ${m} m` : `${h} h`;
}

function formatRelativeTime(ts) {
  const diff = Math.max(0, Date.now() - (Number(ts) || 0));
  const m = Math.floor(diff / 60000);
  if (m < 1) return "právě teď";
  if (m < 60) return `před ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `před ${h} h`;
  return `před ${Math.floor(h / 24)} d`;
}

