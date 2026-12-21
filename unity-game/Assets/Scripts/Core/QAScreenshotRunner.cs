using System.Collections;
using System.Collections.Generic;
using System.IO;
using Newtonsoft.Json;
using UnityEngine;

namespace GhillieWars
{
    public class QAScreenshotRunner : MonoBehaviour
    {
        private GameBootstrap _game;
        private string _outDir;
        private int _exceptionCount;
        private readonly List<string> _exceptions = new List<string>();
        private float _fpsSum;
        private int _fpsSamples;
        private bool _measureFps;

        public void BeginQA(GameBootstrap game)
        {
            _game = game;
            _outDir = Path.Combine(Application.dataPath, "..", "Screenshots");
            string[] args = System.Environment.GetCommandLineArgs();
            for (int i = 0; i < args.Length - 1; i++)
            {
                if (args[i] == "-qa-screenshots") _outDir = args[i + 1];
            }
            Directory.CreateDirectory(_outDir);
            Application.logMessageReceived += HandleLog;
            StartCoroutine(RunSequence());
        }

        private void OnDestroy() => Application.logMessageReceived -= HandleLog;

        private void HandleLog(string condition, string stackTrace, LogType type)
        {
            if (type == LogType.Exception || type == LogType.Error)
            {
                _exceptionCount++;
                if (_exceptions.Count < 15) _exceptions.Add($"{type}: {condition}");
            }
        }

        private void Update()
        {
            if (_measureFps && Time.unscaledDeltaTime > 0.0001f)
            {
                _fpsSum += 1f / Time.unscaledDeltaTime;
                _fpsSamples++;
            }
        }

        private IEnumerator WaitFrames(int count)
        {
            for (int i = 0; i < count; i++) yield return new WaitForEndOfFrame();
        }

        private IEnumerator Capture(string filename)
        {
            yield return WaitFrames(16); // Let HDRP TAA, reflection probe slices & shadows settle
            _measureFps = true;
            yield return WaitFrames(20); // Measure clean steady-state gameplay FPS
            _measureFps = false;
            string fullPath = Path.Combine(_outDir, filename);
            ScreenCapture.CaptureScreenshot(fullPath);
            yield return WaitFrames(6);
        }

        private IEnumerator RunSequence()
        {
            Screen.SetResolution(1280, 720, false);
            yield return WaitFrames(18);

            var report = new Dictionary<string, object>();
            report["active_maps_count"] = GameConfig.Maps.Count;

            // SHOT 6: Clean 3-Map Main Menu over live HDRP Dense Forest Morning valley
            _game.SelectedMapId = "dense_forest";
            _game.SelectedTime = TimeOfDayType.Morning;
            _game.SelectedWeather = WeatherType.Clear;
            _game.PreviewMenuBackdrop("dense_forest");
            _game.MainCam.transform.position = new Vector3(36f, TerrainWorldBuilder.Instance.SampleHeight(36f, -34f) + 11f, -34f);
            _game.MainCam.transform.LookAt(new Vector3(-18f, TerrainWorldBuilder.Instance.SampleHeight(-18f, 6f) + 2f, 6f));
            yield return Capture("06_main_menu_3maps.png");

            // SHOT 5: Sunlit DoF-Bokeh Customize Studio (Sculpted BDU cloth sniper + detailed military M24 SWS)
            GameConfig.Profile.activeSlot = 0;
            GameConfig.ActiveLoadout.camo = CamoLoadout.ForMap("dense_forest");
            GameConfig.ActiveLoadout.rifleId = "m24";
            GameConfig.ActiveLoadout.foliageWrap = false;
            GameConfig.ActiveLoadout.suppressor = true;
            GameConfig.ActiveLoadout.bipod = true;
            _game.OpenCustomizeStudio();
            yield return Capture("05_customize_studio_ghillie.png");
            _game.CloseCustomizeStudio();

            // SHOT 1: MAP 1 — Dense Forest Morning + Blender AAA M24 SWS, 1P gloved hands & lush alpine fir/oak valley vista!
            var forestMap = GameConfig.GetMap("dense_forest");
            GameConfig.Profile.activeSlot = 0;
            _game.LaunchMatch(forestMap, GameModeType.BattleRoyale, TimeOfDayType.Morning, WeatherType.Clear, 1337, true, new Vector3(26f, 0f, -24f));
            _game.LocalPlayer.InputEnabled = false;
            foreach (var b in _game.Bots) b.enabled = false; // Keep QA scenes clean & undisturbed!
            float fY = TerrainWorldBuilder.Instance.SampleHeight(28f, -32f);
            // Clear elevated forest ridge overlook showing towering alpine firs, woodland oaks, golden river mist & Blender M24 SWS!
            _game.LocalPlayer.ForcePoseForQA(new Vector3(28f, fY, -32f), -52f, 5f, Stance.Crouch, false, false);
            yield return Capture("01_dense_forest_rifle.png");

            // SHOT 7 (Section 29.10 Close-Up): Dry-ground close-up of leveled notched-log Blender Cabin, crates/ammo/firepit & AAA alpine firs!
            Vector3 campCamPos = new Vector3(-24.5f, TerrainWorldBuilder.Instance.SampleHeight(-24.5f, -33.5f), -33.5f);
            _game.LocalPlayer.ForcePoseForQA(campCamPos, -135f, 2f, Stance.Crouch, false, false);
            yield return Capture("07_closeup_cabin_forest.png");

            // Automated Concealment Check (Dense Forest match vs Snow mismatch)
            var woodCamo = CamoLoadout.ForMap("dense_forest");
            var snowCamo = CamoLoadout.ForMap("snow_mountain");
            Vector3 bushSpot = new Vector3(22f, fY, -26f);
            var cMatchProne = ConcealmentSystem.Evaluate(bushSpot, Stance.Prone, 0f, woodCamo, false, false, 60f);
            var cMismatchStand = ConcealmentSystem.Evaluate(bushSpot, Stance.Stand, 4.2f, snowCamo, false, false, 60f);
            report["concealment_match_prone"] = cMatchProne.total;
            report["concealment_mismatch_stand"] = cMismatchStand.total;
            report["concealment_check_passed"] = cMatchProne.total > cMismatchStand.total + 0.30f && cMatchProne.total <= 0.941f;

            // SHOT 4: 3rd-person sunlit Prone Sniper in sculpted BDU cloth + woodland ghillie + triggered Perimeter Tripwire Flare!
            HDRPWeatherController.Instance.ApplyEnvironment(forestMap, TimeOfDayType.Day, WeatherType.Clear, 0.7f);
            Vector3 pronePos = new Vector3(16f, TerrainWorldBuilder.Instance.SampleHeight(16f, -14f), -14f);
            _game.LocalPlayer.ForcePoseForQA(pronePos, -125f, 5f, Stance.Prone, false, true);
            Vector3 flarePos = new Vector3(11f, TerrainWorldBuilder.Instance.SampleHeight(11f, -18f), -18f);
            EcologicalFoliageSystem.Instance.PlantTripwireFlare("local", flarePos, 20f);
            EcologicalFoliageSystem.Instance.TriggerTripwireFlareAt(0);
            report["tripwire_flare_planted"] = EcologicalFoliageSystem.Instance.ActiveTripwireCount > 0;
            yield return WaitFrames(10);
            report["flattened_grass_instances"] = EcologicalFoliageSystem.Instance.ActiveFlattenedGrassCount;
            yield return Capture("04_dense_forest_prone_ghillie.png");

            // SHOT 2: MAP 2 — Meadow & Countryside (rolling wildflower fields, dense hedgerows, split-rail fences, barn & VZ54 walnut rifle!)
            var meadowMap = GameConfig.GetMap("meadow_countryside");
            GameConfig.Profile.activeSlot = 1;
            GameConfig.ActiveLoadout.camo = CamoLoadout.ForMap("meadow_countryside");
            GameConfig.ActiveLoadout.rifleId = "vz54";
            GameConfig.ActiveLoadout.foliageWrap = false;
            GameConfig.ActiveLoadout.suppressor = false;
            GameConfig.ActiveLoadout.bipod = true;
            _game.LaunchMatch(meadowMap, GameModeType.BattleRoyale, TimeOfDayType.Day, WeatherType.Clear, 2026, true, new Vector3(-22f, 0f, 8f));
            _game.LocalPlayer.InputEnabled = false;
            foreach (var b in _game.Bots) b.enabled = false;
            Vector3 mPos = new Vector3(-16f, TerrainWorldBuilder.Instance.SampleHeight(-16f, 6f), 6f);
            // Look across rolling wildflower meadow, hedgerow, muddy lane & distant timber barn
            _game.LocalPlayer.ForcePoseForQA(mPos, 118f, 3f, Stance.Crouch, false, false);
            yield return Capture("02_meadow_countryside_hedgerows.png");
            // Verify smoke canister LOS obstruction on Meadow right after clean capture
            Vector3 smokePos = new Vector3(4f, TerrainWorldBuilder.Instance.SampleHeight(4f, -4f), -4f);
            EcologicalFoliageSystem.Instance.SpawnSmokeCanister(smokePos, 20f);
            yield return WaitFrames(4);
            float smokeObs = EcologicalFoliageSystem.Instance.GetFoliageObstruction(mPos + Vector3.up * 1.4f, new Vector3(22f, smokePos.y + 1.4f, -12f));
            report["smoke_los_obstruction"] = smokeObs;
            report["smoke_los_passed"] = smokeObs > 0.65f;

            // SHOT 3: MAP 3 — Snow Forest & Mountain through Machined FFP Mil-Dot Scope targeting alpine sniper with guaranteed clear LOS!
            var snowMap = GameConfig.GetMap("snow_mountain");
            GameConfig.Profile.activeSlot = 2; // Alpine Ghost + M40A3
            _game.LaunchMatch(snowMap, GameModeType.BattleRoyale, TimeOfDayType.Day, WeatherType.Snow, 4040, true, new Vector3(-34f, 0f, 32f));
            _game.LocalPlayer.InputEnabled = false;
            Vector3 sniperPos = new Vector3(44f, TerrainWorldBuilder.Instance.SampleHeight(44f, -34f), -34f);
            Vector3 targetPos = new Vector3(16f, TerrainWorldBuilder.Instance.SampleHeight(16f, 24f), 24f);
            // Dynamically pick an alpine vantage pair with verified zero terrain crest obstruction!
            Vector2[] pairs =
            {
                new Vector2(-34f, 44f), new Vector2(-10f, 92f),
                new Vector2(46f, -38f), new Vector2(12f, 18f),
                new Vector2(18f, -52f), new Vector2(-24f, -12f),
                new Vector2(-24f, 52f), new Vector2(26f, 64f),
            };
            for (int pi = 0; pi < pairs.Length; pi += 2)
            {
                Vector3 a = new Vector3(pairs[pi].x, TerrainWorldBuilder.Instance.SampleHeight(pairs[pi].x, pairs[pi].y), pairs[pi].y);
                Vector3 b = new Vector3(pairs[pi + 1].x, TerrainWorldBuilder.Instance.SampleHeight(pairs[pi + 1].x, pairs[pi + 1].y), pairs[pi + 1].y);
                bool clear = true;
                for (int s = 1; s <= 18; s++)
                {
                    float u = s / 19f;
                    Vector3 p = Vector3.Lerp(a + Vector3.up * 1.65f, b + Vector3.up * 1.10f, u);
                    if (TerrainWorldBuilder.Instance.SampleHeight(p.x, p.z) > p.y - 0.55f) { clear = false; break; }
                }
                if (clear) { sniperPos = a; targetPos = b; break; }
            }
            if (_game.Bots.Count > 0)
            {
                foreach (var b in _game.Bots) b.enabled = false; // Hold target sniper steady dead-center on FFP red crosshair!
                _game.Bots[0].transform.position = targetPos;
                _game.Bots[0].transform.rotation = Quaternion.LookRotation((sniperPos - targetPos).normalized, Vector3.up);
                _game.Bots[0].Rig?.UpdatePose(Stance.Stand, 0f, 0f, true, 0f, 1f);
                Vector3 dir = (targetPos + Vector3.up * 1.15f) - (sniperPos + Vector3.up * 1.65f);
                float yaw = Mathf.Atan2(dir.x, dir.z) * Mathf.Rad2Deg;
                float pitch = -Mathf.Asin(Mathf.Clamp(dir.y / dir.magnitude, -0.9f, 0.9f)) * Mathf.Rad2Deg;
                _game.LocalPlayer.ForcePoseForQA(sniperPos, yaw, pitch, Stance.Stand, true, false);
            }
            yield return Capture("03_snow_mountain_scope.png");

            // Ballistics Drop, Wind & Live DOPE Card Solver Verification
            Vector3 pNoWind = BallisticsSystem.SimulatePoint(Vector3.zero, Vector3.forward * 790f, Vector3.zero, 1.0f);
            Vector3 pCrossWind = BallisticsSystem.SimulatePoint(Vector3.zero, Vector3.forward * 790f, Vector3.right * 6f, 1.0f);
            BallisticsSystem.ComputeDopeHoldMils(790f, 100f, 400f, 5.0f, out float dopeDrop400, out float dopeWind400);
            report["ballistics_1s_drop_m"] = -pNoWind.y;
            report["ballistics_1s_wind_drift_m"] = pCrossWind.x;
            report["dope_400m_drop_mils"] = dopeDrop400;
            report["dope_400m_wind_mils"] = dopeWind400;
            report["dope_solver_passed"] = dopeDrop400 > 1.2f && dopeWind400 > 0.25f;
            report["ballistics_passed"] = (-pNoWind.y > 4.2f && -pNoWind.y < 5.5f && pCrossWind.x > 0.5f);
            report["heart_rate_bpm"] = _game.LocalPlayer != null ? _game.LocalPlayer.HeartRateBpm : 0f;
            HDRPWeatherController.Instance.TriggerAcousticMaskEventNow();
            report["acoustic_mask_triggered"] = HDRPWeatherController.Instance.IsAcousticMaskActive;

            // Shader Audit (ZERO missing/Hidden/InternalErrorShader materials!)
            int brokenShaders = 0;
            var brokenList = new List<string>();
            foreach (var r in FindObjectsByType<Renderer>(FindObjectsSortMode.None))
            {
                foreach (var m in r.sharedMaterials)
                {
                    if (m == null || m.shader == null || m.shader.name.Contains("InternalErrorShader"))
                    {
                        brokenShaders++;
                        if (brokenList.Count < 8) brokenList.Add($"{r.gameObject.name}:{(m == null ? "NULL" : m.name)}");
                    }
                }
            }
            report["broken_shader_materials"] = brokenShaders;
            if (brokenList.Count > 0) report["broken_shader_details"] = brokenList;
            report["avg_fps"] = _fpsSamples > 0 ? Mathf.Round(_fpsSum / _fpsSamples) : 0f;
            report["exception_count"] = _exceptionCount;
            report["exceptions"] = _exceptions;

            File.WriteAllText(Path.Combine(_outDir, "qa_report.json"), JsonConvert.SerializeObject(report, Formatting.Indented));
            Debug.Log($"[QAScreenshotRunner] Complete! Maps={GameConfig.Maps.Count}, Avg FPS={report["avg_fps"]}, BrokenShaders={brokenShaders}, Exceptions={_exceptionCount}");
            yield return WaitFrames(4);
            Application.Quit(0);
        }
    }
}
