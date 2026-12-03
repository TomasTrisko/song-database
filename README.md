# Song Database (Desktop Web Music Player)

Lokální desktopový hudební přehrávač a databáze písniček pro Windows bez nutnosti instalovat Node.js, Python ani externí knihovny. Běží přes vestavěný Windows PowerShell HTTP server a ukládá veškerá data (audio, čtvercové covery 1:1, synchronizované lyrics, playlisty i nastavení) lokálně do složky `data/`.

---

## Požadavky a spuštění

- **Windows** (vestavěný PowerShell 5.1+ a moderní prohlížeč – Chrome, Edge, Firefox).
- *(Volitelné)* `yt-dlp` a `ffmpeg` v `PATH` (nebo v `C:\ytdlp\`) pro stahování jednotlivých skladeb a celých playlistů z YouTube / YouTube Music.

### Spuštění
1. Stáhni nebo naklonuj projekt do libovolné složky.
2. Dvakrát klikni na `spustit.bat`.
3. Automaticky se vytvoří složka `data/` (pokud neexistuje), spustí se lokální server na `http://127.0.0.1:8080/` a otevře se webový přehrávač.

---

## Hlavní funkce

### Knihovna, playlisty a import
- **Plná správa skladeb** – podpora `MP3`, `WAV`, `OGG`, `FLAC`, `M4A`, `AAC`, `OPUS`, `WEBM`, obalů alb (`PNG`, `JPG`, `WEBP`, `GIF`) s automatickým ořezem do čtverce `1:1` a synchronizovaných textů (`.lrc` / prostý text).
- **Import z odkazu (YouTube / YouTube Music)** – stáhne audio, čtvercový cover `1:1`, metadata i synchronizované lyrics; volitelně převede audio na `MP3` a cover na `JPG` (volby se pamatují).
- **Stahování celých playlistů** – přes tlačítko importu playlistu v levém panelu lze vložit URL playlistu z YouTube / YouTube Music a stáhnout všechny skladby na pozadí včetně přeskakování duplikátů a průběžného stavu stahování.
- **Playlisty a Drag & Drop** – vytváření, přejmenování a mazání playlistů, přetahování skladeb přímo na playlist v levé liště a změna pořadí skladeb přetažením.
- **Vyhledávání, filtry a řazení** – debounced hledání v názvech, interpretech, albech i lyrics, filtry (*Vše / S lyrics / S audiem*), vlastní custom in-app menu bez nativních `<select>` prvků, výchozí mřížka (Grid) i kompaktní seznam (List), skládání levého a pravého panelu.
- **Detekce duplikátů** – při přidávání upozorní na stejnou nebo podobnou skladbu v knihovně.

### Přehrávání, Shuffle a zvukové efekty
- **100 % Shuffle Bag + 80 % ochrana přes přelom cyklu** – každá skladba z aktuální fronty/playlistu zazní přesně jednou, než se cyklus znovu zamíchá; na přechodu mezi cykly je navíc blokováno posledních 80 % nedávno hraných skladeb. Využívá `crypto.getRandomValues`, pamatuje si **obousměrnou historii Zpět / Další** a ukládá stav do `localStorage`, takže po obnovení stránky navazuje na neodehrané skladby.
- **Fronta „Přehrát jako další“ (Up Next)** – okamžité zařazení skladeb hned za aktuálně hrající track.
- **Vinyl Pitch (`-12` až `+12 st`)** – změna ladění a rychlosti po půltónech se zachováním synchronizace lyrics; dvojklik na posuvník nebo klávesa `0` resetuje efekty.
- **Reverb (`0–100 %`)** – real-time prostorový efekt přes Web Audio API, který zůstává plně funkční i v Lightweight režimu.
- **A–B smyčka & Repeat** – vlastní smyčka úseku skladby + režimy opakování (*Vypnuto / Seznam / 1 písnička*).
- **Plynulý gradientní scrubber a rychlý skok** – posuvník průběhu napojený na dynamické barvy obalu; kliknutí na název hrající skladby ve spodní liště okamžitě odscrolluje a otevře její detail.
- **Windows Media Controls** – ovládání z klávesnice, sluchátek i systémového panelu (`Media Session API`).

### Synchronizované lyrics a překlad
- **4 zdroje automatického dohledávání lyrics** – **LRCLIB**, **NetEase LRC**, **Lyrist** a **lyrics.ovh**.
- **3 režimy synchronizace** – automatické načtení `.lrc` časů, vestavěný nástroj **Synchronizovat** (značení řádků mezerníkem) a auto-odhad pro prostý text.
- **Překlad lyrics v reálném čase** – přeloží text do zvoleného jazyka (včetně vlastního ISO kódu) bez ukládání překladu na disk; přepínání **Obojí / Překlad / Originál** a kopírování textu jedním kliknutím.
- **Fullscreen Karaoke režim** – celoobrazovkové zobrazení textů s dynamickým pozadím a podporou **Screen Wake Lock** (obrazovka při otevřených lyrics nezhasíná).

### Vizuál, Nastavení, Lightweight a výkon
- **Color-Dynamic-Dark** – extrahuje 2 dominantní harmonické barvy z obalu alba (kešované v paměti) a přebarví celé rozhraní, gradienty, scrubber, vizualizér i favicon karty.
- **Nastavení s živými statistikami & Patch Notes** – přehled počtu skladeb/playlistů/audia/lyrics, vestavěný přehled klávesových zkratek, obnovení výchozího nastavení, sekce Patch Notes a atomické ukládání do `data/settings.json` i `localStorage`.
- **Lightweight režim (`Alt+L`)** – výrazně šetří CPU/GPU (vypne vizualizér, animace, blur a dynamické barvy), ale **ponechává aktivní Reverb i Pitch**. Nabízí volby *Automatický Lightweight na pozadí* a *Ponechat covery v Lightweight režimu*.
- **Optimalizace frontendu i serveru**:
  - O(1) index skladeb (`songMap`), in-place aktualizace karet bez přerenderování celého seznamu, kešované gradienty a 30 FPS limit vizualizéru, uspání `requestAnimationFrame` při vypnutém vizualizéru a `content-visibility: auto` pro rychlé scrollování.
  - Lokální `server.ps1` používá `TCP_NODELAY`, `Cache-Control: immutable` pro cover obrázky a omezení audio `Range` chunků na 512 KB, takže nahrávání skladeb nikdy neblokuje přehrávání hudby.

---

## Klávesové zkratky

| Zkratka | Akce |
|---|---|
| `Mezerník` | Přehrát / Pozastavit *(v režimu Sync označí další řádek)* |
| `N` / `P` | Další / Předchozí skladba |
| `←` / `→` | Posun zpět / vpřed (5 / 10 / 15 / 30 s) |
| `↑` / `↓` | Zvýšit / snížit hlasitost po 5 % |
| `M` | Ztlumit / obnovit zvuk |
| `S` | Zapnout / vypnout Shuffle |
| `R` | Přepnout Repeat (*Vypnuto / Seznam / 1 skladba*) |
| `L` | Otevřít / zavřít Fullscreen Lyrics |
| `0` | Resetovat Pitch a Reverb na výchozí hodnoty |
| `Alt + L` | Rychle přepnout Lightweight režim |
| `Ctrl + K` | Fokus na vyhledávání |
| `Esc` | Zavřít Fullscreen Lyrics, menu nebo modální okna |

---

## Struktura projektu

```text
song-database/
├── index.html          # Struktura desktopového UI (čisté SVG ikony, bez emoji)
├── style.css           # Color-Dynamic-Dark styly, gradienty, animace, Lightweight režim
├── script.js           # Přehrávač, 100% Shuffle Bag, lyrics, překlad, FX, nastavení
├── server.ps1          # Lokální PowerShell HTTP server (API, Range streaming, yt-dlp import)
├── spustit.bat         # Spouštěč serveru a prohlížeče jedním kliknutím
├── .gitignore          # Vylučuje osobní složku data/ z Gitu
├── README.md           # Dokumentace projektu
└── data/               # Vytvoří se automaticky při prvním spuštění
    ├── songs.json      # Databáze metadat skladeb
    ├── playlists.json  # Uložené playlisty
    ├── settings.json   # Perzistentní nastavení aplikace
    └── song_<id>/      # Audio, čtvercový cover.jpg a lyrics.txt pro každou skladbu
```
