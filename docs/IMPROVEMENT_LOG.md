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

## R&D Cyclus 2 — Sectie 29 & 30 Complete 3D Realism Overhaul (Blender 4.2 LTS + CC0 Poly Haven Photogrammetry)

### 1. Kritische audit & strategische koerswijziging (van `cdee615` naar volledig 3D-realisme)
Na R&D Cyclus 1 (`cdee615`) was de gameplay/ballistiek sterk, maar de 3D-geometrie rustte deels nog op procedurele Unity-meshes (simpele kubus-cabins/wachttorens, procedurele kegel-dennenbomen, eenvoudige karaktersegmenten zonder 3D-touwnet of individuele burlap-stroken). Om het consistente PC-shooter niveau uit Secties 29 & 30 te bereiken is een volledige **Blender 4.2 LTS headless 3D-assetpipeline** + **CC0 Poly Haven Photogrammetry-bibliotheek** opgezet.

### 2. Geïnstalleerde tools, scripts & nieuwe 3D-assets (Branch: `overhaul/section29-3d-realism`)
- **Blender 4.2.3 LTS Portable** (`D:\Tools\Blender\blender.exe`) voor geautomatiseerde hard-surface modeling, subdivision-sculpting, boolean-bewerkingen, box-UV unwrapping, native Unity `+Y`-up / `+Z`-forward axis-baking en photogrammetry-decimation.
- **Nieuwe asset-pipeline scripts:**
  - `scripts/fetch-section29-photogrammetry.mjs` — downloadt 6 CC0 Poly Haven textuursets (`hessian_230`, `hessian_380`, `fabric_leather_01`, `dark_wooden_planks`, `knotted_pine_bark`, `forest_leaves_02`) en 17+ CC0 photogrammetry 3D-modellen.
  - `scripts/blender-build-aaa-assets.py` — genereert **18 multi-materiaal FBX-modellen** in `unity-game/Assets/Resources/Models/`:
    - **7 Anatomische Operator & 4-Laags Modulaire 3D Ghillie Suit onderdelen** (`Sniper_HeadHood`, `Sniper_TorsoRig`, `Sniper_UpperArm`, `Sniper_ForeArmGlove`, `Sniper_Thigh`, `Sniper_Shin`, `Sniper_CombatBoot`): matte balaclava, reflecterende donkere ballistische goggles, open gedrapeerde scout-capuchon, MOLLE plate carrier met 3× 7.62-magazijntassen, PRC-152 veldradio + antenne, war-belt met Cobra-gesp, recon-rugzak, knie-/elleboogbeschermers, geveterde Vibram combat boots, **Laag 2: 3D diamant-touwnet (`ghillie_burlap`)**, **Laag 3: 340+ individueel gebogen 3D Hessian burlap-stroken (`ghillie_hessian`) + 3D houten takjes (`pine_bark_real`)**, en **Laag 4: wind-geanimeerde botanische loofclusters** met regen-natheid en modderslijtage op benen/laarzen.
    - **4 High-Poly Hard-Surface Militaire Snipergeweren** (`Rifle_m24_AAA`, `Rifle_m40a3_AAA`, `Rifle_vz54_AAA`, `Rifle_vss_AAA`): ergonomische gesubdivideerde kolf/walnoten kolf, Boolean-uitgefreesde hulzenuitwerpopening, gepolijste roestvrijstalen grendel, 14-slots afgeschuinde MIL-STD-1913 Picatinny-rail, 6-flute match-loop, Nightforce/Leupold richtkijker met zoom-throw-lever, 4-schroefs ringmontages en afzonderlijk geanimeerde `Part_BoltHandle`, `Part_Magazine`, `Part_Suppressor`, `Part_MuzzleBrake` en `Part_Bipod`.
    - **2 Architecturale Houten Gebouwen** (`Cabin_Timber_AAA`, `Watchtower_Ranger_AAA`): echte gestapelde ronde genotchte boomstammen met gevel-balken, schuutschietgaten, overlappende dakplanken, X-geschoorde wachttoren met betreedbare plankenvloer en geëgaliseerde terrein-pads (`ApplyFlatPad`) met penetreerbare hout-colliders (`PenetrableCover`).
    - **5 Game-Ready Photogrammetry-Textured AAA Bomen** (`Tree_AlpineFir_A/B/C`, `Tree_WoodlandOak_A/B`): gebogen organische stammen, oppervlaktewortels en honderden overlappende gebogen takkaarten gemapt op echte gefotografeerde CC0 Poly Haven `ph_fir_twig.png` & `ph_oak_leaves.png` plus de knoestige photogrammetry-eik `island_tree_01`.
  - `scripts/blender-optimize-photogrammetry.py`, `scripts/blender-bake-yup-and-lods.py` & `scripts/blender-optimize-instanced.py`: optimaliseert 15 CC0 photogrammetry 3D-scans (`island_tree_01`, `fern_02`, `shrub_02`, `wild_rooibos_bush`, `pine_sapling_small`, `pine_roots`, `dead_tree_trunk_02`, `tree_stump_02`, `rock_face_01`, `rock_moss_set_02`, `ammo_box`, `wooden_military_crate`, `wooden_ladder`, `stone_fire_pit`, `vintage_radio_transceiver`) met native Unity `+Y`-up vertices en exacte multi-submesh materiaal-mapping in `GhillieWarsBuilder.cs`.

### 3. Visuele 3-Afstanden Kwaliteitscontrole (5 Iteratieve RTX 3060 Ti QA-rondes — Sectie 29.10)
Elke grote asset is actief geïnspecteerd op **dichtbij** (Customize Studio, 1P geweer, Cabin & Props), **normale speelafstand** (Dense Forest, Meadow & Countryside, Prone Ghillie + Flare) en **grote afstand** (Snow Mountain 8× FFP Scope op 4-laags alpine-sniper + horizon-skyline). Daarbij zijn **6 concrete visuele en technische defecten zelfstandig opgespoord en opgelost** voor de eindrelease:
1. **Z-up naar Y-up FBX-rotatiebug op photogrammetry-bomen & instanced bosjes:** Opgespoord in QA v1 (`localRotation` overschreef de Blender `-90° X` transform waardoor bomen plat lagen). Definitief opgelost door alle 17 FBX-scans met `bake_space_transform=True` als native Unity `+Y`-up te bakken.
2. **Kapot-gedecimeerde naaldbomen (`fir_tree_01` / `tree_small_02`):** Opgespoord in QA v2 (extreme decimation van 2.1M naald-polys vernielde stammen en droeg FPS naar 25). Opgelost door 5 game-ready Blender AAA bomen (`~2.600–4.500` tris) te bouwen gemapt op de echte Poly Haven CC0 naald- en bladtexturen (`ph_fir_twig.png`, `ph_oak_leaves.png`) naast de echte `island_tree_01` scan.
3. **Dichte capuchon & taille-kier op sniper-operator:** Opgespoord in Studio QA v2. Opgelost met een open-voorzijde capuchon-uitsparing voor balaclava + reflecterende ballistische goggles, en een doorlopend anatomisch bekken dat naadloos aansluit op de bovenbenen.
4. **Helling-clipping op Log Cabin & missende geveldriehoek:** Opgelost met radiale terrein-egalisatiepads (`ApplyFlatPad`) onder alle gebouwen en 6 gestapelde gevelbalken onder het zadeldak.
5. **Kapotte shader op uitgeworpen huls (`EjectedBrass762:NULL`):** Opgespoord via shader-audit in QA v3 (`OnDestroy` verwijderde `_brassMat` bij mapwissel). Opgelost met een gedeeld statisch messing-materiaal (`s_sharedBrassMat` → `broken_shader_materials: 0`).
6. **GPU Instancing & Shadow-Cascade optimalisatie:** Instanced photogrammetry `fern_02`, `shrub_02`, `wild_rooibos_bush` en `pine_sapling_small` 5× lichter gemaakt (`420–1.100` tris) en HDRP-schaduwen getuned naar 3 scherpe cascades over `145 m` (FPS bijna verdubbeld t.o.v. v3, `0` shaderfouten, `0` exceptions).

### 4. Eindverificatie Cyclus 2 (v5 Dual Cross-Platform Build)
- **Windows x64 (DirectX 12 / Vulkan):** `Builds/Windows/GhillieWars.exe` (**`524 MB`**, **GESLAAGD**, 0 fouten)
- **Linux Omarchy x86_64 (Native Vulkan):** `Builds/Linux/GhillieWars.x86_64` (**`503 MB`**, **GESLAAGD**, 0 fouten)
- **Live RTX 3060 Ti 7-Shot 3-Afstanden QA (`assets/screenshots/unity/qa_report.json`):** `broken_shader_materials: 0`, `exception_count: 0`, `active_maps_count: 3`, `concealment_check_passed: true`, `smoke_los_passed: true`, `ballistics_passed: true`, `dope_solver_passed: true`, `tripwire_flare_planted: true`, `acoustic_mask_triggered: true`.

---

### 5. Volgende kandidaten voor toekomstige cycli (Cyclus 3+)
- Geanimeerde gras- en takjesverplaatsing via custom HDRP ShaderGraph vertex-buffer (`StructuredBuffer`) voor 100% GPU-gedreven vervorming bij 50.000+ halmen.
- Co-op Spotter/Sniper Duos-modus (2×2 teams + 1 rogue sniper) met gedeelde Kestrel/LRF radio-callouts.
- Gedetailleerde 3D-interieurs in de houten blokhut, boerenschuur en berghut met kogelgaten-decals (`DecalProjector`).
