using System.Collections.Generic;
using UnityEngine;

namespace GhillieWars
{
    public class TerrainWorldBuilder : MonoBehaviour
    {
        public static TerrainWorldBuilder Instance { get; private set; }

        public MapDef CurrentMap { get; private set; }
        public Terrain ActiveTerrain { get; private set; }
        public List<LadderVolume> Ladders { get; } = new List<LadderVolume>();
        public List<CoverLedge> CoverLedges { get; } = new List<CoverLedge>();
        public List<SolidObstacle> SolidObstacles { get; } = new List<SolidObstacle>();
        public List<Vector3> BoulderPositions { get; } = new List<Vector3>();
        public List<Transform> ShootingTargets { get; } = new List<Transform>();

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
            ShootingTargets.Clear();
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

        // Deterministic analytic terrain heightfield — matches terrain mesh & physics exactly
        public float SampleHeight(float x, float z)
        {
            if (CurrentMap == null) return 0f;
            string id = CurrentMap.id;

            if (id == "shooting_range")
            {
                float berm = Mathf.Clamp01((Mathf.Abs(x) - 34f) / 48f) * 16f;
                float gentle = Mathf.Sin(z * 0.011f) * 0.9f + Mathf.Cos(x * 0.035f) * 0.5f;
                return gentle + berm;
            }
            if (id == "destroyed_city")
            {
                float dCenter = Hypot(x, z);
                float plazaFlat = Mathf.SmoothStep(0f, 1f, Mathf.Clamp01((dCenter - 58f) / 68f));
                float n1 = Mathf.PerlinNoise(x * 0.015f + 41f, z * 0.015f + 19f) * 2f - 1f;
                float n2 = Mathf.PerlinNoise(x * 0.048f + 13f, z * 0.048f + 77f) * 2f - 1f;
                // Shell craters in NW park
                float crater = Mathf.Exp(-((x + 76f) * (x + 76f) + (z + 66f) * (z + 66f)) / 95f) * -2.6f;
                float crater2 = Mathf.Exp(-((x - 16f) * (x - 16f) + (z - 12f) * (z - 12f)) / 52f) * -1.4f;
                return plazaFlat * (n1 * 8.5f + n2 * 2.2f) + crater + crater2;
            }
            if (id == "factory_desert")
            {
                float d = Hypot(x, z);
                float flat = Mathf.SmoothStep(0f, 1f, Mathf.Clamp01((d - 64f) / 60f));
                float n = (Mathf.PerlinNoise(x * 0.016f + 7f, z * 0.016f + 29f) - 0.5f) * 18f;
                return flat * n;
            }
            if (id == "snow_mountains")
            {
                float n1 = Mathf.PerlinNoise(x * 0.011f + 33f, z * 0.011f + 51f);
                float n2 = Mathf.PerlinNoise(x * 0.028f + 91f, z * 0.028f + 17f);
                float ridge = 1f - Mathf.Abs(n1 * 2f - 1f);
                float bowl = Mathf.Clamp01(Hypot(x, z) / 145f);
                return ridge * ridge * 24f + (n2 - 0.5f) * 7.5f + bowl * bowl * 14f - 6f;
            }
            if (id == "coast_dunes")
            {
                float slopeToSea = Mathf.SmoothStep(-85f, 75f, x) * 13.5f - 4.2f;
                float dune = Mathf.Sin(x * 0.055f + Mathf.PerlinNoise(x * 0.02f + 4f, z * 0.02f + 8f) * 3.2f) * 2.8f;
                float roll = (Mathf.PerlinNoise(x * 0.024f + 12f, z * 0.024f + 45f) - 0.5f) * 6.5f;
                return slopeToSea + (x > -22f ? dune + roll : roll * 0.25f);
            }
            if (id == "meadows")
            {
                float n1 = (Mathf.PerlinNoise(x * 0.013f + 22f, z * 0.013f + 64f) - 0.5f) * 15f;
                float n2 = (Mathf.PerlinNoise(x * 0.036f + 8f, z * 0.036f + 31f) - 0.5f) * 3.8f;
                return n1 + n2;
            }
            if (id == "swamp")
            {
                float n1 = Mathf.PerlinNoise(x * 0.018f + 51f, z * 0.018f + 83f);
                float n2 = Mathf.PerlinNoise(x * 0.045f + 12f, z * 0.045f + 29f);
                float islets = (n1 - 0.44f) * 5.2f + (n2 - 0.5f) * 1.4f;
                float rim = Mathf.Pow(Mathf.Clamp01(Hypot(x, z) / 155f), 2.0f) * 6.5f;
                return islets + rim;
            }
            if (id == "rocky_mountains")
            {
                float n1 = Mathf.PerlinNoise(x * 0.012f + 11f, z * 0.012f + 71f);
                float n2 = Mathf.PerlinNoise(x * 0.031f + 43f, z * 0.031f + 19f);
                float crag = 1f - Mathf.Abs(n1 * 2f - 1f);
                float ridge2 = 1f - Mathf.Abs(n2 * 2f - 1f);
                float valley = Mathf.Clamp01(Hypot(x, z) / 140f);
                return crag * crag * 28f + ridge2 * 8.5f + valley * valley * 16f - 8f;
            }

            // Default: forest_ravine & tutorial — scenic winding ravine + waterfall cliff shelf + ridges
            {
                float riverX = Mathf.Sin(z * 0.024f) * 26f - 18f;
                float distRiver = Mathf.Abs(x - riverX);
                float riverCut = Mathf.Exp(-(distRiver * distRiver) / 310f) * -6.4f;
                float cliffCove = Mathf.Exp(-((x + 62f) * (x + 62f) + (z - 22f) * (z - 22f)) / 780f) * 13.5f;
                float n1 = (Mathf.PerlinNoise(x * 0.015f + 14f, z * 0.015f + 42f) - 0.5f) * 14.5f;
                float n2 = (Mathf.PerlinNoise(x * 0.042f + 67f, z * 0.042f + 11f) - 0.5f) * 3.6f;
                float rim = Mathf.Pow(Mathf.Clamp01(Hypot(x, z) / 162f), 2.2f) * 16f;
                return n1 + n2 + riverCut + cliffCove + rim;
            }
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
            if (CurrentMap == null) return "dry_grass";
            float h = SampleHeight(x, z);
            if (h <= CurrentMap.waterLevel + 0.15f) return "water";

            Vector3 n = SampleNormal(x, z);
            float slope = 1f - n.y;
            float noise = Mathf.PerlinNoise(x * 0.032f + 105f, z * 0.032f + 77f);

            switch (CurrentMap.id)
            {
                case "snow_mountains":
                    if (slope > 0.22f) return "stone";
                    return noise > 0.78f ? "stone" : "snow";
                case "destroyed_city":
                    if (Hypot(x, z) < 76f) return noise > 0.45f ? "rubble" : "concrete";
                    return noise > 0.52f ? "dry_grass" : "forest_dirt";
                case "factory_desert":
                    if (Hypot(x, z) < 72f) return noise > 0.65f ? "concrete" : "rubble";
                    return "sand";
                case "coast_dunes":
                    if (h < 2.2f) return "sand";
                    return noise > 0.46f ? "dry_grass" : "sand";
                case "meadows":
                    if (slope > 0.24f) return "stone";
                    return noise > 0.62f ? "dry_grass" : "meadow_grass";
                case "swamp":
                    if (h < CurrentMap.waterLevel + 0.85f) return "mud";
                    return noise > 0.48f ? "forest_moss" : "mud";
                case "rocky_mountains":
                    if (slope > 0.16f || h > 14f) return "stone";
                    return noise > 0.55f ? "stone" : "forest_dirt";
                case "shooting_range":
                    return Mathf.Abs(x) < 16f ? "meadow_grass" : "dry_grass";
                default: // forest_ravine
                    if (h < CurrentMap.waterLevel + 1.35f) return "mud";
                    if (slope > 0.23f) return "stone";
                    if (noise < 0.34f) return "forest_moss";
                    if (noise < 0.66f) return "dry_grass";
                    return "forest_dirt";
            }
        }

        private void BuildNativeTerrain(MapDef map)
        {
            _terrainSize = map.size;
            _terrainOrigin = -_terrainSize * 0.5f;

            var td = new TerrainData();
            int res = map.id == "shooting_range" ? 257 : 513;
            td.heightmapResolution = res;
            td.size = new Vector3(_terrainSize, MaxTerrainHeight, _terrainSize);

            // Heightmap [y(z), x]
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

            // 4-Layer PBR TerrainLayers matching the biome (matte tactile normals & crevices!)
            string[] layerTex = GetBiomeLayers(map.id);
            var layers = new TerrainLayer[4];
            for (int i = 0; i < 4; i++)
            {
                var tl = new TerrainLayer();
                tl.diffuseTexture = GameConfig.LoadTexture($"{layerTex[i]}_albedo");
                tl.normalMapTexture = GameConfig.LoadTexture($"{layerTex[i]}_normal");
                tl.maskMapTexture = GameConfig.LoadTexture($"{layerTex[i]}_mask");
                tl.normalScale = 1.65f;
                tl.tileSize = new Vector2(i == 2 ? 10f : 7.5f, i == 2 ? 10f : 7.5f);
                tl.smoothness = 0.16f;
                tl.metallic = 0f;
                tl.maskMapRemapMin = new Vector4(0f, 0.35f, 0f, 0.02f);
                tl.maskMapRemapMax = new Vector4(0.08f, 1.0f, 1.0f, layerTex[i] == "terrain_mud" ? 0.36f : 0.18f);
                layers[i] = tl;
            }
            td.terrainLayers = layers;

            // Splat alphamap (organic slope + elevation + noise blending — zero harsh tiles!)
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
                    float n1 = Mathf.PerlinNoise(wx * 0.028f + 17f, wz * 0.028f + 91f);
                    float n2 = Mathf.PerlinNoise(wx * 0.075f + 53f, wz * 0.075f + 12f);

                    float w0 = 0.6f, w1 = 0.25f, w2 = 0.1f, w3 = 0.05f;
                    if (map.id == "snow_mountains")
                    {
                        w0 = Mathf.SmoothStep(0.32f, 0.06f, slope); // snow
                        w2 = Mathf.SmoothStep(0.10f, 0.30f, slope); // rock
                        w1 = Mathf.Clamp01((n1 - 0.55f) * 2.2f) * (1f - w2) * 0.45f; // pine forest patches
                        w3 = Mathf.Clamp01(n2 * 0.18f);
                    }
                    else if (map.id == "destroyed_city")
                    {
                        float urban = 1f - Mathf.SmoothStep(58f, 112f, Hypot(wx, wz));
                        w0 = urban * Mathf.Lerp(0.55f, 0.90f, n1); // weathered concrete
                        w1 = urban * Mathf.Lerp(0.45f, 0.10f, n1) + 0.14f * n2; // shattered rubble
                        w3 = (1f - urban) * 0.90f; // overgrown forest park ONLY outside city plaza
                        w2 = Mathf.Clamp01(slope * 2.5f);
                    }
                    else if (map.id == "coast_dunes")
                    {
                        float beach = 1f - Mathf.SmoothStep(0.5f, 4.2f, h);
                        w0 = Mathf.Clamp01(beach + (1f - n1) * 0.55f); // sand
                        w1 = Mathf.Clamp01((1f - beach) * n1 * 1.1f); // dune grass
                        w2 = Mathf.SmoothStep(0.14f, 0.32f, slope); // coastal rock
                        w3 = Mathf.Clamp01((1f - beach) * n2 * 0.35f);
                    }
                    else
                    {
                        float nearWater = 1f - Mathf.SmoothStep(map.waterLevel, map.waterLevel + 2.6f, h);
                        w2 = Mathf.SmoothStep(0.14f, 0.32f, slope); // rock cliffs
                        w3 = Mathf.Clamp01(nearWater * 0.95f + (n2 > 0.65f ? 0.22f : 0f)); // mud / damp earth
                        w0 = (1f - w2) * (1f - w3 * 0.7f) * Mathf.Clamp01(1.1f - n1 * 0.75f); // primary biome floor
                        w1 = (1f - w2) * (1f - w3 * 0.7f) * Mathf.Clamp01(n1 * 0.95f); // secondary grass/meadow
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
            ActiveTerrain.drawInstanced = false; // Ensures immediate high-res 4-layer splat & normal map rendering on runtime TerrainData!
            ActiveTerrain.heightmapPixelError = 2.0f;
            ActiveTerrain.basemapDistance = 1200f;
            ActiveTerrain.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.TwoSided;
            ActiveTerrain.Flush();
        }

        private string[] GetBiomeLayers(string mapId)
        {
            switch (mapId)
            {
                case "snow_mountains": return new[] { "terrain_snow", "terrain_forest", "terrain_rock", "terrain_mud" };
                case "meadows": return new[] { "terrain_meadow", "terrain_forest", "terrain_rock", "terrain_mud" };
                case "factory_desert": return new[] { "terrain_sand", "terrain_concrete", "terrain_rock", "terrain_rubble" };
                case "coast_dunes": return new[] { "terrain_sand", "terrain_meadow", "terrain_rock", "terrain_mud" };
                case "destroyed_city": return new[] { "terrain_concrete", "terrain_rubble", "terrain_rock", "terrain_forest" };
                case "swamp": return new[] { "terrain_mud", "terrain_forest", "terrain_rock", "terrain_meadow" };
                case "rocky_mountains": return new[] { "terrain_rock", "terrain_forest", "terrain_mud", "terrain_meadow" };
                default: return new[] { "terrain_forest", "terrain_meadow", "terrain_rock", "terrain_mud" };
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
            _waterMat.SetColor("_BaseColor", map.id == "coast_dunes"
                ? new Color(0.06f, 0.21f, 0.28f, 0.86f)
                : new Color(0.07f, 0.15f, 0.14f, 0.84f));
            _waterMat.SetFloat("_Smoothness", 0.94f);
            _waterMat.SetFloat("_Metallic", 0.08f);
            waterGo.GetComponent<MeshRenderer>().sharedMaterial = _waterMat;
            waterGo.GetComponent<MeshRenderer>().shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;

            if (map.hasWaterfall)
            {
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
            var rockMat = GameConfig.CreatePBRMaterial("terrain_rock", new Color(0.84f, 0.85f, 0.86f), 1.4f, 1.8f, 0.36f);
            var woodMat = GameConfig.CreatePBRMaterial("terrain_wood", new Color(0.86f, 0.82f, 0.76f), 1.2f, 2.2f, 0.34f);
            var concreteMat = GameConfig.CreatePBRMaterial("terrain_concrete", new Color(0.95f, 0.94f, 0.90f), 1.45f, 3.8f, 0.24f);
            var rubbleMat = GameConfig.CreatePBRMaterial("terrain_rubble", new Color(0.92f, 0.88f, 0.84f), 1.55f, 3.4f, 0.22f);
            var rustMat = GameConfig.CreatePBRMaterial("terrain_rust", new Color(0.82f, 0.76f, 0.72f), 1.35f, 2.0f, 0.45f);
            var snowRockMat = GameConfig.CreatePBRMaterial("terrain_snow", new Color(0.94f, 0.96f, 0.99f), 0.9f, 2.0f, 0.42f);

            // Real CC0 Photogrammetry Boulders & Mossy Rocks (Poly Haven boulder_01 & rock_moss_set_01!)
            var phBoulder = GameConfig.LoadPhotogrammetryPrefab("boulder_01");
            var phMossRock = GameConfig.LoadPhotogrammetryPrefab("rock_moss_set_01");
            int boulderCount = map.id == "snow_mountains" || map.id == "rocky_mountains" ? 78 : (map.id == "shooting_range" ? 28 : 54);
            for (int i = 0; i < boulderCount; i++)
            {
                float ang = (float)(rng.NextDouble() * Mathf.PI * 2f);
                float r = map.id == "shooting_range"
                    ? 46f + (float)rng.NextDouble() * 140f
                    : 18f + (float)rng.NextDouble() * (map.playableRadius - 22f);
                float bx = Mathf.Cos(ang) * r;
                float bz = Mathf.Sin(ang) * r;
                if (map.id == "destroyed_city" && Hypot(bx, bz) < 42f) continue;

                float by = SampleHeight(bx, bz);
                if (by < map.waterLevel - 0.5f) continue;
                float rad = 1.15f + (float)rng.NextDouble() * 2.15f;

                GameObject bGo;
                GameObject srcPf = (i % 2 == 0 && phMossRock != null) ? phMossRock : phBoulder;
                if (srcPf != null)
                {
                    bGo = Instantiate(srcPf, _worldRoot.transform);
                    bGo.name = $"PH_Boulder_{i}";
                    bGo.transform.position = new Vector3(bx, by - 0.12f, bz);
                    bGo.transform.rotation = Quaternion.Euler((float)rng.NextDouble() * 14f, (float)rng.NextDouble() * 360f, (float)rng.NextDouble() * 14f);
                    bGo.transform.localScale = Vector3.one * (rad * 0.72f);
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
                    var mf = bGo.AddComponent<MeshFilter>();
                    mf.sharedMesh = ProceduralMeshFactory.BuildBoulderMesh(i % 9 + 1, rad);
                    var mr = bGo.AddComponent<MeshRenderer>();
                    mr.sharedMaterial = rockMat;
                    var sc = bGo.AddComponent<SphereCollider>();
                    sc.radius = rad * 0.84f;
                }

                if (map.id == "snow_mountains")
                {
                    var mfCap = bGo.GetComponentInChildren<MeshFilter>();
                    if (mfCap != null)
                    {
                        var cap = new GameObject("SnowCap");
                        cap.transform.SetParent(bGo.transform, false);
                        cap.transform.localPosition = new Vector3(0f, 0.24f, 0f);
                        cap.transform.localScale = new Vector3(0.92f, 0.55f, 0.92f);
                        cap.AddComponent<MeshFilter>().sharedMesh = mfCap.sharedMesh;
                        cap.AddComponent<MeshRenderer>().sharedMaterial = snowRockMat;
                    }
                }

                BoulderPositions.Add(new Vector3(bx, by, bz));
                SolidObstacles.Add(new SolidObstacle { center = new Vector3(bx, by, bz), radius = rad * 0.88f, height = rad * 1.4f, surface = "stone" });
                if (rad >= 1.35f && rad <= 2.4f)
                    CoverLedges.Add(new CoverLedge { position = new Vector3(bx, by + rad * 0.9f, bz), normal = Vector3.up, width = rad * 1.5f, topY = by + rad * 0.9f });
            }

            // Map-specific architecture & tactical strongpoints
            switch (map.id)
            {
                case "forest_ravine":
                case "tutorial":
                    BuildWatchtower(new Vector3(68f, SampleHeight(68f, -52f), -52f), woodMat);
                    BuildWoodenCabin(new Vector3(-34f, SampleHeight(-34f, -44f), -44f), woodMat, rockMat);
                    break;

                case "meadows":
                    BuildWoodenCabin(new Vector3(38f, SampleHeight(38f, -32f), -32f), woodMat, rockMat, 1.45f);
                    BuildStoneWall(new Vector3(-68f, 0f, 36f), 26f, 22f, rockMat);
                    BuildStoneWall(new Vector3(54f, 0f, 62f), 22f, -35f, rockMat);
                    break;

                case "snow_mountains":
                    BuildWoodenCabin(new Vector3(-38f, SampleHeight(-38f, 54f), 54f), woodMat, concreteMat, 1.3f);
                    BuildWatchtower(new Vector3(52f, SampleHeight(52f, -48f), -48f), woodMat);
                    break;

                case "factory_desert":
                    BuildRuinedBuilding(new Vector3(18f, SampleHeight(18f, -18f), -18f), 18f, 14f, 9f, concreteMat, rubbleMat, rustMat, true);
                    BuildRuinedBuilding(new Vector3(-52f, SampleHeight(-52f, 34f), 34f), 14f, 12f, 7.5f, concreteMat, rubbleMat, rustMat, true);
                    BuildFuelSilo(new Vector3(-58f, SampleHeight(-58f, 40f), 40f), 4.2f, 11f, rustMat);
                    BuildFuelSilo(new Vector3(-47f, SampleHeight(-47f, 44f), 44f), 4.2f, 11f, rustMat);
                    break;

                case "coast_dunes":
                    BuildConcreteBunker(new Vector3(-28f, SampleHeight(-28f, 28f), 28f), concreteMat);
                    BuildConcreteBunker(new Vector3(44f, SampleHeight(44f, -46f), -46f), concreteMat);
                    break;

                case "destroyed_city":
                    BuildDestroyedCity(concreteMat, rubbleMat, rustMat, woodMat);
                    break;

                case "swamp":
                    BuildSwampBoardwalks(woodMat);
                    SpawnPhotogrammetryProp("old_military_crate", new Vector3(-42f, SampleHeight(-42f, 26f), 26f), 25f, 1.3f);
                    SpawnPhotogrammetryProp("Barrel_01", new Vector3(-39f, SampleHeight(-39f, 28f), 28f), 0f, 1.25f);
                    break;

                case "rocky_mountains":
                    BuildWatchtower(new Vector3(14f, SampleHeight(14f, -68f), -68f), woodMat);
                    SpawnPhotogrammetryProp("old_military_crate", new Vector3(18f, SampleHeight(18f, -64f), -64f), 40f, 1.35f);
                    break;

                case "shooting_range":
                    BuildShootingRange(woodMat, concreteMat, rustMat);
                    break;
            }
        }

        private void BuildWatchtower(Vector3 pos, Material woodMat)
        {
            var root = new GameObject("Watchtower");
            root.transform.SetParent(_worldRoot.transform);
            root.transform.position = pos;

            float h = 8.4f, w = 3.2f;
            Vector3[] corners = { new Vector3(-w, 0, -w), new Vector3(w, 0, -w), new Vector3(-w, 0, w), new Vector3(w, 0, w) };
            foreach (var c in corners)
                MakeBox(root.transform, c + Vector3.up * (h * 0.5f), new Vector3(0.32f, h, 0.32f), woodMat);

            // Platform deck & sniper railings (chest-high bracing ledges!)
            MakeBox(root.transform, new Vector3(0f, h, 0f), new Vector3(w * 2.25f, 0.28f, w * 2.25f), woodMat);
            MakeBox(root.transform, new Vector3(0f, h + 1.0f, w * 1.05f), new Vector3(w * 2.1f, 0.95f, 0.16f), woodMat);
            MakeBox(root.transform, new Vector3(0f, h + 1.0f, -w * 1.05f), new Vector3(w * 2.1f, 0.95f, 0.16f), woodMat);
            MakeBox(root.transform, new Vector3(w * 1.05f, h + 1.0f, 0f), new Vector3(0.16f, 0.95f, w * 2.1f), woodMat);
            MakeBox(root.transform, new Vector3(-w * 1.05f, h + 1.0f, 0f), new Vector3(0.16f, 0.95f, w * 2.1f), woodMat);
            // Sloped roof
            MakeBox(root.transform, new Vector3(0f, h + 3.1f, 0f), new Vector3(w * 2.4f, 0.22f, w * 2.4f), woodMat);

            // Climbable wooden ladder on +Z face
            for (int r = 0; r < 16; r++)
                MakeBox(root.transform, new Vector3(0f, 0.5f + r * 0.52f, w * 1.15f), new Vector3(0.85f, 0.08f, 0.08f), woodMat, false);

            Ladders.Add(new LadderVolume { bottom = pos + new Vector3(0f, 0f, w * 1.25f), height = h + 0.6f, facingNormal = Vector3.forward });
            CoverLedges.Add(new CoverLedge { position = pos + new Vector3(0f, h + 1.45f, 0f), normal = Vector3.up, width = w * 2f, topY = pos.y + h + 1.45f });
        }

        private void BuildWoodenCabin(Vector3 pos, Material woodMat, Material stoneMat, float scale = 1f)
        {
            var root = new GameObject("Cabin");
            root.transform.SetParent(_worldRoot.transform);
            root.transform.position = pos;
            float sx = 7.5f * scale, sz = 6.2f * scale, h = 3.6f * scale;
            MakeBox(root.transform, new Vector3(0, 0.25f, 0), new Vector3(sx + 0.5f, 0.5f, sz + 0.5f), stoneMat);
            // Four walls with doorway + sniper windows
            MakeBox(root.transform, new Vector3(-sx * 0.5f, h * 0.5f, 0), new Vector3(0.32f, h, sz), woodMat);
            MakeBox(root.transform, new Vector3(sx * 0.5f, h * 0.5f, 0), new Vector3(0.32f, h, sz), woodMat);
            MakeBox(root.transform, new Vector3(0, h * 0.5f, -sz * 0.5f), new Vector3(sx, h, 0.32f), woodMat);
            MakeBox(root.transform, new Vector3(-sx * 0.32f, h * 0.5f, sz * 0.5f), new Vector3(sx * 0.36f, h, 0.32f), woodMat);
            MakeBox(root.transform, new Vector3(sx * 0.32f, h * 0.5f, sz * 0.5f), new Vector3(sx * 0.36f, h, 0.32f), woodMat);
            // Pitched roof planes
            var r1 = MakeBox(root.transform, new Vector3(-sx * 0.26f, h + 1.1f, 0), new Vector3(sx * 0.65f, 0.22f, sz + 0.8f), woodMat);
            r1.transform.localRotation = Quaternion.Euler(0, 0, 26f);
            var r2 = MakeBox(root.transform, new Vector3(sx * 0.26f, h + 1.1f, 0), new Vector3(sx * 0.65f, 0.22f, sz + 0.8f), woodMat);
            r2.transform.localRotation = Quaternion.Euler(0, 0, -26f);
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

        private void BuildFuelSilo(Vector3 pos, float radius, float height, Material rustMat)
        {
            var cyl = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            cyl.name = "FuelSilo";
            cyl.transform.SetParent(_worldRoot.transform);
            cyl.transform.position = pos + Vector3.up * (height * 0.5f);
            cyl.transform.localScale = new Vector3(radius * 2f, height * 0.5f, radius * 2f);
            cyl.GetComponent<MeshRenderer>().sharedMaterial = rustMat;
            SolidObstacles.Add(new SolidObstacle { center = pos, radius = radius, height = height, surface = "rust" });
        }

        private void BuildConcreteBunker(Vector3 pos, Material concreteMat)
        {
            var root = new GameObject("CoastalBunker");
            root.transform.SetParent(_worldRoot.transform);
            root.transform.position = pos;
            MakeBox(root.transform, new Vector3(0, 0.25f, 0), new Vector3(8.2f, 0.5f, 6.4f), concreteMat);
            MakeBox(root.transform, new Vector3(0, 3.0f, 0), new Vector3(8.6f, 0.55f, 6.8f), concreteMat);
            MakeBox(root.transform, new Vector3(-3.9f, 1.55f, 0), new Vector3(0.55f, 2.6f, 6.4f), concreteMat);
            MakeBox(root.transform, new Vector3(3.9f, 1.55f, 0), new Vector3(0.55f, 2.6f, 6.4f), concreteMat);
            // Front pillbox slit
            MakeBox(root.transform, new Vector3(0, 0.85f, -3.0f), new Vector3(7.4f, 1.2f, 0.55f), concreteMat);
            MakeBox(root.transform, new Vector3(0, 2.45f, -3.0f), new Vector3(7.4f, 0.7f, 0.55f), concreteMat);
            CoverLedges.Add(new CoverLedge { position = pos + new Vector3(0, 1.45f, -3.0f), normal = Vector3.back, width = 7f, topY = pos.y + 1.45f });
        }

        private void BuildDestroyedCity(Material concreteMat, Material rubbleMat, Material rustMat, Material woodMat)
        {
            // Enterable Central Ruined Hotel & flanking Apartments with sniper windows, rebar parapets & ladders
            BuildRuinedBuilding(new Vector3(0f, SampleHeight(0f, -26f), -26f), 19f, 15f, 10.5f, concreteMat, rubbleMat, rustMat, true);
            BuildRuinedBuilding(new Vector3(40f, SampleHeight(40f, 18f), 18f), 16f, 13f, 8.8f, concreteMat, rubbleMat, rustMat, true);
            BuildRuinedBuilding(new Vector3(-42f, SampleHeight(-42f, 22f), 22f), 15f, 12f, 8.2f, concreteMat, rubbleMat, rustMat, true);
            BuildRuinedBuilding(new Vector3(-36f, SampleHeight(-36f, -58f), -58f), 14f, 12f, 7.6f, concreteMat, rubbleMat, rustMat, false);
            BuildRuinedBuilding(new Vector3(48f, SampleHeight(48f, -54f), -54f), 15f, 12f, 7.8f, concreteMat, rubbleMat, rustMat, false);

            // Multi-part burned military truck wrecks (hollow cab + pillars + cargo bed + tires)
            BuildBurnedTruckWreck(new Vector3(-12f, SampleHeight(-12f, 6f), 6f), 28f, rustMat);
            BuildBurnedTruckWreck(new Vector3(24f, SampleHeight(24f, -4f), -4f), -135f, rustMat);
            BuildBurnedTruckWreck(new Vector3(-22f, SampleHeight(-22f, -20f), -20f), 85f, rustMat);

            // Curved tactical sandbag sniper nests
            BuildSandbagNest(new Vector3(14f, SampleHeight(14f, 14f), 14f), 215f, rubbleMat);
            BuildSandbagNest(new Vector3(-18f, SampleHeight(-18f, 32f), 32f), 32f, rubbleMat);
            BuildSandbagNest(new Vector3(4f, SampleHeight(4f, -6f), -6f), 180f, rubbleMat);

            // Real CC0 Photogrammetry Concrete Road Barriers, Military Crates, Barrels & Streetlamps!
            SpawnPhotogrammetryProp("concrete_road_barrier", new Vector3(8f, SampleHeight(8f, 22f), 22f), 18f, 1.15f);
            SpawnPhotogrammetryProp("concrete_road_barrier", new Vector3(-6f, SampleHeight(-6f, 24f), 24f), -22f, 1.15f);
            SpawnPhotogrammetryProp("concrete_road_barrier", new Vector3(18f, SampleHeight(18f, -14f), -14f), 62f, 1.15f);
            SpawnPhotogrammetryProp("old_military_crate", new Vector3(11f, SampleHeight(11f, 16f), 16f), 35f, 1.4f);
            SpawnPhotogrammetryProp("Barrel_01", new Vector3(13f, SampleHeight(13f, 15f), 15f), 0f, 1.25f);
            SpawnPhotogrammetryProp("Barrel_01", new Vector3(-16f, SampleHeight(-16f, 8f), 8f), 14f, 1.25f);

            var phLamp = GameConfig.LoadPhotogrammetryPrefab("street_lamp_01");
            for (int i = 0; i < 8; i++)
            {
                float a = (i / 8f) * Mathf.PI * 2f;
                Vector3 lp = new Vector3(Mathf.Cos(a) * 29f, 0f, Mathf.Sin(a) * 29f);
                lp.y = SampleHeight(lp.x, lp.z);
                if (phLamp != null)
                {
                    var lamp = Instantiate(phLamp, _worldRoot.transform);
                    lamp.transform.position = lp;
                    lamp.transform.rotation = Quaternion.Euler((i % 2 == 0 ? 7f : -6f), i * 45f, 4f);
                    lamp.transform.localScale = Vector3.one * 1.15f;
                }
                else
                {
                    var pole = MakeBox(_worldRoot.transform, lp + Vector3.up * 3.1f, new Vector3(0.18f, 6.4f, 0.18f), rustMat);
                    pole.transform.rotation = Quaternion.Euler((i % 2 == 0 ? 11f : -9f), i * 45f, 6f);
                }
            }

            // Soft radial billowing crater smoke plumes (zero blocky spheres!)
            SpawnAmbientCraterSmoke(new Vector3(16f, SampleHeight(16f, 12f) + 0.5f, 12f));
            SpawnAmbientCraterSmoke(new Vector3(-26f, SampleHeight(-26f, -14f) + 0.5f, -14f));
        }

        private void BuildRuinedBuilding(Vector3 pos, float sx, float sz, float h, Material concreteMat, Material rubbleMat, Material rustMat, bool withLadder)
        {
            var root = new GameObject("RuinedBuilding");
            root.transform.SetParent(_worldRoot.transform);
            root.transform.position = pos;

            float wallT = 0.5f;
            // Ground floor + 2nd floor + rooftop slab
            MakeBox(root.transform, new Vector3(0, 0.25f, 0), new Vector3(sx, 0.5f, sz), concreteMat);
            MakeBox(root.transform, new Vector3(0, h * 0.5f, 0), new Vector3(sx * 0.88f, 0.38f, sz * 0.88f), concreteMat);
            MakeBox(root.transform, new Vector3(0, h, 0), new Vector3(sx * 0.94f, 0.42f, sz * 0.94f), rubbleMat);

            // Enterable walls with tall doorway & sniper window apertures on both floors
            // Left & right walls (split around central windows)
            MakeBox(root.transform, new Vector3(-sx * 0.5f, h * 0.5f, -sz * 0.30f), new Vector3(wallT, h, sz * 0.40f), concreteMat);
            MakeBox(root.transform, new Vector3(-sx * 0.5f, h * 0.5f, sz * 0.30f), new Vector3(wallT, h, sz * 0.40f), concreteMat);
            MakeBox(root.transform, new Vector3(-sx * 0.5f, 0.85f, 0f), new Vector3(wallT, 1.7f, sz * 0.24f), concreteMat); // window sill
            MakeBox(root.transform, new Vector3(-sx * 0.5f, h * 0.5f + 0.65f, 0f), new Vector3(wallT, 1.3f, sz * 0.24f), concreteMat);

            MakeBox(root.transform, new Vector3(sx * 0.5f, h * 0.5f, -sz * 0.30f), new Vector3(wallT, h, sz * 0.40f), concreteMat);
            MakeBox(root.transform, new Vector3(sx * 0.5f, h * 0.5f, sz * 0.30f), new Vector3(wallT, h, sz * 0.40f), concreteMat);
            MakeBox(root.transform, new Vector3(sx * 0.5f, 0.85f, 0f), new Vector3(wallT, 1.7f, sz * 0.24f), concreteMat);

            // Front & back walls with wide ruined entrances
            MakeBox(root.transform, new Vector3(-sx * 0.34f, h * 0.5f, sz * 0.5f), new Vector3(sx * 0.32f, h, wallT), concreteMat);
            MakeBox(root.transform, new Vector3(sx * 0.34f, h * 0.5f, sz * 0.5f), new Vector3(sx * 0.32f, h, wallT), concreteMat);
            MakeBox(root.transform, new Vector3(-sx * 0.32f, h * 0.5f, -sz * 0.5f), new Vector3(sx * 0.36f, h, wallT), concreteMat);
            MakeBox(root.transform, new Vector3(sx * 0.32f, h * 0.5f, -sz * 0.5f), new Vector3(sx * 0.36f, h, wallT), concreteMat);

            // Jagged battle-damaged rooftop parapets + exposed rusty rebar rods
            for (int i = 0; i < 7; i++)
            {
                float px = Mathf.Lerp(-sx * 0.44f, sx * 0.44f, i / 6f);
                float ph = 0.75f + (i % 3) * 0.38f;
                MakeBox(root.transform, new Vector3(px, h + ph * 0.5f, sz * 0.46f), new Vector3(sx * 0.13f, ph, 0.36f), rubbleMat);
                MakeBox(root.transform, new Vector3(px, h + ph * 0.5f, -sz * 0.46f), new Vector3(sx * 0.13f, ph, 0.36f), rubbleMat);
                if (i % 2 == 0)
                {
                    var rebar = MakeBox(root.transform, new Vector3(px, h + ph + 0.45f, sz * 0.46f), new Vector3(0.05f, 1.0f, 0.05f), rustMat, false);
                    rebar.transform.localRotation = Quaternion.Euler(14f, 0, (i - 3) * 8f);
                }
            }

            // Rubble ramp inside + optional exterior ladder for roof sniping
            var ramp = MakeBox(root.transform, new Vector3(0f, h * 0.25f, -sz * 0.16f), new Vector3(2.8f, 0.3f, sz * 0.52f), rubbleMat);
            ramp.transform.localRotation = Quaternion.Euler(-28f, 0f, 0f);

            if (withLadder)
            {
                for (int r = 0; r < 20; r++)
                {
                    float ry = 0.45f + r * 0.52f;
                    if (ry > h + 0.2f) break;
                    MakeBox(root.transform, new Vector3(sx * 0.52f, ry, -sz * 0.32f), new Vector3(0.12f, 0.08f, 0.85f), rustMat, false);
                }
                Ladders.Add(new LadderVolume { bottom = pos + new Vector3(sx * 0.56f, 0f, -sz * 0.32f), height = h + 0.6f, facingNormal = Vector3.right });
            }
            CoverLedges.Add(new CoverLedge { position = pos + new Vector3(0, h + 1.15f, sz * 0.46f), normal = Vector3.forward, width = sx * 0.8f, topY = pos.y + h + 1.15f });
        }

        private void BuildBurnedTruckWreck(Vector3 pos, float yawDeg, Material rustMat)
        {
            var root = new GameObject("BurnedTruckWreck");
            root.transform.SetParent(_worldRoot.transform);
            root.transform.position = pos;
            root.transform.rotation = Quaternion.Euler(0, yawDeg, 0);

            var charMat = GameConfig.CreateSolidColorMaterial(new Color(0.14f, 0.13f, 0.12f), 0.18f, 0.25f);
            // Frame chassis & flat cargo bed
            MakeBox(root.transform, new Vector3(0, 0.72f, 0), new Vector3(2.35f, 0.34f, 6.2f), rustMat);
            MakeBox(root.transform, new Vector3(0, 1.35f, -1.1f), new Vector3(2.3f, 0.95f, 3.6f), rustMat);
            // Hood + hollow cab (pillars so snipers can peek through cab!)
            MakeBox(root.transform, new Vector3(0, 1.25f, 2.35f), new Vector3(2.1f, 0.85f, 1.45f), rustMat);
            MakeBox(root.transform, new Vector3(0, 2.52f, 1.15f), new Vector3(2.15f, 0.16f, 1.45f), rustMat);
            MakeBox(root.transform, new Vector3(-0.98f, 1.95f, 1.78f), new Vector3(0.12f, 1.1f, 0.12f), charMat);
            MakeBox(root.transform, new Vector3(0.98f, 1.95f, 1.78f), new Vector3(0.12f, 1.1f, 0.12f), charMat);
            MakeBox(root.transform, new Vector3(-0.98f, 1.95f, 0.52f), new Vector3(0.12f, 1.1f, 0.12f), charMat);
            MakeBox(root.transform, new Vector3(0.98f, 1.95f, 0.52f), new Vector3(0.12f, 1.1f, 0.12f), charMat);
            // Four tires
            float[] tz = { -2.0f, 1.95f };
            foreach (float z in tz)
            {
                for (int s = -1; s <= 1; s += 2)
                {
                    var wheel = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                    wheel.transform.SetParent(root.transform, false);
                    wheel.transform.localPosition = new Vector3(s * 1.12f, 0.52f, z);
                    wheel.transform.localRotation = Quaternion.Euler(0, 0, 90f);
                    wheel.transform.localScale = new Vector3(0.98f, 0.24f, 0.98f);
                    wheel.GetComponent<MeshRenderer>().sharedMaterial = charMat;
                }
            }
            SolidObstacles.Add(new SolidObstacle { center = pos, radius = 2.6f, height = 2.4f, surface = "rust" });
        }

        private void BuildSandbagNest(Vector3 pos, float yawDeg, Material rubbleMat)
        {
            var root = new GameObject("SandbagNest");
            root.transform.SetParent(_worldRoot.transform);
            root.transform.position = pos;
            root.transform.rotation = Quaternion.Euler(0, yawDeg, 0);
            var bagMat = GameConfig.CreatePBRMaterial("terrain_sand", new Color(0.66f, 0.60f, 0.48f), 1.1f, 1.0f, 0.18f);

            for (int row = 0; row < 3; row++)
            {
                for (int i = 0; i < 7; i++)
                {
                    float ang = Mathf.Lerp(-68f, 68f, i / 6f) * Mathf.Deg2Rad;
                    float rad = 2.15f;
                    Vector3 bp = new Vector3(Mathf.Sin(ang) * rad, 0.22f + row * 0.34f, Mathf.Cos(ang) * rad);
                    var bag = GameObject.CreatePrimitive(PrimitiveType.Capsule);
                    bag.transform.SetParent(root.transform, false);
                    bag.transform.localPosition = bp;
                    bag.transform.localRotation = Quaternion.Euler(0, ang * Mathf.Rad2Deg + 90f, 90f);
                    bag.transform.localScale = new Vector3(0.36f, 0.46f, 0.52f);
                    bag.GetComponent<MeshRenderer>().sharedMaterial = bagMat;
                }
            }
            CoverLedges.Add(new CoverLedge { position = pos + Vector3.up * 1.15f, normal = Vector3.up, width = 3.8f, topY = pos.y + 1.15f });
        }

        private void SpawnAmbientCraterSmoke(Vector3 pos)
        {
            var go = new GameObject("CraterSmokePlume");
            go.transform.SetParent(_worldRoot.transform);
            go.transform.position = pos;
            var ps = go.AddComponent<ParticleSystem>();
            var m = ps.main;
            m.maxParticles = 60;
            m.startLifetime = new ParticleSystem.MinMaxCurve(6.5f, 9.5f);
            m.startSpeed = new ParticleSystem.MinMaxCurve(1.4f, 2.4f);
            m.startSize = new ParticleSystem.MinMaxCurve(4.2f, 9.5f);
            m.startRotation = new ParticleSystem.MinMaxCurve(0f, Mathf.PI * 2f);
            m.startColor = new Color(0.34f, 0.33f, 0.31f, 0.30f);
            var em = ps.emission; em.rateOverTime = 6.5f;
            var sh = ps.shape; sh.shapeType = ParticleSystemShapeType.Cone; sh.angle = 18f; sh.radius = 1.6f;
            go.transform.rotation = Quaternion.Euler(-82f, 25f, 0f);
            var col = ps.colorOverLifetime; col.enabled = true;
            var grad = new Gradient();
            grad.SetKeys(
                new[] { new GradientColorKey(new Color(0.28f, 0.27f, 0.26f), 0f), new GradientColorKey(new Color(0.55f, 0.54f, 0.52f), 1f) },
                new[] { new GradientAlphaKey(0f, 0f), new GradientAlphaKey(0.34f, 0.22f), new GradientAlphaKey(0f, 1f) }
            );
            col.color = grad;
            var ren = ps.GetComponent<ParticleSystemRenderer>();
            var mat = GameConfig.CloneTemplateMaterial("HDRP_Unlit_Smoke");
            mat.SetTexture("_UnlitColorMap", GameConfig.LoadTexture("smoke_puff"));
            mat.SetColor("_UnlitColor", Color.white);
            ren.material = mat;
        }

        private void BuildShootingRange(Material woodMat, Material concreteMat, Material rustMat)
        {
            // Firing shelter & bench at z = -800
            float baseZ = -800f;
            float baseY = SampleHeight(0f, baseZ);
            MakeBox(_worldRoot.transform, new Vector3(0f, baseY + 0.15f, baseZ), new Vector3(14f, 0.3f, 6f), concreteMat);
            MakeBox(_worldRoot.transform, new Vector3(0f, baseY + 1.0f, baseZ + 2.5f), new Vector3(12f, 0.16f, 1.1f), woodMat);
            CoverLedges.Add(new CoverLedge { position = new Vector3(0f, baseY + 1.08f, baseZ + 2.5f), normal = Vector3.forward, width = 12f, topY = baseY + 1.08f });

            // 11 Steel Targets: 100m to 1,609m (1 Mile)
            float[] dists = { 100, 200, 300, 450, 600, 750, 900, 1050, 1200, 1400, 1609 };
            var targetMat = GameConfig.CreateSolidColorMaterial(new Color(0.86f, 0.38f, 0.14f), 0.35f, 0.5f);
            for (int i = 0; i < dists.Length; i++)
            {
                float d = dists[i];
                float tx = ((i % 3) - 1) * 5.2f;
                float tz = baseZ + d;
                float ty = SampleHeight(tx, tz);
                var tRoot = new GameObject($"SteelTarget_{(int)d}m");
                tRoot.transform.SetParent(_worldRoot.transform);
                tRoot.transform.position = new Vector3(tx, ty, tz);

                float scale = d > 900f ? 1.55f : 1.15f;
                MakeBox(tRoot.transform, new Vector3(0f, 0.7f * scale, 0f), new Vector3(0.16f, 1.4f * scale, 0.16f), rustMat);
                var plate = MakeBox(tRoot.transform, new Vector3(0f, 1.55f * scale, 0f), new Vector3(0.75f * scale, 1.05f * scale, 0.12f), targetMat);
                plate.name = $"RangeTarget_{(int)d}";
                ShootingTargets.Add(plate.transform);
            }
        }

        private void BuildSwampBoardwalks(Material woodMat)
        {
            var root = new GameObject("SwampBoardwalks");
            root.transform.SetParent(_worldRoot.transform);
            float waterY = CurrentMap.waterLevel + 0.32f;
            for (int i = 0; i < 16; i++)
            {
                Vector3 p = new Vector3(-44f + i * 2.6f, waterY, 28f - i * 1.1f);
                MakeBox(root.transform, p, new Vector3(2.55f, 0.16f, 1.85f), woodMat);
                MakeBox(root.transform, p + new Vector3(-0.9f, -0.75f, -0.78f), new Vector3(0.18f, 1.5f, 0.18f), woodMat, false);
                MakeBox(root.transform, p + new Vector3(0.9f, -0.75f, 0.78f), new Vector3(0.18f, 1.5f, 0.18f), woodMat, false);
            }
            BuildWoodenCabin(new Vector3(46f, Mathf.Max(waterY + 0.1f, SampleHeight(46f, -34f)), -34f), woodMat, woodMat, 0.9f);
        }

        private void SpawnPhotogrammetryProp(string id, Vector3 pos, float yawDeg, float scale)
        {
            var pf = GameConfig.LoadPhotogrammetryPrefab(id);
            if (pf == null) return;
            var go = Instantiate(pf, _worldRoot.transform);
            go.name = $"PH_{id}";
            go.transform.position = pos;
            go.transform.rotation = Quaternion.Euler(0f, yawDeg, 0f);
            go.transform.localScale = Vector3.one * scale;
            var bc = go.AddComponent<BoxCollider>();
            bc.center = Vector3.up * 0.55f;
            bc.size = new Vector3(1.4f, 1.1f, 0.9f);
            CoverLedges.Add(new CoverLedge { position = pos + Vector3.up * (0.95f * scale), normal = Vector3.up, width = 2.0f * scale, topY = pos.y + 0.95f * scale });
        }

        private GameObject MakeBox(Transform parent, Vector3 localPos, Vector3 size, Material mat, bool solid = true)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
            go.transform.SetParent(parent, false);
            go.transform.localPosition = localPos;
            go.transform.localScale = size;
            go.GetComponent<MeshRenderer>().sharedMaterial = mat;
            if (!solid) Destroy(go.GetComponent<Collider>());
            return go;
        }
    }
}
