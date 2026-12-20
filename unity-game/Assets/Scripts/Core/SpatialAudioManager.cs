using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace GhillieWars
{
    public class SpatialAudioManager : MonoBehaviour
    {
        public static SpatialAudioManager Instance { get; private set; }

        private readonly Dictionary<string, AudioClip> _clips = new Dictionary<string, AudioClip>();
        private readonly List<AudioSource> _pool = new List<AudioSource>();
        private readonly List<AudioLowPassFilter> _poolLpf = new List<AudioLowPassFilter>();
        private AudioReverbZone _reverbZone;
        private int _poolCursor;

        private AudioSource _ambientBirds;
        private AudioSource _ambientRain;
        private AudioSource _ambientWaterfall;
        private AudioSource _ui2D;

        private float _rainMaskingFactor;

        private static readonly string[] ClipNames =
        {
            "bipod_deploy", "birds_ambient", "bolt_close", "bolt_cycle", "bolt_open",
            "brass_clink", "breath_exhale", "breath_inhale", "bullet_whizz", "bush_rustle",
            "flare_ignite", "flyover_distant", "footstep_grass", "footstep_leaves", "footstep_metal",
            "footstep_mud", "footstep_sand", "footstep_snow", "footstep_stone", "footstep_water",
            "footstep_wood", "headshot_confirm", "heartbeat_thump", "hit_confirm", "m40_shot",
            "mag_in", "mag_out", "pebble_clink", "rain_loop", "ribbon_chime", "rifle_echo_urban",
            "rifle_shot", "rifle_suppressed", "scope_click", "smoke_hiss", "thunder_roll",
            "trinket_find", "twig_snap", "uav_ping", "vault_cloth", "vz54_shot",
            "waterfall_loop", "wood_penetration"
        };

        private void Awake()
        {
            if (Instance != null && Instance != this) { Destroy(gameObject); return; }
            Instance = this;

            foreach (string name in ClipNames)
            {
                var clip = Resources.Load<AudioClip>($"Audio/{name}");
                if (clip != null) _clips[name] = clip;
            }

            for (int i = 0; i < 24; i++)
            {
                var go = new GameObject($"SFX_{i}");
                go.transform.SetParent(transform);
                var src = go.AddComponent<AudioSource>();
                src.spatialBlend = 1f;
                src.rolloffMode = AudioRolloffMode.Logarithmic;
                src.minDistance = 2.5f;
                src.maxDistance = 280f;
                src.dopplerLevel = 0.15f;
                src.playOnAwake = false;
                var lpf = go.AddComponent<AudioLowPassFilter>();
                lpf.cutoffFrequency = 22000f;
                _pool.Add(src);
                _poolLpf.Add(lpf);
            }

            var revGo = new GameObject("EnvReverbZone");
            revGo.transform.SetParent(transform);
            _reverbZone = revGo.AddComponent<AudioReverbZone>();
            _reverbZone.minDistance = 500f;
            _reverbZone.maxDistance = 1200f;
            _reverbZone.reverbPreset = AudioReverbPreset.Forest;

            _ui2D = gameObject.AddComponent<AudioSource>();
            _ui2D.spatialBlend = 0f;
            _ui2D.playOnAwake = false;

            _ambientBirds = CreateLoop("Ambient_Birds", 0f);
            _ambientRain = CreateLoop("Ambient_Rain", 0f);
            _ambientWaterfall = CreateLoop("Ambient_Waterfall", 1f);
            _ambientWaterfall.minDistance = 12f;
            _ambientWaterfall.maxDistance = 140f;
        }

        private AudioSource CreateLoop(string goName, float spatial)
        {
            var go = new GameObject(goName);
            go.transform.SetParent(transform);
            var s = go.AddComponent<AudioSource>();
            s.loop = true;
            s.spatialBlend = spatial;
            s.playOnAwake = false;
            return s;
        }

        public float RainMaskingFactor => _rainMaskingFactor;

        public void ConfigureAmbience(MapDef map, WeatherType weather, TimeOfDayType tod)
        {
            AudioListener.volume = GameConfig.Profile?.settings?.masterVolume ?? 0.85f;
            if (_reverbZone != null)
            {
                if (map.id == "snow_mountain") _reverbZone.reverbPreset = AudioReverbPreset.Mountains;
                else if (map.id == "meadow_countryside") _reverbZone.reverbPreset = AudioReverbPreset.Plain;
                else _reverbZone.reverbPreset = AudioReverbPreset.Forest;
            }
            bool hasBirds = map.id != "snow_mountain" && tod != TimeOfDayType.Night && weather != WeatherType.HeavyRain;
            if (hasBirds && _clips.TryGetValue("birds_ambient", out var birds))
            {
                _ambientBirds.clip = birds;
                _ambientBirds.volume = weather == WeatherType.Rain ? 0.08f : 0.22f;
                if (!_ambientBirds.isPlaying) _ambientBirds.Play();
            }
            else _ambientBirds.Stop();

            _rainMaskingFactor = weather == WeatherType.HeavyRain ? 0.62f : (weather == WeatherType.Rain ? 0.36f : 0f);
            if ((weather == WeatherType.Rain || weather == WeatherType.HeavyRain) && _clips.TryGetValue("rain_loop", out var rain))
            {
                _ambientRain.clip = rain;
                _ambientRain.volume = weather == WeatherType.HeavyRain ? 0.55f : 0.30f;
                if (!_ambientRain.isPlaying) _ambientRain.Play();
            }
            else _ambientRain.Stop();

            if (map.hasWaterfall && _clips.TryGetValue("waterfall_loop", out var wf))
            {
                _ambientWaterfall.transform.position = new Vector3(-48f, 4f, 18f);
                _ambientWaterfall.clip = wf;
                _ambientWaterfall.volume = 0.52f;
                if (!_ambientWaterfall.isPlaying) _ambientWaterfall.Play();
            }
            else _ambientWaterfall.Stop();
        }

        public void Play2D(string clipName, float volume = 0.7f, float pitchJitter = 0.04f)
        {
            if (!_clips.TryGetValue(clipName, out var clip)) return;
            _ui2D.pitch = 1f + Random.Range(-pitchJitter, pitchJitter);
            _ui2D.PlayOneShot(clip, Mathf.Clamp01(volume));
        }

        public void Play3D(string clipName, Vector3 worldPos, float volume = 0.8f, float maxDist = 120f, float pitchJitter = 0.08f)
        {
            if (!_clips.TryGetValue(clipName, out var clip) || _pool.Count == 0) return;
            int idx = _poolCursor++ % _pool.Count;
            var src = _pool[idx];
            var lpf = _poolLpf[idx];
            src.transform.position = worldPos;
            src.maxDistance = maxDist;
            src.minDistance = Mathf.Max(2f, maxDist * 0.04f);
            src.pitch = 1f + Random.Range(-pitchJitter, pitchJitter);

            // Real raycast-based 3D audio occlusion behind walls, boulders & hills!
            float occAtten = 1f;
            float cutoff = 22000f;
            bool doOcc = GameConfig.Profile?.settings?.audioOcclusion ?? true;
            Camera cam = Camera.main;
            if (doOcc && cam != null)
            {
                Vector3 ear = cam.transform.position;
                Vector3 toSrc = worldPos - ear;
                float d = toSrc.magnitude;
                if (d > 3f && Physics.Raycast(ear, toSrc / d, out RaycastHit hit, d - 1.2f))
                {
                    if (hit.collider.GetComponent<SniperHitbox>() == null)
                    {
                        occAtten = 0.56f;
                        cutoff = 1650f; // muffled low-pass behind solid cover/hill!
                    }
                }
            }
            if (lpf != null) lpf.cutoffFrequency = cutoff;
            src.volume = Mathf.Clamp01(volume * occAtten);
            src.clip = clip;
            src.Play();
        }

        public void PlayFootstep(string surface, Vector3 worldPos, Stance stance, float speedNorm)
        {
            string clip = "footstep_grass";
            switch (surface)
            {
                case "forest_dirt":
                case "forest_moss": clip = Random.value > 0.45f ? "footstep_leaves" : "footstep_grass"; break;
                case "mud": clip = "footstep_mud"; break;
                case "sand": clip = "footstep_sand"; break;
                case "snow": clip = "footstep_snow"; break;
                case "water": clip = "footstep_water"; break;
                case "wood": clip = "footstep_wood"; break;
                case "rust": clip = "footstep_metal"; break;
                case "stone":
                case "concrete":
                case "rubble": clip = "footstep_stone"; break;
            }
            float stanceMul = stance == Stance.Prone ? 0.34f : (stance == Stance.Crouch || stance == Stance.Kneel ? 0.58f : 1.0f);
            float vol = Mathf.Clamp(0.45f * stanceMul * (0.55f + 0.55f * speedNorm) * (1f - _rainMaskingFactor * 0.35f), 0.08f, 0.78f);
            Play3D(clip, worldPos, vol, 36f * stanceMul + 10f, 0.12f);
        }

        public void PlayRifleShot(Vector3 worldPos, bool suppressed, bool isEchoBiome, string rifleId = "m24")
        {
            string main = suppressed ? "rifle_suppressed"
                : (rifleId == "m40a3" ? "m40_shot" : (rifleId == "vz54" ? "vz54_shot" : "rifle_shot"));
            float maxDist = suppressed ? 115f : 380f;
            float vol = suppressed ? 0.65f : 0.96f;

            // Realistic speed-of-sound delay (~343 m/s) for distant shots (Arma Reforger / Tarkov style:
            // supersonic crack arrives BEFORE the distant muzzle boom!)
            float soundDelay = 0f;
            Camera cam = Camera.main;
            if (cam != null)
            {
                float d = Vector3.Distance(cam.transform.position, worldPos);
                if (d > 22f) soundDelay = Mathf.Min(1.6f, d / 343f);
            }

            if (soundDelay > 0.04f)
                StartCoroutine(DelayedShotReport(main, worldPos, vol, maxDist, soundDelay, !suppressed && isEchoBiome));
            else
            {
                Play3D(main, worldPos, vol, maxDist, 0.04f);
                if (!suppressed && isEchoBiome)
                    StartCoroutine(DelayedEcho(worldPos, 0.24f, 0.42f));
            }
        }

        private IEnumerator DelayedShotReport(string clip, Vector3 pos, float vol, float maxDist, float delay, bool withEcho)
        {
            yield return new WaitForSeconds(delay);
            Play3D(clip, pos, vol, maxDist, 0.04f);
            if (withEcho)
            {
                yield return new WaitForSeconds(0.24f);
                Play3D("rifle_echo_urban", pos, 0.40f, 340f, 0.06f);
            }
        }

        private IEnumerator DelayedEcho(Vector3 pos, float delay, float vol)
        {
            yield return new WaitForSeconds(delay);
            Play3D("rifle_echo_urban", pos, vol, 340f, 0.06f);
        }
    }
}
