using System.Collections.Generic;
using UnityEngine;

namespace GhillieWars
{
    public class BallisticsSystem : MonoBehaviour
    {
        public static BallisticsSystem Instance { get; private set; }

        public struct BulletFlight
        {
            public string shooterId;
            public bool isLocalShooter;
            public RifleDef rifle;
            public Vector3 origin;
            public Vector3 pos;
            public Vector3 vel;
            public float age;
            public bool penetrated;
            public float damageScale;
            public LineRenderer vaporTrail;
            public List<Vector3> trailPts;
        }

        public struct ThrownStone
        {
            public Vector3 pos;
            public Vector3 vel;
            public GameObject visual;
            public float age;
        }

        public System.Action<string, string, string, float, bool, Vector3> OnSniperHit; // (shooterId, victimId, part, dist, headshot, hitPos)
        public System.Action<float, Vector3> OnRangeTargetHit; // (distMeters, hitPos)
        public System.Action<Vector3> OnDistractionSound;
        public System.Action<string, Vector3, Vector3> OnBulletNearMiss; // (shooterId, passPos, bulletVel)

        public bool BulletCamActive { get; private set; }
        public Vector3 BulletCamPos { get; private set; }
        public Vector3 BulletCamLookAt { get; private set; }

        private readonly List<BulletFlight> _bullets = new List<BulletFlight>();
        private readonly List<ThrownStone> _stones = new List<ThrownStone>();
        private Material _vaporMat;
        private Material _stoneMat;
        private float _bulletCamTimer;

        private const float Gravity = 9.81f;
        private const float DragCoeff = 0.00038f;

        private void Awake()
        {
            if (Instance != null && Instance != this) { Destroy(gameObject); return; }
            Instance = this;
            _vaporMat = GameConfig.CloneTemplateMaterial("HDRP_Unlit_Smoke");
            _vaporMat.SetColor("_UnlitColor", new Color(0.95f, 0.96f, 0.98f, 0.55f));
            _stoneMat = GameConfig.CreatePBRMaterial("terrain_rock", new Color(0.65f, 0.64f, 0.62f), 1f, 1f, 0.25f);
        }

        // Compute zeroing elevation angle (radians) so bullet crosses line-of-sight at exact zeroDistMeters!
        public static float ComputeZeroElevationRad(float muzzleVel, float zeroDistMeters)
        {
            float t = zeroDistMeters / Mathf.Max(200f, muzzleVel * 0.94f);
            float drop = 0.5f * Gravity * t * t;
            return Mathf.Atan2(drop, zeroDistMeters);
        }

        // Deterministic ballistic trajectory verification helper (used by automated QA too)
        public static Vector3 SimulatePoint(Vector3 origin, Vector3 initVel, Vector3 wind, float seconds, float step = 0.02f)
        {
            Vector3 p = origin, v = initVel;
            float elapsed = 0f;
            while (elapsed < seconds)
            {
                float dt = Mathf.Min(step, seconds - elapsed);
                Vector3 relV = v - wind;
                Vector3 acc = Vector3.down * Gravity - relV * (relV.magnitude * DragCoeff);
                v += acc * dt;
                p += v * dt;
                elapsed += dt;
            }
            return p;
        }

        // Exact ACE3-style DOPE Ballistic Card solver: computes live Mil-Dot drop & crosswind holdover at any range!
        public static void ComputeDopeHoldMils(float muzzleVel, float zeroDistMeters, float targetDistMeters, float crosswindMps, out float dropMils, out float windMils)
        {
            float zeroRad = ComputeZeroElevationRad(muzzleVel, zeroDistMeters);
            Vector3 initVel = new Vector3(0f, Mathf.Sin(zeroRad) * muzzleVel, Mathf.Cos(zeroRad) * muzzleVel);
            Vector3 p = Vector3.zero, v = initVel;
            Vector3 wind = new Vector3(crosswindMps * 1.85f, 0f, 0f);
            float dt = 0.01f;
            for (int i = 0; i < 400 && p.z < targetDistMeters; i++)
            {
                Vector3 relV = v - wind;
                Vector3 acc = Vector3.down * Gravity - relV * (relV.magnitude * DragCoeff);
                v += acc * dt;
                p += v * dt;
            }
            float d = Mathf.Max(1f, targetDistMeters);
            // 1 Mil = 1/1000 radian = 0.1m at 100m -> holdUp = -p.y / d * 1000
            dropMils = (-p.y / d) * 1000f;
            windMils = (p.x / d) * 1000f;
        }

        public void FireShot(string shooterId, bool isLocal, RifleDef rifle, Vector3 muzzlePos, Vector3 aimDir, float zeroMeters, bool suppressed, bool allowBulletCam = false)
        {
            float zeroRad = ComputeZeroElevationRad(rifle.muzzleVelocity, zeroMeters);
            Vector3 right = Vector3.Cross(Vector3.up, aimDir).normalized;
            if (right.sqrMagnitude < 0.001f) right = Vector3.right;
            Vector3 launchDir = Quaternion.AngleAxis(-zeroRad * Mathf.Rad2Deg, right) * aimDir.normalized;
            Vector3 initVel = launchDir * rifle.muzzleVelocity;

            var trailGo = new GameObject("BulletVaporWake");
            var lr = trailGo.AddComponent<LineRenderer>();
            lr.sharedMaterial = _vaporMat;
            lr.startWidth = 0.045f;
            lr.endWidth = 0.012f;
            lr.numCapVertices = 2;
            lr.positionCount = 1;
            lr.SetPosition(0, muzzlePos);

            _bullets.Add(new BulletFlight
            {
                shooterId = shooterId,
                isLocalShooter = isLocal,
                rifle = rifle,
                origin = muzzlePos,
                pos = muzzlePos,
                vel = initVel,
                age = 0f,
                penetrated = false,
                damageScale = 1f,
                vaporTrail = lr,
                trailPts = new List<Vector3>(32) { muzzlePos }
            });

            if (isLocal)
            {
                GameConfig.EnsureLoaded();
                GameConfig.Profile.shotsFired++;
            }

            string mapId = TerrainWorldBuilder.Instance?.CurrentMap?.id ?? "dense_forest";
            bool echo = mapId == "dense_forest" || mapId == "snow_mountain";
            SpatialAudioManager.Instance?.PlayRifleShot(muzzlePos, suppressed, echo, rifle.id);
        }

        public void ThrowDistractionStone(Vector3 origin, Vector3 forward)
        {
            var stone = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            Destroy(stone.GetComponent<Collider>());
            stone.transform.position = origin;
            stone.transform.localScale = Vector3.one * 0.14f;
            stone.GetComponent<MeshRenderer>().sharedMaterial = _stoneMat;
            _stones.Add(new ThrownStone
            {
                pos = origin,
                vel = forward.normalized * 16.5f + Vector3.up * 5.2f,
                visual = stone,
                age = 0f
            });
        }

        public void TriggerSlowMoBulletCam(Vector3 hitPos, Vector3 shotDir)
        {
            BulletCamActive = true;
            _bulletCamTimer = 1.65f;
            BulletCamLookAt = hitPos;
            BulletCamPos = hitPos - shotDir.normalized * 4.5f + Vector3.up * 1.3f + Vector3.Cross(Vector3.up, shotDir).normalized * 1.4f;
            Time.timeScale = 0.28f;
        }

        public void SkipBulletCam()
        {
            if (!BulletCamActive) return;
            BulletCamActive = false;
            _bulletCamTimer = 0f;
            Time.timeScale = 1f;
        }

        private void Update()
        {
            if (BulletCamActive)
            {
                _bulletCamTimer -= Time.unscaledDeltaTime;
                if (_bulletCamTimer <= 0f || Input.GetKeyDown(KeyCode.Space) || Input.GetMouseButtonDown(0))
                    SkipBulletCam();
            }

            float dt = Time.deltaTime;
            Vector3 wind = HDRPWeatherController.Instance != null ? HDRPWeatherController.Instance.WindVector : Vector3.zero;

            // Step bullets with sub-steps for precision across 1-mile range
            for (int i = _bullets.Count - 1; i >= 0; i--)
            {
                var b = _bullets[i];
                b.age += dt;
                bool done = b.age > 4.2f;

                if (!done)
                {
                    int subSteps = 3;
                    float sdt = dt / subSteps;
                    for (int s = 0; s < subSteps; s++)
                    {
                        Vector3 relV = b.vel - wind * 1.85f; // wind drift scaled realistically for sniper gameplay
                        Vector3 acc = Vector3.down * Gravity - relV * (relV.magnitude * DragCoeff);
                        Vector3 nextVel = b.vel + acc * sdt;
                        Vector3 nextPos = b.pos + (b.vel + nextVel) * (0.5f * sdt);
                        Vector3 seg = nextPos - b.pos;
                        float segLen = seg.magnitude;

                        if (segLen > 0.001f && Physics.Raycast(b.pos, seg / segLen, out RaycastHit hit, segLen))
                        {
                            float dist = Vector3.Distance(b.origin, hit.point);
                            var hb = hit.collider.GetComponent<SniperHitbox>();
                            if (hb != null && hb.ownerId != b.shooterId)
                            {
                                bool hs = hb.bodyPart == "head";
                                if (b.isLocalShooter) GameConfig.Profile.shotsHit++;
                                hb.OnHit?.Invoke(hb.ownerId, hb.bodyPart, dist, hit.point);
                                OnSniperHit?.Invoke(b.shooterId, hb.ownerId, hb.bodyPart, dist, hs, hit.point);
                                SpawnImpactEffect(hit.point, hit.normal, "flesh");
                                if (b.isLocalShooter)
                                {
                                    SpatialAudioManager.Instance?.Play2D(hs ? "headshot_confirm" : "hit_confirm", 0.85f);
                                    if (dist >= 120f && !UnityMultiplayerClient.IsInOnlineMatch)
                                        TriggerSlowMoBulletCam(hit.point, b.vel);
                                }
                            }
                            else if (hit.collider.name.StartsWith("RangeTarget_"))
                            {
                                if (b.isLocalShooter) GameConfig.Profile.shotsHit++;
                                SpawnImpactEffect(hit.point, hit.normal, "metal");
                                SpatialAudioManager.Instance?.Play2D("headshot_confirm", 0.82f, 0.02f);
                                OnRangeTargetHit?.Invoke(dist, hit.point);
                            }
                            else
                            {
                                // ACE3-style High-Velocity Wood Penetration (M24 / M40A3 / VZ54 punch through timber walls & fences!)
                                var pen = hit.collider.GetComponent<PenetrableCover>();
                                if (pen != null && !b.penetrated && pen.materialType == "wood" && b.vel.magnitude > 520f && pen.thicknessMeters <= 0.65f)
                                {
                                    Vector3 dir = seg / segLen;
                                    SpawnImpactEffect(hit.point, hit.normal, "wood");
                                    Vector3 exitPos = hit.point + dir * (pen.thicknessMeters + 0.16f);
                                    SpawnImpactEffect(exitPos, dir, "wood");
                                    SpatialAudioManager.Instance?.Play3D("wood_penetration", hit.point, 0.86f, 95f, 0.08f);
                                    b.penetrated = true;
                                    b.damageScale = 0.72f;
                                    b.pos = exitPos;
                                    // Energy loss + slight realistic ballistic deflection after punching through timber
                                    b.vel = (b.vel.normalized + new Vector3(Random.Range(-0.011f, 0.011f), Random.Range(-0.009f, 0.009f), Random.Range(-0.011f, 0.011f))).normalized * (b.vel.magnitude * 0.68f);
                                    continue;
                                }

                                string surf = TerrainWorldBuilder.Instance != null
                                    ? TerrainWorldBuilder.Instance.SampleSurface(hit.point.x, hit.point.z)
                                    : "stone";
                                SpawnImpactEffect(hit.point, hit.normal, surf);
                                OnBulletNearMiss?.Invoke(b.shooterId, hit.point, b.vel);
                            }
                            b.pos = hit.point;
                            done = true;
                            break;
                        }
                        if (s == 0 && b.age > 0.04f && b.age < 1.2f)
                            EcologicalFoliageSystem.Instance?.TriggerBulletBrushHit(nextPos);
                        b.pos = nextPos;
                        b.vel = nextVel;
                    }

                    // Supersonic vapor wake update
                    if (b.vaporTrail != null)
                    {
                        b.trailPts.Add(b.pos);
                        if (b.trailPts.Count > 18) b.trailPts.RemoveAt(0);
                        b.vaporTrail.positionCount = b.trailPts.Count;
                        for (int k = 0; k < b.trailPts.Count; k++) b.vaporTrail.SetPosition(k, b.trailPts[k]);
                    }
                }

                if (done)
                {
                    if (b.vaporTrail != null) Destroy(b.vaporTrail.gameObject, 0.25f);
                    _bullets.RemoveAt(i);
                }
                else _bullets[i] = b;
            }

            // Step thrown distraction stones
            for (int i = _stones.Count - 1; i >= 0; i--)
            {
                var st = _stones[i];
                st.age += dt;
                st.vel += Vector3.down * Gravity * dt;
                Vector3 next = st.pos + st.vel * dt;
                float gY = TerrainWorldBuilder.Instance != null ? TerrainWorldBuilder.Instance.SampleHeight(next.x, next.z) : 0f;
                if (next.y <= gY + 0.08f || st.age > 4f)
                {
                    Vector3 landPos = new Vector3(next.x, gY + 0.08f, next.z);
                    SpatialAudioManager.Instance?.Play3D("pebble_clink", landPos, 0.88f, 65f, 0.08f);
                    SpawnImpactEffect(landPos, Vector3.up, "stone");
                    OnDistractionSound?.Invoke(landPos);
                    if (st.visual != null) Destroy(st.visual);
                    _stones.RemoveAt(i);
                }
                else
                {
                    st.pos = next;
                    if (st.visual != null) st.visual.transform.position = st.pos;
                    _stones[i] = st;
                }
            }
        }

        private void SpawnImpactEffect(Vector3 pos, Vector3 normal, string surface)
        {
            var go = new GameObject("BulletImpact");
            go.transform.position = pos + normal * 0.05f;
            go.transform.rotation = Quaternion.LookRotation(normal);
            var ps = go.AddComponent<ParticleSystem>();
            var m = ps.main;
            m.duration = 0.2f;
            m.loop = false;
            m.startLifetime = new ParticleSystem.MinMaxCurve(0.28f, 0.65f);
            m.startSpeed = new ParticleSystem.MinMaxCurve(2.5f, 7.5f);
            m.startSize = new ParticleSystem.MinMaxCurve(0.18f, 0.55f);
            m.gravityModifier = 0.75f;

            Color c = new Color(0.55f, 0.48f, 0.38f, 0.85f);
            if (surface == "snow") c = new Color(0.95f, 0.97f, 1f, 0.9f);
            else if (surface == "water") c = new Color(0.84f, 0.92f, 0.96f, 0.85f);
            else if (surface == "metal" || surface == "rust") c = new Color(1f, 0.78f, 0.32f, 0.95f);
            else if (surface == "flesh") c = new Color(0.75f, 0.14f, 0.12f, 0.9f);
            else if (surface == "stone" || surface == "concrete" || surface == "rubble") c = new Color(0.72f, 0.71f, 0.68f, 0.85f);
            else if (surface == "wood") c = new Color(0.64f, 0.44f, 0.24f, 0.92f);
            m.startColor = c;

            var em = ps.emission;
            em.rateOverTime = 0f;
            em.SetBursts(new[] { new ParticleSystem.Burst(0f, 16) });
            var sh = ps.shape; sh.shapeType = ParticleSystemShapeType.Cone; sh.angle = 36f; sh.radius = 0.08f;
            var ren = ps.GetComponent<ParticleSystemRenderer>();
            var mat = GameConfig.CloneTemplateMaterial("HDRP_Unlit_Smoke");
            mat.SetTexture("_UnlitColorMap", GameConfig.LoadTexture("smoke_puff"));
            mat.SetColor("_UnlitColor", Color.white);
            ren.material = mat;
            Destroy(go, 1.4f);
        }
    }
}
