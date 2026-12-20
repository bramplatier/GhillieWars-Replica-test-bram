using System.Collections.Generic;
using UnityEngine;

namespace GhillieWars
{
    // High-craft procedural hard-surface mesh builder for realistic military sniper rifles
    // (Remington M24 SWS, USMC M40A3, VZ54 wood marksman, VSS Vintorez) + sculpted 1P gloved hands & character cloth!
    public static class WeaponMeshFactory
    {
        private static readonly Dictionary<string, Mesh> _cache = new Dictionary<string, Mesh>();

        private static Mesh Cached(string key, System.Func<Mesh> fn)
        {
            if (_cache.TryGetValue(key, out var m) && m != null) return m;
            m = fn();
            m.name = key;
            _cache[key] = m;
            return m;
        }

        // Lathe / turned cylindrical profile along +Z axis (ideal for fluted barrels, scopes, suppressors, muzzle brakes, brass casings)
        public static Mesh BuildTurnedZ(string key, float[] zPos, float[] radii, int sides = 24, float fluteDepth = 0f, int fluteCount = 6, float fluteZMin = 0f, float fluteZMax = 0f)
        {
            return Cached(key, () =>
            {
                var verts = new List<Vector3>();
                var uvs = new List<Vector2>();
                var tris = new List<int>();
                int rings = zPos.Length;
                float zSpan = Mathf.Max(0.001f, zPos[rings - 1] - zPos[0]);

                for (int r = 0; r < rings; r++)
                {
                    float z = zPos[r];
                    float rad = radii[r];
                    float vCoord = (z - zPos[0]) / zSpan * 2.5f;
                    bool inFlute = fluteDepth > 0f && z >= fluteZMin && z <= fluteZMax;
                    float fluteEnv = 1f;
                    if (inFlute)
                    {
                        float e0 = Mathf.Clamp01((z - fluteZMin) / 0.025f);
                        float e1 = Mathf.Clamp01((fluteZMax - z) / 0.025f);
                        fluteEnv = Mathf.Min(e0, e1);
                    }

                    for (int s = 0; s <= sides; s++)
                    {
                        float u = s / (float)sides;
                        float ang = u * Mathf.PI * 2f;
                        float rMod = rad;
                        if (inFlute)
                        {
                            float fl = Mathf.Pow(Mathf.Max(0f, Mathf.Cos(ang * fluteCount)), 3f);
                            rMod -= fl * fluteDepth * fluteEnv;
                        }
                        verts.Add(new Vector3(Mathf.Cos(ang) * rMod, Mathf.Sin(ang) * rMod, z));
                        uvs.Add(new Vector2(u * 2f, vCoord));
                    }
                }

                int stride = sides + 1;
                for (int r = 0; r < rings - 1; r++)
                {
                    for (int s = 0; s < sides; s++)
                    {
                        int i0 = r * stride + s;
                        int i1 = i0 + 1;
                        int i2 = i0 + stride;
                        int i3 = i2 + 1;
                        tris.Add(i0); tris.Add(i1); tris.Add(i2);
                        tris.Add(i1); tris.Add(i3); tris.Add(i2);
                    }
                }

                // End caps
                AddDiskCap(verts, uvs, tris, zPos[0], radii[0], sides, false);
                AddDiskCap(verts, uvs, tris, zPos[rings - 1], radii[rings - 1], sides, true);

                return FinalizeMesh(verts, uvs, tris);
            });
        }

        private static void AddDiskCap(List<Vector3> verts, List<Vector2> uvs, List<int> tris, float z, float rad, int sides, bool facePosZ)
        {
            if (rad <= 0.0005f) return;
            int center = verts.Count;
            verts.Add(new Vector3(0f, 0f, z));
            uvs.Add(new Vector2(0.5f, 0.5f));
            for (int s = 0; s <= sides; s++)
            {
                float a = (s / (float)sides) * Mathf.PI * 2f;
                verts.Add(new Vector3(Mathf.Cos(a) * rad, Mathf.Sin(a) * rad, z));
                uvs.Add(new Vector2(0.5f + Mathf.Cos(a) * 0.5f, 0.5f + Mathf.Sin(a) * 0.5f));
            }
            for (int s = 0; s < sides; s++)
            {
                int a = center + 1 + s;
                int b = center + 2 + s;
                if (facePosZ) { tris.Add(center); tris.Add(b); tris.Add(a); }
                else { tris.Add(center); tris.Add(a); tris.Add(b); }
            }
        }

        // Lofted ergonomic cross-section along Z (rounded chamfered profiles for realistic stocks, receivers, grips, limbs)
        private struct LoftSlice
        {
            public float z;
            public float centerY;
            public float halfW;
            public float topY;
            public float botY;
            public float roundness; // 0 = chamfered box, 1 = organic oval
        }

        private static Mesh BuildLoftedProfile(string key, LoftSlice[] slices, int ringPts = 16)
        {
            return Cached(key, () =>
            {
                var verts = new List<Vector3>();
                var uvs = new List<Vector2>();
                var tris = new List<int>();
                int n = slices.Length;
                float z0 = slices[0].z;
                float zSpan = Mathf.Max(0.001f, slices[n - 1].z - z0);

                for (int r = 0; r < n; r++)
                {
                    var sl = slices[r];
                    float v = (sl.z - z0) / zSpan * 3.0f;
                    float midY = (sl.topY + sl.botY) * 0.5f;
                    float halfH = Mathf.Max(0.002f, (sl.topY - sl.botY) * 0.5f);
                    float pwr = Mathf.Lerp(0.45f, 1.0f, sl.roundness);

                    for (int s = 0; s <= ringPts; s++)
                    {
                        float u = s / (float)ringPts;
                        float ang = u * Mathf.PI * 2f;
                        float ca = Mathf.Cos(ang), sa = Mathf.Sin(ang);
                        float sx = Mathf.Sign(ca) * Mathf.Pow(Mathf.Abs(ca), pwr) * sl.halfW;
                        float sy = Mathf.Sign(sa) * Mathf.Pow(Mathf.Abs(sa), pwr) * halfH;
                        verts.Add(new Vector3(sx, midY + sy, sl.z));
                        uvs.Add(new Vector2(u * 2.0f, v));
                    }
                }

                int stride = ringPts + 1;
                for (int r = 0; r < n - 1; r++)
                {
                    for (int s = 0; s < ringPts; s++)
                    {
                        int i0 = r * stride + s;
                        int i1 = i0 + 1;
                        int i2 = i0 + stride;
                        int i3 = i2 + 1;
                        tris.Add(i0); tris.Add(i1); tris.Add(i2);
                        tris.Add(i1); tris.Add(i3); tris.Add(i2);
                    }
                }

                // Cap rear & front
                AddLoftCap(verts, uvs, tris, slices[0], ringPts, false);
                AddLoftCap(verts, uvs, tris, slices[n - 1], ringPts, true);

                return FinalizeMesh(verts, uvs, tris);
            });
        }

        private static void AddLoftCap(List<Vector3> verts, List<Vector2> uvs, List<int> tris, LoftSlice sl, int ringPts, bool front)
        {
            float midY = (sl.topY + sl.botY) * 0.5f;
            float halfH = Mathf.Max(0.002f, (sl.topY - sl.botY) * 0.5f);
            float pwr = Mathf.Lerp(0.45f, 1.0f, sl.roundness);
            int c = verts.Count;
            verts.Add(new Vector3(0f, midY, sl.z));
            uvs.Add(new Vector2(0.5f, 0.5f));
            for (int s = 0; s <= ringPts; s++)
            {
                float ang = (s / (float)ringPts) * Mathf.PI * 2f;
                float ca = Mathf.Cos(ang), sa = Mathf.Sin(ang);
                verts.Add(new Vector3(Mathf.Sign(ca) * Mathf.Pow(Mathf.Abs(ca), pwr) * sl.halfW, midY + Mathf.Sign(sa) * Mathf.Pow(Mathf.Abs(sa), pwr) * halfH, sl.z));
                uvs.Add(new Vector2(0.5f + ca * 0.5f, 0.5f + sa * 0.5f));
            }
            for (int s = 0; s < ringPts; s++)
            {
                if (front) { tris.Add(c); tris.Add(c + 2 + s); tris.Add(c + 1 + s); }
                else { tris.Add(c); tris.Add(c + 1 + s); tris.Add(c + 2 + s); }
            }
        }

        // Contoured tactical M24 / M40A3 / VZ54 sniper rifle chassis stock (replaces blocky cubes!)
        public static Mesh BuildRifleStock(bool isWoodClassic, bool isVss)
        {
            string key = isVss ? "Stock_VSS" : (isWoodClassic ? "Stock_WoodClassic" : "Stock_TacticalM24");
            if (isVss)
            {
                return BuildLoftedProfile(key, new[]
                {
                    new LoftSlice { z = -0.38f, halfW = 0.017f, topY =  0.025f, botY = -0.092f, roundness = 0.35f }, // buttpad
                    new LoftSlice { z = -0.30f, halfW = 0.018f, topY =  0.028f, botY = -0.078f, roundness = 0.45f }, // butt comb
                    new LoftSlice { z = -0.18f, halfW = 0.015f, topY =  0.018f, botY = -0.048f, roundness = 0.55f }, // slender skeleton neck
                    new LoftSlice { z = -0.09f, halfW = 0.019f, topY =  0.022f, botY = -0.036f, roundness = 0.50f }, // wrist
                    new LoftSlice { z = -0.02f, halfW = 0.022f, topY =  0.024f, botY = -0.026f, roundness = 0.30f }, // receiver bed
                    new LoftSlice { z =  0.22f, halfW = 0.023f, topY =  0.022f, botY = -0.028f, roundness = 0.45f }, // handguard rear
                    new LoftSlice { z =  0.38f, halfW = 0.021f, topY =  0.019f, botY = -0.022f, roundness = 0.65f }, // handguard tip
                }, 16);
            }
            if (isWoodClassic)
            {
                return BuildLoftedProfile(key, new[]
                {
                    new LoftSlice { z = -0.42f, halfW = 0.019f, topY =  0.028f, botY = -0.098f, roundness = 0.55f }, // buttplate
                    new LoftSlice { z = -0.30f, halfW = 0.023f, topY =  0.036f, botY = -0.072f, roundness = 0.72f }, // Monte Carlo cheek swell
                    new LoftSlice { z = -0.18f, halfW = 0.021f, topY =  0.024f, botY = -0.046f, roundness = 0.78f }, // slim wrist
                    new LoftSlice { z = -0.10f, halfW = 0.019f, topY =  0.018f, botY = -0.032f, roundness = 0.80f }, // grip neck
                    new LoftSlice { z = -0.01f, halfW = 0.025f, topY =  0.028f, botY = -0.034f, roundness = 0.55f }, // action bedding
                    new LoftSlice { z =  0.18f, halfW = 0.025f, topY =  0.026f, botY = -0.034f, roundness = 0.60f }, // mag well area
                    new LoftSlice { z =  0.42f, halfW = 0.021f, topY =  0.024f, botY = -0.018f, roundness = 0.78f }, // tapered wood forend
                    new LoftSlice { z =  0.54f, halfW = 0.016f, topY =  0.022f, botY = -0.008f, roundness = 0.85f }, // schnabel tip
                }, 18);
            }
            // Tactical M24 SWS / USMC M40A3 McMillan A4 fiberglass/polymer chassis stock
            return BuildLoftedProfile(key, new[]
            {
                new LoftSlice { z = -0.43f, halfW = 0.021f, topY =  0.032f, botY = -0.094f, roundness = 0.42f }, // buttpad junction
                new LoftSlice { z = -0.32f, halfW = 0.022f, topY =  0.036f, botY = -0.082f, roundness = 0.48f }, // rear stock hook
                new LoftSlice { z = -0.22f, halfW = 0.023f, topY =  0.038f, botY = -0.062f, roundness = 0.55f }, // under-cheek comb
                new LoftSlice { z = -0.13f, halfW = 0.020f, topY =  0.022f, botY = -0.038f, roundness = 0.68f }, // vertical tactical grip wrist
                new LoftSlice { z = -0.04f, halfW = 0.025f, topY =  0.028f, botY = -0.042f, roundness = 0.42f }, // receiver tang
                new LoftSlice { z =  0.14f, halfW = 0.028f, topY =  0.029f, botY = -0.040f, roundness = 0.38f }, // wide tactical bedding block
                new LoftSlice { z =  0.34f, halfW = 0.026f, topY =  0.027f, botY = -0.030f, roundness = 0.48f }, // beaver-tail forend mid
                new LoftSlice { z =  0.50f, halfW = 0.022f, topY =  0.025f, botY = -0.020f, roundness = 0.62f }, // forend front tip
            }, 18);
        }

        // Adjustable Kydex/Leather Cheek Riser Saddle
        public static Mesh BuildCheekRiser()
        {
            return BuildLoftedProfile("CheekRiser", new[]
            {
                new LoftSlice { z = -0.34f, halfW = 0.024f, topY = 0.056f, botY = 0.028f, roundness = 0.75f },
                new LoftSlice { z = -0.26f, halfW = 0.025f, topY = 0.061f, botY = 0.028f, roundness = 0.80f },
                new LoftSlice { z = -0.19f, halfW = 0.023f, topY = 0.054f, botY = 0.026f, roundness = 0.72f },
            }, 14);
        }

        // Ergonomic curved pistol grip with palm swell
        public static Mesh BuildPistolGrip()
        {
            return Cached("PistolGrip", () =>
            {
                var verts = new List<Vector3>();
                var uvs = new List<Vector2>();
                var tris = new List<int>();
                int segs = 12, rings = 7;
                for (int r = 0; r <= rings; r++)
                {
                    float t = r / (float)rings; // 0 = top, 1 = grip base
                    float y = -0.022f - t * 0.105f;
                    float z = -0.068f - t * 0.044f - Mathf.Sin(t * Mathf.PI) * 0.008f;
                    float rx = 0.017f + Mathf.Sin(t * Mathf.PI) * 0.004f;
                    float rz = 0.024f + Mathf.Sin(t * Mathf.PI) * 0.005f;
                    for (int s = 0; s <= segs; s++)
                    {
                        float a = (s / (float)segs) * Mathf.PI * 2f;
                        verts.Add(new Vector3(Mathf.Cos(a) * rx, y, z + Mathf.Sin(a) * rz));
                        uvs.Add(new Vector2(s / (float)segs * 2f, t * 2f));
                    }
                }
                int stride = segs + 1;
                for (int r = 0; r < rings; r++)
                {
                    for (int s = 0; s < segs; s++)
                    {
                        int i0 = r * stride + s;
                        // PistolGrip runs downward (-Y), so Cross(+Z, -Y) = +X outward!
                        tris.Add(i0); tris.Add(i0 + 1); tris.Add(i0 + stride);
                        tris.Add(i0 + 1); tris.Add(i0 + stride + 1); tris.Add(i0 + stride);
                    }
                }
                return FinalizeMesh(verts, uvs, tris);
            });
        }

        // Cylindrical machined Remington 700 / M24 steel receiver
        public static Mesh BuildMachinedReceiver()
        {
            return BuildTurnedZ("MachinedReceiver",
                new[] { -0.055f, -0.048f, -0.015f, 0.145f, 0.165f, 0.185f, 0.195f },
                new[] {  0.017f,  0.021f,  0.0215f, 0.0215f, 0.023f, 0.020f, 0.016f }, 22);
        }

        // Fluted free-floating match heavy sniper barrel
        public static Mesh BuildFlutedBarrel(float length, bool fluted)
        {
            string key = $"FlutedBarrel_{length:F2}_{fluted}";
            float rBase = 0.0168f;
            float rTip = 0.0118f;
            int rings = 14;
            float[] zs = new float[rings];
            float[] rs = new float[rings];
            for (int i = 0; i < rings; i++)
            {
                float t = i / (float)(rings - 1);
                zs[i] = t * length;
                rs[i] = Mathf.Lerp(rBase, rTip, Mathf.Pow(t, 0.72f));
            }
            return BuildTurnedZ(key, zs, rs, 24, fluted ? 0.0022f : 0f, 6, length * 0.14f, length * 0.86f);
        }

        // Multi-baffle tactical steel muzzle brake (3 recoil ports)
        public static Mesh BuildMuzzleBrake()
        {
            return BuildTurnedZ("MuzzleBrake",
                new[] { 0.000f, 0.012f, 0.016f, 0.026f, 0.030f, 0.042f, 0.046f, 0.058f, 0.062f, 0.074f },
                new[] { 0.013f, 0.015f, 0.011f, 0.011f, 0.0165f, 0.0165f, 0.011f, 0.011f, 0.0165f, 0.0155f }, 16);
        }

        // Knurled military tactical suppressor (or oversized VSS integral suppressor)
        public static Mesh BuildSuppressor(bool integralVss)
        {
            string key = integralVss ? "Suppressor_VSS" : "Suppressor_Tactical";
            if (integralVss)
            {
                return BuildTurnedZ(key,
                    new[] { 0.00f, 0.02f, 0.03f, 0.34f, 0.36f, 0.42f, 0.43f },
                    new[] { 0.018f, 0.023f, 0.022f, 0.022f, 0.020f, 0.0195f, 0.014f }, 24, 0.0009f, 12, 0.05f, 0.32f);
            }
            return BuildTurnedZ(key,
                new[] { 0.00f, 0.018f, 0.022f, 0.04f, 0.21f, 0.225f, 0.245f, 0.252f },
                new[] { 0.015f, 0.022f, 0.021f, 0.0225f, 0.0225f, 0.021f, 0.0215f, 0.015f }, 24, 0.0008f, 16, 0.045f, 0.205f);
        }

        // Turned precision variable military riflescope (Leupold Mk4 / Nightforce ATACR silhouette!)
        public static Mesh BuildTacticalScopeTube()
        {
            return BuildTurnedZ("TacticalScopeTube",
                new[] { -0.175f, -0.165f, -0.105f, -0.095f, -0.072f, -0.065f,  0.095f,  0.118f,  0.175f,  0.225f,  0.232f },
                new[] {  0.023f,  0.0245f, 0.024f,  0.022f,  0.024f,  0.0172f, 0.0172f, 0.024f,  0.0315f, 0.032f,  0.029f }, 28);
        }

        // Knurled turret drum (elevation / windage / side-focus parallax)
        public static Mesh BuildScopeTurret()
        {
            return BuildTurnedZ("ScopeTurret",
                new[] { 0.000f, 0.005f, 0.007f, 0.022f, 0.024f, 0.027f },
                new[] { 0.014f, 0.015f, 0.017f, 0.017f, 0.015f, 0.013f }, 20, 0.0012f, 18, 0.008f, 0.021f);
        }

        // True MIL-STD-1913 Picatinny Rail with 12 distinct recoil slots!
        public static Mesh BuildPicatinnyRail(float length = 0.21f, int lugs = 12)
        {
            return Cached($"Picatinny_{lugs}", () =>
            {
                var verts = new List<Vector3>();
                var uvs = new List<Vector2>();
                var tris = new List<int>();
                // Continuous rail spine
                AppendBox(verts, uvs, tris, new Vector3(0f, 0.003f, length * 0.5f), new Vector3(0.019f, 0.006f, length));
                float pitch = length / lugs;
                for (int i = 0; i < lugs; i++)
                {
                    float zc = (i + 0.5f) * pitch;
                    AppendBox(verts, uvs, tris, new Vector3(0f, 0.0085f, zc), new Vector3(0.0215f, 0.0052f, pitch * 0.56f));
                }
                return FinalizeMesh(verts, uvs, tris);
            });
        }

        // Ribbed tactical detachable box magazine with angled baseplate
        public static Mesh BuildMagazine(bool curvedVss)
        {
            string key = curvedVss ? "Mag_VSS" : "Mag_Box5";
            return Cached(key, () =>
            {
                var verts = new List<Vector3>();
                var uvs = new List<Vector2>();
                var tris = new List<int>();
                float h = curvedVss ? 0.14f : 0.092f;
                float zLen = curvedVss ? 0.052f : 0.082f;
                AppendBox(verts, uvs, tris, new Vector3(0f, -h * 0.5f, 0f), new Vector3(0.028f, h, zLen));
                // Baseplate lip
                AppendBox(verts, uvs, tris, new Vector3(0f, -h - 0.006f, 0.004f), new Vector3(0.032f, 0.012f, zLen + 0.010f));
                // Stamped reinforcement side ribs
                for (int i = 0; i < 3; i++)
                {
                    float ry = -0.022f - i * (h * 0.26f);
                    AppendBox(verts, uvs, tris, new Vector3(0f, ry, 0f), new Vector3(0.0315f, 0.006f, zLen * 0.72f));
                }
                return FinalizeMesh(verts, uvs, tris);
            });
        }

        // Trigger Guard Loop + Curved Match Trigger
        public static Mesh BuildTriggerGuard()
        {
            return Cached("TriggerGuard", () =>
            {
                var verts = new List<Vector3>();
                var uvs = new List<Vector2>();
                var tris = new List<int>();
                // Bottom bow, front wall, rear wall
                AppendBox(verts, uvs, tris, new Vector3(0f, -0.036f, 0f), new Vector3(0.014f, 0.0045f, 0.068f));
                AppendBox(verts, uvs, tris, new Vector3(0f, -0.018f, 0.034f), new Vector3(0.014f, 0.036f, 0.005f));
                AppendBox(verts, uvs, tris, new Vector3(0f, -0.018f, -0.034f), new Vector3(0.014f, 0.036f, 0.005f));
                // Curved match trigger shoe inside guard
                AppendBox(verts, uvs, tris, new Vector3(0f, -0.014f, -0.004f), new Vector3(0.005f, 0.024f, 0.005f));
                return FinalizeMesh(verts, uvs, tris);
            });
        }

        // Ejected 7.62x51mm NATO brass rifle casing
        public static Mesh BuildBrassCasing()
        {
            return BuildTurnedZ("BrassCasing762",
                new[] { -0.026f, -0.023f, -0.020f, 0.012f, 0.018f, 0.026f },
                new[] {  0.0060f, 0.0052f, 0.0060f, 0.0057f, 0.0042f, 0.0040f }, 12);
        }

        // Sculpted tactical 1P gloved hand (palm + articulated curled fingers + thumb wrapping forend or grip!)
        public static Mesh BuildGlovedHand(bool isLeftSupportHand)
        {
            string key = isLeftSupportHand ? "GlovedHand_Left" : "GlovedHand_Right";
            return Cached(key, () =>
            {
                var verts = new List<Vector3>();
                var uvs = new List<Vector2>();
                var tris = new List<int>();
                float mirror = isLeftSupportHand ? -1f : 1f;

                // Tactile glove palm + knuckle armor pad
                AppendBox(verts, uvs, tris, new Vector3(0f, 0f, 0f), new Vector3(0.072f, 0.034f, 0.088f));
                AppendBox(verts, uvs, tris, new Vector3(0f, 0.016f, 0.032f), new Vector3(0.068f, 0.014f, 0.024f)); // knuckle guard

                // 4 curled fingers wrapping cleanly under/around rifle
                for (int f = 0; f < 4; f++)
                {
                    float fx = Mathf.Lerp(-0.026f, 0.026f, f / 3f);
                    float curlY = isLeftSupportHand ? 0.022f : -0.022f;
                    AppendBox(verts, uvs, tris, new Vector3(fx, curlY * 0.45f, 0.056f), new Vector3(0.014f, 0.018f, 0.036f));
                    AppendBox(verts, uvs, tris, new Vector3(fx, curlY * 1.1f, 0.072f), new Vector3(0.013f, 0.026f, 0.016f));
                }

                // Opposable thumb bracing side of stock/grip
                AppendBox(verts, uvs, tris, new Vector3(-mirror * 0.042f, 0.012f, 0.026f), new Vector3(0.018f, 0.018f, 0.048f));
                // Tactical wrist cuff strap
                AppendBox(verts, uvs, tris, new Vector3(0f, -0.004f, -0.054f), new Vector3(0.064f, 0.042f, 0.034f));

                return FinalizeMesh(verts, uvs, tris);
            });
        }

        // Sculpted tapered organic BDU limb / torso / hood mesh (replaces smooth Roblox capsules on GhillieCharacterRig!)
        public static Mesh BuildSculptedBodySegment(string key, float length, float radBot, float radMid, float radTop, float flatZ = 1.0f, float foldAmp = 0.08f, int sides = 16, int rings = 9)
        {
            return Cached(key, () =>
            {
                var verts = new List<Vector3>();
                var uvs = new List<Vector2>();
                var tris = new List<int>();
                for (int r = 0; r <= rings; r++)
                {
                    float t = r / (float)rings;
                    float y = (t - 0.5f) * length;
                    float rad = t < 0.5f
                        ? Mathf.Lerp(radBot, radMid, Mathf.SmoothStep(0f, 1f, t * 2f))
                        : Mathf.Lerp(radMid, radTop, Mathf.SmoothStep(0f, 1f, (t - 0.5f) * 2f));
                    // Taper ends slightly into organic cloth hem
                    float endCap = Mathf.Sin(t * Mathf.PI);
                    float clothFolds = 1f + Mathf.Sin(t * 14f) * foldAmp * 0.4f * endCap;

                    for (int s = 0; s <= sides; s++)
                    {
                        float u = s / (float)sides;
                        float a = u * Mathf.PI * 2f;
                        // Realistic cloth creases around limb circumference
                        float crease = 1f + Mathf.Sin(a * 4f + t * 5.2f) * foldAmp * 0.6f + Mathf.Cos(a * 7f - t * 3.1f) * foldAmp * 0.35f;
                        float x = Mathf.Cos(a) * rad * clothFolds * crease;
                        float z = Mathf.Sin(a) * rad * flatZ * clothFolds * crease;
                        verts.Add(new Vector3(x, y, z));
                        uvs.Add(new Vector2(u * 2.2f, t * length * 2.6f));
                    }
                }
                int stride = sides + 1;
                for (int r = 0; r < rings; r++)
                {
                    for (int s = 0; s < sides; s++)
                    {
                        int i0 = r * stride + s;
                        // Runs upward (+Y): Cross(+Y, +Z) = +X outward!
                        tris.Add(i0); tris.Add(i0 + stride); tris.Add(i0 + 1);
                        tris.Add(i0 + 1); tris.Add(i0 + stride); tris.Add(i0 + stride + 1);
                    }
                }
                // Solid end caps (Cross(+X, +Z) = -Y bottom; Cross(+Z, +X) = +Y top) so limbs/sleeves are never hollow!
                int botC = verts.Count;
                verts.Add(new Vector3(0f, -0.5f * length, 0f)); uvs.Add(new Vector2(0.5f, 0.5f));
                for (int s = 0; s < sides; s++) { tris.Add(botC); tris.Add(s); tris.Add(s + 1); }
                int topC = verts.Count;
                verts.Add(new Vector3(0f, 0.5f * length, 0f)); uvs.Add(new Vector2(0.5f, 0.5f));
                int topRow = rings * stride;
                for (int s = 0; s < sides; s++) { tris.Add(topC); tris.Add(topRow + s + 1); tris.Add(topRow + s); }

                return FinalizeMesh(verts, uvs, tris);
            });
        }

        // Sculpted draped sniper hood cowl (organic folded veil over helmet/head — zero sphere head!)
        public static Mesh BuildSniperHoodMesh()
        {
            return Cached("SculptedSniperHood", () =>
            {
                var verts = new List<Vector3>();
                var uvs = new List<Vector2>();
                var tris = new List<int>();
                int rings = 10, sides = 18;
                for (int r = 0; r <= rings; r++)
                {
                    float t = r / (float)rings; // 0 = neck drape -> 1 = crown
                    float y = Mathf.Lerp(-0.08f, 0.28f, t);
                    float rXZ = t < 0.3f ? Mathf.Lerp(0.21f, 0.175f, t / 0.3f) : Mathf.Lerp(0.175f, 0.02f, Mathf.Pow((t - 0.3f) / 0.7f, 1.45f));
                    float zShift = Mathf.Lerp(-0.03f, -0.01f, t);
                    for (int s = 0; s <= sides; s++)
                    {
                        float u = s / (float)sides;
                        float a = u * Mathf.PI * 2f;
                        float overhang = (Mathf.Sin(a) > 0.3f && t > 0.45f && t < 0.85f) ? 0.038f : 0f; // shadowed brow cowl overhang!
                        float crease = 1f + Mathf.Sin(a * 5f + t * 6f) * 0.055f;
                        verts.Add(new Vector3(Mathf.Cos(a) * rXZ * crease, y, zShift + Mathf.Sin(a) * (rXZ + overhang) * crease));
                        uvs.Add(new Vector2(u * 2f, t * 2f));
                    }
                }
                int stride = sides + 1;
                for (int r = 0; r < rings; r++)
                {
                    for (int s = 0; s < sides; s++)
                    {
                        int i0 = r * stride + s;
                        tris.Add(i0); tris.Add(i0 + stride); tris.Add(i0 + 1);
                        tris.Add(i0 + 1); tris.Add(i0 + stride); tris.Add(i0 + stride + 1);
                    }
                }
                return FinalizeMesh(verts, uvs, tris);
            });
        }

        // Sculpted tactical combat boot (rounded toe box, ankle collar, treaded sole!)
        public static Mesh BuildCombatBoot()
        {
            return BuildLoftedProfile("CombatBoot", new[]
            {
                new LoftSlice { z = -0.10f, halfW = 0.058f, topY = 0.095f, botY = -0.06f, roundness = 0.65f }, // heel & ankle
                new LoftSlice { z =  0.00f, halfW = 0.062f, topY = 0.088f, botY = -0.06f, roundness = 0.68f }, // instep laces
                new LoftSlice { z =  0.09f, halfW = 0.065f, topY = 0.035f, botY = -0.06f, roundness = 0.78f }, // toe box
                new LoftSlice { z =  0.15f, halfW = 0.048f, topY = 0.012f, botY = -0.055f, roundness = 0.88f }, // rounded toe tip
            }, 14);
        }

        private static void AppendBox(List<Vector3> verts, List<Vector2> uvs, List<int> tris, Vector3 center, Vector3 size)
        {
            Vector3 h = size * 0.5f;
            Vector3[] c =
            {
                center + new Vector3(-h.x, -h.y, -h.z), center + new Vector3( h.x, -h.y, -h.z),
                center + new Vector3( h.x,  h.y, -h.z), center + new Vector3(-h.x,  h.y, -h.z),
                center + new Vector3(-h.x, -h.y,  h.z), center + new Vector3( h.x, -h.y,  h.z),
                center + new Vector3( h.x,  h.y,  h.z), center + new Vector3(-h.x,  h.y,  h.z),
            };
            int[,] faces =
            {
                { 0, 3, 2, 1 }, { 5, 6, 7, 4 }, { 4, 7, 3, 0 },
                { 1, 2, 6, 5 }, { 3, 7, 6, 2 }, { 4, 0, 1, 5 }
            };
            for (int f = 0; f < 6; f++)
            {
                int b = verts.Count;
                verts.Add(c[faces[f, 0]]); uvs.Add(new Vector2(0, 0));
                verts.Add(c[faces[f, 1]]); uvs.Add(new Vector2(0, 1));
                verts.Add(c[faces[f, 2]]); uvs.Add(new Vector2(1, 1));
                verts.Add(c[faces[f, 3]]); uvs.Add(new Vector2(1, 0));
                tris.Add(b + 0); tris.Add(b + 1); tris.Add(b + 2);
                tris.Add(b + 0); tris.Add(b + 2); tris.Add(b + 3);
            }
        }

        private static Mesh FinalizeMesh(List<Vector3> verts, List<Vector2> uvs, List<int> tris)
        {
            var m = new Mesh();
            m.SetVertices(verts);
            m.SetUVs(0, uvs);
            m.SetTriangles(tris, 0);
            m.RecalculateNormals();
            m.RecalculateTangents();
            m.RecalculateBounds();
            return m;
        }
    }
}
