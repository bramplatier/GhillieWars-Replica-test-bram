using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.HighDefinition;

namespace GhillieWars
{
    public class HDRPWeatherController : MonoBehaviour
    {
        public static HDRPWeatherController Instance { get; private set; }

        public Light SunLight { get; private set; }
        public HDAdditionalLightData SunHDData { get; private set; }
        public Volume GlobalVolume { get; private set; }
        public Vector3 WindVector { get; private set; } = new Vector3(2f, 0f, 0.8f);
        public float WindSpeed => WindVector.magnitude;
        public float Wetness { get; private set; }
        public float AmbientLightFactor { get; private set; } = 1f;
        public bool NvgActive { get; private set; }
        public WeatherType CurrentWeather { get; private set; } = WeatherType.Clear;
        public TimeOfDayType CurrentTime { get; private set; } = TimeOfDayType.Day;
        public bool IsAcousticMaskActive => _acousticMaskTimer > 0f;
        public string AcousticMaskLabel { get; private set; } = "";

        private ParticleSystem _rainPS;
        private ParticleSystem _snowPS;
        private Transform _followTarget;
        private Vector3 _baseWindVector = new Vector3(2f, 0f, 0.8f);
        private float _baseSunLux = 85000f;
        private float _acousticMaskTimer;
        private float _nextMaskEventTimer = 26f;
        private float _lightningFlashTimer;
        private float _pendingThunderDelay = -1f;
        private float _dynamicWeatherPhase;

        private VolumeProfile _profile;
        private VisualEnvironment _visualEnv;
        private PhysicallyBasedSky _pbsky;
        private VolumetricClouds _clouds;
        private Fog _fog;
        private Exposure _exposure;
        private Tonemapping _tonemapping;
        private ScreenSpaceAmbientOcclusion _ssao;
        private ContactShadows _contactShadows;
        private ScreenSpaceReflection _ssr;
        private Bloom _bloom;
        private ColorAdjustments _colorAdj;
        private Vignette _vignette;
        private HDShadowSettings _shadows;
        private IndirectLightingController _indirect;
        private GlobalIllumination _ssgi;
        private DepthOfField _dof;
        private ReflectionProbe _biomeProbe;
        private float _savedOutdoorEv = 12.6f;

        private void Awake()
        {
            if (Instance != null && Instance != this) { Destroy(gameObject); return; }
            Instance = this;
            EnsureLightingAndVolume();
            BuildPrecipitationSystems();
        }

        public void SetFollowTarget(Transform target) => _followTarget = target;

        private void EnsureLightingAndVolume()
        {
            SunLight = FindFirstObjectByType<Light>();
            if (SunLight == null || SunLight.type != LightType.Directional)
            {
                var sunGo = new GameObject("HDRP_DirectionalSun");
                SunLight = sunGo.AddComponent<Light>();
                SunLight.type = LightType.Directional;
            }
            SunHDData = SunLight.GetComponent<HDAdditionalLightData>();
            if (SunHDData == null) SunHDData = SunLight.gameObject.AddComponent<HDAdditionalLightData>();
            SunLight.shadows = LightShadows.Soft;
            SunLight.useColorTemperature = true;
            SunHDData.EnableShadows(true);
            SunHDData.SetShadowResolution(2048);
            SunHDData.volumetricDimmer = 1.6f;

            // Reuse existing global volume or create our own high-priority one
            var volGo = new GameObject("HDRP_GlobalAtmosphereVolume");
            volGo.transform.SetParent(transform);
            GlobalVolume = volGo.AddComponent<Volume>();
            GlobalVolume.isGlobal = true;
            GlobalVolume.priority = 100f;

            _profile = ScriptableObject.CreateInstance<VolumeProfile>();
            GlobalVolume.profile = _profile;

            _visualEnv = _profile.Add<VisualEnvironment>(true);
            _visualEnv.skyType.Override((int)SkyType.PhysicallyBased);
            _visualEnv.skyAmbientMode.Override(SkyAmbientMode.Dynamic);

            _pbsky = _profile.Add<PhysicallyBasedSky>(true);
            _pbsky.spaceEmissionMultiplier.Override(0.4f);
            _pbsky.exposure.Override(0.95f);

            _indirect = _profile.Add<IndirectLightingController>(true);
            _indirect.indirectDiffuseLightingMultiplier.Override(1.85f);
            _indirect.reflectionLightingMultiplier.Override(1.15f);

            _clouds = _profile.Add<VolumetricClouds>(true);
            _clouds.enable.Override(true);
            _clouds.bottomAltitude.Override(1200f);
            _clouds.altitudeRange.Override(2400f);

            _fog = _profile.Add<Fog>(true);
            _fog.enabled.Override(true);
            _fog.enableVolumetricFog.Override(true);
            _fog.colorMode.Override(FogColorMode.SkyColor);
            _fog.depthExtent.Override(160f);
            _fog.anisotropy.Override(0.58f);
            _fog.multipleScatteringIntensity.Override(0.45f);
            _fog.maxFogDistance.Override(2400f);

            _exposure = _profile.Add<Exposure>(true);
            _exposure.mode.Override(ExposureMode.Fixed);
            _exposure.fixedExposure.Override(12.8f);

            _tonemapping = _profile.Add<Tonemapping>(true);
            _tonemapping.mode.Override(TonemappingMode.ACES);

            _ssao = _profile.Add<ScreenSpaceAmbientOcclusion>(true);
            _ssao.intensity.Override(0.95f);
            _ssao.radius.Override(1.4f);
            _ssao.directLightingStrength.Override(0.22f);
            _ssao.specularOcclusion.Override(0.55f);

            _contactShadows = _profile.Add<ContactShadows>(true);
            _contactShadows.enable.Override(true);
            _contactShadows.length.Override(0.32f);
            _contactShadows.opacity.Override(0.82f);
            _contactShadows.maxDistance.Override(65f);
            _contactShadows.fadeDistance.Override(12f);

            _ssr = _profile.Add<ScreenSpaceReflection>(true);
            _ssr.enabled.Override(true);
            _ssr.enabledTransparent.Override(true);
            _ssr.reflectSky.Override(true);

            _bloom = _profile.Add<Bloom>(true);
            _bloom.threshold.Override(1.25f);
            _bloom.intensity.Override(0.18f);
            _bloom.scatter.Override(0.62f);

            _colorAdj = _profile.Add<ColorAdjustments>(true);
            _colorAdj.contrast.Override(10f);
            _colorAdj.saturation.Override(4f);
            _colorAdj.colorFilter.Override(Color.white);
            _colorAdj.postExposure.Override(0f);

            _vignette = _profile.Add<Vignette>(true);
            _vignette.intensity.Override(0.16f);
            _vignette.smoothness.Override(0.35f);
            _vignette.color.Override(new Color(0.02f, 0.03f, 0.02f, 1f));

            _shadows = _profile.Add<HDShadowSettings>(true);
            _shadows.maxShadowDistance.Override(280f);
            _shadows.cascadeShadowSplitCount.Override(4);
            _shadows.cascadeShadowSplit0.Override(0.045f);
            _shadows.cascadeShadowSplit1.Override(0.16f);
            _shadows.cascadeShadowSplit2.Override(0.42f);

            // HDRP 17 Screen-Space Global Illumination (SSGI — opt-in via Settings / Ultra so default High stays 120+ FPS!)
            _ssgi = _profile.Add<GlobalIllumination>(true);
            _ssgi.enable.Override(false);
            _ssgi.tracing.Override(RayCastingMode.RayMarching);
            _ssgi.rayMiss.Override(RayMarchingFallbackHierarchy.ReflectionProbesAndSky);
            _ssgi.depthBufferThickness.Override(0.12f);
            _ssgi.fullResolutionSS.Override(false);

            // Subtle lens Depth of Field (strictly OFF in gameplay, enabled in Customize Studio only!)
            _dof = _profile.Add<DepthOfField>(true);
            _dof.focusMode.Override(DepthOfFieldMode.Off);
            _dof.nearFocusStart.Override(0.1f);
            _dof.nearFocusEnd.Override(1.2f);
            _dof.farFocusStart.Override(5.2f);
            _dof.farFocusEnd.Override(18f);

            // Biome ReflectionProbe updated cleanly on each map load for authentic water & scope glass reflections
            var probeGo = new GameObject("HDRP_BiomeReflectionProbe");
            probeGo.transform.SetParent(transform);
            probeGo.transform.position = new Vector3(0f, 18f, 0f);
            _biomeProbe = probeGo.AddComponent<ReflectionProbe>();
            _biomeProbe.mode = ReflectionProbeMode.Realtime;
            _biomeProbe.refreshMode = ReflectionProbeRefreshMode.ViaScripting;
            _biomeProbe.timeSlicingMode = ReflectionProbeTimeSlicingMode.IndividualFaces;
            _biomeProbe.size = new Vector3(420f, 180f, 420f);
            _biomeProbe.resolution = 128;
        }

        private void BuildPrecipitationSystems()
        {
            // Rain streak particles
            var rainGo = new GameObject("HDRP_RainSystem");
            rainGo.transform.SetParent(transform);
            _rainPS = rainGo.AddComponent<ParticleSystem>();
            var rm = _rainPS.main;
            rm.maxParticles = 2400;
            rm.startLifetime = 1.15f;
            rm.startSpeed = 24f;
            rm.startSize = 0.055f;
            rm.startColor = new Color(0.76f, 0.84f, 0.92f, 0.42f);
            rm.simulationSpace = ParticleSystemSimulationSpace.World;
            var rem = _rainPS.emission;
            rem.rateOverTime = 0f;
            var rsh = _rainPS.shape;
            rsh.shapeType = ParticleSystemShapeType.Box;
            rsh.scale = new Vector3(44f, 1f, 44f);
            rainGo.transform.rotation = Quaternion.Euler(96f, 0f, 0f);
            var rren = _rainPS.GetComponent<ParticleSystemRenderer>();
            rren.renderMode = ParticleSystemRenderMode.Stretch;
            rren.lengthScale = 7.5f;
            rren.material = CreateParticleMat(new Color(0.82f, 0.88f, 0.96f, 0.38f));

            // Snow flake particles
            var snowGo = new GameObject("HDRP_SnowSystem");
            snowGo.transform.SetParent(transform);
            _snowPS = snowGo.AddComponent<ParticleSystem>();
            var sm = _snowPS.main;
            sm.maxParticles = 2000;
            sm.startLifetime = 6.5f;
            sm.startSpeed = 2.6f;
            sm.startSize = new ParticleSystem.MinMaxCurve(0.05f, 0.14f);
            sm.startColor = new Color(0.95f, 0.97f, 1f, 0.85f);
            sm.simulationSpace = ParticleSystemSimulationSpace.World;
            var sem = _snowPS.emission;
            sem.rateOverTime = 0f;
            var ssh = _snowPS.shape;
            ssh.shapeType = ParticleSystemShapeType.Box;
            ssh.scale = new Vector3(54f, 1f, 54f);
            snowGo.transform.rotation = Quaternion.Euler(95f, 0f, 0f);
            var sren = _snowPS.GetComponent<ParticleSystemRenderer>();
            sren.material = CreateParticleMat(new Color(0.96f, 0.98f, 1f, 0.78f));
        }

        private Material CreateParticleMat(Color col)
        {
            var m = GameConfig.CloneTemplateMaterial("HDRP_Unlit_Smoke");
            var puff = GameConfig.LoadTexture("smoke_puff");
            if (puff != null) m.SetTexture("_UnlitColorMap", puff);
            m.SetColor("_UnlitColor", col);
            return m;
        }

        public void ApplyEnvironment(MapDef map, TimeOfDayType tod, WeatherType weather, float windAngleRad = 0.65f)
        {
            CurrentTime = tod;
            CurrentWeather = weather;

            // Wind vector (stored as base so dynamic weather gusts oscillate smoothly!)
            float spd = map.windSpeed * (weather == WeatherType.HeavyRain ? 2.1f : weather == WeatherType.Rain || weather == WeatherType.Snow ? 1.45f : 1.0f);
            _baseWindVector = new Vector3(Mathf.Cos(windAngleRad) * spd, 0f, Mathf.Sin(windAngleRad) * spd);
            WindVector = _baseWindVector;
            _acousticMaskTimer = 0f;
            _pendingThunderDelay = -1f;
            _nextMaskEventTimer = (weather == WeatherType.Rain || weather == WeatherType.HeavyRain) ? 20f : 34f;
            _visualEnv.windSpeed.Override(spd * 4.5f);
            _visualEnv.windOrientation.Override(windAngleRad * Mathf.Rad2Deg);

            // Sun angle, lux, Kelvin, and Fixed EV100 tuned cleanly for physically-based HDRP sky
            float sunPitch = 36f;
            float sunYaw = 135f;
            float sunLux = 85000f;
            float kelvin = 5700f;
            float ev100 = 12.8f;
            float volDimmer = 1.6f;
            AmbientLightFactor = 1.0f;

            switch (tod)
            {
                case TimeOfDayType.Morning:
                    sunPitch = 22f; sunYaw = 124f; sunLux = 62000f; kelvin = 4350f; ev100 = 12.55f; volDimmer = 1.35f; AmbientLightFactor = 0.84f;
                    break;
                case TimeOfDayType.Day:
                    sunPitch = 42f; sunYaw = 142f; sunLux = 88000f; kelvin = 5650f; ev100 = 12.95f; volDimmer = 0.95f; AmbientLightFactor = 1.0f;
                    break;
                case TimeOfDayType.Overcast:
                    sunPitch = 36f; sunYaw = 152f; sunLux = 28000f; kelvin = 6800f; ev100 = 11.75f; volDimmer = 0.85f; AmbientLightFactor = 0.78f;
                    break;
                case TimeOfDayType.Dusk:
                    sunPitch = 15f; sunYaw = 248f; sunLux = 42000f; kelvin = 3450f; ev100 = 11.55f; volDimmer = 1.65f; AmbientLightFactor = 0.62f;
                    break;
                case TimeOfDayType.Night:
                    sunPitch = 30f; sunYaw = 215f; sunLux = 2400f; kelvin = 8400f; ev100 = 6.9f; volDimmer = 1.1f; AmbientLightFactor = 0.28f;
                    break;
            }

            if (weather == WeatherType.Overcast || weather == WeatherType.Rain || weather == WeatherType.HeavyRain)
            {
                sunLux *= weather == WeatherType.HeavyRain ? 0.36f : 0.55f;
                ev100 -= weather == WeatherType.HeavyRain ? 0.95f : 0.50f;
                AmbientLightFactor *= 0.84f;
            }

            float mfp = 265f;
            Color fogAlbedo = GameConfig.ParseHex(map.fogColor, new Color(0.76f, 0.82f, 0.82f));
            VolumetricClouds.CloudPresets preset = tod == TimeOfDayType.Overcast
                ? VolumetricClouds.CloudPresets.Overcast
                : VolumetricClouds.CloudPresets.Cloudy;
            Wetness = 0f;

            switch (weather)
            {
                case WeatherType.Clear:
                    preset = tod == TimeOfDayType.Overcast ? VolumetricClouds.CloudPresets.Overcast : VolumetricClouds.CloudPresets.Sparse;
                    mfp = tod == TimeOfDayType.Morning ? 195f : 295f;
                    break;
                case WeatherType.Overcast:
                    preset = VolumetricClouds.CloudPresets.Overcast;
                    mfp = 175f;
                    break;
                case WeatherType.Mist:
                    preset = VolumetricClouds.CloudPresets.Cloudy;
                    mfp = 72f;
                    volDimmer = Mathf.Max(volDimmer, 1.8f);
                    break;
                case WeatherType.Rain:
                    preset = VolumetricClouds.CloudPresets.Overcast;
                    mfp = 120f;
                    Wetness = 0.65f;
                    break;
                case WeatherType.HeavyRain:
                    preset = VolumetricClouds.CloudPresets.Stormy;
                    mfp = 84f;
                    Wetness = 1.0f;
                    break;
                case WeatherType.Snow:
                    preset = VolumetricClouds.CloudPresets.Cloudy;
                    mfp = 135f;
                    fogAlbedo = new Color(0.86f, 0.90f, 0.95f);
                    Wetness = 0.12f;
                    break;
            }

            if (map.hasSnowfall && weather == WeatherType.Clear)
            {
                mfp = 205f;
                preset = VolumetricClouds.CloudPresets.Cloudy;
            }

            _baseSunLux = sunLux;
            SunLight.transform.rotation = Quaternion.Euler(sunPitch, sunYaw, 0f);
            SunLight.intensity = sunLux;
            SunLight.colorTemperature = kelvin;
            SunLight.color = Color.white;
            SunHDData.volumetricDimmer = volDimmer;

            _clouds.cloudPreset = preset;
            _fog.meanFreePath.Override(mfp);
            _fog.albedo.Override(fogAlbedo);
            _fog.baseHeight.Override(map.waterLevel - 2f);
            _fog.maximumHeight.Override(74f);
            _fog.anisotropy.Override(tod == TimeOfDayType.Morning || tod == TimeOfDayType.Dusk ? 0.56f : 0.42f);

            _savedOutdoorEv = ev100;
            _exposure.fixedExposure.Override(ev100);
            _indirect.indirectDiffuseLightingMultiplier.Override(tod == TimeOfDayType.Overcast ? 2.4f : 1.95f);
            ApplyNvgFilter();

            // Precipitation emission
            var rem = _rainPS.emission;
            rem.rateOverTime = weather == WeatherType.HeavyRain ? 1800f : (weather == WeatherType.Rain ? 820f : 0f);
            var sem = _snowPS.emission;
            sem.rateOverTime = (weather == WeatherType.Snow || map.hasSnowfall) ? 360f : 0f;

            // Refresh biome reflection probe once atmosphere & terrain are ready
            if (_biomeProbe != null)
            {
                float cy = TerrainWorldBuilder.Instance != null ? TerrainWorldBuilder.Instance.SampleHeight(0f, 0f) + 12f : 12f;
                _biomeProbe.transform.position = new Vector3(0f, cy, 0f);
                _biomeProbe.RenderProbe();
            }
        }

        public void ToggleNvg()
        {
            NvgActive = !NvgActive;
            ApplyNvgFilter();
        }

        public void SetNvg(bool active)
        {
            NvgActive = active;
            ApplyNvgFilter();
        }

        public void SetVignette(float intensity)
        {
            if (_vignette != null) _vignette.intensity.Override(Mathf.Clamp01(intensity));
        }

        public void SetStudioExposure(bool studioMode)
        {
            if (_exposure != null) _exposure.fixedExposure.Override(studioMode ? 12.1f : _savedOutdoorEv);
            if (_dof != null) _dof.focusMode.Override(studioMode ? DepthOfFieldMode.Manual : DepthOfFieldMode.Off);
        }

        public void ApplyGraphicsQuality(int tier)
        {
            tier = Mathf.Clamp(tier, 0, 3);
            var cfg = GameConfig.Profile?.settings;
            if (_shadows != null)
            {
                _shadows.maxShadowDistance.Override(tier == 0 ? 110f : (tier == 1 ? 185f : (tier == 2 ? 280f : 420f)));
                _shadows.cascadeShadowSplitCount.Override(tier == 0 ? 2 : (tier == 1 ? 3 : 4));
            }
            if (SunHDData != null)
                SunHDData.SetShadowResolution(tier == 0 ? 1024 : (tier <= 2 ? 2048 : 4096));
            if (_ssao != null) _ssao.intensity.Override(tier == 0 ? 0f : (tier == 1 ? 0.65f : 0.95f));
            if (_contactShadows != null) _contactShadows.enable.Override(tier >= 1);
            if (_ssr != null) _ssr.enabled.Override(tier >= 2);
            if (_clouds != null) _clouds.enable.Override(tier >= 1);
            if (_fog != null) _fog.enableVolumetricFog.Override(tier >= 1);
            if (_ssgi != null)
            {
                bool wantGi = tier >= 2 && (cfg == null || cfg.enableSSGI);
                _ssgi.enable.Override(wantGi);
                _ssgi.fullResolutionSS.Override(tier == 3);
            }
            // Cross-platform HDRP Dynamic Resolution (STP/FSR2 compatible on Windows DX12 & Linux Vulkan!)
            Camera cam = Camera.main;
            if (cam != null)
            {
                var hdCam = cam.GetComponent<HDAdditionalCameraData>();
                if (hdCam != null) hdCam.allowDynamicResolution = cfg != null && cfg.dynamicUpscaling;
            }
        }

        private void ApplyNvgFilter()
        {
            if (_colorAdj == null) return;
            if (NvgActive)
            {
                _colorAdj.colorFilter.Override(new Color(0.32f, 1.0f, 0.42f, 1f));
                _colorAdj.postExposure.Override(CurrentTime == TimeOfDayType.Night ? 2.6f : 0.6f);
                _colorAdj.saturation.Override(-42f);
                _colorAdj.contrast.Override(24f);
            }
            else
            {
                _colorAdj.colorFilter.Override(Color.white);
                _colorAdj.postExposure.Override(0f);
                _colorAdj.saturation.Override(4f);
                _colorAdj.contrast.Override(10f);
            }
        }

        public void TriggerAcousticMaskEventNow()
        {
            bool stormMode = CurrentWeather == WeatherType.Rain || CurrentWeather == WeatherType.HeavyRain || CurrentWeather == WeatherType.Overcast;
            if (stormMode)
            {
                _lightningFlashTimer = 0.22f;
                _pendingThunderDelay = 1.15f;
            }
            else
            {
                _acousticMaskTimer = 4.0f;
                AcousticMaskLabel = "SOUND MASKED · DISTANT FLYOVER";
                SpatialAudioManager.Instance?.Play2D("flyover_distant", 0.56f, 0.03f);
            }
        }

        private void LateUpdate()
        {
            float dt = Time.deltaTime;
            if (_followTarget != null)
            {
                Vector3 p = _followTarget.position;
                if (_rainPS != null) _rainPS.transform.position = p + Vector3.up * 22f;
                if (_snowPS != null) _snowPS.transform.position = p + Vector3.up * 18f;
            }

            // Dynamic Wind Gusting & Subtle Mid-Match Atmosphere Breathing
            _dynamicWeatherPhase += dt;
            float gustMul = 1f + Mathf.Sin(_dynamicWeatherPhase * 0.24f) * 0.26f + Mathf.Sin(_dynamicWeatherPhase * 0.67f) * 0.12f;
            float dirDrift = Mathf.Sin(_dynamicWeatherPhase * 0.09f) * 14f;
            WindVector = Quaternion.Euler(0f, dirDrift, 0f) * (_baseWindVector * Mathf.Max(0.45f, gustMul));

            // Lightning flash + delayed Rolling Thunderclap OR High-Altitude Recon Flyover (Acoustic Shot Masking!)
            if (_lightningFlashTimer > 0f && SunLight != null)
            {
                _lightningFlashTimer -= dt;
                SunLight.intensity = _lightningFlashTimer > 0f ? _baseSunLux * 3.4f : _baseSunLux;
            }
            if (_pendingThunderDelay > 0f)
            {
                _pendingThunderDelay -= dt;
                if (_pendingThunderDelay <= 0f)
                {
                    _acousticMaskTimer = 3.5f;
                    AcousticMaskLabel = "SOUND MASKED · THUNDER";
                    SpatialAudioManager.Instance?.Play2D("thunder_roll", 0.78f, 0.04f);
                }
            }
            if (_acousticMaskTimer > 0f)
            {
                _acousticMaskTimer -= dt;
                if (_acousticMaskTimer <= 0f) AcousticMaskLabel = "";
            }
            if (GameBootstrap.Instance != null && GameBootstrap.Instance.CurrentScreen == AppScreen.Playing)
            {
                _nextMaskEventTimer -= dt;
                if (_nextMaskEventTimer <= 0f)
                {
                    _nextMaskEventTimer = Random.Range(32f, 54f);
                    TriggerAcousticMaskEventNow();
                }
            }
        }
    }
}
