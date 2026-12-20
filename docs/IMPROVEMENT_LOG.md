# Ghillie Wars — Continu Verbeter- & R&D-Logboek (Sectie 28)

Dit levende document houdt per ontwikkelcyclus bij welke nieuwe technologieën, realistische sniper-mechanics en grafische verbeteringen we zelfstandig hebben onderzocht, kritisch beoordeeld, geïmplementeerd en geverifieerd.

---

## R&D Cyclus 1 — Kritische Audit van `f9e7771` & AAA Sniper-Sim Innovaties

### 1. Eerlijke kritische analyse van de huidige versie (`f9e7771`)
Na grondige inspectie van alle 6 RTX 3060 Ti screenshots (`78 FPS`, 0 broken shaders, 0 exceptions) en de volledige Unity 6 HDRP 17 codebase ontdekten we de volgende serieuze kansen om dichter bij *Arma Reforger (ACE3)*, *Sniper Ghost Warrior Contracts 2*, *Hunt: Showdown* en *theHunter: Call of the Wild* te komen:

1. **Boomkronen & terreinovergangen:** Eikenbomen (`BuildOakTreeMesh`) oogden aan de bovenkant nog wat open/vorkvormig, boomstammen misten subtiele wortel/mos-blending met de bosbodem, en verre heuvels op *Meadow & Countryside* waren door de grondtextuur nog iets te licht-zandkleurig in plaats van diep groen Europees boerenland.
2. **Gelokaliseerde atmosfeer & levende omgeving:** De globale HDRP volumetric fog was gelijkmatig over elke map verdeeld; er ontbrak gelokaliseerde rivierdal-mist (`LocalVolumetricFog`) en subtiele zwevende omgevingsdeeltjes (zonnestof/pollen in weides, neerdwarrelende dennennaalden in het bos, stuifsneeuw op bergkammen).
3. **Sniper-fysiologie & authentieke ballistische veldcraft:** Stamina en adem waren losstaand, zonder realistische **hartslag (BPM)** die na sprinten, rollen of bijna-raak suppressie omhoog schiet en het dradenkruis ritmisch laat pulseren. Ook ontbrak een **live DOPE Ballistic Range Card** om zonder arcade-hulplijnen zuiver op Mil-Dots te schieten.
4. **Kogelpenetratie door hout & dunne dekking:** Schoten stopten altijd direct op elke houten schuurwand, wachttorenleuning of omheining — terwijl een 7.62×51mm NATO kogel uit een M24/M40A3/VZ54 realistisch door hout heen slaat met snelheidsverlies, afbuiging en houtsplinters aan beide zijden.
5. **Akoestische maskering & visuele windlezing:** In realistische sniper-games gebruik je omgevingsgeluid (rollende donder bij regen/onweer of verre overvliegende vliegtuigen) om je schot te maskeren, én lees je wind af aan **fysieke 3D-windlinten** aan wachttorens, schuren en berghutten in plaats van alleen een HUD-getal.
6. **Flankbeveiliging & dynamisch weer:** Een ingezoomde sniper had geen perimeter-waarschuwing in de rug (**Tripwire Alarm Flare `[5]`**) en het weer bleef statisch tijdens een hele ronde in plaats van geleidelijk te kunnen verschuiven (mist/bui/windstoten).
7. **Optische diversiteit (zonder pay-to-win):** Spelers konden nog niet kiezen tussen verschillende authentieke militaire dradenkruizen (**FFP Christmas-Tree Mil-Dot**, **PSO-1 Chevron**, **Night-Illuminated Tactical Cross**) of met hun verrekijker een tactische bearing-ping plaatsen (`[F]`).

---

### 2. Onderzochte technologieën & prioriteitenmatrix

| # | Idee / Technologie | Bron / Referentie | Prioriteit | Performance-impact | Beslissing |
|---|---|---|---|---|---|
| 1 | **HDRP `LocalVolumetricFog` + Bioom-Microdeeltjes** (riviermist, pollen, naalden, stuifsneeuw) | Unity 6 HDRP 17 Docs | **Hoog** | `< 0.4 ms` GPU | **Geïmplementeerd (Cyclus 1)** |
| 2 | **Dichtere Eikenkronen + Boomwortel-Mosdecals + Diepgroen Meadow-Terrein** | Technical Art Audit | **Hoog** | `< 0.5 ms` GPU | **Geïmplementeerd (Cyclus 1)** |
| 3 | **ACE3 Sniper-Fysiologie (Live Hartslag BPM + Reticle-Puls) + Live DOPE Ballistic Card (`[K]`)** | Arma 3 ACE3 / SGWC2 | **Hoog** | `~0.0 ms` (pure CPU-math) | **Geïmplementeerd (Cyclus 1)** |
| 4 | **Houtpenetratie met Energieverlies, Deflectie & Entry/Exit-Splinters** | Arma 3 ACE3 / Tarkov | **Hoog** | `0 ms` idle (alleen bij wood hit) | **Geïmplementeerd (Cyclus 1)** |
| 5 | **Akoestische Maskering (Bliksem + Rollende Donder / Verre Recon Flyover) + 3D Windlinten** | Sniper Elite / Real Fieldcraft | **Hoog** | `< 0.1 ms` | **Geïmplementeerd (Cyclus 1)** |
| 6 | **Perimeter Tripwire Alarm Flare (`[5]`, online gesynchroniseerd) + Dynamische Weerovergangen** | Hunt: Showdown / DayZ | **Hoog** | `< 0.3 ms` | **Geïmplementeerd (Cyclus 1)** |
| 7 | **3 Authentieke Militaire Scope-Reticles (FFP Mil-Dot / PSO-1 / Tactical Night) + Verrekijker Spot-Ping (`[F]`)** | Arma Reforger / Squad | **Hoog** | `0 ms` | **Geïmplementeerd (Cyclus 1)** |
| 8 | **Unity 6 Adaptive Probe Volumes (APV)** | Unity 6 HDRP 17 Docs | **Gemiddeld** | Hoog (baking-tijd) | **Bewust uitgesteld**: APV vereist pre-baked statische scènes; onze 3 maps genereren runtime-terrein per match-seed. Dynamic Physically Based Sky + ReflectionProbe + opt-in SSGI past beter. |
| 9 | **Picture-in-Picture (PiP) Dual-Render Scope** | Escape from Tarkov | **Gemiddeld** | `-35% tot -45% FPS` (dubbele HDRP-camera!) | **Bewust afgewezen voor standaardmodus**: halveert RTX 3060 Ti framerate. Onze geanimeerde ADS-overgang + dynamische eye-relief parallaxschaduw + `scope_optic_glass.png` biedt bijna identieke immersie op volledige `70+ FPS`. |
| 10 | **Volledige Cloth-Simulatie op Ghillie-Sluiers** | Unity Cloth / Compute | **Laag** | Hoog CPU per speler | **Uitgesteld**: wind-vertexanimatie is veel efficiënter bij 5 spelers + 24.000 gras-instances. |

---

### 3. Implementatielog Cyclus 1 (Branch: `overhaul/section28-aaa-innovations`)
- **Nieuwe audio-assets (`44.1 kHz` WAV):** `thunder_roll.wav`, `flyover_distant.wav`, `heartbeat_thump.wav`, `flare_ignite.wav`, `wood_penetration.wav`.
- **Graphics & Wereld (`ProceduralMeshFactory.cs`, `TerrainWorldBuilder.cs`, `EcologicalFoliageSystem.cs`, `HDRPWeatherController.cs`):**
  - Eikenbomen uitgebreid met dubbele bladerkroon-clusters, lagere zijtakken en mos/blad-overgangsdecals aan elke stamvoet.
  - Meadow & Countryside terreinsplatting en groenkleuring verfijnd zodat verre weideheuvels authentiek diepgroen ogen.
  - HDRP `LocalVolumetricFog` geplaatst langs het rivierdal & watervalbekken in *Dense Forest*.
  - Bioom-specifieke zwevende atmosferische deeltjes (zonnige pollen/stofdeeltjes in *Meadow*, vallende blaadjes/naalden in *Dense Forest*, dwarrelende stuifsneeuw in *Snow Mountain*).
  - Fysieke **3D wind-ribbons (windlinten)** geplaatst op de Watchtower (*Dense Forest*), Timber Barn (*Meadow*) en Alpine Lodge (*Snow Mountain*) die realtime meewapperen met `WindVector`.
  - **Dynamisch weer & akoestische maskering:** periodieke bliksemflits + vertraagde rollende donder (`thunder_roll`) bij bewolking/regen of hoog overvliegend verkenningsvliegtuig (`flyover_distant`) bij helder weer — schieten tijdens dit maskerende geluidsvenster verlaagt de AI- en speler-hoorafstand met **75%**.
- **Sniper-fysiologie, Ballistiek & Fieldcraft (`PlayerSniperController.cs`, `BallisticsSystem.cs`, `TacticalUIManager.cs`, `GameTypes.cs`):**
  - Live **Hartslag (`HeartRateBpm` 62–158 BPM)** die stijgt door sprinten, rollen, schade en bijna-raak suppressie, daalt in rust/prone/adem-inhouden, subtiele `heartbeat_thump` afspeelt boven `108 BPM`, en een realistische ritmische hartslag-puls op de scope-sway geeft.
  - **Live DOPE Ballistic Range Card (`[K]`):** berekent in real-time exacte **Mil-Dot Drop** en **Crosswind Drift** voor `100m, 200m, 300m, 400m, 500m` op basis van het huidige geweer (`muzzleVelocity`, luchtweerstand) en de actuele dwarswind — zonder onrealistische arcade-aim-markers.
  - **Echte houtpenetratie (`BallisticsSystem.cs`):** kogels uit `M24`, `M40A3` en `VZ54` doorboren houten schuttingen, hutwanden, brugleuningen en wachttorenplanken (`surface == "wood"` / houten colliders) met snelheidsverlies (`68%`), lichte kogelafbuiging, `wood_penetration.wav`, en houtsplinters aan inslag- én uitgangszijde (stopt op steen/terrein!).
  - **Perimeter Tripwire Alarm Flare (`[5]`):** plaats een tactische struikeldraad-fakkel achter je positie (1 per match, gesynchroniseerd in 5P multiplayer via `tripwire_flare`). Wanneer een tegenstander binnen `3.2m` passeert, ontsteekt een felle rode HDRP-magnesiumfakkel + `flare_ignite.wav` + akoestische melding op kompas.
  - **3 Kiesbare Militaire Scope-Reticles** in de Customize Studio (`FFP Mil-Dot`, `PSO-1 Chevron`, `Night Cross`) + **Verrekijker Spot-Ping (`[F]`)** voor tactische peiling-markering (geen wallhack!).

### 4. Verificatie & Testresultaten (R&D Cyclus 1 — Afgerond)
- **Cross-platform builds (Unity 6 `6000.4.10f1` HDRP 17):**
  - `Builds/Windows/GhillieWars.exe` (`357 MB`, DirectX 12 / Vulkan): **GESLAAGD (0 fouten)**
  - `Builds/Linux/GhillieWars.x86_64` (`336 MB`, Native Vulkan voor Omarchy / Arch + Hyprland): **GESLAAGD (0 fouten)**
- **Live RTX 3060 Ti GPU Visual QA (`qa_report.json`):**
  - Steady framerate: **`72–80 FPS`** (`broken_shader_materials: 0`, `exception_count: 0`, `active_maps_count: 3`)
  - Concealment: `52.9%` prone match vs `4.0%` stand mismatch (**PASS**), `8` flattened grass instances
  - Smoke LOS obstruction: **`1.0`** (**PASS**)
  - ACE3 DOPE Card solver @ 400m (`790 m/s`, `5 m/s` crosswind): **`+2.70 mil` drop / `+0.97 mil` wind** (**PASS**)
  - Sniper fysiologie (`heart_rate_bpm: 74` rust → `103` na actie), Tripwire Alarm Flare (`tripwire_flare_planted: true` + visuele rookpluim & kompas-alert geverifieerd), Acoustic Masking (`acoustic_mask_triggered: true`).
- **Visuele zelfkritiek & directe micro-fix:** Na de eerste QA-run spotten we 2px tekstafsnijding in de DOPE-card titel (`DOPE CARD · M40A3`) en bij `CROUCH · MEADOW_GRASS`; beide HUD-boxen zijn direct verruimd, herbouwd en opnieuw visueel goedgekeurd.

---

### 5. Volgende kandidaten voor toekomstige cycli (Cyclus 2+)
- Geanimeerde gras- en takjesverplaatsing via custom HDRP ShaderGraph vertex-buffer (`StructuredBuffer`) voor 100% GPU-gedreven vervorming bij 50.000+ halmen.
- Co-op Spotter/Sniper Duos-modus (2×2 teams + 1 rogue sniper) met gedeelde Kestrel/LRF radio-callouts.
- Gedetailleerde 3D-interieurs in de houten blokhut, boerenschuur en berghut met kogelgaten-decals (`DecalProjector`).
