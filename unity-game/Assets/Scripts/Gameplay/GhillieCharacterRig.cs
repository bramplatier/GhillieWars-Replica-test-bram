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

    // Realistic military sniper character rig: sculpted creased BDU cloth torso/limbs, draped sniper hood,
    // tactical vest with pouches, leather combat boots (CC0 Poly Haven cloth_bdu & weapon_leather),
    // and multi-layer 5-zone silhouette-breaking ghillie strips!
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
        private readonly List<Renderer> _leatherGearRenderers = new List<Renderer>();
        private readonly List<Material> _ownedMats = new List<Material>();
        private float _animTime;
        private float _currentProneBlend;
        private float _currentCrouchBlend;
        private float _currentKneelBlend;
        private float _wetnessApplied = -1f;

        private void OnDestroy()
        {
            foreach (var m in _ownedMats) if (m != null) Destroy(m);
            _ownedMats.Clear();
        }

        public void BuildRig(string ownerId, bool isLocal, CamoLoadout camo, LoadoutSlot weaponSlot = null, System.Action<string, string, float, Vector3> onHit = null)
        {
            OwnerId = ownerId;
            IsLocalPlayer = isLocal;
            Loadout = camo != null ? camo.Clone() : new CamoLoadout();

            foreach (Transform ch in transform) Destroy(ch.gameObject);
            _zoneBaseRenderers.Clear();
            _zoneTuftRenderers.Clear();
            _leatherGearRenderers.Clear();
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

            // Sculpted creased BDU torso + tactical chest rig + mag pouches + draped ghillie sniper mantle
            TorsoPivot = new GameObject("Torso").transform;
            TorsoPivot.SetParent(_pelvis, false);
            TorsoPivot.localPosition = new Vector3(0f, 0.14f, 0f);

            var torsoMesh = WeaponMeshFactory.BuildSculptedBodySegment("BDU_Torso", 0.56f, 0.19f, 0.22f, 0.23f, 0.68f, 0.06f);
            AddSculptedLimb(TorsoPivot, "TorsoCore", torsoMesh, new Vector3(0f, 0.26f, 0f), Quaternion.identity, Vector3.one, "body", "torso", onHit, new Vector3(0.42f, 0.56f, 0.30f));

            var mantleMesh = WeaponMeshFactory.BuildSculptedBodySegment("Ghillie_Mantle", 0.32f, 0.29f, 0.33f, 0.23f, 0.62f, 0.11f);
            AddSculptedLimb(TorsoPivot, "ShoulderMantle", mantleMesh, new Vector3(0f, 0.42f, -0.02f), Quaternion.identity, Vector3.one, "body", "torso", onHit, Vector3.zero);

            var capeMesh = WeaponMeshFactory.BuildSculptedBodySegment("Ghillie_BackDrape", 0.58f, 0.26f, 0.28f, 0.23f, 0.32f, 0.12f);
            AddSculptedLimb(TorsoPivot, "BackDrape", capeMesh, new Vector3(0f, 0.22f, -0.14f), Quaternion.Euler(8f, 0f, 0f), Vector3.one, "body", "torso", onHit, Vector3.zero);

            // Tactical chest rig + 3 leather/nylon rifle mag pouches
            var vestMesh = WeaponMeshFactory.BuildSculptedBodySegment("Tactical_Rig", 0.32f, 0.19f, 0.20f, 0.17f, 0.42f, 0.04f);
            AddLeatherAcc(TorsoPivot, "ChestRig", vestMesh, new Vector3(0f, 0.30f, 0.09f), Quaternion.identity, Vector3.one);
            for (int p = -1; p <= 1; p++)
            {
                var pouchMesh = WeaponMeshFactory.BuildSculptedBodySegment("MagPouch", 0.13f, 0.036f, 0.038f, 0.035f, 0.65f, 0.03f, 10, 4);
                AddLeatherAcc(TorsoPivot, $"MagPouch_{p}", pouchMesh, new Vector3(p * 0.088f, 0.22f, 0.175f), Quaternion.identity, Vector3.one);
            }
            AddGhillieFoliageCluster(TorsoPivot, "body", 42, new Vector3(0.32f, 0.40f, 0.26f), new Vector3(0f, 0.28f, -0.02f), 0.34f, 41);

            // Sculpted Draped Sniper Hood + shadowed scrim face veil (ZERO bare sphere!)
            HeadPivot = new GameObject("Head").transform;
            HeadPivot.SetParent(TorsoPivot, false);
            HeadPivot.localPosition = new Vector3(0f, 0.55f, 0.01f);
            AddSculptedLimb(HeadPivot, "SniperHood", WeaponMeshFactory.BuildSniperHoodMesh(), Vector3.zero, Quaternion.identity, Vector3.one, "head", "head", onHit, new Vector3(0.28f, 0.32f, 0.30f));
            var faceScrim = WeaponMeshFactory.BuildSculptedBodySegment("FaceScrim", 0.19f, 0.10f, 0.115f, 0.105f, 0.95f, 0.05f, 12, 5);
            AddLeatherAcc(HeadPivot, "FaceScrim", faceScrim, new Vector3(0f, 0.11f, 0.02f), Quaternion.identity, Vector3.one);
            AddGhillieFoliageCluster(HeadPivot, "head", 26, new Vector3(0.20f, 0.18f, 0.20f), new Vector3(0f, 0.14f, -0.02f), 0.26f, 17);

            // Sculpted Creased BDU Sleeves + Gloved Hands
            var upperArmMesh = WeaponMeshFactory.BuildSculptedBodySegment("BDU_UpperArm", 0.30f, 0.068f, 0.078f, 0.082f, 0.95f, 0.08f, 12, 6);
            var foreArmMesh = WeaponMeshFactory.BuildSculptedBodySegment("BDU_ForeArm", 0.28f, 0.054f, 0.064f, 0.068f, 0.92f, 0.08f, 12, 6);

            _leftArm = new GameObject("LeftArm").transform;
            _leftArm.SetParent(TorsoPivot, false);
            _leftArm.localPosition = new Vector3(-0.26f, 0.40f, 0.04f);
            AddSculptedLimb(_leftArm, "LeftUpperArm", upperArmMesh, new Vector3(0f, -0.14f, 0.08f), Quaternion.Euler(34f, 0f, 10f), Vector3.one, "hands", "limb", onHit, new Vector3(0.15f, 0.30f, 0.15f));
            AddSculptedLimb(_leftArm, "LeftForeArm", foreArmMesh, new Vector3(0.06f, -0.26f, 0.26f), Quaternion.Euler(78f, 22f, 0f), Vector3.one, "hands", "limb", onHit, Vector3.zero);
            AddLeatherAcc(_leftArm, "Left3PGlove", WeaponMeshFactory.BuildGlovedHand(true), new Vector3(0.10f, -0.28f, 0.40f), Quaternion.Euler(10f, 24f, 0f), Vector3.one * 1.15f);
            AddGhillieFoliageCluster(_leftArm, "hands", 16, new Vector3(0.14f, 0.22f, 0.18f), new Vector3(0.02f, -0.18f, 0.16f), 0.22f, 73);

            _rightArm = new GameObject("RightArm").transform;
            _rightArm.SetParent(TorsoPivot, false);
            _rightArm.localPosition = new Vector3(0.26f, 0.40f, 0.04f);
            AddSculptedLimb(_rightArm, "RightUpperArm", upperArmMesh, new Vector3(0f, -0.14f, 0.08f), Quaternion.Euler(38f, 0f, -10f), Vector3.one, "hands", "limb", onHit, new Vector3(0.15f, 0.30f, 0.15f));
            AddSculptedLimb(_rightArm, "RightForeArm", foreArmMesh, new Vector3(-0.06f, -0.25f, 0.26f), Quaternion.Euler(80f, -20f, 0f), Vector3.one, "hands", "limb", onHit, Vector3.zero);
            AddLeatherAcc(_rightArm, "Right3PGlove", WeaponMeshFactory.BuildGlovedHand(false), new Vector3(-0.09f, -0.27f, 0.39f), Quaternion.Euler(12f, -22f, 0f), Vector3.one * 1.15f);
            AddGhillieFoliageCluster(_rightArm, "hands", 16, new Vector3(0.14f, 0.22f, 0.18f), new Vector3(-0.02f, -0.18f, 0.16f), 0.22f, 89);

            // Sculpted Creased BDU Trousers + Tactical Knee Pads + Ghillie Leg Fringe
            var thighMesh = WeaponMeshFactory.BuildSculptedBodySegment("BDU_Thigh", 0.42f, 0.098f, 0.118f, 0.125f, 0.96f, 0.09f, 14, 7);
            var shinMesh = WeaponMeshFactory.BuildSculptedBodySegment("BDU_Shin", 0.42f, 0.072f, 0.092f, 0.098f, 0.95f, 0.09f, 14, 7);
            var kneePadMesh = WeaponMeshFactory.BuildSculptedBodySegment("KneePad", 0.12f, 0.055f, 0.068f, 0.058f, 0.52f, 0.03f, 10, 4);

            _leftLeg = new GameObject("LeftLeg").transform;
            _leftLeg.SetParent(_pelvis, false);
            _leftLeg.localPosition = new Vector3(-0.14f, -0.04f, 0f);
            AddSculptedLimb(_leftLeg, "LeftThigh", thighMesh, new Vector3(0f, -0.22f, 0.02f), Quaternion.Euler(6f, 0, 0), Vector3.one, "legs", "limb", onHit, new Vector3(0.22f, 0.42f, 0.22f));
            AddSculptedLimb(_leftLeg, "LeftShin", shinMesh, new Vector3(0f, -0.60f, -0.02f), Quaternion.Euler(-6f, 0, 0), Vector3.one, "legs", "limb", onHit, new Vector3(0.18f, 0.40f, 0.18f));
            AddLeatherAcc(_leftLeg, "LeftKneePad", kneePadMesh, new Vector3(0f, -0.41f, 0.088f), Quaternion.identity, Vector3.one);
            AddGhillieFoliageCluster(_leftLeg, "legs", 36, new Vector3(0.18f, 0.44f, 0.19f), new Vector3(0f, -0.40f, 0f), 0.29f, 107);

            _rightLeg = new GameObject("RightLeg").transform;
            _rightLeg.SetParent(_pelvis, false);
            _rightLeg.localPosition = new Vector3(0.14f, -0.04f, 0f);
            AddSculptedLimb(_rightLeg, "RightThigh", thighMesh, new Vector3(0f, -0.22f, 0.02f), Quaternion.Euler(6f, 0, 0), Vector3.one, "legs", "limb", onHit, new Vector3(0.22f, 0.42f, 0.22f));
            AddSculptedLimb(_rightLeg, "RightShin", shinMesh, new Vector3(0f, -0.60f, -0.02f), Quaternion.Euler(-6f, 0, 0), Vector3.one, "legs", "limb", onHit, new Vector3(0.18f, 0.40f, 0.18f));
            AddLeatherAcc(_rightLeg, "RightKneePad", kneePadMesh, new Vector3(0f, -0.41f, 0.088f), Quaternion.identity, Vector3.one);
            AddGhillieFoliageCluster(_rightLeg, "legs", 36, new Vector3(0.18f, 0.44f, 0.19f), new Vector3(0f, -0.40f, 0f), 0.29f, 121);

            // Sculpted Leather Combat Boots
            var bootMesh = WeaponMeshFactory.BuildCombatBoot();
            _leftBoot = new GameObject("LeftBoot").transform;
            _leftBoot.SetParent(_leftLeg, false);
            _leftBoot.localPosition = new Vector3(0f, -0.84f, 0.03f);
            AddSculptedLimb(_leftBoot, "LeftCombatBoot", bootMesh, Vector3.zero, Quaternion.identity, Vector3.one, "feet", "limb", onHit, new Vector3(0.14f, 0.14f, 0.28f));
            AddGhillieFoliageCluster(_leftBoot, "feet", 6, new Vector3(0.09f, 0.07f, 0.14f), new Vector3(0f, 0.04f, 0f), 0.16f, 139);

            _rightBoot = new GameObject("RightBoot").transform;
            _rightBoot.SetParent(_rightLeg, false);
            _rightBoot.localPosition = new Vector3(0f, -0.84f, 0.03f);
            AddSculptedLimb(_rightBoot, "RightCombatBoot", bootMesh, Vector3.zero, Quaternion.identity, Vector3.one, "feet", "limb", onHit, new Vector3(0.14f, 0.14f, 0.28f));
            AddGhillieFoliageCluster(_rightBoot, "feet", 6, new Vector3(0.09f, 0.07f, 0.14f), new Vector3(0f, 0.04f, 0f), 0.16f, 151);

            // Rifle Mount
            RifleMount = new GameObject("RifleMount").transform;
            RifleMount.SetParent(TorsoPivot, false);
            RifleMount.localPosition = new Vector3(0.16f, 0.32f, 0.34f);

            var rifleGo = new GameObject("SniperRifleRig");
            rifleGo.transform.SetParent(RifleMount, false);
            Rifle = rifleGo.AddComponent<SniperRifleRig>();
            var slot = weaponSlot ?? GameConfig.ActiveLoadout;
            Rifle.BuildRifle(slot.rifleId, slot.finishId, slot.foliageWrap, slot.suppressor, slot.bipod, Loadout.body, isLocal);

            ApplyCamo(Loadout, 0f);
        }

        private void AddSculptedLimb(Transform parent, string name, Mesh mesh, Vector3 pos, Quaternion rot, Vector3 scale, string zone, string part, System.Action<string, string, float, Vector3> onHit, Vector3 hitboxSize)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            go.transform.localPosition = pos;
            go.transform.localRotation = rot;
            go.transform.localScale = scale;
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            var mr = go.AddComponent<MeshRenderer>();
            if (!IsLocalPlayer && hitboxSize.sqrMagnitude > 0.0001f)
            {
                var bc = go.AddComponent<BoxCollider>();
                bc.size = hitboxSize;
                var hb = go.AddComponent<SniperHitbox>();
                hb.ownerId = OwnerId;
                hb.bodyPart = part;
                hb.isPlayer = false;
                hb.OnHit = onHit;
            }
            _zoneBaseRenderers[zone].Add(mr);
        }

        private void AddLeatherAcc(Transform parent, string name, Mesh mesh, Vector3 pos, Quaternion rot, Vector3 scale)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            go.transform.localPosition = pos;
            go.transform.localRotation = rot;
            go.transform.localScale = scale;
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            _leatherGearRenderers.Add(go.AddComponent<MeshRenderer>());
        }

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

            float wetDark = Mathf.Lerp(1.0f, 0.76f, wetness);
            float wetSmooth = Mathf.Lerp(0.16f, 0.56f, wetness);

            // Real CC0 Poly Haven tactical leather/nylon gear material (vest, pouches, gloves, knee pads, face scrim)
            var bodyPreset = GameConfig.GetCamo(Loadout.body);
            Color gearTint = Color.Lerp(new Color(0.28f, 0.26f, 0.22f), GameConfig.ParseHex(bodyPreset.secondaryColor, new Color(0.26f, 0.30f, 0.20f)), 0.45f) * wetDark;
            var leatherMat = GameConfig.CreatePBRMaterial("weapon_leather", gearTint * 1.45f, 1.15f, 2.4f, wetSmooth + 0.14f);
            _ownedMats.Add(leatherMat);
            foreach (var r in _leatherGearRenderers) if (r != null) r.sharedMaterial = leatherMat;

            string[] zones = { "head", "body", "hands", "legs", "feet" };
            foreach (string z in zones)
            {
                var preset = GameConfig.GetCamo(Loadout.GetZone(z));
                Color pri = GameConfig.ParseHex(preset.primaryColor, new Color(0.32f, 0.38f, 0.24f));
                Color acc = GameConfig.ParseHex(preset.accentColor, new Color(0.48f, 0.54f, 0.34f));

                // Real CC0 Poly Haven woven BDU fabric (or leather on combat boots!) tinted by the sniper's camo preset
                string baseTex = z == "feet" ? "weapon_leather" : "cloth_bdu";
                Color clothTint = z == "feet"
                    ? Color.Lerp(new Color(0.32f, 0.26f, 0.20f), pri, 0.52f) * wetDark
                    : Color.Lerp(Color.white, pri * 1.18f, 0.74f) * wetDark;
                var baseMat = GameConfig.CreatePBRMaterial(baseTex, clothTint, 1.25f, 3.2f, wetSmooth + 0.10f);
                _ownedMats.Add(baseMat);

                // Ghillie foliage / jute tuft material (hemisphere-lit matte natural camouflage!)
                string tuftBase = preset.tuftTexture.Replace(".png", "");
                Color tuftTint = Color.Lerp(Color.white, Color.Lerp(pri, acc, 0.55f) * 1.32f, 0.58f) * wetDark;
                var tuftMat = GameConfig.CreateFoliageMaterial(tuftBase, tuftTint, 0.30f, Mathf.Min(0.18f, wetSmooth));
                tuftMat.SetFloat("_DoubleSidedNormalMode", 0f);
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
            // Show sculpted 1P gloved hands ONLY in 1st-person hip/ADS view (avoid double hands in 3rd-person!)
            if (Rifle != null) Rifle.SetFirstPersonHandsVisible(hideFullBody && !hideRifleToo);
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

            float torsoPitch = _currentCrouchBlend * 16f + _currentKneelBlend * 10f - _currentProneBlend * 22f;
            TorsoPivot.localRotation = Quaternion.Euler(torsoPitch, 0f, 0f);
            HeadPivot.localRotation = Quaternion.Euler(Mathf.Clamp(-aimPitchDeg * 0.45f - _currentProneBlend * 52f, -68f, 45f), 0f, 0f);

            float legAmp = _currentProneBlend > 0.5f ? 14f : 32f;
            _leftLeg.localRotation = Quaternion.Euler(walkSwing * legAmp - _currentCrouchBlend * 32f - _currentKneelBlend * 52f, 0f, -_currentProneBlend * 12f);
            _rightLeg.localRotation = Quaternion.Euler(-walkSwing * legAmp - _currentCrouchBlend * 28f + _currentKneelBlend * 44f, 0f, _currentProneBlend * 12f);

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
