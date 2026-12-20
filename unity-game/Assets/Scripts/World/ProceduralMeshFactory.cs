using System.Collections.Generic;
using UnityEngine;

namespace GhillieWars
{
    public static class ProceduralMeshFactory
    {
        private static readonly Dictionary<string, Mesh> _cache = new Dictionary<string, Mesh>();

        public static Mesh GetOrCreate(string key, System.Func<Mesh> builder)
        {
            if (_cache.TryGetValue(key, out var m) && m != null) return m;
            m = builder();
            m.name = key;
            _cache[key] = m;
            return m;
        }

        // Crossed curved star + angled blades grass clump (rich organic silhouette from every angle)
        public static Mesh BuildGrassClump(int bladePairs = 4, float width = 0.85f, float height = 0.72f, float arch = 0.16f)
        {
            string key = $"GrassClump_{bladePairs}_{width:F2}_{height:F2}_{arch:F2}";
            return GetOrCreate(key, () =>
            {
                var verts = new List<Vector3>();
                var norms = new List<Vector3>();
                var uvs = new List<Vector2>();
                var cols = new List<Color>();
                var tris = new List<int>();

                for (int i = 0; i < bladePairs; i++)
                {
                    float angle = (i / (float)bladePairs) * Mathf.PI + (i % 2) * 0.18f;
                    float ca = Mathf.Cos(angle), sa = Mathf.Sin(angle);
                    float ox = Mathf.Cos(angle * 2.1f) * width * 0.14f;
                    float oz = Mathf.Sin(angle * 2.1f) * width * 0.14f;
                    float h = height * (0.82f + 0.34f * ((i * 37 % 11) / 11f));
                    float w = width * (0.85f + 0.25f * ((i * 53 % 7) / 7f));
                    float lean = arch * (i % 2 == 0 ? 1f : -0.85f);

                    int b = verts.Count;
                    // 3-row curved card (root -> mid -> tip)
                    for (int row = 0; row <= 2; row++)
                    {
                        float t = row / 2f;
                        float bend = t * t * lean;
                        float halfW = w * 0.5f * (1f - t * 0.12f);
                        Vector3 center = new Vector3(ox - sa * bend, t * h, oz + ca * bend);
                        Vector3 side = new Vector3(ca * halfW, 0f, sa * halfW);
                        Vector3 n = Vector3.Normalize(new Vector3(-sa * 0.28f, 0.92f, ca * 0.28f));
                        Color vc = Color.Lerp(new Color(0.56f, 0.58f, 0.54f, 1f), Color.white, Mathf.Pow(t, 0.7f));

                        verts.Add(center - side); norms.Add(n); uvs.Add(new Vector2(0f, t)); cols.Add(vc);
                        verts.Add(center + side); norms.Add(n); uvs.Add(new Vector2(1f, t)); cols.Add(vc);
                    }

                    // Two segments per curved card
                    tris.Add(b + 0); tris.Add(b + 2); tris.Add(b + 1);
                    tris.Add(b + 1); tris.Add(b + 2); tris.Add(b + 3);
                    tris.Add(b + 2); tris.Add(b + 4); tris.Add(b + 3);
                    tris.Add(b + 3); tris.Add(b + 4); tris.Add(b + 5);
                }

                var mesh = new Mesh();
                mesh.SetVertices(verts);
                mesh.SetNormals(norms);
                mesh.SetUVs(0, uvs);
                mesh.SetColors(cols);
                mesh.SetTriangles(tris, 0);
                mesh.RecalculateBounds();
                return mesh;
            });
        }

        // Arched fern rosette (6-8 drooping radial fronds — natural forest undergrowth)
        public static Mesh BuildFernRosette(int fronds = 7, float length = 1.05f, float width = 0.55f, float archHeight = 0.52f)
        {
            string key = $"Fern_{fronds}_{length:F2}_{width:F2}";
            return GetOrCreate(key, () =>
            {
                var verts = new List<Vector3>();
                var norms = new List<Vector3>();
                var uvs = new List<Vector2>();
                var cols = new List<Color>();
                var tris = new List<int>();

                for (int i = 0; i < fronds; i++)
                {
                    float ang = (i / (float)fronds) * Mathf.PI * 2f + (i % 2) * 0.22f;
                    Vector3 fwd = new Vector3(Mathf.Cos(ang), 0f, Mathf.Sin(ang));
                    Vector3 right = new Vector3(-fwd.z, 0f, fwd.x);
                    float len = length * (0.82f + 0.3f * ((i * 29 % 9) / 9f));
                    float ah = archHeight * (0.85f + 0.28f * ((i * 19 % 7) / 7f));

                    int b = verts.Count;
                    for (int s = 0; s <= 3; s++)
                    {
                        float t = s / 3f;
                        float y = Mathf.Sin(t * Mathf.PI * 0.78f) * ah + 0.05f;
                        float r = t * len;
                        float hw = width * 0.5f * (0.65f + 0.35f * Mathf.Sin(t * Mathf.PI));
                        Vector3 p = fwd * r + Vector3.up * y;
                        Vector3 n = Vector3.Normalize(Vector3.up + fwd * (t - 0.35f) * 0.55f);
                        Color vc = Color.Lerp(new Color(0.52f, 0.56f, 0.48f, 1f), Color.white, t);

                        verts.Add(p - right * hw); norms.Add(n); uvs.Add(new Vector2(0f, t)); cols.Add(vc);
                        verts.Add(p + right * hw); norms.Add(n); uvs.Add(new Vector2(1f, t)); cols.Add(vc);
                    }
                    for (int s = 0; s < 3; s++)
                    {
                        int r0 = b + s * 2;
                        tris.Add(r0 + 0); tris.Add(r0 + 2); tris.Add(r0 + 1);
                        tris.Add(r0 + 1); tris.Add(r0 + 2); tris.Add(r0 + 3);
                    }
                }
                var mesh = new Mesh();
                mesh.SetVertices(verts);
                mesh.SetNormals(norms);
                mesh.SetUVs(0, uvs);
                mesh.SetColors(cols);
                mesh.SetTriangles(tris, 0);
                mesh.RecalculateBounds();
                return mesh;
            });
        }

        // Dense 7-card domed shrub/bramble/thorn bush — thick multi-angle optical occlusion!
        public static Mesh BuildBushDome(int cards = 7, float radius = 1.25f, float height = 1.45f)
        {
            string key = $"BushDome_{cards}_{radius:F2}_{height:F2}";
            return GetOrCreate(key, () =>
            {
                var verts = new List<Vector3>();
                var norms = new List<Vector3>();
                var uvs = new List<Vector2>();
                var cols = new List<Color>();
                var tris = new List<int>();

                for (int i = 0; i < cards; i++)
                {
                    float ang = (i / (float)cards) * Mathf.PI * 2f;
                    bool isCap = i >= cards - 2;
                    float w = radius * (isCap ? 1.55f : 1.75f);
                    float h = height * (isCap ? 0.92f : (0.85f + 0.25f * (i % 3) * 0.5f));
                    Vector3 offset = isCap
                        ? new Vector3((i % 2 == 0 ? 0.14f : -0.14f) * radius, height * 0.34f, 0f)
                        : new Vector3(Mathf.Cos(ang) * radius * 0.24f, 0f, Mathf.Sin(ang) * radius * 0.24f);

                    Quaternion rot = isCap
                        ? Quaternion.Euler(52f + (i % 2) * 14f, ang * Mathf.Rad2Deg, 0f)
                        : Quaternion.Euler(RandomTilt(i), ang * Mathf.Rad2Deg, 0f);

                    AddQuadCard(verts, norms, uvs, cols, tris, offset, rot, w, h, isCap ? 0.22f : 0f);
                }

                var mesh = new Mesh();
                mesh.SetVertices(verts);
                mesh.SetNormals(norms);
                mesh.SetUVs(0, uvs);
                mesh.SetColors(cols);
                mesh.SetTriangles(tris, 0);
                mesh.RecalculateBounds();
                return mesh;
            });
        }

        private static float RandomTilt(int i) => ((i * 37) % 24) - 12f;

        private static void AddQuadCard(List<Vector3> verts, List<Vector3> norms, List<Vector2> uvs, List<Color> cols, List<int> tris,
            Vector3 centerBottom, Quaternion rot, float width, float height, float baseLift)
        {
            int b = verts.Count;
            float hw = width * 0.5f;
            Vector3[] localP =
            {
                new Vector3(-hw, baseLift, 0f),
                new Vector3(hw, baseLift, 0f),
                new Vector3(-hw, baseLift + height, 0f),
                new Vector3(hw, baseLift + height, 0f)
            };
            Vector3 normal = Vector3.Normalize(rot * Vector3.forward + Vector3.up * 0.65f);
            Color botCol = new Color(0.55f, 0.58f, 0.55f, 1f);
            Color topCol = Color.white;

            for (int k = 0; k < 4; k++)
            {
                verts.Add(centerBottom + rot * localP[k]);
                norms.Add(normal);
                cols.Add(k < 2 ? botCol : topCol);
            }
            uvs.Add(new Vector2(0f, 0f));
            uvs.Add(new Vector2(1f, 0f));
            uvs.Add(new Vector2(0f, 1f));
            uvs.Add(new Vector2(1f, 1f));

            tris.Add(b + 0); tris.Add(b + 2); tris.Add(b + 1);
            tris.Add(b + 1); tris.Add(b + 2); tris.Add(b + 3);
        }

        // Ground carpet quad (moss / ivy / dead leaf patches hugging terrain)
        public static Mesh BuildGroundPatch(float size = 2.6f)
        {
            return GetOrCreate($"GroundPatch_{size:F1}", () =>
            {
                float h = size * 0.5f;
                var m = new Mesh();
                m.vertices = new[]
                {
                    new Vector3(-h, 0.04f, -h), new Vector3(h, 0.04f, -h),
                    new Vector3(-h, 0.04f, h), new Vector3(h, 0.04f, h)
                };
                m.normals = new[] { Vector3.up, Vector3.up, Vector3.up, Vector3.up };
                m.uv = new[] { new Vector2(0, 0), new Vector2(1, 0), new Vector2(0, 1), new Vector2(1, 1) };
                m.triangles = new[] { 0, 2, 1, 1, 2, 3 };
                m.RecalculateBounds();
                return m;
            });
        }

        // Multi-tier organic Pine Tree (submesh 0 = bark trunk+branches, submesh 1 = layered canopy bough cards)
        public static Mesh BuildPineTreeMesh(float height = 14.5f, float trunkRadius = 0.34f, int seed = 101)
        {
            return GetOrCreate($"PineTree_{height:F1}_{seed}", () =>
            {
                var rng = new System.Random(seed);
                var verts = new List<Vector3>();
                var norms = new List<Vector3>();
                var uvs = new List<Vector2>();
                var cols = new List<Color>();
                var barkTris = new List<int>();
                var leafTris = new List<int>();

                // Tapered slightly-curved trunk
                AddTaperedCylinder(verts, norms, uvs, cols, barkTris, Vector3.zero, Vector3.up * height, trunkRadius, trunkRadius * 0.14f, 8, 6, 0.18f, rng);

                // Layered lush bough rings from 18% height to crown (thick evergreen silhouette!)
                int tiers = 11;
                for (int t = 0; t < tiers; t++)
                {
                    float frac = t / (float)(tiers - 1);
                    float y = Mathf.Lerp(height * 0.18f, height * 0.94f, frac);
                    float tierRadius = Mathf.Lerp(3.95f, 0.85f, Mathf.Pow(frac, 0.82f));
                    int boughs = Mathf.RoundToInt(Mathf.Lerp(9f, 5f, frac));

                    for (int b = 0; b < boughs; b++)
                    {
                        float ang = (b / (float)boughs) * Mathf.PI * 2f + t * 0.68f + (float)(rng.NextDouble() - 0.5) * 0.35f;
                        Vector3 dir = new Vector3(Mathf.Cos(ang), 0f, Mathf.Sin(ang));
                        Vector3 root = new Vector3(0f, y, 0f);
                        Vector3 tip = root + dir * tierRadius + Vector3.down * Mathf.Lerp(0.85f, 0.12f, frac);

                        // Inner wooden limb
                        if (tierRadius > 1.4f)
                            AddTaperedCylinder(verts, norms, uvs, cols, barkTris, root, tip * 0.65f + root * 0.35f, 0.09f * (1f - frac * 0.5f), 0.025f, 5, 2, 0f, rng);

                        // Dense crossed & drooping pine needle boughs
                        Vector3 mid = Vector3.Lerp(root, tip, 0.52f);
                        float cardW = tierRadius * 1.48f;
                        float cardH = tierRadius * 0.96f;
                        Quaternion rotH = Quaternion.LookRotation(dir) * Quaternion.Euler(64f + (float)(rng.NextDouble() * 14f - 7f), 0f, 0f);
                        Quaternion rotV = Quaternion.LookRotation(dir) * Quaternion.Euler(22f, 88f, 0f);
                        AddTreeFoliageCard(verts, norms, uvs, cols, leafTris, mid, rotH, cardW, cardH, Mathf.Lerp(0.72f, 1.0f, frac));
                        AddTreeFoliageCard(verts, norms, uvs, cols, leafTris, mid + Vector3.up * 0.18f, rotV, cardW * 0.92f, cardH * 0.88f, Mathf.Lerp(0.76f, 1.0f, frac));
                    }
                }
                // Lush crown spire cards
                AddTreeFoliageCard(verts, norms, uvs, cols, leafTris, Vector3.up * (height * 0.95f), Quaternion.Euler(0, 35f, 0), 2.1f, 2.8f, 1f);
                AddTreeFoliageCard(verts, norms, uvs, cols, leafTris, Vector3.up * (height * 0.95f), Quaternion.Euler(0, 125f, 0), 2.1f, 2.8f, 1f);

                var mesh = new Mesh { subMeshCount = 2 };
                mesh.SetVertices(verts);
                mesh.SetNormals(norms);
                mesh.SetUVs(0, uvs);
                mesh.SetColors(cols);
                mesh.SetTriangles(barkTris, 0);
                mesh.SetTriangles(leafTris, 1);
                mesh.RecalculateBounds();
                return mesh;
            });
        }

        // Broad branching Oak/Deciduous Tree (submesh 0 = bark trunk+limbs, submesh 1 = clustered leafy canopy cards)
        public static Mesh BuildOakTreeMesh(float height = 11.5f, float trunkRadius = 0.44f, int seed = 202)
        {
            return GetOrCreate($"OakTree_{height:F1}_{seed}", () =>
            {
                var rng = new System.Random(seed);
                var verts = new List<Vector3>();
                var norms = new List<Vector3>();
                var uvs = new List<Vector2>();
                var cols = new List<Color>();
                var barkTris = new List<int>();
                var leafTris = new List<int>();

                Vector3 fork = new Vector3(0.15f, height * 0.38f, -0.1f);
                AddTaperedCylinder(verts, norms, uvs, cols, barkTris, Vector3.zero, fork, trunkRadius * 1.12f, trunkRadius * 0.56f, 9, 5, 0.2f, rng);

                int limbs = 8;
                for (int i = 0; i < limbs; i++)
                {
                    float ang = (i / (float)limbs) * Mathf.PI * 2f + (float)(rng.NextDouble() * 0.42);
                    bool lowerTier = (i % 2 == 0);
                    float spread = (lowerTier ? 3.8f : 2.9f) + (float)rng.NextDouble() * 1.8f;
                    float up = height * ((lowerTier ? 0.32f : 0.52f) + (float)rng.NextDouble() * 0.22f);
                    Vector3 limbBase = Vector3.Lerp(fork * 0.85f, fork, lowerTier ? 0.2f : 1.0f);
                    Vector3 tip = limbBase + new Vector3(Mathf.Cos(ang) * spread, up, Mathf.Sin(ang) * spread);
                    AddTaperedCylinder(verts, norms, uvs, cols, barkTris, limbBase, tip, trunkRadius * 0.34f, 0.08f, 6, 3, 0.25f, rng);

                    // 7 lush overlapping leafy foliage clusters per limb (eliminates sparse stick silhouettes!)
                    for (int c = 0; c < 7; c++)
                    {
                        float along = Mathf.Lerp(0.45f, 1.08f, c / 6f);
                        Vector3 anchor = Vector3.Lerp(limbBase, tip, along);
                        Vector3 jitter = new Vector3((float)(rng.NextDouble() - 0.5) * 2.4f, (float)(rng.NextDouble() - 0.35) * 1.7f, (float)(rng.NextDouble() - 0.5) * 2.4f);
                        Quaternion r1 = Quaternion.Euler((float)(rng.NextDouble() * 64f - 32f), (float)(rng.NextDouble() * 360f), 0f);
                        float s = 2.8f + (float)rng.NextDouble() * 1.55f;
                        AddTreeFoliageCard(verts, norms, uvs, cols, leafTris, anchor + jitter, r1, s, s * 0.92f, Mathf.Lerp(0.76f, 0.98f, along));
                    }
                }
                // Full domed central crown fill (12 lush overlapping cards)
                for (int c = 0; c < 12; c++)
                {
                    Vector3 p = new Vector3((float)(rng.NextDouble() - 0.5) * 4.2f, height * (0.64f + (float)rng.NextDouble() * 0.34f), (float)(rng.NextDouble() - 0.5) * 4.2f);
                    Quaternion r = Quaternion.Euler((float)(rng.NextDouble() * 58f - 29f), c * 30f, 0f);
                    float cs = 3.2f + (float)rng.NextDouble() * 1.2f;
                    AddTreeFoliageCard(verts, norms, uvs, cols, leafTris, p, r, cs, cs * 0.88f, 0.96f);
                }

                var mesh = new Mesh { subMeshCount = 2 };
                mesh.SetVertices(verts);
                mesh.SetNormals(norms);
                mesh.SetUVs(0, uvs);
                mesh.SetColors(cols);
                mesh.SetTriangles(barkTris, 0);
                mesh.SetTriangles(leafTris, 1);
                mesh.RecalculateBounds();
                return mesh;
            });
        }

        private static void AddTreeFoliageCard(List<Vector3> verts, List<Vector3> norms, List<Vector2> uvs, List<Color> cols, List<int> tris,
            Vector3 center, Quaternion rot, float w, float h, float brightness)
        {
            int b = verts.Count;
            float hw = w * 0.5f, hh = h * 0.5f;
            Vector3[] p =
            {
                new Vector3(-hw, -hh, 0f), new Vector3(hw, -hh, 0f),
                new Vector3(-hw, hh, 0f), new Vector3(hw, hh, 0f)
            };
            Vector3 n = Vector3.Normalize(Vector3.up * 0.72f + (rot * Vector3.forward) * 0.45f);
            Color c = new Color(brightness, brightness, brightness, 1f);
            for (int i = 0; i < 4; i++) { verts.Add(center + rot * p[i]); norms.Add(n); cols.Add(c); }
            uvs.Add(new Vector2(0, 0)); uvs.Add(new Vector2(1, 0)); uvs.Add(new Vector2(0, 1)); uvs.Add(new Vector2(1, 1));
            tris.Add(b + 0); tris.Add(b + 2); tris.Add(b + 1);
            tris.Add(b + 1); tris.Add(b + 2); tris.Add(b + 3);
        }

        private static void AddTaperedCylinder(List<Vector3> verts, List<Vector3> norms, List<Vector2> uvs, List<Color> cols, List<int> tris,
            Vector3 p0, Vector3 p1, float r0, float r1, int sides, int rings, float bend, System.Random rng)
        {
            Vector3 axis = p1 - p0;
            float len = axis.magnitude;
            if (len < 0.001f) return;
            Vector3 dir = axis / len;
            Vector3 ortho = Vector3.Cross(dir, Mathf.Abs(dir.y) > 0.9f ? Vector3.right : Vector3.up).normalized;
            Vector3 bitan = Vector3.Cross(dir, ortho).normalized;

            int baseIdx = verts.Count;
            float bx = (float)(rng.NextDouble() - 0.5) * bend;
            float bz = (float)(rng.NextDouble() - 0.5) * bend;

            for (int r = 0; r <= rings; r++)
            {
                float t = r / (float)rings;
                float rad = Mathf.Lerp(r0, r1, t);
                if (r == 0) rad *= 1.24f; // natural root flare
                Vector3 c = Vector3.Lerp(p0, p1, t) + (ortho * bx + bitan * bz) * Mathf.Sin(t * Mathf.PI);
                for (int s = 0; s <= sides; s++)
                {
                    float a = (s / (float)sides) * Mathf.PI * 2f;
                    Vector3 radial = ortho * Mathf.Cos(a) + bitan * Mathf.Sin(a);
                    verts.Add(c + radial * rad);
                    norms.Add(radial);
                    uvs.Add(new Vector2(s / (float)sides * 2f, t * len * 0.45f));
                    cols.Add(Color.Lerp(new Color(0.68f, 0.68f, 0.68f, 1f), Color.white, Mathf.Min(1f, t * 2.5f)));
                }
            }
            int stride = sides + 1;
            for (int r = 0; r < rings; r++)
            {
                for (int s = 0; s < sides; s++)
                {
                    int i0 = baseIdx + r * stride + s;
                    int i1 = i0 + 1;
                    int i2 = i0 + stride;
                    int i3 = i2 + 1;
                    tris.Add(i0); tris.Add(i2); tris.Add(i1);
                    tris.Add(i1); tris.Add(i2); tris.Add(i3);
                }
            }
        }

        // Displaced jagged rock / boulder (zero smooth icosphere look)
        public static Mesh BuildBoulderMesh(int seed = 7, float radius = 1.6f)
        {
            return GetOrCreate($"Boulder_{seed}_{radius:F1}", () =>
            {
                var tmp = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                var src = tmp.GetComponent<MeshFilter>().sharedMesh;
                var m = Object.Instantiate(src);
                Object.Destroy(tmp);

                var verts = m.vertices;
                for (int i = 0; i < verts.Length; i++)
                {
                    Vector3 v = verts[i].normalized;
                    float n1 = Mathf.PerlinNoise(v.x * 2.2f + seed * 3.1f, v.z * 2.2f + v.y * 1.9f);
                    float n2 = Mathf.PerlinNoise(v.y * 4.5f + seed * 7.3f, v.x * 4.5f - v.z * 3.1f);
                    float disp = 0.72f + n1 * 0.44f + (n2 - 0.5f) * 0.24f;
                    // Slight natural flattening on top & bottom
                    Vector3 p = new Vector3(v.x * 1.18f, v.y * 0.78f, v.z * 1.05f) * (radius * disp);
                    if (p.y < -radius * 0.45f) p.y = -radius * 0.45f;
                    verts[i] = p;
                }
                m.vertices = verts;
                m.RecalculateNormals();
                m.RecalculateTangents();
                m.RecalculateBounds();
                return m;
            });
        }

        // Fallen horizontal moss log or weathered stump
        public static Mesh BuildFallenLogMesh(float length = 4.6f, float radius = 0.34f, int seed = 41)
        {
            return GetOrCreate($"Log_{length:F1}_{radius:F2}_{seed}", () =>
            {
                var rng = new System.Random(seed);
                var verts = new List<Vector3>();
                var norms = new List<Vector3>();
                var uvs = new List<Vector2>();
                var cols = new List<Color>();
                var tris = new List<int>();
                AddTaperedCylinder(verts, norms, uvs, cols, tris,
                    new Vector3(-length * 0.5f, radius * 0.72f, 0f),
                    new Vector3(length * 0.5f, radius * 0.62f, 0f),
                    radius * 1.08f, radius * 0.82f, 9, 5, 0.16f, rng);
                var m = new Mesh();
                m.SetVertices(verts); m.SetNormals(norms); m.SetUVs(0, uvs); m.SetColors(cols); m.SetTriangles(tris, 0);
                m.RecalculateBounds();
                return m;
            });
        }

        public static Mesh BuildTreeStumpMesh(float height = 0.9f, float radius = 0.48f, int seed = 55)
        {
            return GetOrCreate($"Stump_{height:F1}_{seed}", () =>
            {
                var rng = new System.Random(seed);
                var verts = new List<Vector3>();
                var norms = new List<Vector3>();
                var uvs = new List<Vector2>();
                var cols = new List<Color>();
                var tris = new List<int>();
                AddTaperedCylinder(verts, norms, uvs, cols, tris, Vector3.zero, Vector3.up * height, radius * 1.28f, radius * 0.82f, 9, 3, 0.05f, rng);
                var m = new Mesh();
                m.SetVertices(verts); m.SetNormals(norms); m.SetUVs(0, uvs); m.SetColors(cols); m.SetTriangles(tris, 0);
                m.RecalculateBounds();
                return m;
            });
        }
    }
}
