using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Rendering.HighDefinition;

namespace GhillieWars
{
    public class GameBootstrap : MonoBehaviour
    {
        public static GameBootstrap Instance { get; private set; }

        public AppScreen CurrentScreen { get; private set; } = AppScreen.MainMenu;
        public string SelectedMapId { get; set; } = "dense_forest";
        public GameModeType SelectedMode { get; set; } = GameModeType.BattleRoyale;
        public TimeOfDayType SelectedTime { get; set; } = TimeOfDayType.Morning;
        public WeatherType SelectedWeather { get; set; } = WeatherType.Clear;

        public Camera MainCam { get; private set; }
        public PlayerSniperController LocalPlayer { get; private set; }
        public List<SniperAIController> Bots { get; } = new List<SniperAIController>();
        public List<KillFeedItem> KillFeed { get; } = new List<KillFeedItem>();
        public List<SoundPing> SoundPings { get; } = new List<SoundPing>();

        public int LocalKills { get; private set; }
        public int LocalDeaths { get; private set; }
        public float LongestShotThisMatch { get; private set; }
        public int AliveCount { get; private set; } = 5;
        public float ZoneRadius { get; private set; } = 165f;
        public float MatchTimeLeft { get; private set; } = 270f;
        public string ActiveRibbonText { get; private set; }
        public string MatchOutcomeTitle { get; private set; } = "VICTORY";
        public string MatchOutcomeSubtitle { get; private set; } = "";

        private CustomizeStudioController _studio;
        private TacticalUIManager _ui;
        private GameObject _zoneRingVisual;
        private float _ribbonTimer;
        private float _menuOrbitAngle;
        private bool _isQaMode;

        private void Awake()
        {
            if (Instance != null && Instance != this) { Destroy(gameObject); return; }
            Instance = this;
            GameConfig.EnsureLoaded();

            // Check for automated QA screenshot runner CLI arg
            string[] args = System.Environment.GetCommandLineArgs();
            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] == "-qa-screenshots") _isQaMode = true;
            }

            SetupCamera();
            EnsureCoreManagers();
        }

        private void Start()
        {
            HDRPWeatherController.Instance?.ApplyGraphicsQuality(GameConfig.Profile.settings.qualityTier);
            AudioListener.volume = GameConfig.Profile.settings.masterVolume;
            PreviewMenuBackdrop(SelectedMapId);
            if (_isQaMode)
            {
                var qa = gameObject.AddComponent<QAScreenshotRunner>();
                qa.BeginQA(this);
            }
        }

        private void SetupCamera()
        {
            MainCam = Camera.main;
            if (MainCam == null)
            {
                var camGo = new GameObject("Main Camera");
                camGo.tag = "MainCamera";
                MainCam = camGo.AddComponent<Camera>();
                camGo.AddComponent<AudioListener>();
            }
            MainCam.nearClipPlane = 0.08f;
            MainCam.farClipPlane = 2800f;
            MainCam.fieldOfView = 68f;
            var hdCam = MainCam.GetComponent<HDAdditionalCameraData>();
            if (hdCam == null) hdCam = MainCam.gameObject.AddComponent<HDAdditionalCameraData>();
            hdCam.antialiasing = HDAdditionalCameraData.AntialiasingMode.TemporalAntialiasing;
        }

        private void EnsureCoreManagers()
        {
            if (SpatialAudioManager.Instance == null) new GameObject("SpatialAudioManager").AddComponent<SpatialAudioManager>();
            if (HDRPWeatherController.Instance == null) new GameObject("HDRPWeatherController").AddComponent<HDRPWeatherController>();
            if (TerrainWorldBuilder.Instance == null) new GameObject("TerrainWorldBuilder").AddComponent<TerrainWorldBuilder>();
            if (EcologicalFoliageSystem.Instance == null) new GameObject("EcologicalFoliageSystem").AddComponent<EcologicalFoliageSystem>();
            if (BallisticsSystem.Instance == null) new GameObject("BallisticsSystem").AddComponent<BallisticsSystem>();
            if (UnityMultiplayerClient.Instance == null) new GameObject("UnityMultiplayerClient").AddComponent<UnityMultiplayerClient>();

            _studio = gameObject.AddComponent<CustomizeStudioController>();
            _ui = gameObject.AddComponent<TacticalUIManager>();
            _ui.Bind(this);

            EcologicalFoliageSystem.Instance.SetCamera(MainCam);
            HDRPWeatherController.Instance.SetFollowTarget(MainCam.transform);

            // Wire cross-system events
            EcologicalFoliageSystem.Instance.OnEnvironmentalEvent += (kind, pos) =>
            {
                PushSoundPing(pos, 0.55f, false);
                if (UnityMultiplayerClient.IsInOnlineMatch) UnityMultiplayerClient.Instance.SendEnvEvent(kind, pos);
                foreach (var b in Bots) b?.AlertToSound(pos, kind == "twig_snap" ? 55f : 28f);
            };

            BallisticsSystem.Instance.OnDistractionSound += pos =>
            {
                PushSoundPing(pos, 0.7f, false);
                foreach (var b in Bots) b?.AlertToSound(pos, 65f);
            };

            BallisticsSystem.Instance.OnBulletNearMiss += (shooterId, passPos, vel) =>
            {
                if (shooterId != "local") LocalPlayer?.TriggerNearMissFlinch(passPos);
                foreach (var b in Bots) if (b != null && b.BotId != shooterId) b.NotifyNearMiss(passPos);
            };

            BallisticsSystem.Instance.OnRangeTargetHit += (dist, hitPos) =>
            {
                ShowRibbon($"STEEL HIT · {dist:F0} METERS");
                SpatialAudioManager.Instance?.Play2D("ribbon_chime", 0.65f);
            };

            var mp = UnityMultiplayerClient.Instance;
            mp.OnMatchStarted += HandleOnlineMatchStarted;
            mp.OnLocalDamaged += (hp, attacker) =>
            {
                if (LocalPlayer != null) LocalPlayer.TakeDamage(Mathf.Max(0f, LocalPlayer.Health - hp));
                PushKillFeed($"Hit by {attacker} ({hp:F0} HP left)", new Color(1f, 0.45f, 0.35f));
            };
            mp.OnPlayerEliminated += (killer, victim, dist, hs) =>
            {
                PushKillFeed($"{killer} eliminated {victim} ({dist:F0}m){(hs ? " [HEADSHOT]" : "")}", hs ? new Color(1f, 0.85f, 0.35f) : Color.white);
                if (killer == GameConfig.Profile.callsign)
                {
                    LocalKills++;
                    if (dist > LongestShotThisMatch) LongestShotThisMatch = dist;
                    GameConfig.RecordKill(dist, hs);
                    ShowRibbon(hs ? $"HEADSHOT · {dist:F0}m" : $"ELIMINATION · {dist:F0}m");
                    SpatialAudioManager.Instance?.Play2D("ribbon_chime", 0.72f);
                }
            };
            mp.OnRoundOver += msg =>
            {
                CurrentScreen = AppScreen.MatchOver;
                Cursor.lockState = CursorLockMode.None;
                Cursor.visible = true;
                string winner = msg.Value<string>("winnerName") ?? "Squad";
                MatchOutcomeTitle = winner == GameConfig.Profile.callsign ? "ROUND VICTORY" : "ROUND COMPLETE";
                MatchOutcomeSubtitle = $"Winner: {winner}  ·  Vote for the next tactical map below";
            };
        }

        public void PreviewMenuBackdrop(string mapId)
        {
            var map = GameConfig.GetMap(mapId);
            TerrainWorldBuilder.Instance.BuildWorld(map, 1337);
            HDRPWeatherController.Instance.ApplyEnvironment(map, SelectedTime, SelectedWeather);
            EcologicalFoliageSystem.Instance.Populate(map, TerrainWorldBuilder.Instance, 1337);
            SpatialAudioManager.Instance.ConfigureAmbience(map, SelectedWeather, SelectedTime);
        }

        public void OpenCustomizeStudio()
        {
            CurrentScreen = AppScreen.Customize;
            Cursor.lockState = CursorLockMode.None;
            Cursor.visible = true;
            _studio.EnterStudio(MainCam, GameConfig.ActiveLoadout);
        }

        public void RefreshCustomizeStudio() => _studio.RefreshPreview(GameConfig.ActiveLoadout);

        public void CloseCustomizeStudio()
        {
            _studio.ExitStudio();
            CurrentScreen = AppScreen.MainMenu;
        }

        public void StartSoloMatch()
        {
            var map = GameConfig.GetMap(SelectedMapId);
            LaunchMatch(map, SelectedMode, SelectedTime, SelectedWeather, Random.Range(100, 99999), true, null);
        }

        private void HandleOnlineMatchStarted(JObject room, JObject init)
        {
            string mapId = room?.Value<string>("mapId") ?? SelectedMapId;
            SelectedMapId = mapId;
            SelectedMode = GameConfig.ServerStringToMode(room?.Value<string>("mode") ?? "battle_royale");
            var map = GameConfig.GetMap(mapId);
            int seed = init?.Value<int>("matchSeed") ?? 1337;
            bool fillBots = room?.Value<bool>("fillBots") ?? true;

            Vector3? customSpawn = null;
            var spawns = init?["spawns"]?[UnityMultiplayerClient.Instance.ClientId];
            if (spawns != null)
            {
                float sx = spawns.Value<float>("x"), sz = spawns.Value<float>("z");
                customSpawn = new Vector3(sx, 0f, sz);
            }
            LaunchMatch(map, SelectedMode, SelectedTime, SelectedWeather, seed, fillBots, customSpawn);
        }

        public void LaunchMatch(MapDef map, GameModeType mode, TimeOfDayType tod, WeatherType weather, int seed, bool spawnBots, Vector3? forcedSpawn)
        {
            ClearMatchEntities();
            _studio.ExitStudio();

            SelectedMapId = map.id;
            SelectedMode = mode;
            SelectedTime = tod;
            SelectedWeather = weather;

            TerrainWorldBuilder.Instance.BuildWorld(map, seed);
            HDRPWeatherController.Instance.ApplyEnvironment(map, tod, weather, (seed % 360) * Mathf.Deg2Rad);
            EcologicalFoliageSystem.Instance.Populate(map, TerrainWorldBuilder.Instance, seed);
            SpatialAudioManager.Instance.ConfigureAmbience(map, weather, tod);

            // Spawn local sniper with accurate inward facing toward (0,0) on clear dry ground!
            Vector3 spawnPos;
            float spawnYawDeg;
            if (forcedSpawn.HasValue)
            {
                spawnPos = forcedSpawn.Value;
                spawnPos.y = TerrainWorldBuilder.Instance.SampleHeight(spawnPos.x, spawnPos.z);
                spawnYawDeg = Mathf.Atan2(-spawnPos.x, -spawnPos.z) * Mathf.Rad2Deg;
            }
            else
            {
                float ang = (seed % 360) * Mathf.Deg2Rad;
                float r = 74f;
                float sx = Mathf.Cos(ang) * r, sz = Mathf.Sin(ang) * r;
                float sy = TerrainWorldBuilder.Instance.SampleHeight(sx, sz);
                if (sy < map.waterLevel + 0.5f) { sx += 24f; sy = TerrainWorldBuilder.Instance.SampleHeight(sx, sz); }
                spawnPos = new Vector3(sx, sy, sz);
                spawnYawDeg = Mathf.Atan2(-sx, -sz) * Mathf.Rad2Deg;
            }

            var pGo = new GameObject("LocalPlayerSniper");
            LocalPlayer = pGo.AddComponent<PlayerSniperController>();
            LocalPlayer.Initialize(MainCam, GameConfig.ActiveLoadout, spawnPos, spawnYawDeg);
            LocalPlayer.OnLocalFired += (ori, dir, rId, sup) =>
            {
                if (UnityMultiplayerClient.IsInOnlineMatch)
                    UnityMultiplayerClient.Instance.SendShot(ori, dir * GameConfig.GetRifle(rId).muzzleVelocity, rId, sup);
                // Firing during Rolling Thunder or Distant Recon Flyover cuts acoustic detection radius by 75%!
                bool masked = HDRPWeatherController.Instance != null && HDRPWeatherController.Instance.IsAcousticMaskActive;
                float hearR = (sup ? 65f : 210f) * (masked ? 0.25f : 1.0f);
                foreach (var b in Bots) b?.AlertToSound(ori, hearR);
            };
            LocalPlayer.OnLocalToolUsed += (kind, pos) =>
            {
                if (UnityMultiplayerClient.IsInOnlineMatch) UnityMultiplayerClient.Instance.SendEnvEvent(kind, pos);
            };
            LocalPlayer.OnBinocularSpotPing += (pos, dist) =>
            {
                PushSoundPing(pos, 0.9f, false);
                ShowRibbon($"BINO SPOT BEARING · {dist:F0}m");
            };

            // Fill remaining slots up to 5 snipers with tactical AI bots
            if (spawnBots)
            {
                int humanCount = UnityMultiplayerClient.IsInOnlineMatch ? Mathf.Max(1, UnityMultiplayerClient.Instance.Roster.Count) : 1;
                int botCount = Mathf.Clamp(5 - humanCount, 0, 4);
                string[] callsigns = { "VIPER-2", "MOSS-3", "SPECTER-4", "PINE-5" };
                for (int i = 0; i < botCount; i++)
                {
                    float a = (seed % 360) * Mathf.Deg2Rad + ((i + 1) / 5f) * Mathf.PI * 2f;
                    float r = 72f;
                    float bx = Mathf.Cos(a) * r, bz = Mathf.Sin(a) * r;
                    float by = TerrainWorldBuilder.Instance.SampleHeight(bx, bz);
                    if (by < map.waterLevel + 0.5f) { bx += 22f; by = TerrainWorldBuilder.Instance.SampleHeight(bx, bz); }
                    Vector3 bPos = new Vector3(bx, by, bz);

                    var bGo = new GameObject($"AI_Sniper_{i + 1}");
                    var bot = bGo.AddComponent<SniperAIController>();
                    int team = mode == GameModeType.TeamSnipers ? (i == 0 ? 1 : 2) : 0;
                    string role = mode == GameModeType.HideSeek ? (i < 2 ? "hider" : "hunter") : "none";
                    bot.Initialize($"bot_{i + 1}", callsigns[i], map.id, bPos, i + 1, team, role);
                    bot.OnEliminated += HandleBotEliminated;
                    Bots.Add(bot);
                }
            }

            LocalKills = 0;
            LocalDeaths = 0;
            LongestShotThisMatch = 0f;
            ZoneRadius = map.playableRadius;
            MatchTimeLeft = 270f;
            KillFeed.Clear();
            SoundPings.Clear();
            ActiveRibbonText = "";
            BuildZoneRing(map);

            CurrentScreen = AppScreen.Playing;
            if (!_isQaMode)
            {
                Cursor.lockState = CursorLockMode.Locked;
                Cursor.visible = false;
            }
        }

        private void BuildZoneRing(MapDef map)
        {
            if (_zoneRingVisual != null) Destroy(_zoneRingVisual);
            if (SelectedMode != GameModeType.BattleRoyale) return;

            _zoneRingVisual = new GameObject("BattleRoyaleZoneRing");
            var lr = _zoneRingVisual.AddComponent<LineRenderer>();
            lr.loop = true;
            lr.startWidth = 0.65f;
            lr.endWidth = 0.65f;
            lr.positionCount = 64;
            var mat = GameConfig.CloneTemplateMaterial("HDRP_Unlit_Smoke");
            mat.SetColor("_UnlitColor", new Color(0.95f, 0.35f, 0.22f, 0.65f));
            lr.sharedMaterial = mat;
        }

        private void HandleBotEliminated(SniperAIController bot, string killerId, float dist, bool headshot)
        {
            LocalKills++;
            if (dist > LongestShotThisMatch) LongestShotThisMatch = dist;
            GameConfig.RecordKill(dist, headshot);
            PushKillFeed($"{GameConfig.Profile.callsign} eliminated {bot.Callsign} ({dist:F0}m){(headshot ? " [HEADSHOT]" : "")}",
                headshot ? new Color(1f, 0.88f, 0.35f) : new Color(0.75f, 0.96f, 0.72f));
            ShowRibbon(headshot ? $"HEADSHOT · {dist:F0}m" : (dist >= 120f ? $"LONGSHOT · {dist:F0}m" : $"ELIMINATED {bot.Callsign}"));
            SpatialAudioManager.Instance?.Play2D("ribbon_chime", 0.7f);
        }

        public void PushKillFeed(string text, Color col)
        {
            KillFeed.Insert(0, new KillFeedItem { text = text, color = col, timeLeft = 7.5f });
            if (KillFeed.Count > 5) KillFeed.RemoveAt(KillFeed.Count - 1);
        }

        public void PushSoundPing(Vector3 pos, float strength, bool isGunshot)
        {
            SoundPings.Add(new SoundPing { worldPos = pos, strength = strength, timeLeft = 2.4f, isGunshot = isGunshot });
        }

        public void ShowRibbon(string text)
        {
            ActiveRibbonText = text;
            _ribbonTimer = 3.2f;
        }

        public void ResumeMatch()
        {
            CurrentScreen = AppScreen.Playing;
            Cursor.lockState = CursorLockMode.Locked;
            Cursor.visible = false;
            if (LocalPlayer != null) LocalPlayer.InputEnabled = true;
        }

        public void ReturnToMainMenu()
        {
            BallisticsSystem.Instance?.SkipBulletCam();
            ClearMatchEntities();
            CurrentScreen = AppScreen.MainMenu;
            Cursor.lockState = CursorLockMode.None;
            Cursor.visible = true;
            PreviewMenuBackdrop(SelectedMapId);
        }

        private void ClearMatchEntities()
        {
            if (LocalPlayer != null) Destroy(LocalPlayer.gameObject);
            LocalPlayer = null;
            foreach (var b in Bots) if (b != null) Destroy(b.gameObject);
            Bots.Clear();
            if (_zoneRingVisual != null) Destroy(_zoneRingVisual);
        }

        private void Update()
        {
            float dt = Time.deltaTime;

            if (_ribbonTimer > 0f)
            {
                _ribbonTimer -= dt;
                if (_ribbonTimer <= 0f) ActiveRibbonText = "";
            }
            for (int i = KillFeed.Count - 1; i >= 0; i--)
            {
                var k = KillFeed[i]; k.timeLeft -= dt;
                if (k.timeLeft <= 0f) KillFeed.RemoveAt(i); else KillFeed[i] = k;
            }
            for (int i = SoundPings.Count - 1; i >= 0; i--)
            {
                var s = SoundPings[i]; s.timeLeft -= dt;
                if (s.timeLeft <= 0f) SoundPings.RemoveAt(i); else SoundPings[i] = s;
            }

            if (CurrentScreen == AppScreen.MainMenu && MainCam != null && !_isQaMode)
            {
                // Scenic HDRP panoramic flyover behind main menu
                _menuOrbitAngle += dt * 4.5f;
                float rad = 58f;
                float cx = Mathf.Cos(_menuOrbitAngle * Mathf.Deg2Rad) * rad;
                float cz = Mathf.Sin(_menuOrbitAngle * Mathf.Deg2Rad) * rad;
                float cy = (TerrainWorldBuilder.Instance != null ? TerrainWorldBuilder.Instance.SampleHeight(cx, cz) : 0f) + 12f;
                MainCam.fieldOfView = 58f;
                MainCam.transform.position = new Vector3(cx, cy, cz);
                MainCam.transform.LookAt(new Vector3(0f, (TerrainWorldBuilder.Instance?.SampleHeight(0, 0) ?? 0f) + 2f, 0f));
                return;
            }

            if (CurrentScreen == AppScreen.Playing)
            {
                if (Input.GetKeyDown(KeyCode.Escape) && !_isQaMode)
                {
                    CurrentScreen = AppScreen.Pause;
                    Cursor.lockState = CursorLockMode.None;
                    Cursor.visible = true;
                    if (LocalPlayer != null) LocalPlayer.InputEnabled = false;
                    return;
                }

                MatchTimeLeft = Mathf.Max(0f, MatchTimeLeft - dt);

                // Shrinking Battle Royale zone & boundary damage
                if (SelectedMode == GameModeType.BattleRoyale)
                {
                    var map = TerrainWorldBuilder.Instance.CurrentMap;
                    float frac = Mathf.Clamp01(1f - MatchTimeLeft / 270f);
                    ZoneRadius = Mathf.Lerp(map.playableRadius, 22f, frac);
                    UpdateZoneRingVisual();
                    if (LocalPlayer != null && LocalPlayer.IsAlive)
                    {
                        float d = new Vector2(LocalPlayer.transform.position.x, LocalPlayer.transform.position.z).magnitude;
                        if (d > ZoneRadius) LocalPlayer.TakeDamage(7.5f * dt);
                    }
                }

                // Tick all AI snipers & compute alive counter
                int alive = LocalPlayer != null && LocalPlayer.IsAlive ? 1 : 0;
                int enemyAlive = 0;
                foreach (var b in Bots)
                {
                    if (b == null) continue;
                    b.TickAI(LocalPlayer, ZoneRadius, dt);
                    if (b.IsAlive)
                    {
                        alive++;
                        if (SelectedMode != GameModeType.TeamSnipers || b.Team != 1) enemyAlive++;
                    }
                }
                if (UnityMultiplayerClient.IsInOnlineMatch)
                {
                    UnityMultiplayerClient.Instance.SendLocalState(LocalPlayer);
                    foreach (var r in UnityMultiplayerClient.Instance.Remotes.Values)
                        if (r.alive) { alive++; enemyAlive++; }
                }
                AliveCount = alive;

                // Solo match win/loss resolution
                if (!_isQaMode && !UnityMultiplayerClient.IsInOnlineMatch && SelectedMode != GameModeType.Deathmatch)
                {
                    if (LocalPlayer != null && !LocalPlayer.IsAlive)
                    {
                        LocalDeaths++;
                        FinishSoloMatch(false, "ELIMINATED", "An enemy sniper spotted your position.");
                    }
                    else if (Bots.Count > 0 && enemyAlive == 0)
                    {
                        FinishSoloMatch(true, "VICTORY", $"All opposing snipers neutralized · {LocalKills} kills · Longest {LongestShotThisMatch:F0}m");
                    }
                }
            }
        }

        private void FinishSoloMatch(bool won, string title, string sub)
        {
            CurrentScreen = AppScreen.MatchOver;
            MatchOutcomeTitle = title;
            MatchOutcomeSubtitle = sub;
            Cursor.lockState = CursorLockMode.None;
            Cursor.visible = true;
            if (LocalPlayer != null) LocalPlayer.InputEnabled = false;
            GameConfig.RecordMatch(SelectedMapId, GameConfig.ModeToServerString(SelectedMode), LocalKills, LocalDeaths, LongestShotThisMatch, won);
        }

        private void UpdateZoneRingVisual()
        {
            if (_zoneRingVisual == null) return;
            var lr = _zoneRingVisual.GetComponent<LineRenderer>();
            for (int i = 0; i < 64; i++)
            {
                float a = (i / 64f) * Mathf.PI * 2f;
                float x = Mathf.Cos(a) * ZoneRadius;
                float z = Mathf.Sin(a) * ZoneRadius;
                float y = (TerrainWorldBuilder.Instance?.SampleHeight(x, z) ?? 0f) + 1.4f;
                lr.SetPosition(i, new Vector3(x, y, z));
            }
        }
    }
}
