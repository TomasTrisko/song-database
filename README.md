# Pulse Desktop (Web Music Player)

Lokální desktopový hudební přehrávač **Pulse** pro Windows bez nutnosti instalovat Node.js, Python ani externí knihovny. Běží přes vestavěný Windows PowerShell HTTP server a ukládá veškerá data (audio, čtvercové covery `1:1`, synchronizované lyrics, BPM, statistiky poslechu, playlisty i nastavení) lokálně do složky `data/`.

## Vlastní lyrics a synchronizace s Androidem v1.0.59

[Stáhnout APK](https://github.com/TomasTrisko/song-app-mobile/releases/download/v1.0.59/SongApp-Mobile.apk) · [Pulse pro Windows](https://github.com/TomasTrisko/song-database)

1. Na PC v detailu skladby stiskni **+ vedle Lyrics**. Na telefonu otevři přehrávač → **Lyrics → ＋ Lyrics**.
2. Zadej jazyk nebo název, vlož text nebo vyber soubor TXT či LRC v UTF-8. Ulož verzi. Výběrem **Originál** se vrátíš k původnímu textu.
3. Časy z LRC mají přednost. U prostého textu se časování přebírá z originálu podle neprázdných řádků. Při různém počtu řádků je přibližné. Bez časů v originálu Pulse použije délku skladby.
4. Aktualizuj obě zařízení. Na PC zachovej složku `data/`, restartuj `spustit.bat` a obnov stránku přes Ctrl+F5. V **Sync PC ↔ Mobil** zapni synchronizaci na PC, na telefonu zadej adresu a PIN z PC a spusť obousměrné sloučení. Po dokončení obnov otevřenou knihovnu. Před prvním sloučením si vytvoř zálohu.
5. Každá verze se přenáší samostatně včetně úprav a smazání. U stejné verze vyhraje novější změna podle času zařízení, proto používej automatické nastavení hodin. Dvě nezávisle založené verze se stejným názvem zůstanou oddělené. Výběr zobrazené verze zůstává místní.


---

## Požadavky a spuštění

- **Windows** (vestavěný PowerShell 5.1+ a moderní prohlížeč – Chrome, Edge, Firefox).
- *(Volitelné)* `yt-dlp` a `ffmpeg` v `PATH` (nebo v `C:\ytdlp\`) pro vyhledávání a stahování z **YouTube, YouTube Music a Spotify**, pro export skladeb s vloženým coverem/lyrics a pro audio analýzu BPM.

### Spuštění
1. Stáhni nebo naklonuj projekt do libovolné složky.
2. Dvakrát klikni na `spustit.bat`.
3. Automaticky se vytvoří složka `data/` (pokud neexistuje), spustí se lokální server na `http://127.0.0.1:8080/` a otevře se webový přehrávač.

---

## Hlavní funkce

### Knihovna, vyhledávání, BPM a playlisty
- **Plná správa skladeb** – podpora `MP3`, `WAV`, `OGG`, `FLAC`, `M4A`, `AAC`, `OPUS`, `WEBM`, obalů alb (`PNG`, `JPG`, `WEBP`, `GIF`) s automatickým ořezem do čtverce `1:1` a synchronizovaných textů (`.lrc` / prostý text).
- **Vyhledávání na YouTube přímo v Pulzu** – v okně *Přidat písničku* můžeš rovnou hledat na YouTube a kliknutím stáhnout skladbu i s čtvercovým coverem a lyrics.
- **Import z odkazu a celých playlistů (YouTube / YT Music / Spotify)** – stahování jednotlivých skladeb i celých playlistů/alb **na pozadí** s plovoucím ukazatelem průběhu v rohu aplikace (můžeš volně procházet aplikaci a po dokončení notifikace sama zmizí).
- **Export skladby jako hudebního souboru** – v detailu skladby nebo v pravém menu lze stáhnout finální audio soubor s **vloženým cover artem, synchronizovanými lyrics, BPM a metadaty** (přes `ffmpeg`).
- **Auto-BPM & Chytré BPM playlisty** – hromadné zjišťování tempa (BPM) online přes Deezer + lokální audio DSP analýza; řazení od nejpomalejších po nejrychlejší (`BPM ↑ / ↓`) a rychlé chytré playlisty podle rozsahu BPM (např. pomalý ranní playlist, běh, trénink).
- **2-sloupcové zobrazení seznamu & Drag & Drop** – v režimu *Seznam* se skladby řadí do dvou přehledných sloupců se svislou dělicí čárou uprostřed (při úzkém okně se automaticky složí do 1 sloupce); podpora přetahování skladeb do playlistů i změny pořadí.
- **Rozšířené statistiky poslechu & Pulse Wrapped** – přehled odposlouchaných minut, počtu přehrání, top interpretů, denní a hodinové aktivity i přehled **Pulse Wrapped** (`data/stats.json`), plus rychlé filtry *Vše / Nejhranější / Nedávno hrané / S lyrics / S audiem*.

### Přehrávání, Fronta a Vinyl režim
- **Fronta přehrávání (`Q`)** – přehledný vysouvací panel s aktuálně hrající skladbou, ruční frontou *„Přehrát jako další“* (přetahování pořadí drag & drop, posun šipkami, odebrání) i deterministickým náhledem dalších skladeb (včetně přemíchání Shuffle náhledu).
- **100 % Shuffle Bag + 80 % ochrana přes přelom cyklu** – každá skladba zazní přesně jednou před novým zamícháním, s kryptografickým `crypto.getRandomValues`, obousměrnou historií Zpět / Další a trvalým uložením v `localStorage`.
- **Vinyl Pitch (`-12` až `+12 st`) & Reverb (`0–100 %`)** – real-time Web Audio efekty (fungují i v Lightweight režimu), při `0 %` se `ConvolverNode` automaticky odpojuje pro nulovou zátěž CPU.
- **Vinyl režim (`V`)** – alternativní vzhled přehrávače, kde se obal přepne na točící se gramofonovou desku (rychlost otáčení reaguje na Pitch).
- **A–B smyčka, Repeat & Windows Media Controls** – vlastní smyčka úseku skladby, režimy opakování (*Vypnuto / Seznam / 1 písnička*) a podpora systémových mediálních kláves (`Media Session API`).

### Lyrics, Fullscreen styly a Karta s citátem
- **4 zdroje automatického dohledávání lyrics** – **LRCLIB**, **NetEase LRC**, **Lyrist** a **lyrics.ovh** + vestavěný Sync editor a real-time překlad do zvoleného jazyka (**Obojí / Překlad / Originál**).
- **4 styly ve Fullscreen módu (`L`)** – přepínatelné přímo v horní liště Fullscreenu:
  1. **Lyrics** – velký synchronizovaný text s rozmazaným coverem a vlnami
  2. **Vinyl** – velký točící se gramofon s animovaným raménkem a živým řádkem lyrics
  3. **Plakát** – filmový velký obal alba se září, metadaty a živým řádkem textu
  4. **Zen** – minimalistický soustředěný režim bez rušivých prvků
- **Karta s citátem z lyrics (HD PNG)** – z detailu skladby nebo Fullscreenu vybereš 1–5 řádků lyrics, styl (*Color-Dynamic / Minimal / Vinyl Plakát / Neon Aura*) a formát (*1:1 Čtverec* nebo *9:16 Story*) a stáhneš hotový HD PNG obrázek.

### Zábava: Turnaj písniček & Hudební kvíz
- **Turnaj písniček (1v1 vyřazovací pavouk)** – vyber si celou knihovnu, konkrétní playlist, náhodnou část (8 / 16 / 32 / 64) nebo ručně zaškrtej vlastní skladby, porovnávej v 1v1 duelech s 14s ukázkami (i šipkami `←` / `→` a krokem *Zpět*) až po **TOP 1 šampiona** a ulož výsledný žebříček jako nový playlist.
- **Hudební kvíz („Poznej písničku“)** – hádání vlastních skladeb ve 4 režimech (*Mix všeho / Zvuková ukázka / Rozmazaný cover / Řádek z lyrics*), 5 / 10 / 20 kol nebo *Nekonečný mód (3 životy)*, rychlostní body, násobič za streak a ukládání osobních rekordů.

### Synchronizace PC ↔ Mobil
- **Sloučení knihovny přes Wi-Fi LAN nebo mobilní data** – bezpečný PIN, automatické otevření Windows Firewallu jedním klikem, vestavěný **Cloudflare Tunnel** (automatické stažení `cloudflared` pro synchronizaci přes mobilní data odkudkoliv) a sloučení skladeb, playlistů, BPM i statistik bez přepisování.

### Vizuál, Lightweight a optimalizace výkonu
- **Color-Dynamic-Dark & vlastní gradient z cover artu** – dynamické barvy z obalu, výběr 2 vlastních barev globálně nebo pro jednotlivé skladby, **AMOLED Pure Black (`#000000`)** a nastavitelné animace pozadí (`15–120 FPS`).
- **Lightweight režim (`Alt+L`)** – šetří CPU/GPU, ale zachovává **Reverb i Pitch**.
- **Optimalizace serveru i prohlížeče**:
  - RAM cache JSON souborů v `server.ps1` (okamžité odpovědi `/api/songs`, `/api/playlists`, `/api/sync/ping`), kompaktní JSON (`-Compress`), HTTP `ETag` + `304 Not Modified` a `TCP_NODELAY`.
  - Předpočítaný vyhledávací index (`songSearchMap`), lazy `ConvolverNode` + uspávání `AudioContext` při pauze, cachování rozměrů/gradientů vizualizéru, `content-visibility: auto` a `contain: layout style`.

---

## Klávesové zkratky

| Zkratka | Akce |
|---|---|
| `Mezerník` | Přehrát / Pozastavit *(v režimu Sync označí další řádek)* |
| `N` / `P` | Další / Předchozí skladba |
| `←` / `→` | Posun zpět / vpřed *(v Turnaji hlasuje pro levou / pravou skladbu)* |
| `↑` / `↓` | Zvýšit / snížit hlasitost po 5 % |
| `M` | Ztlumit / obnovit zvuk |
| `S` | Zapnout / vypnout Shuffle |
| `R` | Přepnout Repeat (*Vypnuto / Seznam / 1 skladba*) |
| `Q` | Otevřít / zavřít Frontu přehrávání |
| `L` | Otevřít / zavřít Fullscreen režim |
| `V` | Přepnout Klasický / Vinyl vzhled přehrávače |
| `0` | Resetovat Pitch a Reverb |
| `Alt + L` | Rychle přepnout Lightweight režim |
| `Ctrl + K` | Fokus na vyhledávání |
| `Esc` | Zavřít Fullscreen, frontu, menu nebo modální okna |

---

## Struktura projektu

```text
song-database/
├── index.html          # Struktura desktopového UI (čisté SVG ikony, vlastní selecty)
├── style.css           # Color-Dynamic-Dark, Vinyl režim, Fullscreen styly, Fun modaly
├── modules.txt    # Pořadí částí přehrávače pro /script.js
├── fun.js              # Turnaj písniček (1v1), Hudební kvíz, generátor PNG karet z lyrics
├── server.ps1          # Lokální PowerShell HTTP server (RAM cache, ETag, Range, yt-dlp, sync)
├── spustit.bat         # Spouštěč serveru a prohlížeče jedním kliknutím
├── .gitignore          # Vylučuje osobní složku data/ z Gitu
├── README.md           # Dokumentace projektu
└── data/               # Vytvoří se automaticky při prvním spuštění
    ├── songs.json      # Databáze metadat skladeb (kompaktní JSON)
    ├── playlists.json  # Uložené a chytré BPM playlisty
    ├── settings.json   # Perzistentní nastavení aplikace (vč. vlastních gradientů)
    ├── stats.json      # Statistiky poslechu (odposlouchané minuty, dny a hodiny)
    └── song_<id>/      # Audio, čtvercový cover.jpg a lyrics.txt pro každou skladbu
```

## Interpret, rádio a Pulse Connect

Klikni na interpreta u skladby. Připnutí skladby nebo playlistu najdeš na PC pod pravým tlačítkem a na mobilu dlouhým podržením. Připnuté položky mají ikonu a zůstávají na zařízení. Hromadně lze změnit interpreta a album přes Přehled.

Pulse Radio přidá do fronty až 15 skladeb podle blízkosti BPM, interpreta a alba.

Knihovna vykresluje viditelné řádky a dva rezervní řádky na každé straně. Při posouvání zachovává karty, které zůstávají na obrazovce. Pro vyhledávání v celé knihovně použij Ctrl+K.

Pro Pulse Connect aktualizuj obě zařízení, zapni Sync na PC, na mobilu ulož adresu a PIN pomocí náhledu synchronizace. V Přehledu na PC povol Pulse Connect a na telefonu otevři stejnou položku. Používej jen v důvěryhodné síti. Pro přenos pozice musí být stejná skladba v obou knihovnách. Audio se nepřenáší.

## Stažení výřezu na PC

V detailu skladby klikni na stažení. V export.js se otevře okno s pitchem přehrávače, posuvníky začátku a konce a poslechem. Čas zadej v sekundách nebo jako m:ss.xx. Pitch mění i tempo. Celá skladba obnoví rozsah a Reset nastaví nula půltónů. Výřez je bez textu. Upravený soubor vytváří server.ps1 přes FFmpeg jako MP3. Po aktualizaci restartuj server.
