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
            if (Time.unscaledDeltaTime > 0.0001f)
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
            yield return WaitFrames(28); // Let HDRP TAA, volumetric fog & shadows converge crisply
            string fullPath = Path.Combine(_outDir, filename);
            ScreenCapture.CaptureScreenshot(fullPath);
            yield return WaitFrames(6);
        }

        private IEnumerator RunSequence()
        {
            Screen.SetResolution(1280, 720, false);
            yield return WaitFrames(20);

            var report = new Dictionary<string, object>();

            // SHOT 6 first: Main Menu & 5P Lobby over live HDRP Forest Ravine Morning backdrop
            _game.SelectedMapId = "forest_ravine";
            _game.SelectedTime = TimeOfDayType.Morning;
            _game.SelectedWeather = WeatherType.Clear;
            _game.PreviewMenuBackdrop("forest_ravine");
            _game.MainCam.transform.position = new Vector3(36f, TerrainWorldBuilder.Instance.SampleHeight(36f, -34f) + 11f, -34f);
            _game.MainCam.transform.LookAt(new Vector3(-18f, TerrainWorldBuilder.Instance.SampleHeight(-18f, 6f) + 2f, 6f));
            yield return Capture("06_main_menu_lobby.png");

            // SHOT 5: 3D Customize Studio (lit with front key + rim light, multi-layer 5-zone ghillie & wrapped rifle)
            GameConfig.Profile.activeSlot = 0; // Woodland Recon
            _game.OpenCustomizeStudio();
            yield return Capture("05_customize_studio_ghillie.png");
            _game.CloseCustomizeStudio();

            // SHOT 1: Forest Ravine Morning — golden morning sunbeams, lush pine/oak canopy, ferns, bushes & river!
            var forestMap = GameConfig.GetMap("forest_ravine");
            _game.LaunchMatch(forestMap, GameModeType.BattleRoyale, TimeOfDayType.Morning, WeatherType.Clear, 1337, true, new Vector3(26f, 0f, -24f));
            _game.LocalPlayer.InputEnabled = false;
            float fY = TerrainWorldBuilder.Instance.SampleHeight(22f, -26f);
            _game.LocalPlayer.ForcePoseForQA(new Vector3(22f, fY, -26f), -68f, 3f, Stance.Crouch, false, false);
            yield return Capture("01_forest_ravine_morning.png");

            // Automated Concealment & Interactive Foliage Check in Forest Ravine
            var woodCamo = CamoLoadout.ForMap("forest_ravine");
            var snowCamo = CamoLoadout.ForMap("snow_mountains");
            Vector3 bushSpot = new Vector3(22f, fY, -26f);
            var cMatchProne = ConcealmentSystem.Evaluate(bushSpot, Stance.Prone, 0f, woodCamo, false, false, 60f);
            var cMismatchStand = ConcealmentSystem.Evaluate(bushSpot, Stance.Stand, 4.2f, snowCamo, false, false, 60f);
            report["concealment_match_prone"] = cMatchProne.total;
            report["concealment_mismatch_stand"] = cMismatchStand.total;
            report["concealment_check_passed"] = cMatchProne.total > cMismatchStand.total + 0.30f && cMatchProne.total <= 0.941f;

            // SHOT 2: 3rd-person sunlit Prone Sniper in matching woodland ghillie nestled in lush grass & ferns!
            HDRPWeatherController.Instance.ApplyEnvironment(forestMap, TimeOfDayType.Day, WeatherType.Clear, 0.7f);
            Vector3 pronePos = new Vector3(10f, TerrainWorldBuilder.Instance.SampleHeight(10f, -8f), -8f);
            _game.LocalPlayer.ForcePoseForQA(pronePos, -135f, 6f, Stance.Prone, false, true);
            yield return WaitFrames(10);
            report["flattened_grass_instances"] = EcologicalFoliageSystem.Instance.ActiveFlattenedGrassCount;
            yield return Capture("02_forest_prone_ghillie_conceal.png");

            // SHOT 3: Destroyed City Overcast — enterable ruins, burned truck wreck, sandbag nest & billowing smoke canister!
            var cityMap = GameConfig.GetMap("destroyed_city");
            _game.LaunchMatch(cityMap, GameModeType.BattleRoyale, TimeOfDayType.Overcast, WeatherType.Clear, 2026, true, new Vector3(22f, 0f, 26f));
            _game.LocalPlayer.InputEnabled = false;
            Vector3 smokePos = new Vector3(6f, TerrainWorldBuilder.Instance.SampleHeight(6f, 10f), 10f);
            EcologicalFoliageSystem.Instance.SpawnSmokeCanister(smokePos, 25f);
            yield return WaitFrames(18);
            float smokeObs = EcologicalFoliageSystem.Instance.GetFoliageObstruction(new Vector3(20f, smokePos.y + 1.5f, 24f), new Vector3(-6f, smokePos.y + 1.5f, -4f));
            report["smoke_los_obstruction"] = smokeObs;
            report["smoke_los_passed"] = smokeObs > 0.65f;
            _game.LocalPlayer.ForcePoseForQA(new Vector3(20f, TerrainWorldBuilder.Instance.SampleHeight(20f, 24f), 24f), -138f, 3f, Stance.Stand, false, false);
            yield return Capture("03_destroyed_city_smoke.png");

            // SHOT 4: Snow Mountains — Clean Mil-Dot Scope view with live rangefinder, snowfall & alpine sniper target!
            var snowMap = GameConfig.GetMap("snow_mountains");
            _game.LaunchMatch(snowMap, GameModeType.BattleRoyale, TimeOfDayType.Day, WeatherType.Snow, 4040, true, new Vector3(0f, 0f, -48f));
            _game.LocalPlayer.InputEnabled = false;
            Vector3 sniperPos = new Vector3(0f, TerrainWorldBuilder.Instance.SampleHeight(0f, -48f), -48f);
            if (_game.Bots.Count > 0)
            {
                Vector3 targetPos = new Vector3(6f, TerrainWorldBuilder.Instance.SampleHeight(6f, 32f), 32f);
                _game.Bots[0].transform.position = targetPos;
                _game.Bots[0].Rig?.UpdatePose(Stance.Crouch, 0f, 0f, true, 0f, 1f);
                Vector3 dir = (targetPos + Vector3.up * 0.95f) - (sniperPos + Vector3.up * 1.12f);
                float yaw = Mathf.Atan2(dir.x, dir.z) * Mathf.Rad2Deg;
                float pitch = -Mathf.Asin(Mathf.Clamp(dir.y / dir.magnitude, -0.9f, 0.9f)) * Mathf.Rad2Deg;
                _game.LocalPlayer.ForcePoseForQA(sniperPos, yaw, pitch, Stance.Crouch, true, false);
            }
            yield return Capture("04_snow_mountains_scope.png");

            // SHOT 7: Misty Swamp — Real CC0 Poly Haven photogrammetry fallen trunks, moss rocks, ferns, shrubs & reflective marsh!
            var swampMap = GameConfig.GetMap("swamp");
            _game.LaunchMatch(swampMap, GameModeType.BattleRoyale, TimeOfDayType.Morning, WeatherType.Mist, 7777, true, new Vector3(-34f, 0f, 22f));
            _game.LocalPlayer.InputEnabled = false;
            float swY = Mathf.Max(swampMap.waterLevel + 0.4f, TerrainWorldBuilder.Instance.SampleHeight(-34f, 22f));
            _game.LocalPlayer.ForcePoseForQA(new Vector3(-34f, swY, 22f), 118f, 3f, Stance.Crouch, false, false);
            yield return Capture("07_misty_swamp_photogrammetry.png");

            // Ballistics Drop & Wind Verification
            Vector3 pNoWind = BallisticsSystem.SimulatePoint(Vector3.zero, Vector3.forward * 790f, Vector3.zero, 1.0f);
            Vector3 pCrossWind = BallisticsSystem.SimulatePoint(Vector3.zero, Vector3.forward * 790f, Vector3.right * 6f, 1.0f);
            report["ballistics_1s_drop_m"] = -pNoWind.y;
            report["ballistics_1s_wind_drift_m"] = pCrossWind.x;
            report["ballistics_passed"] = (-pNoWind.y > 4.2f && -pNoWind.y < 5.5f && pCrossWind.x > 0.5f);

            // Shader Audit (confirm ZERO missing/Hidden/InternalErrorShader materials!)
            int brokenShaders = 0;
            foreach (var r in FindObjectsByType<Renderer>(FindObjectsSortMode.None))
            {
                foreach (var m in r.sharedMaterials)
                {
                    if (m == null || m.shader == null || m.shader.name.Contains("InternalErrorShader")) brokenShaders++;
                }
            }
            report["broken_shader_materials"] = brokenShaders;
            report["avg_fps"] = _fpsSamples > 0 ? Mathf.Round(_fpsSum / _fpsSamples) : 0f;
            report["exception_count"] = _exceptionCount;
            report["exceptions"] = _exceptions;

            File.WriteAllText(Path.Combine(_outDir, "qa_report.json"), JsonConvert.SerializeObject(report, Formatting.Indented));
            Debug.Log($"[QAScreenshotRunner] Complete! Avg FPS={report["avg_fps"]}, BrokenShaders={brokenShaders}, Exceptions={_exceptionCount}");
            yield return WaitFrames(4);
            Application.Quit(0);
        }
    }
}
