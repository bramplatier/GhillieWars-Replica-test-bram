using System.Collections.Generic;
using UnityEngine;

namespace GhillieWars
{
    public class SniperHitbox : MonoBehaviour
    {
        public string ownerId;
        public string bodyPart; // "head", "torso", "limb"
        public bool isPlayer;
        public System.Action<string, string, float, Vector3> OnHit; // (ownerId, part, rawDist, hitPos)
    }

    public class GhillieCharacterRig : MonoBehaviour
    {
        public string OwnerId { get; set; } = "local";
        public bool IsLocalPlayer { get; set; }
        public CamoLoadout Loadout { get; private set; } = new CamoLoadout();
        public SniperRifleRig Rifle { get; private set; }
        public Transform HeadPivot { get; private set; }
        public Transform TorsoPivot { get; private set; }
        public Transform RifleMount { get; private set; }
        public Vector3 EyePosition => HeadPivot != null ? HeadPivot.position + Vector3.up * 0.08f : transform.position + Vector3.up * 1.55f;

        private Transform _pelvis;
        private Transform _leftArm, _rightArm, _leftLeg, _rightLeg, _leftBoot, _rightBoot;
        private Transform _bodyRoot;

        private readonly Dictionary<string, List<Renderer>> _zoneBaseRenderers = new Dictionary<string, List<Renderer>>();
        private readonly Dictionary<string, List<Renderer>> _zoneTuftRenderers = new Dictionary<string, List<Renderer>>();
        private readonly List<Material> _ownedMats = new List<Material>();
        private float _animTime;
        private float _currentProneBlend;
        private float _currentCrouchBlend;
        private float _currentKneelBlend;
        private float _wetnessApplied = -1f;

        public void BuildRig(string ownerId, bool isLocal, CamoLoadout camo, LoadoutSlot weaponSlot = null, System.Action<string, string, float, Vector3> onHit = null)
        {
            OwnerId = ownerId;
            IsLocalPlayer = isLocal;
            Loadout = camo != null ? camo.Clone() : new CamoLoadout();

            foreach (Transform ch in transform) Destroy(ch.gameObject);
            _zoneBaseRenderers.Clear();
            _zoneTuftRenderers.Clear();
            foreach (var m in _ownedMats) if (m != null) Destroy(m);
            _ownedMats.Clear();

            string[] zones = { "head", "body", "hands", "legs", "feet" };
            foreach (var z in zones)
            {
                _zoneBaseRenderers[z] = new List<Renderer>();
                _zoneTuftRenderers[z] = new List<Renderer>();
            }

            _bodyRoot = new GameObject("BodyRoot").transform;
            _bodyRoot.SetParent(transform, false);

            _pelvis = new GameObject("Pelvis").transform;
            _pelvis.SetParent(_bodyRoot, false);
            _pelvis.localPosition = new Vector3(0f, 0.94f, 0f);

            // Torso + sculpted tactical combat vest + draped ghillie sniper mantle/poncho breaking human silhouette!
            TorsoPivot = new GameObject("Torso").transform;
            TorsoPivot.SetParent(_pelvis, false);
            TorsoPivot.localPosition = new Vector3(0f, 0.14f, 0f);
            AddLimbCapsule(TorsoPivot, new Vector3(0f, 0.24f, 0f), new Vector3(0.42f, 0.34f, 0.27f), "body", "torso", onHit);
            // Tactical chest rig + shoulder cloak + draped back cape (organic contour, zero blocky stick-figure!)
            AddLimbBox(TorsoPivot, new Vector3(0f, 0.28f, 0.11f), new Vector3(0.36f, 0.28f, 0.12f), "body", "torso", onHit);
            AddLimbCapsule(TorsoPivot, new Vector3(0f, 0.44f, -0.02f), new Vector3(0.62f, 0.17f, 0.38f), "body", "torso", onHit);
            AddLimbCapsule(TorsoPivot, new Vector3(0f, 0.22f, -0.15f), new Vector3(0.54f, 0.38f, 0.16f), "body", "torso", onHit);
            AddGhillieFoliageCluster(TorsoPivot, "body", 38, new Vector3(0.32f, 0.40f, 0.26f), new Vector3(0f, 0.28f, -0.02f), 0.34f, 41);

            // Head + Draped Ghillie Sniper Hood & Scrim Veil
            HeadPivot = new GameObject("Head").transform;
            HeadPivot.SetParent(TorsoPivot, false);
            HeadPivot.localPosition = new Vector3(0f, 0.56f, 0.02f);
            AddLimbSphere(HeadPivot, new Vector3(0f, 0.10f, 0f), new Vector3(0.24f, 0.27f, 0.26f), "head", "head", onHit);
            AddLimbSphere(HeadPivot, new Vector3(0f, 0.14f, -0.04f), new Vector3(0.34f, 0.31f, 0.34f), "head", "head", onHit);
            AddGhillieFoliageCluster(HeadPivot, "head", 24, new Vector3(0.20f, 0.18f, 0.20f), new Vector3(0f, 0.14f, -0.02f), 0.26f, 17);

            // Articulated Arms + Forearms + Gloved Hands gripping rifle
            _leftArm = new GameObject("LeftArm").transform;
            _leftArm.SetParent(TorsoPivot, false);
            _leftArm.localPosition = new Vector3(-0.27f, 0.40f, 0.04f);
            AddLimbCapsule(_leftArm, new Vector3(0f, -0.14f, 0.08f), new Vector3(0.14f, 0.22f, 0.14f), "hands", "limb", onHit, Quaternion.Euler(34f, 0f, 10f));
            AddLimbCapsule(_leftArm, new Vector3(0.06f, -0.26f, 0.26f), new Vector3(0.12f, 0.20f, 0.12f), "hands", "limb", onHit, Quaternion.Euler(78f, 22f, 0f));
            AddGhillieFoliageCluster(_leftArm, "hands", 14, new Vector3(0.14f, 0.22f, 0.18f), new Vector3(0.02f, -0.18f, 0.16f), 0.22f, 73);

            _rightArm = new GameObject("RightArm").transform;
            _rightArm.SetParent(TorsoPivot, false);
            _rightArm.localPosition = new Vector3(0.27f, 0.40f, 0.04f);
            AddLimbCapsule(_rightArm, new Vector3(0f, -0.14f, 0.08f), new Vector3(0.14f, 0.22f, 0.14f), "hands", "limb", onHit, Quaternion.Euler(38f, 0f, -10f));
            AddLimbCapsule(_rightArm, new Vector3(-0.06f, -0.25f, 0.26f), new Vector3(0.12f, 0.20f, 0.12f), "hands", "limb", onHit, Quaternion.Euler(80f, -20f, 0f));
            AddGhillieFoliageCluster(_rightArm, "hands", 14, new Vector3(0.14f, 0.22f, 0.18f), new Vector3(-0.02f, -0.18f, 0.16f), 0.22f, 89);

            // Sculpted BDU Thighs + Knee Pads + Shins wrapped in dense multi-layer ghillie fringe!
            _leftLeg = new GameObject("LeftLeg").transform;
            _leftLeg.SetParent(_pelvis, false);
            _leftLeg.localPosition = new Vector3(-0.14f, -0.04f, 0f);
            AddLimbCapsule(_leftLeg, new Vector3(0f, -0.24f, 0.02f), new Vector3(0.22f, 0.26f, 0.23f), "legs", "limb", onHit, Quaternion.Euler(6f, 0, 0));
            AddLimbCapsule(_leftLeg, new Vector3(0f, -0.60f, -0.02f), new Vector3(0.18f, 0.26f, 0.19f), "legs", "limb", onHit, Quaternion.Euler(-6f, 0, 0));
            AddGhillieFoliageCluster(_leftLeg, "legs", 34, new Vector3(0.18f, 0.44f, 0.19f), new Vector3(0f, -0.40f, 0f), 0.29f, 107);

            _rightLeg = new GameObject("RightLeg").transform;
            _rightLeg.SetParent(_pelvis, false);
            _rightLeg.localPosition = new Vector3(0.14f, -0.04f, 0f);
            AddLimbCapsule(_rightLeg, new Vector3(0f, -0.24f, 0.02f), new Vector3(0.22f, 0.26f, 0.23f), "legs", "limb", onHit, Quaternion.Euler(6f, 0, 0));
            AddLimbCapsule(_rightLeg, new Vector3(0f, -0.60f, -0.02f), new Vector3(0.18f, 0.26f, 0.19f), "legs", "limb", onHit, Quaternion.Euler(-6f, 0, 0));
            AddGhillieFoliageCluster(_rightLeg, "legs", 34, new Vector3(0.18f, 0.44f, 0.19f), new Vector3(0f, -0.40f, 0f), 0.29f, 121);

            // Boots / Feet
            _leftBoot = new GameObject("LeftBoot").transform;
            _leftBoot.SetParent(_leftLeg, false);
            _leftBoot.localPosition = new Vector3(0f, -0.84f, 0.05f);
            AddLimbBox(_leftBoot, Vector3.zero, new Vector3(0.13f, 0.13f, 0.28f), "feet", "limb", onHit);
            AddGhillieFoliageCluster(_leftBoot, "feet", 5, new Vector3(0.09f, 0.07f, 0.14f), new Vector3(0f, 0.04f, 0f), 0.16f, 139);

            _rightBoot = new GameObject("RightBoot").transform;
            _rightBoot.SetParent(_rightLeg, false);
            _rightBoot.localPosition = new Vector3(0f, -0.84f, 0.05f);
            AddLimbBox(_rightBoot, Vector3.zero, new Vector3(0.13f, 0.13f, 0.28f), "feet", "limb", onHit);
            AddGhillieFoliageCluster(_rightBoot, "feet", 5, new Vector3(0.09f, 0.07f, 0.14f), new Vector3(0f, 0.04f, 0f), 0.16f, 151);

            // Rifle Mount
            RifleMount = new GameObject("RifleMount").transform;
            RifleMount.SetParent(TorsoPivot, false);
            RifleMount.localPosition = new Vector3(0.16f, 0.32f, 0.34f);

            var rifleGo = new GameObject("SniperRifleRig");
            rifleGo.transform.SetParent(RifleMount, false);
            Rifle = rifleGo.AddComponent<SniperRifleRig>();
            var slot = weaponSlot ?? GameConfig.ActiveLoadout;
            Rifle.BuildRifle(slot.rifleId, slot.finishId, slot.foliageWrap, slot.suppressor, slot.bipod, Loadout.body);

            ApplyCamo(Loadout, 0f);
        }

        private void AddLimbCapsule(Transform parent, Vector3 pos, Vector3 scale, string zone, string part, System.Action<string, string, float, Vector3> onHit, Quaternion? rot = null)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Capsule);
            go.transform.SetParent(parent, false);
            go.transform.localPosition = pos;
            go.transform.localRotation = rot ?? Quaternion.identity;
            go.transform.localScale = scale;
            WireHitbox(go, part, onHit);
            _zoneBaseRenderers[zone].Add(go.GetComponent<Renderer>());
        }

        private void AddLimbSphere(Transform parent, Vector3 pos, Vector3 scale, string zone, string part, System.Action<string, string, float, Vector3> onHit)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            go.transform.SetParent(parent, false);
            go.transform.localPosition = pos;
            go.transform.localScale = scale;
            WireHitbox(go, part, onHit);
            _zoneBaseRenderers[zone].Add(go.GetComponent<Renderer>());
        }

        private void AddLimbBox(Transform parent, Vector3 pos, Vector3 scale, string zone, string part, System.Action<string, string, float, Vector3> onHit)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
            go.transform.SetParent(parent, false);
            go.transform.localPosition = pos;
            go.transform.localScale = scale;
            WireHitbox(go, part, onHit);
            _zoneBaseRenderers[zone].Add(go.GetComponent<Renderer>());
        }

        private void WireHitbox(GameObject go, string part, System.Action<string, string, float, Vector3> onHit)
        {
            if (IsLocalPlayer)
            {
                Destroy(go.GetComponent<Collider>());
                return;
            }
            var hb = go.AddComponent<SniperHitbox>();
            hb.ownerId = OwnerId;
            hb.bodyPart = part;
            hb.isPlayer = false;
            hb.OnHit = onHit;
        }

        // Multi-layer 3D silhouette-breaking ghillie strips, leaves & twigs attached cleanly per limb
        private void AddGhillieFoliageCluster(Transform parent, string zone, int count, Vector3 spread, Vector3 center, float cardSize, int seed)
        {
            var rng = new System.Random(seed);
            var mesh = ProceduralMeshFactory.BuildGrassClump(2, cardSize, cardSize * 1.15f, cardSize * 0.25f);
            for (int i = 0; i < count; i++)
            {
                var card = new GameObject($"Tuft_{zone}_{i}");
                card.transform.SetParent(parent, false);
                Vector3 dir = new Vector3((float)(rng.NextDouble() * 2 - 1), (float)(rng.NextDouble() * 2 - 1), (float)(rng.NextDouble() * 2 - 1)).normalized;
                card.transform.localPosition = center + Vector3.Scale(dir, spread);
                card.transform.localRotation = Quaternion.FromToRotation(Vector3.up, dir + Vector3.down * 0.35f) * Quaternion.Euler(0, (float)(rng.NextDouble() * 360f), 0);
                float sc = 0.72f + (float)rng.NextDouble() * 0.65f;
                card.transform.localScale = Vector3.one * sc;

                card.AddComponent<MeshFilter>().sharedMesh = mesh;
                var mr = card.AddComponent<MeshRenderer>();
                _zoneTuftRenderers[zone].Add(mr);
            }
        }

        public void ApplyCamo(CamoLoadout camo, float wetness = 0f)
        {
            if (camo == null) return;
            Loadout = camo.Clone();
            _wetnessApplied = wetness;

            foreach (var m in _ownedMats) if (m != null) Destroy(m);
            _ownedMats.Clear();

            string[] zones = { "head", "body", "hands", "legs", "feet" };
            foreach (string z in zones)
            {
                var preset = GameConfig.GetCamo(Loadout.GetZone(z));
                Color pri = GameConfig.ParseHex(preset.primaryColor, new Color(0.32f, 0.38f, 0.24f));
                Color acc = GameConfig.ParseHex(preset.accentColor, new Color(0.48f, 0.54f, 0.34f));

                // Rain wetness slightly darkens cloth & increases sheen naturally
                float wetDark = Mathf.Lerp(1.0f, 0.76f, wetness);
                float wetSmooth = Mathf.Lerp(0.18f, 0.58f, wetness);

                // Base BDU / printed suit material
                string surfBase = preset.surfaceTexture.Replace(".png", "");
                var baseMat = GameConfig.CreatePBRMaterial(surfBase, Color.Lerp(Color.white, pri, 0.65f) * wetDark, 1.1f, 3.0f, wetSmooth + 0.14f);
                _ownedMats.Add(baseMat);

                // Ghillie foliage / jute tuft material (hemisphere-lit matte natural camouflage!)
                string tuftBase = preset.tuftTexture.Replace(".png", "");
                Color tuftTint = Color.Lerp(Color.white, Color.Lerp(pri, acc, 0.55f) * 1.32f, 0.58f) * wetDark;
                var tuftMat = GameConfig.CreateFoliageMaterial(tuftBase, tuftTint, 0.30f, Mathf.Min(0.18f, wetSmooth));
                tuftMat.SetFloat("_DoubleSidedNormalMode", 0f); // SpeedTree foliage normal mode: prevents jet-black backfaces!
                _ownedMats.Add(tuftMat);

                if (_zoneBaseRenderers.TryGetValue(z, out var bases))
                    foreach (var r in bases) if (r != null) r.sharedMaterial = baseMat;

                bool showTufts = preset.style == "ghillie" || z == "head" || z == "body";
                if (_zoneTuftRenderers.TryGetValue(z, out var tufts))
                {
                    foreach (var r in tufts)
                    {
                        if (r == null) continue;
                        r.enabled = showTufts;
                        r.sharedMaterial = tuftMat;
                    }
                }
            }

            if (Rifle != null) Rifle.UpdateFoliageWrapColor(Loadout.body);
        }

        public void SetFirstPersonVisibility(bool hideFullBody, bool hideRifleToo = false)
        {
            if (_bodyRoot == null) return;
            foreach (var r in _bodyRoot.GetComponentsInChildren<Renderer>(true))
            {
                bool isRifle = Rifle != null && r.transform.IsChildOf(Rifle.transform);
                if (isRifle) r.enabled = !hideRifleToo;
                else r.enabled = !hideFullBody;
            }
        }

        public void UpdatePose(Stance stance, float moveSpeed, float aimPitchDeg, bool isScoped, float rollAngleDeg, float dt)
        {
            if (_pelvis == null) return;

            float wet = HDRPWeatherController.Instance != null ? HDRPWeatherController.Instance.Wetness : 0f;
            if (Mathf.Abs(wet - _wetnessApplied) > 0.18f) ApplyCamo(Loadout, wet);

            float tProne = stance == Stance.Prone ? 1f : 0f;
            float tCrouch = stance == Stance.Crouch ? 1f : 0f;
            float tKneel = stance == Stance.Kneel ? 1f : 0f;

            _currentProneBlend = Mathf.MoveTowards(_currentProneBlend, tProne, dt * 4.5f);
            _currentCrouchBlend = Mathf.MoveTowards(_currentCrouchBlend, tCrouch, dt * 5.2f);
            _currentKneelBlend = Mathf.MoveTowards(_currentKneelBlend, tKneel, dt * 5.2f);

            _animTime += dt * (1.2f + moveSpeed * 2.1f);
            float walkSwing = Mathf.Sin(_animTime) * Mathf.Clamp01(moveSpeed / 3.2f);

            // Height & pitch for realistic prone, kneel, crouch, stand + hillside slope alignment IK!
            float pelvisY = Mathf.Lerp(0.94f, 0.24f, _currentProneBlend)
                          - _currentCrouchBlend * 0.30f
                          - _currentKneelBlend * 0.42f;
            _pelvis.localPosition = new Vector3(0f, pelvisY, 0f);
            _pelvis.localRotation = Quaternion.Euler(_currentProneBlend * 82f, 0f, rollAngleDeg);

            if (_bodyRoot != null && TerrainWorldBuilder.Instance != null)
            {
                Vector3 groundNorm = TerrainWorldBuilder.Instance.SampleNormal(transform.position.x, transform.position.z);
                Quaternion worldSlope = Quaternion.FromToRotation(Vector3.up, groundNorm);
                Quaternion localSlope = Quaternion.Inverse(transform.rotation) * worldSlope * transform.rotation;
                Quaternion targetRootRot = Quaternion.Slerp(Quaternion.identity, localSlope, _currentProneBlend * 0.85f);
                _bodyRoot.localRotation = Quaternion.Slerp(_bodyRoot.localRotation, targetRootRot, Mathf.Min(1f, dt * 8f));
            }

            // Counter-pitch upper torso & head when prone so sniper sights forward naturally
            float torsoPitch = _currentCrouchBlend * 16f + _currentKneelBlend * 10f - _currentProneBlend * 22f;
            TorsoPivot.localRotation = Quaternion.Euler(torsoPitch, 0f, 0f);
            HeadPivot.localRotation = Quaternion.Euler(Mathf.Clamp(-aimPitchDeg * 0.45f - _currentProneBlend * 52f, -68f, 45f), 0f, 0f);

            // Leg strides / crawl kicks / kneel pose
            float legAmp = _currentProneBlend > 0.5f ? 14f : 32f;
            _leftLeg.localRotation = Quaternion.Euler(walkSwing * legAmp - _currentCrouchBlend * 32f - _currentKneelBlend * 52f, 0f, -_currentProneBlend * 12f);
            _rightLeg.localRotation = Quaternion.Euler(-walkSwing * legAmp - _currentCrouchBlend * 28f + _currentKneelBlend * 44f, 0f, _currentProneBlend * 12f);

            // Rifle aiming alignment
            if (RifleMount != null)
            {
                RifleMount.localPosition = isScoped
                    ? new Vector3(0.06f, 0.44f, 0.36f)
                    : new Vector3(0.16f, 0.34f, 0.34f);
                RifleMount.localRotation = Quaternion.Euler(Mathf.Clamp(-aimPitchDeg - _currentProneBlend * 56f, -72f, 55f), 0f, 0f);
            }
        }
    }
}
