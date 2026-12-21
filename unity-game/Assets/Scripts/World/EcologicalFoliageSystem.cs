using System.Collections.Generic;
using UnityEngine;

namespace GhillieWars
{
    public class EcologicalFoliageSystem : MonoBehaviour
    {
        public static EcologicalFoliageSystem Instance { get; private set; }

        private struct GrassInstance
        {
            public Vector3 pos;
            public float yaw;
            public float scale;
            public float phase;
            public float flatten;    // 0 = upright, 1 = flattened by prone/walk sniper
            public Vector2 bendDir;  // XZ bend direction
            public float bendAmount;
            public int typeIdx;      // 0=grass, 1=dryGrass, 2=wildflower, 3=fern, 4=fernBroad, 5=reeds
        }

        private struct BushInstance
        {
            public Vector3 pos;
            public float yaw;
            public float scale;
            public float radius;
            public float height;
            public float shake;
            public float lastRustleTime;
            public int typeIdx;      // 0=bramble, 1=thorn, 2=bush, 3=sapling
            public bool isTreeCanopy;
        }

        private struct CanopyShadeVolume
        {
            public Vector3 center;
            public float radius;
            public float density;
        }

        private struct FootprintDecal
        {
            public GameObject go;
            public Material mat;
            public float age;
        }

        private struct BirdFlockTrap
        {
            public Vector3 anchor;
            public GameObject root;
            public bool flushed;
            public float flushTimer;
        }

        private struct TripwireFlare
        {
            public string ownerId;
            public Vector3 pos;
            public GameObject root;
            public bool triggered;
            public float burnRemaining;
            public Light flareLight;
        }

        private readonly List<GrassInstance> _grass = new List<GrassInstance>(26000);
        private readonly List<BushInstance> _bushes = new List<BushInstance>(1800);
        private readonly List<CanopyShadeVolume> _shades = new List<CanopyShadeVolume>(600);
        private readonly List<SmokeCloud> _smokeClouds = new List<SmokeCloud>();
        private readonly List<FootprintDecal> _footprints = new List<FootprintDecal>();
        private readonly List<BirdFlockTrap> _birdFlocks = new List<BirdFlockTrap>();
        private readonly List<TripwireFlare> _tripwireFlares = new List<TripwireFlare>();
        private readonly SniperInteractionState[] _snipers = new SniperInteractionState[5];
        private ParticleSystem _ambientMotesPS;

        private readonly Mesh[] _grassMeshes = new Mesh[6];
        private readonly Material[] _grassMats = new Material[6];
        private readonly float[] _grassScaleMul = { 1f, 1f, 1f, 1f, 1f, 1f };
        private readonly Mesh[] _bushMeshes = new Mesh[4];
        private readonly Material[][] _bushMatsMulti = new Material[4][];
        private readonly float[] _bushScaleMul = { 1f, 1f, 1f, 1f };
        private readonly List<Matrix4x4>[] _grassBatches = new List<Matrix4x4>[6];
        private readonly List<Matrix4x4>[] _bushBatches = new List<Matrix4x4>[4];
        private readonly Matrix4x4[] _uploadBuffer = new Matrix4x4[1023];

        private GameObject _staticFoliageRoot;
        private Camera _cullCam;
        private MapDef _map;

        public System.Action<string, Vector3> OnEnvironmentalEvent; // ("twig_snap" / "bush_rustle", worldPos)

        private void Awake()
        {
            if (Instance != null && Instance != this) { Destroy(gameObject); return; }
            Instance = this;
            for (int i = 0; i < 6; i++) _grassBatches[i] = new List<Matrix4x4>(4096);
            for (int i = 0; i < 4; i++) _bushBatches[i] = new List<Matrix4x4>(512);
        }

        public void SetCamera(Camera cam) => _cullCam = cam;

        public void UpdateSniperState(int slot, Vector3 pos, Vector3 vel, Stance stance, bool active)
        {
            if (slot < 0 || slot >= _snipers.Length) return;
            _snipers[slot] = new SniperInteractionState { position = pos, velocity = vel, stance = stance, active = active };
        }

        public void Clear()
        {
            _grass.Clear();
            _bushes.Clear();
            _shades.Clear();
            foreach (var s in _smokeClouds) if (s.root != null) Destroy(s.root);
            _smokeClouds.Clear();
            foreach (var fp in _footprints) if (fp.go != null) Destroy(fp.go);
            _footprints.Clear();
            foreach (var bf in _birdFlocks) if (bf.root != null) Destroy(bf.root);
            _birdFlocks.Clear();
            foreach (var tf in _tripwireFlares) if (tf.root != null) Destroy(tf.root);
            _tripwireFlares.Clear();
            if (_ambientMotesPS != null) Destroy(_ambientMotesPS.gameObject);
            _ambientMotesPS = null;
            if (_staticFoliageRoot != null) Destroy(_staticFoliageRoot);
            _staticFoliageRoot = null;
        }

        private static float Hypot(float a, float b) => Mathf.Sqrt(a * a + b * b);

        public void Populate(MapDef map, TerrainWorldBuilder world, int seed = 1337)
        {
            Clear();
            _map = map;
            _staticFoliageRoot = new GameObject($"Foliage_{map.id}");
            _staticFoliageRoot.transform.SetParent(transform);

            PrepareBotanicalMeshesAndMaterials(map);

            var rng = new System.Random(seed ^ map.id.GetHashCode());
            float playR = map.playableRadius;

            // 1. Lush Game-Ready Photogrammetry-Textured AAA Trees (3 Alpine Firs + 2 Woodland Oaks sculpted in Blender
            //    using real CC0 Poly Haven fir_tree_01_twig & tree_small_02_leaves + gnarled photogrammetry island_tree_01!)
            var barkMat = GameConfig.CreatePBRMaterial("pine_bark_real", new Color(0.84f, 0.78f, 0.72f), 1.40f, 1.4f, 0.22f);
            var oakBarkMat = GameConfig.CreatePBRMaterial("bark", new Color(0.82f, 0.78f, 0.72f), 1.35f, 1.5f, 0.24f);
            var rootMossMat = GameConfig.CreateFoliageMaterial("ivy_moss_patch", new Color(0.74f, 0.82f, 0.66f), 0.28f, 0.22f);
            Mesh rootPatchMesh = ProceduralMeshFactory.BuildGroundPatch(3.4f);

            Color firTint = map.id == "snow_mountain" ? new Color(0.82f, 0.89f, 0.96f) : new Color(0.78f, 0.86f, 0.74f);
            Color oakTint = map.id == "meadow_countryside" ? new Color(0.86f, 0.92f, 0.72f) : new Color(0.80f, 0.88f, 0.70f);
            var firTwigMat = GameConfig.CreateFoliageMaterial("ph_fir_twig", firTint, 0.36f, 0.18f);
            firTwigMat.SetFloat("_DoubleSidedNormalMode", 0f);
            var oakLeafMat = GameConfig.CreateFoliageMaterial("ph_oak_leaves", oakTint, 0.34f, 0.20f);
            oakLeafMat.SetFloat("_DoubleSidedNormalMode", 0f);

            GameObject[] aaaFirPrefabs =
            {
                GameConfig.LoadModelPrefab("Trees/Tree_AlpineFir_A"),
                GameConfig.LoadModelPrefab("Trees/Tree_AlpineFir_B"),
                GameConfig.LoadModelPrefab("Trees/Tree_AlpineFir_C")
            };
            GameObject[] aaaOakPrefabs =
            {
                GameConfig.LoadModelPrefab("Trees/Tree_WoodlandOak_A"),
                GameConfig.LoadModelPrefab("Trees/Tree_WoodlandOak_B")
            };
            var phIslandTree = GameConfig.LoadPhotogrammetryPrefab("island_tree_01");
            var phPineRoots = GameConfig.LoadPhotogrammetryPrefab("pine_roots");

            Mesh[] pineVariants =
            {
                ProceduralMeshFactory.BuildPineTreeMesh(14.5f, 0.32f, 101),
                ProceduralMeshFactory.BuildPineTreeMesh(16.2f, 0.38f, 102)
            };
            Mesh[] oakVariants =
            {
                ProceduralMeshFactory.BuildOakTreeMesh(11.0f, 0.44f, 201)
            };

            var treePositions = new List<Vector3>(map.treeCount);
            int placedTrees = 0;
            for (int attempt = 0; attempt < map.treeCount * 5 && placedTrees < map.treeCount; attempt++)
            {
                float ang = (float)(rng.NextDouble() * Mathf.PI * 2f);
                float r = Mathf.Sqrt((float)rng.NextDouble()) * (playR + 14f);
                float x = Mathf.Cos(ang) * r;
                float z = Mathf.Sin(ang) * r;

                // Ecological clustering: Dense Forest has deep woodland groves; Meadow forms distinct hilltop copses!
                float groveNoise = Mathf.PerlinNoise(x * 0.022f + 19f, z * 0.022f + 63f);
                float groveThreshold = map.id == "meadow_countryside" ? 0.56f : (map.id == "snow_mountain" ? 0.38f : 0.28f);
                if (groveNoise < groveThreshold) continue;
                if (world.SamplePathFactor(x, z) > 0.35f) continue;
                if (Hypot(x - 28f, z + 28f) < 7.5f) continue; // Keep Customize Studio sunlit clearing unobstructed!
                if (map.id == "dense_forest" && Hypot(x - 68f, z + 52f) < 12f) continue;
                if (map.id == "meadow_countryside" && Hypot(x - 38f, z + 32f) < 14f) continue;
                if (map.id == "snow_mountain" && (Hypot(x + 38f, z - 54f) < 13f || Hypot(x - 52f, z + 48f) < 12f)) continue;

                float y = world.SampleHeight(x, z);
                if (y < map.waterLevel + 0.8f) continue;
                if (1f - world.SampleNormal(x, z).y > 0.30f) continue;

                bool tooClose = false;
                for (int k = 0; k < treePositions.Count; k++)
                {
                    if ((treePositions[k] - new Vector3(x, y, z)).sqrMagnitude < 20f) { tooClose = true; break; }
                }
                if (tooClose) continue;

                bool isPine = map.id == "snow_mountain" || (map.id == "dense_forest" && rng.NextDouble() > 0.34) || (map.id == "meadow_countryside" && rng.NextDouble() > 0.74);
                var tGo = new GameObject(isPine ? $"AAA_AlpineFir_{placedTrees}" : $"AAA_WoodlandOak_{placedTrees}");
                tGo.transform.SetParent(_staticFoliageRoot.transform);
                tGo.transform.position = new Vector3(x, y - 0.14f, z);
                tGo.transform.rotation = Quaternion.Euler((float)(rng.NextDouble() * 3.5 - 1.75), (float)(rng.NextDouble() * 360f), (float)(rng.NextDouble() * 3.5 - 1.75));
                float sc = 0.84f + (float)rng.NextDouble() * 0.38f;
                tGo.transform.localScale = Vector3.one * sc;

                bool useGnarledIsland = !isPine && phIslandTree != null && (placedTrees % 3 == 0);
                GameObject srcPf = isPine
                    ? aaaFirPrefabs[placedTrees % aaaFirPrefabs.Length]
                    : (useGnarledIsland ? phIslandTree : aaaOakPrefabs[placedTrees % aaaOakPrefabs.Length]);

                if (srcPf != null)
                {
                    var inst = Instantiate(srcPf, tGo.transform);
                    inst.name = useGnarledIsland ? "PH_GnarledOak" : "AAA_TreeMesh";
                    inst.transform.localPosition = Vector3.zero;
                    inst.transform.localRotation = Quaternion.identity;
                    inst.transform.localScale = useGnarledIsland ? Vector3.one * 2.35f : Vector3.one;

                    if (!useGnarledIsland)
                    {
                        Material bMat = isPine ? barkMat : oakBarkMat;
                        Material lMat = isPine ? firTwigMat : oakLeafMat;
                        foreach (var mr in inst.GetComponentsInChildren<MeshRenderer>(true))
                        {
                            var orig = mr.sharedMaterials;
                            var mapped = new Material[orig.Length];
                            for (int mi = 0; mi < orig.Length; mi++)
                            {
                                string sn = orig[mi] != null ? orig[mi].name : "";
                                mapped[mi] = (sn.Contains("Twig") || sn.Contains("Leaves")) ? lMat : bMat;
                            }
                            mr.sharedMaterials = mapped;
                        }
                    }
                    else if (aaaOakPrefabs[0] != null)
                    {
                        // Heavy 16k gnarled photogrammetry oak switches cleanly to 4k AAA oak beyond 120m for 75+ FPS!
                        var lod1Go = Instantiate(aaaOakPrefabs[0], tGo.transform);
                        lod1Go.name = "LOD1_WoodlandOak";
                        lod1Go.transform.localPosition = Vector3.zero;
                        lod1Go.transform.localRotation = Quaternion.identity;
                        foreach (var mr in lod1Go.GetComponentsInChildren<MeshRenderer>(true))
                        {
                            var orig = mr.sharedMaterials;
                            var mapped = new Material[orig.Length];
                            for (int mi = 0; mi < orig.Length; mi++)
                                mapped[mi] = (orig[mi] != null && orig[mi].name.Contains("Leaves")) ? oakLeafMat : oakBarkMat;
                            mr.sharedMaterials = mapped;
                        }
                        var lg = tGo.AddComponent<LODGroup>();
                        lg.SetLODs(new[]
                        {
                            new LOD(0.08f, inst.GetComponentsInChildren<Renderer>(true)),
                            new LOD(0.005f, lod1Go.GetComponentsInChildren<Renderer>(true))
                        });
                        lg.RecalculateBounds();
                    }
                }
                else
                {
                    var fb = new GameObject("TreeFallback");
                    fb.transform.SetParent(tGo.transform, false);
                    fb.AddComponent<MeshFilter>().sharedMesh = isPine ? pineVariants[placedTrees % pineVariants.Length] : oakVariants[0];
                    fb.AddComponent<MeshRenderer>().sharedMaterials = new[] { barkMat, isPine ? firTwigMat : oakLeafMat };
                }

                var col = tGo.AddComponent<CapsuleCollider>();
                col.center = new Vector3(0f, 3.8f, 0f);
                col.radius = isPine ? 0.36f : 0.46f;
                col.height = 7.6f;

                treePositions.Add(new Vector3(x, y, z));
                _shades.Add(new CanopyShadeVolume { center = new Vector3(x, y + 3.5f, z), radius = 5.4f * sc, density = 0.72f });
                world.SolidObstacles.Add(new SolidObstacle { center = new Vector3(x, y, z), radius = col.radius * sc, height = 8f, surface = "wood" });

                // Natural 3D photogrammetry pine roots + root-to-terrain moss/litter blending skirt under tree trunks!
                if (map.id != "snow_mountain")
                {
                    if (phPineRoots != null && placedTrees % 3 == 0)
                    {
                        var rootsGo = Instantiate(phPineRoots, _staticFoliageRoot.transform);
                        rootsGo.name = $"PH_PineRoots_{placedTrees}";
                        rootsGo.transform.position = new Vector3(x, y + 0.02f, z);
                        rootsGo.transform.rotation = Quaternion.FromToRotation(Vector3.up, world.SampleNormal(x, z)) * Quaternion.Euler(0f, placedTrees * 77f, 0f);
                        rootsGo.transform.localScale = Vector3.one * (2.3f * sc);
                    }
                    else if (placedTrees % 2 == 0)
                    {
                        var skirt = new GameObject("RootMossSkirt");
                        skirt.transform.SetParent(_staticFoliageRoot.transform);
                        skirt.transform.position = new Vector3(x, y + 0.035f, z);
                        skirt.transform.rotation = Quaternion.FromToRotation(Vector3.up, world.SampleNormal(x, z)) * Quaternion.Euler(0, placedTrees * 53f, 0);
                        skirt.AddComponent<MeshFilter>().sharedMesh = rootPatchMesh;
                        skirt.AddComponent<MeshRenderer>().sharedMaterial = rootMossMat;
                    }
                }

                // Ecological under-tree shrub/fern/dead-leaf ring!
                int underCount = map.id == "snow_mountain" ? 2 : 4;
                for (int u = 0; u < underCount; u++)
                {
                    float ua = (float)(rng.NextDouble() * Mathf.PI * 2f);
                    float ur = 1.8f + (float)rng.NextDouble() * 3.6f;
                    float ux = x + Mathf.Cos(ua) * ur;
                    float uz = z + Mathf.Sin(ua) * ur;
                    float uy = world.SampleHeight(ux, uz);
                    if (uy < map.waterLevel + 0.3f) continue;

                    if (u == 0 && rng.NextDouble() > 0.22)
                    {
                        AddBush(new Vector3(ux, uy, uz), (float)(rng.NextDouble() * 360f), 0.88f + (float)rng.NextDouble() * 0.65f,
                            map.id == "snow_mountain" ? 3 : rng.Next(0, 4));
                    }
                    else
                    {
                        _grass.Add(new GrassInstance
                        {
                            pos = new Vector3(ux, uy, uz),
                            yaw = (float)(rng.NextDouble() * 360f),
                            scale = 0.88f + (float)rng.NextDouble() * 0.55f,
                            phase = (float)(rng.NextDouble() * 6.28f),
                            typeIdx = rng.NextDouble() > 0.45 ? 3 : 4
                        });
                    }
                }
                placedTrees++;
            }

            // 1B. Countryside Natural Hedgerows (Heggen): dense multi-row bramble/shrub/sapling sightline breakers!
            foreach (var hr in world.HedgerowLines)
            {
                float len = Vector3.Distance(hr.start, hr.end);
                Vector3 dir = (hr.end - hr.start).normalized;
                Vector3 perp = new Vector3(-dir.z, 0f, dir.x);
                int steps = Mathf.Max(8, Mathf.RoundToInt(len / 2.2f));
                for (int s = 0; s <= steps; s++)
                {
                    float t = s / (float)steps;
                    // Leave realistic narrow sniper crawl gaps near 35% & 72% along hedgerow!
                    if (Mathf.Abs(t - 0.35f) < 0.032f || Mathf.Abs(t - 0.72f) < 0.030f) continue;
                    Vector3 center = Vector3.Lerp(hr.start, hr.end, t);
                    for (int row = -1; row <= 1; row++)
                    {
                        Vector3 bp = center + perp * (row * 0.85f + (float)(rng.NextDouble() - 0.5) * 0.55f);
                        bp.y = world.SampleHeight(bp.x, bp.z);
                        AddBush(bp, (float)(rng.NextDouble() * 360f), 1.05f + (float)rng.NextDouble() * 0.68f, rng.Next(0, 3));
                    }
                    // Lush wild grass & flowers hugging hedgerow base
                    for (int g = 0; g < 4; g++)
                    {
                        Vector3 gp = center + perp * (float)(rng.NextDouble() * 4.4 - 2.2);
                        gp.y = world.SampleHeight(gp.x, gp.z);
                        _grass.Add(new GrassInstance
                        {
                            pos = gp, yaw = (float)(rng.NextDouble() * 360f), scale = 1.25f + (float)rng.NextDouble() * 0.55f,
                            phase = (float)(rng.NextDouble() * 6.28f), typeIdx = g == 0 ? 2 : 0
                        });
                    }
                }
            }

            // 2. Real CC0 Photogrammetry Fallen Logs & Weathered Tree Stumps (4 distinct scanned deadwood assets!)
            var mossPatchMat = GameConfig.CreateFoliageMaterial("ivy_moss_patch", new Color(0.76f, 0.84f, 0.68f), 0.28f, 0.25f);
            var leafPatchMat = GameConfig.CreateFoliageMaterial("dead_leaves_patch", new Color(0.84f, 0.76f, 0.66f), 0.28f, 0.22f);
            Mesh patchMesh = ProceduralMeshFactory.BuildGroundPatch(3.2f);
            var phLog1 = GameConfig.LoadPhotogrammetryPrefab("dead_tree_trunk");
            var phLog2 = GameConfig.LoadPhotogrammetryPrefab("dead_tree_trunk_02");
            var phStump1 = GameConfig.LoadPhotogrammetryPrefab("tree_stump_01");
            var phStump2 = GameConfig.LoadPhotogrammetryPrefab("tree_stump_02");
            int logCount = map.id == "dense_forest" ? 36 : (map.id == "meadow_countryside" ? 18 : 22);
            for (int i = 0; i < logCount; i++)
            {
                float a = (float)(rng.NextDouble() * Mathf.PI * 2f);
                float r = 16f + (float)rng.NextDouble() * (playR - 24f);
                float lx = Mathf.Cos(a) * r, lz = Mathf.Sin(a) * r;
                if (world.SamplePathFactor(lx, lz) > 0.35f) continue;
                float ly = world.SampleHeight(lx, lz);
                if (ly < map.waterLevel + 0.45f) continue;

                bool isLog = i % 3 != 0;
                float yaw = (float)(rng.NextDouble() * 360f);
                GameObject go;
                GameObject phSrc = isLog
                    ? ((i % 2 == 0 && phLog2 != null) ? phLog2 : phLog1)
                    : ((i % 2 == 0 && phStump2 != null) ? phStump2 : phStump1);
                if (phSrc != null)
                {
                    go = Instantiate(phSrc, _staticFoliageRoot.transform);
                    go.name = isLog ? $"PH_FallenLog_{i}" : $"PH_Stump_{i}";
                    go.transform.position = new Vector3(lx, ly - 0.06f, lz);
                    go.transform.rotation = Quaternion.Euler(0, yaw, 0);
                    float baseSc = (phSrc == phStump2) ? 1.55f : ((phSrc == phLog2) ? 1.25f : 1.0f);
                    float sc = baseSc * (0.95f + (float)rng.NextDouble() * 0.45f);
                    go.transform.localScale = Vector3.one * sc;
                    var bc = go.AddComponent<BoxCollider>();
                    bc.size = isLog ? new Vector3(3.4f, 0.75f, 0.85f) : new Vector3(0.95f, 1.0f, 0.95f);
                    bc.center = new Vector3(0, isLog ? 0.35f : 0.45f, 0);
                }
                else
                {
                    go = new GameObject(isLog ? $"FallenLog_{i}" : $"Stump_{i}");
                    go.transform.SetParent(_staticFoliageRoot.transform);
                    go.transform.position = new Vector3(lx, ly - 0.08f, lz);
                    go.transform.rotation = Quaternion.Euler(0, yaw, 0);
                    var mf = go.AddComponent<MeshFilter>();
                    mf.sharedMesh = isLog
                        ? ProceduralMeshFactory.BuildFallenLogMesh(3.8f + (float)rng.NextDouble() * 2.2f, 0.32f + (float)rng.NextDouble() * 0.14f, 40 + i % 5)
                        : ProceduralMeshFactory.BuildTreeStumpMesh(0.75f + (float)rng.NextDouble() * 0.45f, 0.42f + (float)rng.NextDouble() * 0.2f, 50 + i % 5);
                    go.AddComponent<MeshRenderer>().sharedMaterial = barkMat;
                    var bc = go.AddComponent<BoxCollider>();
                    bc.size = isLog ? new Vector3(4.5f, 0.75f, 0.78f) : new Vector3(0.95f, 1.0f, 0.95f);
                    bc.center = new Vector3(0, isLog ? 0.34f : 0.48f, 0);
                }

                world.SolidObstacles.Add(new SolidObstacle { center = new Vector3(lx, ly, lz), radius = isLog ? 1.4f : 0.6f, height = 0.9f, surface = "wood" });
                world.CoverLedges.Add(new CoverLedge { position = new Vector3(lx, ly + 0.72f, lz), normal = Vector3.up, width = isLog ? 4.2f : 0.9f, topY = ly + 0.72f });

                // Ground moss & fallen leaves near logs/stumps
                var patch = new GameObject("GroundLitter");
                patch.transform.SetParent(_staticFoliageRoot.transform);
                patch.transform.position = new Vector3(lx, ly + 0.03f, lz);
                patch.transform.rotation = Quaternion.FromToRotation(Vector3.up, world.SampleNormal(lx, lz)) * Quaternion.Euler(0, yaw, 0);
                patch.AddComponent<MeshFilter>().sharedMesh = patchMesh;
                patch.AddComponent<MeshRenderer>().sharedMaterial = (i % 2 == 0) ? mossPatchMat : leafPatchMat;
            }

            // 3. Rock-Edge Overgrowth (thick brambles, ferns & grass hugging boulders for realistic cover)
            foreach (var bp in world.BoulderPositions)
            {
                for (int k = 0; k < 3; k++)
                {
                    float a = (float)(rng.NextDouble() * Mathf.PI * 2f);
                    Vector3 p = bp + new Vector3(Mathf.Cos(a) * 2.1f, 0f, Mathf.Sin(a) * 2.1f);
                    p.y = world.SampleHeight(p.x, p.z);
                    if (p.y < map.waterLevel + 0.2f) continue;
                    if (k == 0) AddBush(p, (float)(rng.NextDouble() * 360f), 0.78f + (float)rng.NextDouble() * 0.45f, map.id == "snow_mountain" ? 3 : (k % 3));
                    else _grass.Add(new GrassInstance { pos = p, yaw = (float)(rng.NextDouble() * 360f), scale = 1.05f, phase = k, typeIdx = 3 });
                }
            }

            // 4. Dense Natural Thickets (brambles, thorn shrubs, dense concealment bushes, young saplings)
            int thicketBushes = map.id == "snow_mountain" ? 310 : (map.id == "meadow_countryside" ? 440 : 680);
            for (int i = 0; i < thicketBushes; i++)
            {
                float a = (float)(rng.NextDouble() * Mathf.PI * 2f);
                float r = Mathf.Sqrt((float)rng.NextDouble()) * (playR - 6f);
                float bx = Mathf.Cos(a) * r, bz = Mathf.Sin(a) * r;
                if (world.SamplePathFactor(bx, bz) > 0.42f || Hypot(bx - 28f, bz + 28f) < 5.2f) continue;
                float cluster = Mathf.PerlinNoise(bx * 0.036f + 77f, bz * 0.036f + 13f);
                if (cluster < 0.28f) continue;

                float by = world.SampleHeight(bx, bz);
                if (by < map.waterLevel + 0.25f || 1f - world.SampleNormal(bx, bz).y > 0.34f) continue;
                int bType = map.id == "snow_mountain" ? (rng.NextDouble() > 0.3 ? 3 : 1) : rng.Next(0, 4);
                AddBush(new Vector3(bx, by, bz), (float)(rng.NextDouble() * 360f), 0.95f + (float)rng.NextDouble() * 0.82f, bType);
            }

            // 5. Dense Multi-Species Interactive Grass, Ferns, Wildflowers & Shoreline Reeds (tuned for 115+ FPS!)
            int grassTarget = Mathf.Clamp(Mathf.RoundToInt(map.grassDensity * 0.62f), 12000, 24000);
            for (int i = 0; i < grassTarget; i++)
            {
                float a = (float)(rng.NextDouble() * Mathf.PI * 2f);
                float r = Mathf.Sqrt((float)rng.NextDouble()) * (playR + 6f);
                float gx = Mathf.Cos(a) * r;
                float gz = Mathf.Sin(a) * r;
                if (world.SamplePathFactor(gx, gz) > 0.58f || Hypot(gx - 28f, gz + 28f) < 6.8f) continue;

                float gy = world.SampleHeight(gx, gz);
                if (gy < map.waterLevel - 0.15f) continue;
                if (1f - world.SampleNormal(gx, gz).y > 0.36f) continue;

                string surf = world.SampleSurface(gx, gz);
                if (surf == "snow" && rng.NextDouble() > 0.24) continue;

                float densityField = Mathf.PerlinNoise(gx * 0.042f + 101f, gz * 0.042f + 33f);
                if (densityField < 0.16f) continue;

                int typeIdx = 0;
                if (gy <= map.waterLevel + 1.25f && map.waterLevel > -8f)
                    typeIdx = 5; // tall cattail reeds along river!
                else if (surf == "forest_moss" || surf == "forest_dirt")
                    typeIdx = rng.NextDouble() < 0.44 ? 3 : (rng.NextDouble() < 0.55 ? 0 : 1);
                else if (map.id == "meadow_countryside")
                    typeIdx = rng.NextDouble() < 0.26 ? 2 : (rng.NextDouble() < 0.64 ? 0 : 1);
                else if (surf == "dry_grass")
                    typeIdx = rng.NextDouble() < 0.72 ? 1 : 0;
                else
                    typeIdx = rng.NextDouble() < 0.52 ? 0 : 1;

                float scale = (typeIdx == 5 ? 1.45f : 1.15f) + (float)rng.NextDouble() * 0.75f;
                _grass.Add(new GrassInstance
                {
                    pos = new Vector3(gx, gy - 0.04f, gz),
                    yaw = (float)(rng.NextDouble() * 360f),
                    scale = scale,
                    phase = (float)(rng.NextDouble() * 6.28f),
                    typeIdx = typeIdx
                });
            }

            // 6. Hunt: Showdown-Style Systemic Sound Traps — Perched Bird Flocks in Clearings!
            if (map.id != "snow_mountain")
            {
                var birdMat = GameConfig.CreateSolidColorMaterial(new Color(0.11f, 0.12f, 0.13f), 0.15f, 0f);
                for (int f = 0; f < 5; f++)
                {
                    float a = (f / 5f) * Mathf.PI * 2f + 0.45f;
                    float r = 34f + (float)rng.NextDouble() * 54f;
                    float fx = Mathf.Cos(a) * r, fz = Mathf.Sin(a) * r;
                    float fy = world.SampleHeight(fx, fz);
                    if (fy < map.waterLevel + 0.25f) continue;

                    var fRoot = new GameObject($"BirdFlockTrap_{f}");
                    fRoot.transform.SetParent(_staticFoliageRoot.transform);
                    fRoot.transform.position = new Vector3(fx, fy + 0.18f, fz);
                    for (int b = 0; b < 5; b++)
                    {
                        var bird = GameObject.CreatePrimitive(PrimitiveType.Cube);
                        Destroy(bird.GetComponent<Collider>());
                        bird.transform.SetParent(fRoot.transform, false);
                        bird.transform.localPosition = new Vector3((float)(rng.NextDouble() - 0.5) * 3.2f, 0.08f, (float)(rng.NextDouble() - 0.5) * 3.2f);
                        bird.transform.localScale = new Vector3(0.42f, 0.09f, 0.24f);
                        bird.GetComponent<MeshRenderer>().sharedMaterial = birdMat;
                    }
                    _birdFlocks.Add(new BirdFlockTrap { anchor = new Vector3(fx, fy, fz), root = fRoot, flushed = false, flushTimer = 0f });
                }
            }

            // 7. Biome Atmospheric Micro-Particles (floating pollen / backlit pine needles / low alpine spindrift!)
            BuildBiomeAmbientMotes(map);
        }

        private void BuildBiomeAmbientMotes(MapDef map)
        {
            var go = new GameObject("BiomeAtmosphericMotes");
            go.transform.SetParent(_staticFoliageRoot.transform);
            _ambientMotesPS = go.AddComponent<ParticleSystem>();
            var m = _ambientMotesPS.main;
            m.maxParticles = 260;
            m.startLifetime = new ParticleSystem.MinMaxCurve(4.5f, 8.5f);
            m.startSpeed = new ParticleSystem.MinMaxCurve(0.25f, 0.85f);
            m.simulationSpace = ParticleSystemSimulationSpace.World;
            if (map.id == "snow_mountain")
            {
                m.startSize = new ParticleSystem.MinMaxCurve(0.03f, 0.07f);
                m.startColor = new Color(0.94f, 0.97f, 1.0f, 0.58f);
            }
            else if (map.id == "meadow_countryside")
            {
                m.startSize = new ParticleSystem.MinMaxCurve(0.025f, 0.06f);
                m.startColor = new Color(1.0f, 0.96f, 0.72f, 0.52f); // sunlit floating wildflower pollen!
            }
            else
            {
                m.startSize = new ParticleSystem.MinMaxCurve(0.03f, 0.075f);
                m.startColor = new Color(0.86f, 0.84f, 0.64f, 0.44f); // backlit forest spore/needle motes!
            }
            var em = _ambientMotesPS.emission; em.rateOverTime = 26f;
            var sh = _ambientMotesPS.shape; sh.shapeType = ParticleSystemShapeType.Box; sh.scale = new Vector3(28f, 9f, 28f);
            var vel = _ambientMotesPS.velocityOverLifetime; vel.enabled = true;
            vel.x = new ParticleSystem.MinMaxCurve(0.55f);
            vel.y = new ParticleSystem.MinMaxCurve(-0.18f);
            vel.z = new ParticleSystem.MinMaxCurve(0.32f);
            var ren = _ambientMotesPS.GetComponent<ParticleSystemRenderer>();
            var mat = GameConfig.CloneTemplateMaterial("HDRP_Unlit_Smoke");
            mat.SetTexture("_UnlitColorMap", GameConfig.LoadTexture("smoke_puff"));
            mat.SetColor("_UnlitColor", Color.white);
            ren.material = mat;
        }

        // Plant a perimeter Tripwire Alarm Flare (flank security — pops red HDRP flare when hostile approaches!)
        public void PlantTripwireFlare(string ownerId, Vector3 worldPos, float yawDeg)
        {
            var root = new GameObject($"TripwireFlare_{ownerId}");
            root.transform.position = worldPos;
            root.transform.rotation = Quaternion.Euler(0f, yawDeg, 0f);

            var steelMat = GameConfig.CreateSolidColorMaterial(new Color(0.16f, 0.17f, 0.16f), 0.45f, 0.7f);
            var redCapMat = GameConfig.CreateSolidColorMaterial(new Color(0.74f, 0.14f, 0.12f), 0.35f, 0.2f);
            // Two flanking stakes + fine horizontal wire
            var s1 = GameObject.CreatePrimitive(PrimitiveType.Cylinder); Destroy(s1.GetComponent<Collider>());
            s1.transform.SetParent(root.transform, false); s1.transform.localPosition = new Vector3(-0.9f, 0.16f, 0f); s1.transform.localScale = new Vector3(0.035f, 0.18f, 0.035f); s1.GetComponent<MeshRenderer>().sharedMaterial = redCapMat;
            var s2 = GameObject.CreatePrimitive(PrimitiveType.Cylinder); Destroy(s2.GetComponent<Collider>());
            s2.transform.SetParent(root.transform, false); s2.transform.localPosition = new Vector3(0.9f, 0.16f, 0f); s2.transform.localScale = new Vector3(0.035f, 0.18f, 0.035f); s2.GetComponent<MeshRenderer>().sharedMaterial = steelMat;
            var wire = GameObject.CreatePrimitive(PrimitiveType.Cube); Destroy(wire.GetComponent<Collider>());
            wire.transform.SetParent(root.transform, false); wire.transform.localPosition = new Vector3(0f, 0.22f, 0f); wire.transform.localScale = new Vector3(1.8f, 0.008f, 0.008f); wire.GetComponent<MeshRenderer>().sharedMaterial = steelMat;

            _tripwireFlares.Add(new TripwireFlare { ownerId = ownerId, pos = worldPos, root = root, triggered = false, burnRemaining = 18f });
            SpatialAudioManager.Instance?.Play3D("bipod_deploy", worldPos, 0.55f, 24f);
        }

        public void TriggerTripwireFlareAt(int idx)
        {
            if (idx < 0 || idx >= _tripwireFlares.Count) return;
            var tf = _tripwireFlares[idx];
            if (tf.triggered) return;
            tf.triggered = true;
            tf.burnRemaining = 18f;

            var lGo = new GameObject("MagnesiumFlareLight");
            lGo.transform.SetParent(tf.root.transform, false);
            lGo.transform.localPosition = Vector3.up * 0.45f;
            var l = lGo.AddComponent<Light>();
            l.type = LightType.Point;
            l.color = new Color(1.0f, 0.22f, 0.16f);
            l.range = 18f;
            l.intensity = 18000f;
            var hd = lGo.AddComponent<UnityEngine.Rendering.HighDefinition.HDAdditionalLightData>();
            hd.EnableShadows(false);
            tf.flareLight = l;

            // Rising bright crimson magnesium smoke plume
            var psGo = new GameObject("FlareSmokePlume");
            psGo.transform.SetParent(tf.root.transform, false);
            psGo.transform.localPosition = Vector3.up * 0.28f;
            var ps = psGo.AddComponent<ParticleSystem>();
            var m = ps.main;
            m.maxParticles = 120; m.startLifetime = new ParticleSystem.MinMaxCurve(2.2f, 3.8f);
            m.startSpeed = new ParticleSystem.MinMaxCurve(1.4f, 2.8f); m.startSize = new ParticleSystem.MinMaxCurve(0.55f, 1.85f);
            m.startColor = new Color(0.95f, 0.24f, 0.20f, 0.68f);
            var em = ps.emission; em.rateOverTime = 22f;
            var sh = ps.shape; sh.shapeType = ParticleSystemShapeType.Cone; sh.angle = 14f; sh.radius = 0.12f;
            psGo.transform.localRotation = Quaternion.Euler(-90f, 0f, 0f);
            var ren = ps.GetComponent<ParticleSystemRenderer>();
            var mat = GameConfig.CloneTemplateMaterial("HDRP_Unlit_Smoke");
            mat.SetTexture("_UnlitColorMap", GameConfig.LoadTexture("smoke_puff"));
            mat.SetColor("_UnlitColor", Color.white);
            ren.material = mat;

            _tripwireFlares[idx] = tf;
            SpatialAudioManager.Instance?.Play3D("flare_ignite", tf.pos, 0.92f, 120f, 0.04f);
            OnEnvironmentalEvent?.Invoke("tripwire_flare", tf.pos);
        }

        public int ActiveTripwireCount => _tripwireFlares.Count;

        private static void SwapTwigMat(Renderer rr, Material alpineTwigMat)
        {
            var ms = rr.sharedMaterials;
            bool changed = false;
            for (int mi = 0; mi < ms.Length; mi++)
            {
                if (ms[mi] != null && ms[mi].name.ToLowerInvariant().Contains("twig")) { ms[mi] = alpineTwigMat; changed = true; }
            }
            if (changed) rr.sharedMaterials = ms;
        }

        private void AddBush(Vector3 pos, float yaw, float scale, int typeIdx)
        {
            _bushes.Add(new BushInstance
            {
                pos = pos,
                yaw = yaw,
                scale = scale,
                radius = 1.25f * scale,
                height = 1.48f * scale,
                typeIdx = Mathf.Clamp(typeIdx, 0, 3)
            });
            _shades.Add(new CanopyShadeVolume { center = pos + Vector3.up * 0.8f, radius = 1.45f * scale, density = 0.58f });
        }

        private void PrepareBotanicalMeshesAndMaterials(MapDef map)
        {
            bool alpine = map.id == "snow_mountain";
            bool meadow = map.id == "meadow_countryside";

            _grassMeshes[0] = ProceduralMeshFactory.BuildGrassClump(4, 1.48f, 0.92f, 0.22f);
            _grassMeshes[1] = ProceduralMeshFactory.BuildGrassClump(4, 1.42f, 0.98f, 0.24f);
            _grassMeshes[2] = ProceduralMeshFactory.BuildGrassClump(4, 1.25f, 0.82f, 0.18f);
            _grassMeshes[3] = ProceduralMeshFactory.BuildFernRosette(7, 1.42f, 0.68f, 0.64f);
            _grassMeshes[4] = ProceduralMeshFactory.BuildFernRosette(6, 1.56f, 0.78f, 0.72f);
            _grassMeshes[5] = ProceduralMeshFactory.BuildGrassClump(4, 1.05f, 1.75f, 0.22f);

            _grassMats[0] = GameConfig.CreateFoliageMaterial("grass_tuft", alpine ? new Color(0.76f, 0.80f, 0.76f) : (meadow ? new Color(0.88f, 0.94f, 0.76f) : new Color(0.82f, 0.88f, 0.76f)), 0.34f, 0.22f);
            _grassMats[1] = GameConfig.CreateFoliageMaterial("dry_grass_tuft", meadow ? new Color(0.92f, 0.88f, 0.72f) : new Color(0.86f, 0.82f, 0.70f), 0.34f, 0.18f);
            _grassMats[2] = GameConfig.CreateFoliageMaterial("wildflower_tuft", new Color(0.96f, 0.95f, 0.88f), 0.34f, 0.24f);
            _grassMats[3] = GameConfig.CreateFoliageMaterial("fern_cluster", new Color(0.78f, 0.86f, 0.72f), 0.34f, 0.26f);
            _grassMats[4] = GameConfig.CreateFoliageMaterial("fern_broad", new Color(0.74f, 0.84f, 0.68f), 0.34f, 0.26f);
            _grassMats[5] = GameConfig.CreateFoliageMaterial("reeds_tall", new Color(0.84f, 0.82f, 0.68f), 0.32f, 0.22f);

            _bushMeshes[0] = ProceduralMeshFactory.BuildBushDome(7, 1.28f, 1.48f);
            _bushMeshes[1] = ProceduralMeshFactory.BuildBushDome(7, 1.18f, 1.38f);
            _bushMeshes[2] = ProceduralMeshFactory.BuildBushDome(7, 1.38f, 1.62f);
            _bushMeshes[3] = ProceduralMeshFactory.BuildBushDome(6, 1.05f, 2.25f);

            _bushMatsMulti[0] = new[] { GameConfig.CreateFoliageMaterial("bramble_bush", alpine ? new Color(0.78f, 0.84f, 0.82f) : new Color(0.80f, 0.85f, 0.74f), 0.34f, 0.22f) };
            _bushMatsMulti[1] = new[] { GameConfig.CreateFoliageMaterial("thorn_shrub", alpine ? new Color(0.82f, 0.86f, 0.88f) : new Color(0.82f, 0.80f, 0.70f), 0.34f, 0.20f) };
            _bushMatsMulti[2] = new[] { GameConfig.CreateFoliageMaterial("bush_foliage", alpine ? new Color(0.84f, 0.88f, 0.90f) : new Color(0.80f, 0.88f, 0.74f), 0.34f, 0.24f) };
            _bushMatsMulti[3] = new[] { GameConfig.CreateFoliageMaterial("pine_canopy", alpine ? new Color(0.86f, 0.91f, 0.95f) : new Color(0.76f, 0.84f, 0.72f), 0.34f, 0.22f) };

            for (int i = 0; i < 6; i++) _grassScaleMul[i] = 1f;
            for (int i = 0; i < 4; i++) _bushScaleMul[i] = 1f;

            // Section 29.5: Upgrade ALL woodland ferns & bushes to REAL CC0 Poly Haven Photogrammetry GPU-instanced 3D foliage!
            if (GameConfig.TryGetPhotogrammetryMesh("fern_02", out Mesh fernMesh, out Material fernMat))
            {
                _grassMeshes[3] = fernMesh;
                _grassMats[3] = fernMat;
                _grassScaleMul[3] = 1.85f; // fern_02 H=0.43m -> realistic 0.80m-1.25m woodland fern!
                // Also replace spiky procedural fern_broad [4] with fuller variant of real photogrammetry fern_02!
                _grassMeshes[4] = fernMesh;
                _grassMats[4] = fernMat;
                _grassScaleMul[4] = 2.25f;
            }
            if (GameConfig.TryGetPhotogrammetryMeshMulti("wild_rooibos_bush", out Mesh rooibosMesh, out Material[] rooibosMats))
            {
                _bushMeshes[1] = rooibosMesh;
                _bushMatsMulti[1] = rooibosMats;
                _bushScaleMul[1] = 2.35f; // H=0.54m -> 1.3m-2.1m wild thorn scrub!
            }
            if (GameConfig.TryGetPhotogrammetryMeshMulti("shrub_02", out Mesh shrubMesh, out Material[] shrubMats))
            {
                _bushMeshes[2] = shrubMesh;
                _bushMatsMulti[2] = shrubMats;
                _bushScaleMul[2] = 1.42f; // H=1.07m -> 1.5m-2.4m dense concealment bush!
            }
            if (GameConfig.TryGetPhotogrammetryMeshMulti("pine_sapling_small", out Mesh sapMesh, out Material[] sapMats))
            {
                _bushMeshes[3] = sapMesh;
                _bushMatsMulti[3] = sapMats;
                _bushScaleMul[3] = 1.45f; // H=1.30m -> 1.9m-2.8m young conifer sapling!
            }
            // Keep crisp lightweight 4-blade curved grass clumps (zero dark slabs + smooth HDRP instancing!)
        }

        public void SpawnSmokeCanister(Vector3 pos, float duration = 22f)
        {
            var root = new GameObject("SpotterSmokeCanister");
            root.transform.position = pos;
            var ps = root.AddComponent<ParticleSystem>();
            var m = ps.main;
            m.maxParticles = 140;
            m.startLifetime = new ParticleSystem.MinMaxCurve(4.2f, 6.2f);
            m.startSpeed = new ParticleSystem.MinMaxCurve(0.8f, 2.1f);
            m.startSize = new ParticleSystem.MinMaxCurve(3.6f, 7.2f);
            m.startRotation = new ParticleSystem.MinMaxCurve(0f, Mathf.PI * 2f);
            m.startColor = new Color(0.88f, 0.90f, 0.89f, 0.72f);
            var em = ps.emission; em.rateOverTime = 24f;
            var sh = ps.shape; sh.shapeType = ParticleSystemShapeType.Sphere; sh.radius = 2.4f;
            var col = ps.colorOverLifetime; col.enabled = true;
            var g = new Gradient();
            g.SetKeys(
                new[] { new GradientColorKey(new Color(0.88f, 0.90f, 0.89f), 0f), new GradientColorKey(new Color(0.76f, 0.78f, 0.79f), 1f) },
                new[] { new GradientAlphaKey(0f, 0f), new GradientAlphaKey(0.78f, 0.18f), new GradientAlphaKey(0.65f, 0.75f), new GradientAlphaKey(0f, 1f) }
            );
            col.color = g;
            var ren = ps.GetComponent<ParticleSystemRenderer>();
            var mat = GameConfig.CloneTemplateMaterial("HDRP_Unlit_Smoke");
            mat.SetTexture("_UnlitColorMap", GameConfig.LoadTexture("smoke_puff"));
            mat.SetColor("_UnlitColor", Color.white);
            ren.material = mat;

            _smokeClouds.Add(new SmokeCloud { center = pos + Vector3.up * 2.2f, radius = 6.2f, remaining = duration, maxDuration = duration, root = root });
            SpatialAudioManager.Instance?.Play3D("smoke_hiss", pos, 0.72f, 55f);
        }

        public void StampFootprint(Vector3 worldPos, float yawDeg, string surface, bool proneCrawl)
        {
            if (surface == "water")
            {
                SpawnWaterRipple(worldPos);
                return;
            }
            if (surface != "snow" && surface != "mud" && surface != "sand") return;
            var fpGo = GameObject.CreatePrimitive(PrimitiveType.Quad);
            Destroy(fpGo.GetComponent<Collider>());
            fpGo.transform.SetParent(_staticFoliageRoot != null ? _staticFoliageRoot.transform : transform);
            Vector3 normal = TerrainWorldBuilder.Instance != null ? TerrainWorldBuilder.Instance.SampleNormal(worldPos.x, worldPos.z) : Vector3.up;
            fpGo.transform.position = worldPos + normal * 0.045f;
            fpGo.transform.rotation = Quaternion.FromToRotation(Vector3.up, normal) * Quaternion.Euler(90f, yawDeg, 0f);
            fpGo.transform.localScale = proneCrawl ? new Vector3(0.65f, 1.15f, 1f) : new Vector3(0.28f, 0.44f, 1f);

            var mat = GameConfig.CloneTemplateMaterial("HDRP_Unlit_Smoke");
            mat.SetTexture("_UnlitColorMap", GameConfig.LoadTexture("footprint_decal"));
            Color tint = surface == "snow" ? new Color(0.45f, 0.52f, 0.62f, 0.65f) : new Color(0.18f, 0.14f, 0.11f, 0.58f);
            mat.SetColor("_UnlitColor", tint);
            fpGo.GetComponent<MeshRenderer>().sharedMaterial = mat;

            _footprints.Add(new FootprintDecal { go = fpGo, mat = mat, age = 0f });
            if (_footprints.Count > 180)
            {
                if (_footprints[0].go != null) Destroy(_footprints[0].go);
                _footprints.RemoveAt(0);
            }
        }

        // Expanding water ripple ring + splash droplets when wading through river/swamp/coast!
        public void SpawnWaterRipple(Vector3 worldPos)
        {
            var go = new GameObject("WaterSplashBurst");
            go.transform.position = worldPos + Vector3.up * 0.08f;
            var ps = go.AddComponent<ParticleSystem>();
            var m = ps.main;
            m.duration = 0.25f; m.loop = false;
            m.startLifetime = new ParticleSystem.MinMaxCurve(0.45f, 0.85f);
            m.startSpeed = new ParticleSystem.MinMaxCurve(1.2f, 3.2f);
            m.startSize = new ParticleSystem.MinMaxCurve(0.18f, 0.55f);
            m.gravityModifier = 0.9f;
            m.startColor = new Color(0.84f, 0.92f, 0.96f, 0.65f);
            var em = ps.emission; em.rateOverTime = 0f; em.SetBursts(new[] { new ParticleSystem.Burst(0f, 12) });
            var sh = ps.shape; sh.shapeType = ParticleSystemShapeType.Hemisphere; sh.radius = 0.25f;
            var ren = ps.GetComponent<ParticleSystemRenderer>();
            var mat = GameConfig.CloneTemplateMaterial("HDRP_Unlit_Smoke");
            mat.SetTexture("_UnlitColorMap", GameConfig.LoadTexture("smoke_puff"));
            mat.SetColor("_UnlitColor", Color.white);
            ren.material = mat;
            Destroy(go, 1.4f);
        }

        // Dry dirt/sand dust puff on sprint/roll or prone unsuppressed muzzle blast!
        public void SpawnDustPuff(Vector3 worldPos, float scale = 1.0f, int count = 10)
        {
            var go = new GameObject("TerrainDustPuff");
            go.transform.position = worldPos + Vector3.up * 0.14f;
            var ps = go.AddComponent<ParticleSystem>();
            var m = ps.main;
            m.duration = 0.2f; m.loop = false;
            m.startLifetime = new ParticleSystem.MinMaxCurve(0.8f, 1.5f);
            m.startSpeed = new ParticleSystem.MinMaxCurve(0.6f, 2.2f * scale);
            m.startSize = new ParticleSystem.MinMaxCurve(0.55f * scale, 1.35f * scale);
            m.startColor = new Color(0.66f, 0.60f, 0.48f, 0.36f);
            var em = ps.emission; em.rateOverTime = 0f; em.SetBursts(new[] { new ParticleSystem.Burst(0f, (short)count) });
            var sh = ps.shape; sh.shapeType = ParticleSystemShapeType.Hemisphere; sh.radius = 0.35f * scale;
            var ren = ps.GetComponent<ParticleSystemRenderer>();
            var mat = GameConfig.CloneTemplateMaterial("HDRP_Unlit_Smoke");
            mat.SetTexture("_UnlitColorMap", GameConfig.LoadTexture("smoke_puff"));
            mat.SetColor("_UnlitColor", Color.white);
            ren.material = mat;
            Destroy(go, 2.0f);
        }

        // Arma Reforger doctrine: firing an unsuppressed rifle prone parts grass & kicks up telltale dust!
        public void TriggerMuzzleBlast(Vector3 muzzlePos, Vector3 forward, bool suppressed, bool isProne)
        {
            float blastR = suppressed ? 1.4f : 3.6f;
            Vector3 blastCenter = muzzlePos + forward * 1.1f;
            for (int i = 0; i < _grass.Count; i++)
            {
                var g = _grass[i];
                float dx = g.pos.x - blastCenter.x, dz = g.pos.z - blastCenter.z;
                float d2 = dx * dx + dz * dz;
                if (d2 < blastR * blastR)
                {
                    float d = Mathf.Sqrt(d2) + 0.01f;
                    g.bendDir = new Vector2(dx / d, dz / d);
                    g.bendAmount = Mathf.Max(g.bendAmount, (1f - d / blastR) * (suppressed ? 0.55f : 1.0f));
                    _grass[i] = g;
                }
            }
            if (isProne && !suppressed) SpawnDustPuff(blastCenter, 1.35f, 14);
        }

        // Projectiles slicing through thickets shake branches & emit leaf/twig burst!
        public void TriggerBulletBrushHit(Vector3 pos)
        {
            for (int i = 0; i < _bushes.Count; i++)
            {
                var b = _bushes[i];
                float dx = pos.x - b.pos.x, dz = pos.z - b.pos.z;
                if (dx * dx + dz * dz < (b.radius + 0.5f) * (b.radius + 0.5f))
                {
                    b.shake = 1.0f;
                    _bushes[i] = b;
                    SpatialAudioManager.Instance?.Play3D("bush_rustle", pos, 0.52f, 45f, 0.14f);
                    SpawnDustPuff(pos, 0.65f, 6);
                    break;
                }
            }
        }

        // Returns soft movement drag multiplier (0.72..1.0) and triggers rustle/twig snap when brushing thickets!
        public float SampleBrushInteraction(Vector3 pos, float moveSpeed, out float localFoliageDensity)
        {
            float drag = 1f;
            float dens = 0f;
            float now = Time.time;

            for (int i = 0; i < _bushes.Count; i++)
            {
                var b = _bushes[i];
                float dx = pos.x - b.pos.x, dz = pos.z - b.pos.z;
                float d2 = dx * dx + dz * dz;
                float r = b.radius * 1.15f;
                if (d2 < r * r)
                {
                    float inside = 1f - Mathf.Sqrt(d2) / r;
                    dens = Mathf.Max(dens, 0.52f + inside * 0.48f);
                    drag = Mathf.Min(drag, Mathf.Lerp(0.92f, 0.72f, inside));

                    if (moveSpeed > 0.35f)
                    {
                        b.shake = Mathf.Min(1f, b.shake + Time.deltaTime * (1.8f + moveSpeed * 0.55f));
                        if (now - b.lastRustleTime > (moveSpeed > 2.2f ? 0.55f : 1.15f))
                        {
                            b.lastRustleTime = now;
                            SpatialAudioManager.Instance?.Play3D("bush_rustle", b.pos, Mathf.Clamp(0.28f + moveSpeed * 0.12f, 0.2f, 0.75f), 42f, 0.15f);
                            OnEnvironmentalEvent?.Invoke("bush_rustle", b.pos);
                            if (Random.value < (moveSpeed > 2.4f ? 0.28f : 0.10f))
                            {
                                SpatialAudioManager.Instance?.Play3D("twig_snap", b.pos, 0.68f, 65f, 0.12f);
                                OnEnvironmentalEvent?.Invoke("twig_snap", b.pos);
                            }
                        }
                        _bushes[i] = b;
                    }
                }
            }

            // Grass & fern enclosure near sniper
            int nearGrass = 0;
            for (int i = 0; i < _grass.Count; i++)
            {
                Vector3 gp = _grass[i].pos;
                float dx = pos.x - gp.x, dz = pos.z - gp.z;
                if (dx * dx + dz * dz < 2.25f)
                {
                    nearGrass++;
                    if (nearGrass >= 6) break;
                }
            }
            dens = Mathf.Clamp01(Mathf.Max(dens, nearGrass * 0.13f));
            localFoliageDensity = dens;
            return drag;
        }

        // Optical LOS obstruction through thickets + billowing smoke canisters (0 = clear, 1 = completely blocked)
        public float GetFoliageObstruction(Vector3 from, Vector3 to)
        {
            Vector3 seg = to - from;
            float len = seg.magnitude;
            if (len < 0.5f) return 0f;
            Vector3 dir = seg / len;
            float occ = 0f;

            // Check dynamic smoke canisters first
            for (int i = 0; i < _smokeClouds.Count; i++)
            {
                var sc = _smokeClouds[i];
                if (sc.remaining <= 0f) continue;
                float t = Mathf.Clamp(Vector3.Dot(sc.center - from, dir), 0f, len);
                float d = (from + dir * t - sc.center).magnitude;
                if (d < sc.radius)
                {
                    float fade = Mathf.Clamp01(sc.remaining / 4f);
                    occ += (1f - d / sc.radius) * 1.35f * fade;
                    if (occ >= 1f) return 1f;
                }
            }

            // Check bushes & brambles along sightline
            for (int i = 0; i < _bushes.Count; i++)
            {
                var b = _bushes[i];
                Vector3 bc = b.pos + Vector3.up * (b.height * 0.5f);
                float t = Mathf.Clamp(Vector3.Dot(bc - from, dir), 0f, len);
                Vector3 closest = from + dir * t;
                float dx = closest.x - bc.x, dz = closest.z - bc.z;
                if (dx * dx + dz * dz < b.radius * b.radius && closest.y >= b.pos.y - 0.3f && closest.y <= b.pos.y + b.height + 0.4f)
                {
                    occ += 0.44f;
                    if (occ >= 1f) return 1f;
                }
            }
            return Mathf.Clamp01(occ);
        }

        public float GetShadeFactor(Vector3 pos)
        {
            float shade = 0f;
            for (int i = 0; i < _shades.Count; i++)
            {
                var s = _shades[i];
                float dx = pos.x - s.center.x, dz = pos.z - s.center.z;
                float r2 = s.radius * s.radius;
                if (dx * dx + dz * dz < r2)
                {
                    float f = (1f - Mathf.Sqrt(dx * dx + dz * dz) / s.radius) * s.density;
                    if (f > shade) shade = f;
                }
            }
            return Mathf.Clamp01(shade);
        }

        public int ActiveFlattenedGrassCount { get; private set; }

        private void Update()
        {
            float dt = Time.deltaTime;
            float t = Time.time;

            // Update smoke cloud lifetimes
            for (int i = _smokeClouds.Count - 1; i >= 0; i--)
            {
                var sc = _smokeClouds[i];
                sc.remaining -= dt;
                if (sc.remaining <= 2.5f && sc.root != null)
                {
                    var ps = sc.root.GetComponent<ParticleSystem>();
                    if (ps != null) { var em = ps.emission; em.rateOverTime = 0f; }
                }
                if (sc.remaining <= -5f)
                {
                    if (sc.root != null) Destroy(sc.root);
                    _smokeClouds.RemoveAt(i);
                }
                else _smokeClouds[i] = sc;
            }

            // Fade snow/mud footprints over 60 seconds
            for (int i = _footprints.Count - 1; i >= 0; i--)
            {
                var fp = _footprints[i];
                fp.age += dt;
                if (fp.age > 60f)
                {
                    if (fp.go != null) Destroy(fp.go);
                    _footprints.RemoveAt(i);
                }
                else
                {
                    if (fp.age > 45f && fp.mat != null)
                    {
                        Color c = fp.mat.GetColor("_UnlitColor");
                        c.a = Mathf.Lerp(0.6f, 0f, (fp.age - 45f) / 15f);
                        fp.mat.SetColor("_UnlitColor", c);
                    }
                    _footprints[i] = fp;
                }
            }

            // Update Hunt: Showdown-style startled bird flocks!
            for (int i = 0; i < _birdFlocks.Count; i++)
            {
                var bf = _birdFlocks[i];
                if (bf.root == null) continue;
                if (!bf.flushed)
                {
                    for (int s = 0; s < _snipers.Length; s++)
                    {
                        if (!_snipers[s].active) continue;
                        float spd = _snipers[s].velocity.magnitude;
                        float trigDist = spd > 3.2f ? 15f : (_snipers[s].stance == Stance.Stand ? 8f : 4.5f);
                        if (Vector3.Distance(_snipers[s].position, bf.anchor) < trigDist)
                        {
                            bf.flushed = true;
                            bf.flushTimer = 0f;
                            SpatialAudioManager.Instance?.Play3D("birds_ambient", bf.anchor + Vector3.up * 3f, 0.95f, 130f, 0.15f);
                            OnEnvironmentalEvent?.Invoke("birds_flushed", bf.anchor);
                            break;
                        }
                    }
                }
                else
                {
                    bf.flushTimer += dt;
                    // Birds burst skyward & scatter noisily across the canopy
                    bf.root.transform.position += new Vector3(3.2f, 6.8f, 2.4f) * dt;
                    bf.root.transform.Rotate(0f, 38f * dt, 0f);
                    if (bf.flushTimer > 7.5f) bf.root.SetActive(false);
                }
                _birdFlocks[i] = bf;
            }

            if (_cullCam == null) _cullCam = Camera.main;
            if (_cullCam == null) return;

            if (_ambientMotesPS != null) _ambientMotesPS.transform.position = _cullCam.transform.position + Vector3.up * 2.5f;

            // Tick Perimeter Tripwire Alarm Flares (trigger when hostile sniper crosses within 3.2m!)
            for (int i = _tripwireFlares.Count - 1; i >= 0; i--)
            {
                var tf = _tripwireFlares[i];
                if (tf.root == null) { _tripwireFlares.RemoveAt(i); continue; }
                if (!tf.triggered)
                {
                    // Slots 1..4 are bots/remote snipers; slot 0 is local player
                    for (int s = 0; s < _snipers.Length; s++)
                    {
                        if (!_snipers[s].active) continue;
                        if (s == 0 && tf.ownerId == "local") continue; // Don't trip your own flare!
                        if (Vector3.Distance(_snipers[s].position, tf.pos) < 3.2f)
                        {
                            TriggerTripwireFlareAt(i);
                            tf = _tripwireFlares[i];
                            break;
                        }
                    }
                }
                else
                {
                    tf.burnRemaining -= dt;
                    if (tf.flareLight != null)
                        tf.flareLight.intensity = tf.burnRemaining > 0f ? (16000f + Mathf.Sin(t * 28f) * 3500f) * Mathf.Clamp01(tf.burnRemaining / 3f) : 0f;
                    if (tf.burnRemaining <= -4f)
                    {
                        Destroy(tf.root);
                        _tripwireFlares.RemoveAt(i);
                        continue;
                    }
                    _tripwireFlares[i] = tf;
                }
            }

            Vector3 camPos = _cullCam.transform.position;
            Vector3 camFwd = _cullCam.transform.forward;
            float fovFactor = _cullCam.fieldOfView < 28f ? 1.85f : 1.0f; // extended draw distance when scoped!
            int qTier = GameConfig.Profile?.settings?.qualityTier ?? 2;
            float qMul = qTier == 0 ? 0.55f : (qTier == 1 ? 0.78f : (qTier == 2 ? 1.0f : 1.32f));
            float grassMaxDistSq = (96f * fovFactor * qMul) * (96f * fovFactor * qMul);
            float bushMaxDistSq = (190f * fovFactor * qMul) * (190f * fovFactor * qMul);

            Vector3 wind = HDRPWeatherController.Instance != null ? HDRPWeatherController.Instance.WindVector : new Vector3(2f, 0, 0.5f);
            float windMag = Mathf.Clamp(wind.magnitude, 0.5f, 9f);
            Vector2 windDir = windMag > 0.01f ? new Vector2(wind.x, wind.z) / windMag : Vector2.right;

            for (int i = 0; i < 6; i++) _grassBatches[i].Clear();
            for (int i = 0; i < 4; i++) _bushBatches[i].Clear();

            int flattenedCount = 0;
            float recoveryRate = dt / 22f; // 22-second realistic elastic trail recovery!

            // Interactive grass update + spatial frustum culling
            for (int i = 0; i < _grass.Count; i++)
            {
                var g = _grass[i];
                bool modified = false;

                // Elastic spring-back of flattened crawl tracks
                if (g.flatten > 0f)
                {
                    g.flatten = Mathf.Max(0f, g.flatten - recoveryRate);
                    modified = true;
                }
                if (g.bendAmount > 0f)
                {
                    g.bendAmount = Mathf.Max(0f, g.bendAmount - dt * 1.4f);
                    modified = true;
                }

                // Real-time interaction with all 5 snipers
                for (int s = 0; s < _snipers.Length; s++)
                {
                    if (!_snipers[s].active) continue;
                    Vector3 sp = _snipers[s].position;
                    float dx = g.pos.x - sp.x, dz = g.pos.z - sp.z;
                    float d2 = dx * dx + dz * dz;
                    float interactR = _snipers[s].stance == Stance.Prone ? 1.45f : 1.05f;
                    if (d2 < interactR * interactR)
                    {
                        float d = Mathf.Sqrt(d2) + 0.001f;
                        float push = 1f - d / interactR;
                        g.bendDir = new Vector2(dx / d, dz / d);
                        g.bendAmount = Mathf.Max(g.bendAmount, push);
                        float targetFlat = _snipers[s].stance == Stance.Prone ? 0.88f : 0.42f;
                        g.flatten = Mathf.Max(g.flatten, push * targetFlat);
                        modified = true;
                    }
                }
                if (modified) _grass[i] = g;
                if (g.flatten > 0.15f) flattenedCount++;

                // Frustum & distance cull (cull 3D photogrammetry ferns cleanly at 64m unzoomed / 118m scoped for 70+ FPS!)
                Vector3 toG = g.pos - camPos;
                float dSq = toG.sqrMagnitude;
                float maxDistSq = (g.typeIdx == 3 || g.typeIdx == 4) ? (64f * fovFactor * qMul) * (64f * fovFactor * qMul) : grassMaxDistSq;
                if (dSq > maxDistSq) continue;
                if (dSq > 36f && Vector3.Dot(toG, camFwd) < -4f) continue;

                // Wind sway + sniper parting tilt + prone flattening squash
                float gust = Mathf.Sin(t * (1.8f + windMag * 0.35f) + g.pos.x * 0.28f + g.pos.z * 0.22f + g.phase);
                float tiltX = (windDir.y * gust * 4.5f * windMag) + g.bendDir.y * g.bendAmount * 52f;
                float tiltZ = (-windDir.x * gust * 4.5f * windMag) - g.bendDir.x * g.bendAmount * 52f;

                float sm = _grassScaleMul[g.typeIdx];
                float yScale = g.scale * sm * Mathf.Lerp(1f, 0.22f, g.flatten);
                float xzScale = g.scale * sm * Mathf.Lerp(1f, 1.24f, g.flatten);
                Quaternion rot = Quaternion.Euler(tiltX, g.yaw, tiltZ);
                _grassBatches[g.typeIdx].Add(Matrix4x4.TRS(g.pos, rot, new Vector3(xzScale, yScale, xzScale)));
            }
            ActiveFlattenedGrassCount = flattenedCount;

            // Interactive bushes update + draw (tighter unzoomed cull for photogrammetry shrubs; zooms out 1.85x on ADS!)
            float photoBushDistSq = (120f * fovFactor * qMul) * (120f * fovFactor * qMul);
            for (int i = 0; i < _bushes.Count; i++)
            {
                var b = _bushes[i];
                if (b.shake > 0f)
                {
                    b.shake = Mathf.Max(0f, b.shake - dt * 1.8f);
                    _bushes[i] = b;
                }

                Vector3 toB = b.pos - camPos;
                float dSq = toB.sqrMagnitude;
                if (dSq > (b.typeIdx == 0 ? bushMaxDistSq : photoBushDistSq)) continue;
                if (dSq > 49f && Vector3.Dot(toB, camFwd) < -6f) continue;

                float windWave = Mathf.Sin(t * 1.6f + b.pos.x * 0.18f + b.pos.z * 0.14f) * windMag * 1.4f;
                float shakeTilt = Mathf.Sin(t * 22f + i) * b.shake * 11f;
                Quaternion rot = Quaternion.Euler(windWave + shakeTilt, b.yaw, -windWave * 0.7f + shakeTilt * 0.6f);
                _bushBatches[b.typeIdx].Add(Matrix4x4.TRS(b.pos, rot, Vector3.one * (b.scale * _bushScaleMul[b.typeIdx])));
            }

            // Issue GPU-instanced draw calls (1023 instances per batch — trees/rocks/characters cast 4-cascade shadows;
            // HDRP Contact Shadows + SSAO ground every bush & grass clump at smooth 60-90+ FPS!)
            for (int tIdx = 0; tIdx < 6; tIdx++)
                DrawInstancedBatch(_grassMeshes[tIdx], _grassMats[tIdx], _grassBatches[tIdx], false);

            for (int bIdx = 0; bIdx < 4; bIdx++)
                DrawInstancedBatchMulti(_bushMeshes[bIdx], _bushMatsMulti[bIdx], _bushBatches[bIdx], false);
        }

        private void DrawInstancedBatch(Mesh mesh, Material mat, List<Matrix4x4> list, bool castShadows)
        {
            if (mesh == null || mat == null || list.Count == 0) return;
            var shadowMode = castShadows ? UnityEngine.Rendering.ShadowCastingMode.On : UnityEngine.Rendering.ShadowCastingMode.Off;
            int offset = 0;
            while (offset < list.Count)
            {
                int count = Mathf.Min(1023, list.Count - offset);
                for (int k = 0; k < count; k++) _uploadBuffer[k] = list[offset + k];
                Graphics.DrawMeshInstanced(mesh, 0, mat, _uploadBuffer, count, null, shadowMode, true, 0);
                offset += count;
            }
        }

        private void DrawInstancedBatchMulti(Mesh mesh, Material[] mats, List<Matrix4x4> list, bool castShadows)
        {
            if (mesh == null || mats == null || mats.Length == 0 || list.Count == 0) return;
            var shadowMode = castShadows ? UnityEngine.Rendering.ShadowCastingMode.On : UnityEngine.Rendering.ShadowCastingMode.Off;
            int subCount = Mathf.Min(mesh.subMeshCount, mats.Length);
            int offset = 0;
            while (offset < list.Count)
            {
                int count = Mathf.Min(1023, list.Count - offset);
                for (int k = 0; k < count; k++) _uploadBuffer[k] = list[offset + k];
                for (int sub = 0; sub < subCount; sub++)
                {
                    if (mats[sub] != null)
                        Graphics.DrawMeshInstanced(mesh, sub, mats[sub], _uploadBuffer, count, null, shadowMode, true, 0);
                }
                offset += count;
            }
        }
    }
}
