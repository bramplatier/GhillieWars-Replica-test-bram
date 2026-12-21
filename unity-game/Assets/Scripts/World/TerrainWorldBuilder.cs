using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.HighDefinition;

namespace GhillieWars
{
    public struct HedgerowSegment
    {
        public Vector3 start;
        public Vector3 end;
        public float width;
    }

    // Marks cover meshes that high-velocity sniper rounds (7.62 NATO) can penetrate with energy loss & splinters!
    public class PenetrableCover : MonoBehaviour
    {
        public string materialType = "wood";
        public float thicknessMeters = 0.34f;
    }

    // Physical 3D cloth wind-indicator ribbon mounted on landmarks so snipers visually read crosswind!
    public class WindRibbonFlag : MonoBehaviour
    {
        private Transform[] _segs;
        private float _phase;

        public static WindRibbonFlag Create(Transform parent, Vector3 worldPos, Color fabricColor)
        {
            var root = new GameObject("TacticalWindRibbon");
            root.transform.SetParent(parent, false);
            root.transform.position = worldPos;
            var flag = root.AddComponent<WindRibbonFlag>();
            flag._phase = (worldPos.x * 0.31f + worldPos.z * 0.19f);
            flag._segs = new Transform[4];

            var mat = GameConfig.CreateSolidColorMaterial(fabricColor, 0.18f, 0f);
            Transform prev = root.transform;
            for (int i = 0; i < 4; i++)
            {
                var piv = new GameObject($"Seg_{i}").transform;
                piv.SetParent(prev, false);
                piv.localPosition = i == 0 ? Vector3.zero : new Vector3(0f, 0f, 0.30f);

                var strip = GameObject.CreatePrimitive(PrimitiveType.Cube);
                Destroy(strip.GetComponent<Collider>());
                strip.transform.SetParent(piv, false);
                strip.transform.localPosition = new Vector3(0f, 0f, 0.15f);
                strip.transform.localScale = new Vector3(0.018f, Mathf.Lerp(0.18f, 0.10f, i / 3f), 0.31f);
                strip.GetComponent<MeshRenderer>().sharedMaterial = mat;
                flag._segs[i] = piv;
                prev = piv;
            }
            return flag;
        }

        private void Update()
        {
            if (_segs == null) return;
            Vector3 wind = HDRPWeatherController.Instance != null ? HDRPWeatherController.Instance.WindVector : new Vector3(2f, 0, 0.5f);
            float spd = wind.magnitude;
            Vector3 dir = spd > 0.05f ? wind / spd : Vector3.right;
            float yaw = Mathf.Atan2(dir.x, dir.z) * Mathf.Rad2Deg;
            // Droop downward in light breeze, stretch straight horizontal in strong alpine wind!
            float liftAngle = Mathf.Lerp(56f, 4f, Mathf.Clamp01(spd / 5.5f));
            transform.rotation = Quaternion.Slerp(transform.rotation, Quaternion.Euler(liftAngle, yaw, 0f), Mathf.Min(1f, Time.deltaTime * 4f));

            float freq = 3.2f + spd * 2.1f;
            float amp = 6f + spd * 3.8f;
            for (int i = 0; i < _segs.Length; i++)
            {
                float w = Mathf.Sin(Time.time * freq - i * 1.15f + _phase) * amp * (0.55f + i * 0.25f);
                float pitch = Mathf.Cos(Time.time * (freq * 0.72f) - i * 0.85f + _phase) * (amp * 0.35f);
                _segs[i].localRotation = Quaternion.Euler(pitch, w, 0f);
            }
        }
    }

    // Bespoke hand-crafted world & terrain builder for Ghillie Wars' 3 Master Maps:
    // 1. dense_forest       — Winding river ravine, waterfall cliff, dirt footpaths, watchtower, log cabin & mossy boulders
    // 2. meadow_countryside — Rolling wildflower hills, muddy farm track, dense natural hedgerows, dry-stone walls, copses & barn
    // 3. snow_mountain      — Towering alpine ridges, snowdrifts, frosted granite boulders, mountain lodge & ranger tower
    public class TerrainWorldBuilder : MonoBehaviour
    {
        public static TerrainWorldBuilder Instance { get; private set; }

        public MapDef CurrentMap { get; private set; }
        public Terrain ActiveTerrain { get; private set; }
        public List<LadderVolume> Ladders { get; } = new List<LadderVolume>();
        public List<CoverLedge> CoverLedges { get; } = new List<CoverLedge>();
        public List<SolidObstacle> SolidObstacles { get; } = new List<SolidObstacle>();
        public List<Vector3> BoulderPositions { get; } = new List<Vector3>();
        public List<HedgerowSegment> HedgerowLines { get; } = new List<HedgerowSegment>();

        private GameObject _worldRoot;
        private Material _waterMat;
        private float _terrainOrigin;
        private float _terrainSize;
        private const float BaseOffsetY = -40f;
        private const float MaxTerrainHeight = 140f;

        private void Awake()
        {
            if (Instance != null && Instance != this) { Destroy(gameObject); return; }
            Instance = this;
        }

        public void BuildWorld(MapDef map, int matchSeed = 1337)
        {
            ClearWorld();
            CurrentMap = map;
            _worldRoot = new GameObject($"World_{map.id}");
            _worldRoot.transform.SetParent(transform);

            RegisterHedgerows(map);
            BuildNativeTerrain(map);
            BuildWaterAndWaterfall(map);
            BuildMapLandmarks(map, matchSeed);
        }

        public void ClearWorld()
        {
            Ladders.Clear();
            CoverLedges.Clear();
            SolidObstacles.Clear();
            BoulderPositions.Clear();
            HedgerowLines.Clear();
            if (_worldRoot != null) Destroy(_worldRoot);
            _worldRoot = null;
            ActiveTerrain = null;
            _waterMat = null;
        }

        private void Update()
        {
            if (_waterMat != null)
            {
                Vector2 off = new Vector2(Time.time * 0.032f, Time.time * 0.019f);
                _waterMat.SetTextureOffset("_NormalMap", off);
                _waterMat.SetTextureOffset("_BaseColorMap", off * 0.5f);
            }
        }

        private static float Hypot(float a, float b) => Mathf.Sqrt(a * a + b * b);

        // Distance from world (x, z) to a curving forest footpath or country farm lane
        public float SamplePathFactor(float x, float z)
        {
            if (CurrentMap == null) return 0f;
            if (CurrentMap.id == "meadow_countryside")
            {
                // Winding muddy countryside farm lane curving diagonally past the timber barn
                float laneZ = x * 0.42f + Mathf.Sin(x * 0.035f) * 18f - 12f;
                float d = Mathf.Abs(z - laneZ);
                return 1f - Mathf.SmoothStep(1.8f, 4.6f, d);
            }
            if (CurrentMap.id == "dense_forest")
            {
                // Curving ranger trail connecting the cabin, wooden river bridge & watchtower ridge
                float trailZ = -x * 0.36f + Mathf.Sin(x * 0.042f) * 14f - 18f;
                float d = Mathf.Abs(z - trailZ);
                return 1f - Mathf.SmoothStep(1.4f, 3.8f, d);
            }
            return 0f;
        }

        private void RegisterHedgerows(MapDef map)
        {
            if (map.id != "meadow_countryside") return;
            // Authentic European countryside hedgerows dividing rolling pastures (with tactical ambush gaps!)
            HedgerowLines.Add(new HedgerowSegment { start = new Vector3(-92f, 0f, -12f), end = new Vector3(-18f, 0f, -16f), width = 3.4f });
            HedgerowLines.Add(new HedgerowSegment { start = new Vector3(14f, 0f, 18f), end = new Vector3(96f, 0f, 26f), width = 3.6f });
            HedgerowLines.Add(new HedgerowSegment { start = new Vector3(-12f, 0f, -86f), end = new Vector3(-6f, 0f, -26f), width = 3.2f });
            HedgerowLines.Add(new HedgerowSegment { start = new Vector3(-56f, 0f, 48f), end = new Vector3(24f, 0f, 74f), width = 3.5f });
            HedgerowLines.Add(new HedgerowSegment { start = new Vector3(58f, 0f, -72f), end = new Vector3(82f, 0f, -6f), width = 3.2f });
        }

        // Smoothly levels terrain pads under architectural landmarks so cabin/barn/watchtower sit flush with zero slope clipping!
        private static float ApplyFlatPad(float h, float x, float z, float px, float pz, float padR, float blendR, float targetH)
        {
            float d = Hypot(x - px, z - pz);
            if (d >= blendR) return h;
            float t = 1f - Mathf.SmoothStep(padR, blendR, d);
            return Mathf.Lerp(h, targetH, t);
        }

        // Deterministic analytic terrain heightfield — matches terrain mesh & physics 1:1
        public float SampleHeight(float x, float z)
        {
            if (CurrentMap == null) return 0f;
            string id = CurrentMap.id;

            if (id == "snow_mountain")
            {
                float h = SampleRawSnow(x, z);
                h = ApplyFlatPad(h, x, z, -38f, 54f, 6.5f, 13.5f, SampleRawSnow(-38f, 54f));
                h = ApplyFlatPad(h, x, z, 52f, -48f, 5.2f, 11.5f, SampleRawSnow(52f, -48f));
                return h;
            }

            if (id == "meadow_countryside")
            {
                float h = SampleRawMeadow(x, z);
                h = ApplyFlatPad(h, x, z, 38f, -32f, 7.2f, 14.5f, SampleRawMeadow(38f, -32f));
                return h;
            }

            // Default: dense_forest — scenic winding river ravine + waterfall cliff shelf + layered timber ridges
            {
                float h = SampleRawForest(x, z);
                h = ApplyFlatPad(h, x, z, -34f, -44f, 6.2f, 13.5f, SampleRawForest(-34f, -44f) + 0.6f);
                h = ApplyFlatPad(h, x, z, 68f, -52f, 5.2f, 11.5f, SampleRawForest(68f, -52f));
                return h;
            }
        }

        private float SampleRawSnow(float x, float z)
        {
            float n1 = Mathf.PerlinNoise(x * 0.0105f + 33f, z * 0.0105f + 51f);
            float n2 = Mathf.PerlinNoise(x * 0.026f + 91f, z * 0.026f + 17f);
            float n3 = Mathf.PerlinNoise(x * 0.062f + 12f, z * 0.062f + 88f);
            float ridge = 1f - Mathf.Abs(n1 * 2f - 1f);
            float subRidge = 1f - Mathf.Abs(n2 * 2f - 1f);
            float bowl = Mathf.Clamp01(Hypot(x, z) / 148f);
            float crag = Mathf.Exp(-((x - 74f) * (x - 74f) + (z + 68f) * (z + 68f)) / 1400f) * 14f;
            return ridge * ridge * 24f + subRidge * 6.5f + (n3 - 0.5f) * 1.9f + bowl * bowl * 16f + crag - 7.5f;
        }

        private float SampleRawMeadow(float x, float z)
        {
            float n1 = (Mathf.PerlinNoise(x * 0.0115f + 22f, z * 0.0115f + 64f) - 0.5f) * 16.5f;
            float n2 = (Mathf.PerlinNoise(x * 0.032f + 8f, z * 0.032f + 31f) - 0.5f) * 4.2f;
            float n3 = (Mathf.PerlinNoise(x * 0.075f + 51f, z * 0.075f + 19f) - 0.5f) * 1.1f;
            float rim = Mathf.Pow(Mathf.Clamp01(Hypot(x, z) / 164f), 2.1f) * 13f;
            float laneCut = SamplePathFactor(x, z) * -0.55f;
            return n1 + n2 + n3 + rim + laneCut;
        }

        private float SampleRawForest(float x, float z)
        {
            float riverX = Mathf.Sin(z * 0.022f) * 28f - 18f;
            float distRiver = Mathf.Abs(x - riverX);
            float riverCut = Mathf.Exp(-(distRiver * distRiver) / 320f) * -6.6f;
            float cliffCove = Mathf.Exp(-((x + 62f) * (x + 62f) + (z - 22f) * (z - 22f)) / 820f) * 14.2f;
            float n1 = (Mathf.PerlinNoise(x * 0.014f + 14f, z * 0.014f + 42f) - 0.5f) * 15.0f;
            float n2 = (Mathf.PerlinNoise(x * 0.040f + 67f, z * 0.040f + 11f) - 0.5f) * 3.8f;
            float rim = Mathf.Pow(Mathf.Clamp01(Hypot(x, z) / 168f), 2.2f) * 17f;
            return n1 + n2 + riverCut + cliffCove + rim;
        }

        public Vector3 SampleNormal(float x, float z)
        {
            float e = 0.65f;
            float hL = SampleHeight(x - e, z);
            float hR = SampleHeight(x + e, z);
            float hD = SampleHeight(x, z - e);
            float hU = SampleHeight(x, z + e);
            return new Vector3(hL - hR, 2f * e, hD - hU).normalized;
        }

        public string SampleSurface(float x, float z)
        {
            if (CurrentMap == null) return "forest_moss";
            float h = SampleHeight(x, z);
            if (h <= CurrentMap.waterLevel + 0.15f) return "water";

            Vector3 n = SampleNormal(x, z);
            float slope = 1f - n.y;
            float noise = Mathf.PerlinNoise(x * 0.032f + 105f, z * 0.032f + 77f);
            float path = SamplePathFactor(x, z);

            switch (CurrentMap.id)
            {
                case "snow_mountain":
                    if (slope > 0.21f) return "stone";
                    return noise > 0.80f ? "stone" : "snow";
                case "meadow_countryside":
                    if (path > 0.45f) return "mud";
                    if (slope > 0.24f) return "stone";
                    return noise > 0.60f ? "dry_grass" : "meadow_grass";
                default: // dense_forest
                    if (h < CurrentMap.waterLevel + 1.35f || path > 0.55f) return "mud";
                    if (slope > 0.23f) return "stone";
                    if (noise < 0.38f) return "forest_moss";
                    if (noise < 0.68f) return "dry_grass";
                    return "forest_dirt";
            }
        }

        private void BuildNativeTerrain(MapDef map)
        {
            _terrainSize = map.size;
            _terrainOrigin = -_terrainSize * 0.5f;

            var td = new TerrainData();
            int res = 513;
            td.heightmapResolution = res;
            td.size = new Vector3(_terrainSize, MaxTerrainHeight, _terrainSize);

            var heights = new float[res, res];
            for (int iz = 0; iz < res; iz++)
            {
                float wz = _terrainOrigin + (iz / (float)(res - 1)) * _terrainSize;
                for (int ix = 0; ix < res; ix++)
                {
                    float wx = _terrainOrigin + (ix / (float)(res - 1)) * _terrainSize;
                    float h = SampleHeight(wx, wz);
                    heights[iz, ix] = Mathf.Clamp01((h - BaseOffsetY) / MaxTerrainHeight);
                }
            }
            td.SetHeights(0, 0, heights);

            string[] layerTex = GetBiomeLayers(map.id);
            var layers = new TerrainLayer[4];
            for (int i = 0; i < 4; i++)
            {
                var tl = new TerrainLayer();
                tl.diffuseTexture = GameConfig.LoadTexture($"{layerTex[i]}_albedo");
                tl.normalMapTexture = GameConfig.LoadTexture($"{layerTex[i]}_normal");
                tl.maskMapTexture = GameConfig.LoadTexture($"{layerTex[i]}_mask");
                tl.normalScale = 1.72f;
                tl.tileSize = new Vector2(i == 2 ? 10f : 7.2f, i == 2 ? 10f : 7.2f);
                tl.smoothness = 0.16f;
                tl.metallic = 0f;
                // Rich, grounded natural forest & countryside color balance (no sunlit bleached sandy hills!)
                if (map.id == "meadow_countryside" && i == 0)
                    tl.diffuseRemapMax = new Vector4(0.56f, 0.76f, 0.44f, 1f);
                else if (map.id == "meadow_countryside" && i == 1)
                    tl.diffuseRemapMax = new Vector4(0.50f, 0.68f, 0.42f, 1f);
                else if (map.id == "dense_forest" && i == 0)
                    tl.diffuseRemapMax = new Vector4(0.76f, 0.78f, 0.66f, 1f); // deep woodland leaf litter & humus
                else if (map.id == "dense_forest" && i == 1)
                    tl.diffuseRemapMax = new Vector4(0.48f, 0.66f, 0.38f, 1f); // shaded forest mossy glade green!
                tl.maskMapRemapMin = new Vector4(0f, 0.35f, 0f, 0.02f);
                tl.maskMapRemapMax = new Vector4(0.08f, 1.0f, 1.0f, layerTex[i] == "terrain_mud" ? 0.38f : 0.18f);
                layers[i] = tl;
            }
            td.terrainLayers = layers;

            int alphaRes = 256;
            td.alphamapResolution = alphaRes;
            var splat = new float[alphaRes, alphaRes, 4];
            for (int iz = 0; iz < alphaRes; iz++)
            {
                float wz = _terrainOrigin + (iz / (float)(alphaRes - 1)) * _terrainSize;
                for (int ix = 0; ix < alphaRes; ix++)
                {
                    float wx = _terrainOrigin + (ix / (float)(alphaRes - 1)) * _terrainSize;
                    float h = SampleHeight(wx, wz);
                    float slope = 1f - SampleNormal(wx, wz).y;
                    float n1 = Mathf.PerlinNoise(wx * 0.026f + 17f, wz * 0.026f + 91f);
                    float n2 = Mathf.PerlinNoise(wx * 0.072f + 53f, wz * 0.072f + 12f);
                    float path = SamplePathFactor(wx, wz);

                    float w0, w1, w2, w3;
                    if (map.id == "snow_mountain")
                    {
                        w0 = Mathf.SmoothStep(0.30f, 0.05f, slope); // deep alpine snow
                        w2 = Mathf.SmoothStep(0.09f, 0.28f, slope); // exposed granite rock cliffs
                        w1 = Mathf.Clamp01((n1 - 0.54f) * 2.2f) * (1f - w2) * 0.42f; // dark pine needle patches under trees
                        w3 = Mathf.Clamp01(n2 * 0.16f) * (1f - w0 * 0.6f); // thawed mud crevices
                    }
                    else if (map.id == "meadow_countryside")
                    {
                        w2 = Mathf.SmoothStep(0.15f, 0.34f, slope); // rocky outcrops
                        w3 = Mathf.Clamp01(path * 0.94f + (n2 > 0.72f ? 0.18f : 0f)); // muddy farm lane + damp loam
                        w0 = (1f - w2) * (1f - w3 * 0.85f) * Mathf.Clamp01(1.15f - n1 * 0.65f); // lush meadow pasture
                        w1 = (1f - w2) * (1f - w3 * 0.85f) * Mathf.Clamp01(n1 * 0.85f); // woodland copse floor / clover
                    }
                    else // dense_forest
                    {
                        float nearWater = 1f - Mathf.SmoothStep(map.waterLevel, map.waterLevel + 2.6f, h);
                        w2 = Mathf.SmoothStep(0.14f, 0.31f, slope); // ravine rock cliffs
                        w3 = Mathf.Clamp01(nearWater * 0.95f + path * 0.72f + (n2 > 0.66f ? 0.22f : 0f)); // river mud + ranger footpath
                        w0 = (1f - w2) * (1f - w3 * 0.72f) * Mathf.Clamp01(1.12f - n1 * 0.72f); // deep pine-needle forest floor
                        w1 = (1f - w2) * (1f - w3 * 0.72f) * Mathf.Clamp01(n1 * 0.92f); // sunlit mossy glade grass
                    }

                    float sum = Mathf.Max(0.0001f, w0 + w1 + w2 + w3);
                    splat[iz, ix, 0] = w0 / sum;
                    splat[iz, ix, 1] = w1 / sum;
                    splat[iz, ix, 2] = w2 / sum;
                    splat[iz, ix, 3] = w3 / sum;
                }
            }
            td.SetAlphamaps(0, 0, splat);

            var tGo = Terrain.CreateTerrainGameObject(td);
            tGo.name = $"HDRP_Terrain_{map.id}";
            tGo.transform.SetParent(_worldRoot.transform);
            tGo.transform.position = new Vector3(_terrainOrigin, BaseOffsetY, _terrainOrigin);
            ActiveTerrain = tGo.GetComponent<Terrain>();
            ActiveTerrain.materialTemplate = GameConfig.CloneTemplateMaterial("HDRP_TerrainLit");
            ActiveTerrain.drawInstanced = false;
            ActiveTerrain.heightmapPixelError = 2.0f;
            ActiveTerrain.basemapDistance = 1200f;
            ActiveTerrain.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.TwoSided;
            ActiveTerrain.Flush();
        }

        private string[] GetBiomeLayers(string mapId)
        {
            switch (mapId)
            {
                case "snow_mountain": return new[] { "terrain_snow", "terrain_forest", "terrain_rock", "terrain_mud" };
                case "meadow_countryside": return new[] { "terrain_meadow", "terrain_forest", "terrain_rock", "terrain_mud" };
                default: return new[] { "forest_leaves_floor", "terrain_meadow", "terrain_rock", "terrain_mud" };
            }
        }

        private void BuildWaterAndWaterfall(MapDef map)
        {
            if (map.waterLevel <= -9f) return;

            var waterGo = GameObject.CreatePrimitive(PrimitiveType.Plane);
            waterGo.name = "HDRP_ReflectiveWater";
            waterGo.transform.SetParent(_worldRoot.transform);
            waterGo.transform.position = new Vector3(0f, map.waterLevel, 0f);
            float scale = map.size * 0.1f;
            waterGo.transform.localScale = new Vector3(scale, 1f, scale);
            Destroy(waterGo.GetComponent<Collider>());

            _waterMat = GameConfig.CloneTemplateMaterial("HDRP_Lit_Water");
            var wn = GameConfig.LoadTexture("water_normals");
            if (wn != null)
            {
                _waterMat.SetTexture("_NormalMap", wn);
                _waterMat.SetTextureScale("_NormalMap", new Vector2(28f, 28f));
                _waterMat.SetFloat("_NormalScale", 0.55f);
                _waterMat.EnableKeyword("_NORMALMAP");
                _waterMat.EnableKeyword("_NORMALMAP_TANGENT_SPACE");
            }
            _waterMat.SetColor("_BaseColor", new Color(0.06f, 0.15f, 0.14f, 0.85f));
            _waterMat.SetFloat("_Smoothness", 0.94f);
            _waterMat.SetFloat("_Metallic", 0.08f);
            waterGo.GetComponent<MeshRenderer>().sharedMaterial = _waterMat;
            waterGo.GetComponent<MeshRenderer>().shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;

            if (map.hasWaterfall)
            {
                // HDRP LocalVolumetricFog hugging ONLY the river valley & waterfall cove (ridges stay razor crisp!)
                CreateRiverLocalFog(new Vector3(-18f, map.waterLevel + 4.5f, 0f), new Vector3(46f, 11f, 145f), 46f, new Color(0.84f, 0.90f, 0.90f));
                CreateRiverLocalFog(new Vector3(-48f, map.waterLevel + 6.0f, 18f), new Vector3(36f, 14f, 38f), 28f, new Color(0.88f, 0.94f, 0.96f));

                var wf = new GameObject("Waterfall_Mist");
                wf.transform.SetParent(_worldRoot.transform);
                wf.transform.position = new Vector3(-48f, map.waterLevel + 4.8f, 18f);
                var ps = wf.AddComponent<ParticleSystem>();
                var main = ps.main;
                main.maxParticles = 450;
                main.startLifetime = new ParticleSystem.MinMaxCurve(1.4f, 2.4f);
                main.startSpeed = new ParticleSystem.MinMaxCurve(2.2f, 4.5f);
                main.startSize = new ParticleSystem.MinMaxCurve(1.8f, 4.2f);
                main.startColor = new Color(0.90f, 0.94f, 0.96f, 0.32f);
                var em = ps.emission; em.rateOverTime = 75f;
                var sh = ps.shape; sh.shapeType = ParticleSystemShapeType.Box; sh.scale = new Vector3(4.5f, 7f, 2.5f);
                var ren = ps.GetComponent<ParticleSystemRenderer>();
                var sm = GameConfig.CloneTemplateMaterial("HDRP_Unlit_Smoke");
                sm.SetTexture("_UnlitColorMap", GameConfig.LoadTexture("smoke_puff"));
                sm.SetColor("_UnlitColor", new Color(0.92f, 0.95f, 0.98f, 0.34f));
                ren.material = sm;
            }
        }

        private void BuildMapLandmarks(MapDef map, int seed)
        {
            var rng = new System.Random(seed + map.id.GetHashCode());
            var rockMat = GameConfig.CreatePBRMaterial("terrain_rock", new Color(0.84f, 0.85f, 0.86f), 1.45f, 1.8f, 0.34f);
            var woodMat = GameConfig.CreatePBRMaterial("cabin_planks", new Color(0.86f, 0.82f, 0.76f), 1.35f, 1.8f, 0.28f);
            var logBarkMat = GameConfig.CreatePBRMaterial("pine_bark_real", new Color(0.84f, 0.78f, 0.72f), 1.45f, 1.4f, 0.22f);
            var snowRockMat = GameConfig.CreatePBRMaterial("terrain_snow", new Color(0.94f, 0.96f, 0.99f), 0.9f, 2.0f, 0.40f);

            // 1. Real CC0 Poly Haven Photogrammetry Boulders & Mossy Rocks (3 distinct scanned rock sets!)
            var phBoulder = GameConfig.LoadPhotogrammetryPrefab("boulder_01");
            var phMossRock1 = GameConfig.LoadPhotogrammetryPrefab("rock_moss_set_01");
            var phMossRock2 = GameConfig.LoadPhotogrammetryPrefab("rock_moss_set_02");
            int boulderCount = map.id == "snow_mountain" ? 86 : (map.id == "dense_forest" ? 68 : 42);
            for (int i = 0; i < boulderCount; i++)
            {
                float ang = (float)(rng.NextDouble() * Mathf.PI * 2f);
                float r = 16f + (float)rng.NextDouble() * (map.playableRadius - 20f);
                float bx = Mathf.Cos(ang) * r;
                float bz = Mathf.Sin(ang) * r;
                if (SamplePathFactor(bx, bz) > 0.35f) continue;

                float by = SampleHeight(bx, bz);
                if (by < map.waterLevel - 0.5f) continue;
                float rad = 1.15f + (float)rng.NextDouble() * 2.25f;

                GameObject bGo;
                GameObject srcPf = phBoulder;
                float scaleMul = 0.74f;
                if (map.id != "snow_mountain")
                {
                    if (i % 3 == 0 && phMossRock2 != null) { srcPf = phMossRock2; scaleMul = 1.45f; }
                    else if (i % 3 == 1 && phMossRock1 != null) { srcPf = phMossRock1; scaleMul = 0.80f; }
                }
                if (srcPf != null)
                {
                    bGo = Instantiate(srcPf, _worldRoot.transform);
                    bGo.name = $"PH_Boulder_{i}";
                    bGo.transform.position = new Vector3(bx, by - 0.14f, bz);
                    bGo.transform.rotation = Quaternion.Euler((float)rng.NextDouble() * 14f, (float)rng.NextDouble() * 360f, (float)rng.NextDouble() * 14f);
                    bGo.transform.localScale = Vector3.one * (rad * scaleMul);
                    var sc = bGo.AddComponent<SphereCollider>();
                    sc.center = Vector3.up * 0.55f;
                    sc.radius = 1.05f;
                }
                else
                {
                    bGo = new GameObject($"Boulder_{i}");
                    bGo.transform.SetParent(_worldRoot.transform);
                    bGo.transform.position = new Vector3(bx, by + rad * 0.24f, bz);
                    bGo.transform.rotation = Quaternion.Euler((float)rng.NextDouble() * 25f, (float)rng.NextDouble() * 360f, (float)rng.NextDouble() * 25f);
                    bGo.AddComponent<MeshFilter>().sharedMesh = ProceduralMeshFactory.BuildBoulderMesh(i % 9 + 1, rad);
                    bGo.AddComponent<MeshRenderer>().sharedMaterial = rockMat;
                    var sc = bGo.AddComponent<SphereCollider>();
                    sc.radius = rad * 0.84f;
                }

                if (map.id == "snow_mountain")
                {
                    var mfCap = bGo.GetComponentInChildren<MeshFilter>();
                    if (mfCap != null)
                    {
                        var cap = new GameObject("SnowCap");
                        cap.transform.SetParent(bGo.transform, false);
                        cap.transform.localPosition = new Vector3(0f, 0.24f, 0f);
                        cap.transform.localScale = new Vector3(0.92f, 0.56f, 0.92f);
                        cap.AddComponent<MeshFilter>().sharedMesh = mfCap.sharedMesh;
                        cap.AddComponent<MeshRenderer>().sharedMaterial = snowRockMat;
                    }
                }

                BoulderPositions.Add(new Vector3(bx, by, bz));
                SolidObstacles.Add(new SolidObstacle { center = new Vector3(bx, by, bz), radius = rad * 0.88f, height = rad * 1.4f, surface = "stone" });
                if (rad >= 1.35f && rad <= 2.4f)
                    CoverLedges.Add(new CoverLedge { position = new Vector3(bx, by + rad * 0.9f, bz), normal = Vector3.up, width = rad * 1.5f, topY = by + rad * 0.9f });
            }

            // 2. Hand-Crafted AAA Timber Landmarks + Photogrammetry Cliffs & Tactical Field Camp Props!
            switch (map.id)
            {
                case "dense_forest":
                    BuildWatchtower(new Vector3(68f, SampleHeight(68f, -52f), -52f), logBarkMat, woodMat, false, snowRockMat);
                    BuildWoodenCabin(new Vector3(-34f, SampleHeight(-34f, -44f), -44f), logBarkMat, woodMat, rockMat, 1.08f, false, snowRockMat);
                    BuildWoodenRiverBridge(new Vector3(-18f, map.waterLevel + 0.85f, 0f), woodMat);
                    WindRibbonFlag.Create(_worldRoot.transform, new Vector3(68f + 3.2f, SampleHeight(68f, -52f) + 11.4f, -52f + 3.2f), new Color(0.76f, 0.22f, 0.16f));
                    WindRibbonFlag.Create(_worldRoot.transform, new Vector3(-12f, map.waterLevel + 2.3f, 1.5f), new Color(0.74f, 0.42f, 0.16f));
                    // Dramatic photogrammetry waterfall cliff crags!
                    SpawnPhotogrammetryProp("rock_face_01", new Vector3(-54f, SampleHeight(-54f, 19f) - 1.2f, 19f), 55f, 2.25f, false);
                    SpawnPhotogrammetryProp("rock_face_01", new Vector3(-62f, SampleHeight(-62f, 28f) - 1.0f, 28f), 110f, 1.95f, false);
                    // Recon forward camp props around cabin & watchtower
                    SpawnPhotogrammetryProp("wooden_military_crate", new Vector3(-28f, SampleHeight(-28f, -41f), -41f), 28f, 1.85f);
                    SpawnPhotogrammetryProp("ammo_box", new Vector3(-27.2f, SampleHeight(-27.2f, -39.5f), -39.5f), 45f, 2.1f);
                    SpawnPhotogrammetryProp("stone_fire_pit", new Vector3(-24.5f, SampleHeight(-24.5f, -44f), -44f), 15f, 1.65f, false);
                    SpawnPhotogrammetryProp("vintage_radio_transceiver", new Vector3(-34f, SampleHeight(-34f, -44f) + 0.56f, -45.5f), 12f, 1.45f, false);
                    SpawnPhotogrammetryProp("Barrel_01", new Vector3(-26f, SampleHeight(-26f, -38.5f), -38.5f), 10f, 1.25f);
                    SpawnPhotogrammetryProp("wooden_military_crate", new Vector3(64f, SampleHeight(64f, -49f), -49f), -18f, 1.75f);
                    SpawnPhotogrammetryProp("ammo_box", new Vector3(65.5f, SampleHeight(65.5f, -48f), -48f), 14f, 2.0f);
                    break;

                case "meadow_countryside":
                    BuildWoodenCabin(new Vector3(38f, SampleHeight(38f, -32f), -32f), logBarkMat, woodMat, rockMat, 1.48f, false, snowRockMat);
                    WindRibbonFlag.Create(_worldRoot.transform, new Vector3(38f, SampleHeight(38f, -32f) + 7.2f, -32f + 4.8f), new Color(0.80f, 0.24f, 0.16f));
                    WindRibbonFlag.Create(_worldRoot.transform, new Vector3(-18f, SampleHeight(-18f, -16f) + 1.25f, -16f), new Color(0.82f, 0.62f, 0.18f));
                    SpawnPhotogrammetryProp("wooden_military_crate", new Vector3(31f, SampleHeight(31f, -27f), -27f), 22f, 1.9f);
                    SpawnPhotogrammetryProp("ammo_box", new Vector3(30f, SampleHeight(30f, -25.8f), -25.8f), -12f, 2.1f);
                    SpawnPhotogrammetryProp("wooden_ladder", new Vector3(32.1f, SampleHeight(32.1f, -31.5f), -31.5f), 90f, 2.3f, false);
                    SpawnPhotogrammetryProp("stone_fire_pit", new Vector3(26f, SampleHeight(26f, -31f), -31f), 40f, 1.65f, false);
                    SpawnPhotogrammetryProp("Barrel_01", new Vector3(29f, SampleHeight(29f, -24.5f), -24.5f), 0f, 1.28f);
                    SpawnPhotogrammetryProp("old_military_crate", new Vector3(-62f, SampleHeight(-62f, 32f), 32f), -45f, 1.32f);
                    BuildStoneWall(new Vector3(-68f, 0f, 36f), 28f, 22f, rockMat);
                    BuildStoneWall(new Vector3(54f, 0f, 62f), 24f, -35f, rockMat);
                    BuildStoneWall(new Vector3(-18f, 0f, -48f), 22f, 8f, rockMat);
                    foreach (var hr in HedgerowLines) BuildSplitRailFence(hr.start, hr.end, woodMat);
                    break;

                case "snow_mountain":
                    BuildWoodenCabin(new Vector3(-38f, SampleHeight(-38f, 54f), 54f), logBarkMat, woodMat, rockMat, 1.32f, true, snowRockMat);
                    BuildWatchtower(new Vector3(52f, SampleHeight(52f, -48f), -48f), logBarkMat, woodMat, true, snowRockMat);
                    WindRibbonFlag.Create(_worldRoot.transform, new Vector3(52f + 3.2f, SampleHeight(52f, -48f) + 11.4f, -48f + 3.2f), new Color(0.86f, 0.20f, 0.14f));
                    WindRibbonFlag.Create(_worldRoot.transform, new Vector3(-38f, SampleHeight(-38f, 54f) + 6.4f, 54f + 4.2f), new Color(0.86f, 0.20f, 0.14f));
                    // Dramatic alpine granite cliff outcrops!
                    SpawnPhotogrammetryProp("rock_face_01", new Vector3(72f, SampleHeight(72f, -64f) - 1.5f, -64f), 145f, 2.5f, false);
                    SpawnPhotogrammetryProp("rock_face_01", new Vector3(-48f, SampleHeight(-48f, -22f) - 1.2f, -22f), 25f, 2.15f, false);
                    SpawnPhotogrammetryProp("wooden_military_crate", new Vector3(-32f, SampleHeight(-32f, 50f), 50f), 34f, 1.85f);
                    SpawnPhotogrammetryProp("ammo_box", new Vector3(-31f, SampleHeight(-31f, 51.5f), 51.5f), -18f, 2.1f);
                    SpawnPhotogrammetryProp("stone_fire_pit", new Vector3(-30f, SampleHeight(-30f, 56f), 56f), 0f, 1.7f, false);
                    SpawnPhotogrammetryProp("vintage_radio_transceiver", new Vector3(-38f, SampleHeight(-38f, 54f) + 0.68f, 52.5f), 180f, 1.5f, false);
                    SpawnPhotogrammetryProp("Barrel_01", new Vector3(-29.5f, SampleHeight(-29.5f, 52.5f), 52.5f), 0f, 1.25f);
                    SpawnPhotogrammetryProp("wooden_military_crate", new Vector3(48f, SampleHeight(48f, -44f), -44f), -26f, 1.8f);
                    break;
            }
        }

        private void CreateRiverLocalFog(Vector3 pos, Vector3 size, float mfp, Color albedo)
        {
            var go = new GameObject("HDRP_LocalRiverMist");
            go.transform.SetParent(_worldRoot.transform, false);
            go.transform.position = pos;
            var lvf = go.AddComponent<LocalVolumetricFog>();
            lvf.parameters.size = size;
            lvf.parameters.meanFreePath = mfp;
            lvf.parameters.albedo = albedo;
            lvf.parameters.positiveFade = new Vector3(0.42f, 0.55f, 0.35f);
            lvf.parameters.negativeFade = new Vector3(0.42f, 0.25f, 0.35f);
        }

        private void BuildWoodenRiverBridge(Vector3 pos, Material woodMat)
        {
            var root = new GameObject("WoodenFootbridge");
            root.transform.SetParent(_worldRoot.transform);
            root.transform.position = pos;
            MakeBox(root.transform, Vector3.zero, new Vector3(13.5f, 0.24f, 3.2f), woodMat);
            MakeBox(root.transform, new Vector3(0f, 0.88f, 1.48f), new Vector3(13.5f, 0.14f, 0.14f), woodMat, false);
            MakeBox(root.transform, new Vector3(0f, 0.88f, -1.48f), new Vector3(13.5f, 0.14f, 0.14f), woodMat, false);
            for (int i = -2; i <= 2; i++)
            {
                MakeBox(root.transform, new Vector3(i * 3.1f, -1.1f, 1.45f), new Vector3(0.22f, 3.6f, 0.22f), woodMat);
                MakeBox(root.transform, new Vector3(i * 3.1f, -1.1f, -1.45f), new Vector3(0.22f, 3.6f, 0.22f), woodMat);
            }
            CoverLedges.Add(new CoverLedge { position = pos + new Vector3(0f, 0.95f, 1.48f), normal = Vector3.forward, width = 12f, topY = pos.y + 0.95f });
        }

        private void BuildSplitRailFence(Vector3 start, Vector3 end, Material woodMat)
        {
            var root = new GameObject("SplitRailFence");
            root.transform.SetParent(_worldRoot.transform);
            Vector3 seg = end - start;
            float len = seg.magnitude;
            int posts = Mathf.Max(4, Mathf.RoundToInt(len / 5.5f));
            float yaw = Mathf.Atan2(seg.x, seg.z) * Mathf.Rad2Deg;
            for (int i = 0; i < posts; i++)
            {
                float t = i / (float)(posts - 1);
                Vector3 p = Vector3.Lerp(start, end, t);
                p.y = SampleHeight(p.x, p.z);
                MakeBox(root.transform, p + Vector3.up * 0.52f, new Vector3(0.14f, 1.15f, 0.14f), woodMat);
                if (i < posts - 1)
                {
                    Vector3 pNext = Vector3.Lerp(start, end, (i + 1) / (float)(posts - 1));
                    pNext.y = SampleHeight(pNext.x, pNext.z);
                    Vector3 mid = (p + pNext) * 0.5f;
                    float segLen = Vector3.Distance(p, pNext);
                    var rail1 = MakeBox(root.transform, mid + Vector3.up * 0.85f, new Vector3(0.08f, 0.11f, segLen), woodMat, false);
                    rail1.transform.rotation = Quaternion.Euler(0f, yaw, 0f);
                    var rail2 = MakeBox(root.transform, mid + Vector3.up * 0.44f, new Vector3(0.08f, 0.11f, segLen), woodMat, false);
                    rail2.transform.rotation = Quaternion.Euler(0f, yaw, 0f);
                }
            }
        }

        private void BuildWatchtower(Vector3 pos, Material logMat, Material plankMat, bool snowRoof, Material snowMat)
        {
            var root = new GameObject("Watchtower");
            root.transform.SetParent(_worldRoot.transform);
            root.transform.position = pos;

            float h = 8.4f, w = 3.0f;
            var towerPf = GameConfig.LoadModelPrefab("Buildings/Watchtower_Ranger_AAA");
            if (towerPf != null)
            {
                var inst = Instantiate(towerPf, root.transform);
                inst.name = "AAA_RangerWatchtower";
                inst.transform.localPosition = Vector3.zero;
                inst.transform.localRotation = Quaternion.identity;
                inst.transform.localScale = Vector3.one;
                ApplyBuildingMaterials(inst, logMat, plankMat, snowMat);

                // Clean invisible physics colliders (4 posts, walkable deck, penetrable timber guardrails)
                Vector3[] corners = { new Vector3(-w, 0, -w), new Vector3(w, 0, -w), new Vector3(-w, 0, w), new Vector3(w, 0, w) };
                foreach (var c in corners) MakeInvisibleCollider(root.transform, c + Vector3.up * (h * 0.5f), new Vector3(0.40f, h, 0.40f), true);
                MakeInvisibleCollider(root.transform, new Vector3(0f, h, 0f), new Vector3(w * 2.35f, 0.26f, w * 2.35f), true);
                MakeInvisibleCollider(root.transform, new Vector3(0f, h + 0.72f, w * 1.05f), new Vector3(w * 2.15f, 0.85f, 0.22f), true);
                MakeInvisibleCollider(root.transform, new Vector3(0f, h + 0.72f, -w * 1.05f), new Vector3(w * 2.15f, 0.85f, 0.22f), true);
                MakeInvisibleCollider(root.transform, new Vector3(w * 1.05f, h + 0.72f, 0f), new Vector3(0.22f, 0.85f, w * 2.15f), true);
                MakeInvisibleCollider(root.transform, new Vector3(-w * 1.05f, h + 0.72f, 0f), new Vector3(0.22f, 0.85f, w * 2.15f), true);
                if (snowRoof)
                {
                    var s1 = MakeBox(root.transform, new Vector3(-1.85f, h + 3.58f, 0f), new Vector3(4.3f, 0.16f, w * 2.48f), snowMat, false);
                    s1.transform.localRotation = Quaternion.Euler(0, 0, 22f);
                    var s2 = MakeBox(root.transform, new Vector3(1.85f, h + 3.58f, 0f), new Vector3(4.3f, 0.16f, w * 2.48f), snowMat, false);
                    s2.transform.localRotation = Quaternion.Euler(0, 0, -22f);
                }
            }
            else
            {
                Vector3[] corners = { new Vector3(-w, 0, -w), new Vector3(w, 0, -w), new Vector3(-w, 0, w), new Vector3(w, 0, w) };
                foreach (var c in corners) MakeBox(root.transform, c + Vector3.up * (h * 0.5f), new Vector3(0.32f, h, 0.32f), logMat);
                MakeBox(root.transform, new Vector3(0f, h, 0f), new Vector3(w * 2.25f, 0.28f, w * 2.25f), plankMat);
                MakeBox(root.transform, new Vector3(0f, h + 3.1f, 0f), new Vector3(w * 2.4f, 0.22f, w * 2.4f), plankMat);
            }

            Ladders.Add(new LadderVolume { bottom = pos + new Vector3(0f, 0f, w * 1.25f), height = h + 0.6f, facingNormal = Vector3.forward });
            CoverLedges.Add(new CoverLedge { position = pos + new Vector3(0f, h + 1.15f, 0f), normal = Vector3.up, width = w * 2f, topY = pos.y + h + 1.15f });
        }

        private void BuildWoodenCabin(Vector3 pos, Material logMat, Material plankMat, Material stoneMat, float scale, bool snowRoof, Material snowMat)
        {
            var root = new GameObject("Cabin");
            root.transform.SetParent(_worldRoot.transform);
            root.transform.position = pos;
            root.transform.localScale = Vector3.one * scale;

            float sx = 7.4f, sz = 6.2f, h = 3.4f;
            var cabinPf = GameConfig.LoadModelPrefab("Buildings/Cabin_Timber_AAA");
            if (cabinPf != null)
            {
                var inst = Instantiate(cabinPf, root.transform);
                inst.name = "AAA_LogCabin";
                inst.transform.localPosition = Vector3.zero;
                inst.transform.localRotation = Quaternion.identity;
                inst.transform.localScale = Vector3.one;
                ApplyBuildingMaterials(inst, logMat, plankMat, stoneMat);

                // Enterable cabin colliders (open doorway on +Z, open sniper firing windows on +/-X, penetrable timber walls!)
                MakeInvisibleCollider(root.transform, new Vector3(0f, 0.24f, 0f), new Vector3(sx + 0.6f, 0.52f, sz + 0.6f), false);
                MakeInvisibleCollider(root.transform, new Vector3(0f, h * 0.52f, -sz * 0.5f), new Vector3(sx + 0.4f, h, 0.34f), true);
                // Front wall piers around central doorway
                MakeInvisibleCollider(root.transform, new Vector3(-sx * 0.33f, h * 0.52f, sz * 0.5f), new Vector3(sx * 0.40f, h, 0.34f), true);
                MakeInvisibleCollider(root.transform, new Vector3(sx * 0.33f, h * 0.52f, sz * 0.5f), new Vector3(sx * 0.40f, h, 0.34f), true);
                // Side walls split below & above sniper window sill so players can fire cleanly out of windows!
                foreach (float sideX in new[] { -sx * 0.5f, sx * 0.5f })
                {
                    MakeInvisibleCollider(root.transform, new Vector3(sideX, 0.92f, 0f), new Vector3(0.34f, 1.12f, sz), true);
                    MakeInvisibleCollider(root.transform, new Vector3(sideX, 3.05f, 0f), new Vector3(0.34f, 0.90f, sz), true);
                    MakeInvisibleCollider(root.transform, new Vector3(sideX, 2.04f, -sz * 0.32f), new Vector3(0.34f, 1.15f, sz * 0.38f), true);
                    MakeInvisibleCollider(root.transform, new Vector3(sideX, 2.04f,  sz * 0.32f), new Vector3(0.34f, 1.15f, sz * 0.38f), true);
                    CoverLedges.Add(new CoverLedge { position = pos + new Vector3(sideX * scale, 1.54f * scale, 0f), normal = Vector3.up, width = 1.5f * scale, topY = pos.y + 1.54f * scale });
                }
                if (snowRoof)
                {
                    var s1 = MakeBox(root.transform, new Vector3(-sx * 0.27f, h + 1.02f, 0f), new Vector3(sx * 0.66f, 0.16f, sz + 1.3f), snowMat, false);
                    s1.transform.localRotation = Quaternion.Euler(0, 0, 28f);
                    var s2 = MakeBox(root.transform, new Vector3( sx * 0.27f, h + 1.02f, 0f), new Vector3(sx * 0.66f, 0.16f, sz + 1.3f), snowMat, false);
                    s2.transform.localRotation = Quaternion.Euler(0, 0, -28f);
                }
            }
            else
            {
                MakeBox(root.transform, new Vector3(0, 0.25f, 0), new Vector3(sx + 0.5f, 0.5f, sz + 0.5f), stoneMat);
                MakeBox(root.transform, new Vector3(-sx * 0.5f, h * 0.5f, 0), new Vector3(0.32f, h, sz), logMat);
                MakeBox(root.transform, new Vector3(sx * 0.5f, h * 0.5f, 0), new Vector3(0.32f, h, sz), logMat);
                MakeBox(root.transform, new Vector3(0, h * 0.5f, -sz * 0.5f), new Vector3(sx, h, 0.32f), logMat);
                MakeBox(root.transform, new Vector3(-sx * 0.32f, h * 0.5f, sz * 0.5f), new Vector3(sx * 0.36f, h, 0.32f), logMat);
                MakeBox(root.transform, new Vector3(sx * 0.32f, h * 0.5f, sz * 0.5f), new Vector3(sx * 0.36f, h, 0.32f), logMat);
            }
        }

        private static void ApplyBuildingMaterials(GameObject inst, Material logMat, Material plankMat, Material stoneMat)
        {
            foreach (var r in inst.GetComponentsInChildren<MeshRenderer>(true))
            {
                var src = r.sharedMaterials;
                var mapped = new Material[src.Length];
                for (int i = 0; i < src.Length; i++)
                {
                    string n = src[i] != null ? src[i].name : "";
                    if (n.Contains("Stone")) mapped[i] = stoneMat;
                    else if (n.Contains("Plank")) mapped[i] = plankMat;
                    else mapped[i] = logMat;
                }
                r.sharedMaterials = mapped;
            }
        }

        private void MakeInvisibleCollider(Transform parent, Vector3 localPos, Vector3 size, bool penetrableWood)
        {
            var go = new GameObject("Collider");
            go.transform.SetParent(parent, false);
            go.transform.localPosition = localPos;
            var bc = go.AddComponent<BoxCollider>();
            bc.size = size;
            if (penetrableWood)
            {
                var pen = go.AddComponent<PenetrableCover>();
                pen.materialType = "wood";
                pen.thicknessMeters = Mathf.Min(size.x, Mathf.Min(size.y, size.z));
            }
        }

        private void BuildStoneWall(Vector3 center, float length, float yawDeg, Material rockMat)
        {
            var root = new GameObject("StoneWall");
            root.transform.SetParent(_worldRoot.transform);
            Vector3 dir = Quaternion.Euler(0, yawDeg, 0) * Vector3.right;
            int segs = Mathf.Max(3, Mathf.RoundToInt(length / 3.2f));
            for (int i = 0; i < segs; i++)
            {
                float t = (i / (float)(segs - 1) - 0.5f) * length;
                Vector3 p = center + dir * t;
                p.y = SampleHeight(p.x, p.z) + 0.62f;
                var b = MakeBox(root.transform, p, new Vector3(3.3f, 1.25f, 0.72f), rockMat);
                b.transform.rotation = Quaternion.Euler(0, yawDeg, 0);
                CoverLedges.Add(new CoverLedge { position = p + Vector3.up * 0.62f, normal = Vector3.up, width = 3.2f, topY = p.y + 0.62f });
            }
        }

        private void SpawnPhotogrammetryProp(string id, Vector3 pos, float yawDeg, float scale, bool addCoverCollider = true)
        {
            var pf = GameConfig.LoadPhotogrammetryPrefab(id);
            if (pf == null) return;
            var go = Instantiate(pf, _worldRoot.transform);
            go.name = $"PH_{id}";
            go.transform.position = pos;
            go.transform.rotation = Quaternion.Euler(0f, yawDeg, 0f);
            go.transform.localScale = Vector3.one * scale;
            if (addCoverCollider)
            {
                var bc = go.AddComponent<BoxCollider>();
                bc.center = Vector3.up * 0.35f;
                bc.size = new Vector3(0.95f, 0.72f, 0.65f);
                CoverLedges.Add(new CoverLedge { position = pos + Vector3.up * (0.72f * scale), normal = Vector3.up, width = 1.6f * scale, topY = pos.y + 0.72f * scale });
            }
        }

        private GameObject MakeBox(Transform parent, Vector3 localPos, Vector3 size, Material mat, bool solid = true)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
            go.transform.SetParent(parent, false);
            go.transform.localPosition = localPos;
            go.transform.localScale = size;
            go.GetComponent<MeshRenderer>().sharedMaterial = mat;
            if (!solid) Destroy(go.GetComponent<Collider>());
            else if (parent != null && (parent.name == "Cabin" || parent.name == "Watchtower" || parent.name == "WoodenFootbridge" || parent.name == "SplitRailFence"))
            {
                var pen = go.AddComponent<PenetrableCover>();
                pen.materialType = "wood";
                pen.thicknessMeters = Mathf.Min(size.x, Mathf.Min(size.y, size.z));
            }
            return go;
        }
    }
}
