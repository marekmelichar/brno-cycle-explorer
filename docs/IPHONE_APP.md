# Návrh: aplikace pro iPhone

Stav: krok 0 proběhl na Androidu i na iPhonu (2. 1. 2027). Hotová je jen zkušební aplikace
(`mobile/`). Verze a pravidla ověřené 30. 12. 2026.

## Proč

Web zastaví polohu, jakmile zhasne displej. Displej proto musí celou jízdu svítit a co se ujede se zhasnutým,
v záznamu chybí. Tohle web na iPhonu obejít neumí. Všechno ostatní umí dobře, proto aplikace nahradí
**jen obrazovku jízdy**.

| | Web (zůstává) | Aplikace |
|---|---|---|
| Plánování, mapa, vrstvy, GPX | ano | ne |
| Jízda: navigace, hlas, záznam | ano, s rozsvíceným displejem | ano, i se zhasnutým |
| Souhrn jízdy a deník | ano | jen jednoduchý, viz rozhodnutí 2 |

## Jak to bude fungovat

1. Na webu naplánuješ trasu a dáš *Otevřít v aplikaci*. Z počítače naskenuješ QR kód.
2. Aplikace z odkazu přečte body a vyžádá si trasu z našeho API (`/api/route`).
3. *Vyrazit*, zhasnout displej, telefon do kapsy. Hlas hlásí odbočky a záznam běží.
4. Po dojezdu souhrn. Jízda jde sdílet jako GPX.

Účty nejsou potřeba. Odkaz už dnes existuje (`packages/shared/src/share-link.ts`), trasa se z něj ale počítá
znovu a může vyjít trochu jinak. Když to bude vadit, přidá se uložení přesné trasy na server pod náhodným
kódem na 24 hodin.

## Technologie

| Co | Čím | Poznámka |
|---|---|---|
| Základ | Expo 58, React Native 0.88 | React a TypeScript jako na webu |
| Mapa | `@maplibre/maplibre-react-native` 11 | stejný formát stylů map; kamera umí sledovat směr jízdy |
| Poloha | `expo-location` + `expo-task-manager` | běží dál na pozadí |
| Hlas | `expo-speech`, na Androidu nejspíš vlastní modul | důvod je v části Co zatím ukázal krok 0 |
| Uložení | `expo-sqlite` | místo IndexedDB |

**Povolení polohy:** stačí „Při používání aplikace“. Jízda začíná v otevřené aplikaci a pak pokračuje na pozadí,
iPhone to ukazuje modrou značkou. O „Vždy“ se žádat nemusí. Když aplikaci zavřeš úplně (vyhodíš ji
z přepínače), záznam se zastaví.

## Co se sdílí s webem

```
apps/web        web (beze změny pro uživatele)
mobile          nové: obrazovky aplikace (iPhone i Android), zatím mimo npm workspaces
packages/ride   logika jízdy přesunutá z webu (krok 1)
packages/geo    beze změny (výpočty nad trasou, odbočky, záznam, barvy)
packages/shared beze změny (typy, odkaz na plán)
```

- **Rovnou:** `packages/geo` a `packages/shared`, asi 3 700 řádků. Prohlížeč potřebuje jen čtení GPX, a to aplikace nepoužije.
- **Z `packages/ride`:** postup po trase, kdy co ohlásit a kdy přepočítat, texty hlášek, vzory vibrací, souhrn a součty jízd.
  Na webu zůstává ukládání, přehrávání hlasu a samotné překlady.
- **Znovu:** obrazovky, mapa a ukládání. MUI ani `maplibre-gl` v React Native nefungují.

## Postup

Každý krok je samostatný a po každém se dá skončit.

| Krok | Obsah | Hotovo, když |
|---|---|---|
| **0. Zkouška** | Aplikace s jedním tlačítkem: zaznamenává polohu a každou minutu něco řekne | Hodinová jízda se zhasnutým displejem nemá v záznamu mezery, hlas je slyšet a známe spotřebu baterie |
| **1. Sdílená logika** | Přesun do `packages/ride`, web ji začne používat | Web funguje stejně, testy prochází |
| **2. Jízda** | Otevření z odkazu, mapa s barvami trasy, odbočky, hlas, přepočet, záznam | Celou trasu jde ujet se zhasnutým displejem |
| **3. Po jízdě** | Souhrn, seznam jízd, sdílení GPX | Jízda se dá dostat na web |
| **4. Potom** | Odbočka na zamčené obrazovce, mapa bez signálu, Android, App Store | podle toho, co bude chybět |

Krok 0 rozhodoval o tom, jestli má smysl stavět zbytek tímto způsobem. Podle zkoušek na obou systémech **má**: v rychlých
úsecích záznam i hlas se zhasnutým displejem fungují. Mezery na iPhonu vznikaly hlavně při dlouhém stání a návrh s nimi
musí počítat (níže). Samostatná zkouška na kole není potřeba:
bereme ji jako rovnocennou jízdě z 2. 1. 2027.

### Co ukázal krok 0

#### Android

Samsung A13 (Android 14), aplikace na pozadí nebo zhasnutý displej, bez kabelu:

| Zkouška | Délka | Polohy | Mezery nad 15 s | Hlášky |
| --- | --- | --- | --- | --- |
| Pěšky, 30. 12. 2026 | 4 min, 0,3 km | 93 | 0 | 4 ze 4, z kapsy slyšet |
| Jízda, přečteno 1. 1. 2027 | 33 min 31 s, 9,7 km | 983 (po 2 s) | 0 | 33 ze 33, za jízdy slyšet |

Zpoždění polohy bylo při jízdě nejvýš 2 s. Spotřebu baterie ještě neznáme: telefon ukázal 100 % před jízdou i po ní,
což kolem plného nabití není spolehlivé.

- Záznam i hlášky běžely i se zhasnutým displejem, bez mezery a bez restartu.
- Zavření aplikace záznam přežije, **hlas ne**: `expo-speech` při něm hlas vypne a znovu ho nezapne.
- Výchozí hlas Samsungu neumí česky. `expo-speech` pak bez chyby mluví jazykem telefonu a jiný hlasový modul
  vybrat neumí. Pomohlo stáhnout češtinu u Googlu a nastavit ho v telefonu jako výchozí.
- `expo-speech` na Androidu bere jen `cs`, ne `cs-CZ`.

Pro krok 2 z toho plyne malý vlastní modul pro hlas na Androidu: sám vybere hlas, který umí česky, přežije zavření
aplikace, a když čeština chybí, řekne to před jízdou.

#### iPhone

iPhone 16 Plus (iOS 27.2.1), 2. 1. 2027, bez úprav kódu. 99,9 % času na pozadí nebo se zamčeným displejem:

| Co | Výsledek |
| --- | --- |
| Délka | 179 min, 24 km |
| Mezery nad 15 s v rychlých úsecích (60 a 74 km/h, ne na kole) | 0 |
| Mezery nad 15 s celkem | 36, nejdelší 7 min 24 s; 31 z nich při dlouhém stání |
| Hlášky | 121 ze 121 zadaných, všechny slyšet i se zamčeným displejem; 57 dalších minut se vůbec nezadalo |
| Restarty a chyby | 0 |
| Baterie | 90 → 80 %, asi 3,4 % za hodinu |

- **Při stání iPhone někdy polohy neposílá.** Přesnost přitom klesla až na 1 414 m, nejspíš v budově (nepotvrzeno).
  Zbylých 5 mezer mimo dlouhé stání vysvětlených není.
- **Bez nové polohy aplikace mlčí**, protože hlášky spouští jen poloha. Poměr 121/121 to neukáže, počítá jen zadané hlášky.
- **Po delším stání chybělo asi 140 m** začátku cesty.

Neověřeno: hlas z reproduktoru v tichém režimu. Na kole se zvlášť nezkoušelo (rozhodnuto, že to není potřeba).

#### Co z toho plyne pro krok 2

- **Odbočky** na poloze záviset mohou: kdo stojí, k odbočce se neblíží. Po rozjezdu ale první hláška může přijít pozdě
  nebo chybět, proto se po mezeře hned ohlásí nejbližší odbočka.
- **Sjetí z trasy a přepočet** se nesmí spoléhat na časovače, na pozadí neběží spolehlivě. Rozhodování je proto od kroku 1
  čisté a čas dostává zvenku: aplikace ho volá s každou polohou, web navíc každou sekundu.
- **Dlouho bez polohy** není chyba, dokud nevíme, že se jede. Obrazovka ukáže stáří poslední polohy, hlas nehlásí nic.
- **Záznam** bere čas měření polohy, ne čas doručení (od kroku 1 i na webu). Chybějící začátek se nedomýšlí: mezera do 150 m se spojí rovnou
  čarou, delší záznam rozdělí (tak to už dělá `packages/geo/src/track.ts`).

## Cena a co je potřeba

- **Mac s Xcode.** M1 Air by měl stačit. Aplikaci pro iPhone nejde sestavit na Linuxu, tedy ani v cloudové relaci.
- **Účet Apple.** Zdarma se aplikace nahraje kabelem a po 7 dnech přestane fungovat, to stačí na krok 0.
  Placený stojí 99 USD ročně. Přes TestFlight pak jedno sestavení funguje 90 dní.
- **App Store není nutný**, dokud ji používá jen pár lidí přes TestFlight.
- Služba Expo na sestavování není potřeba, když je po ruce Mac.

## Rizika

| Riziko | Co s tím |
|---|---|
| Hlas se zhasnutým displejem mlčí | Na obou telefonech ve zkoušce fungoval; na iPhonu zbývá ověřit reproduktor v tichém režimu. Hlas půjde vypnout a aplikace na něm nesmí záviset |
| iPhone při stání přestane posílat polohy | Hlášky a přepočet počítají s mezerou, viz Co z toho plyne pro krok 2; rozjezd po zastávce ověřit v kroku 2 |
| Odkaz z našeho webu iPhone otevře zase v Safari | Tlačítko použije vlastní adresu aplikace (`bce://`), QR kód běžný odkaz |
| Web a aplikace chtějí jinou verzi Reactu | Každá část má svou verzi, sdílené balíčky na Reactu nezávisí |
| Mapa bez signálu | Vrstvu cyklotras (PMTiles) knihovna offline možná neuloží; trasa, odbočky a záznam na mapě nezávisí |
| Přepočet trasy bez signálu | Nejde ani na webu; aplikace vede dál k původní trase |

## K rozhodnutí

1. **Účet Apple**
   - A: nejdřív zdarma, platit až na začátku kroku 2; do té doby stačí nahrávat kabelem (**doporučeno**)
   - B: zaplatit hned a používat TestFlight od začátku
2. **Kde bude deník.** Bez účtů se jízdy z aplikace na webu samy neobjeví.
   - A: aplikace má jednoduchý seznam, na web jde jízda přes GPX a *Moje jízdy* ho naučíme načíst (**doporučeno**)
   - B: účty a synchronizace hned; jeden deník, ale víc práce a data o pohybu na serveru
   - C: deník jen v aplikaci
3. **Android:** rozhodnuto, vyvíjí a ladí se na něm jako první, kód je pro oba systémy společný.

## Zdroje

- Poloha na pozadí: [Apple](https://developer.apple.com/documentation/corelocation/handling-location-updates-in-the-background), [Expo Location](https://docs.expo.dev/versions/latest/sdk/location)
- Účty Apple: [srovnání](https://developer.apple.com/support/compare-memberships), [TestFlight](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview)
- Mapa: [MapLibre React Native 11](https://maplibre.org/maplibre-react-native/docs/setup/migrations/v11), [PMTiles a offline](https://maplibre.org/maplibre-native/android/examples/data/PMTiles/)
