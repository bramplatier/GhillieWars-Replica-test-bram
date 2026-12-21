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

    // Section 29 AAA Military Sniper Character & 4-Layer Modular 3D Ghillie Suit:
    //   Layer 1: Blender-sculpted anatomical operator (Balaclava, ballistic goggles, draped hood,
    //            MOLLE plate carrier, 7.62 mag pouches, PRC-152 radio, war-belt, recon pack, elbow/knee pads, laced boots)
    //   Layer 2: 3D diamond-weave Camouflage Rope Netting (CC0 Poly Haven hessian_380)
    //   Layer 3: 340+ individually sculpted 3D curved/frayed Hessian Burlap Jute Strips (CC0 Poly Haven hessian_230)
    //            + 3D tied wooden twigs (CC0 Poly Haven knotted_pine_bark)
    //   Layer 4: Dynamic wind-animated natural vegetation foliage clusters (leaves/grass/brambles matching each camo zone!)
    public class GhillieCharacterRig : MonoBehaviour
    {
        public string OwnerId { get; set; } = "local";
        public bool IsLocalPlayer { get; set; }
        public CamoLoadout Loadout { get; private set; } = new CamoLoadout();
        public SniperRifleRig Rifle { get; private set; }
        public Transform HeadPivot { get; private set; }
        public Transform TorsoPivot { get; private set; }
        public Transform RifleMount { get; private set; }
        public Vector3 EyePosition => HeadPivot != null ? HeadPivot.position + Vector3.up * 0.10f : transform.position + Vector3.up * 1.58f;

        private Transform _pelvis;
        private Transform _leftArm, _rightArm, _leftLeg, _rightLeg, _leftBoot, _rightBoot;
        private Transform _bodyRoot;

        private readonly List<MeshRenderer> _characterRenderers = new List<MeshRenderer>();
        private readonly Dictionary<string, List<Renderer>> _zoneTuftRenderers = new Dictionary<string, List<Renderer>>();
        private readonly List<Transform> _windTuftNodes = new List<Transform>();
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
            _characterRenderers.Clear();
            _zoneTuftRenderers.Clear();
            _windTuftNodes.Clear();
            foreach (var m in _ownedMats) if (m != null) Destroy(m);
            _ownedMats.Clear();

            string[] zones = { "head", "body", "hands", "legs", "feet" };
            foreach (var z in zones) _zoneTuftRenderers[z] = new List<Renderer>();

            _bodyRoot = new GameObject("BodyRoot").transform;
            _bodyRoot.SetParent(transform, false);

            _pelvis = new GameObject("Pelvis").transform;
            _pelvis.SetParent(_bodyRoot, false);
            _pelvis.localPosition = new Vector3(0f, 0.94f, 0f);

            // 1. Sculpted Anatomical Torso + MOLLE Plate Carrier + Pouches + Radio + Backpack + 3D Rope Net + 165 Burlap Strips
            TorsoPivot = new GameObject("Torso").transform;
            TorsoPivot.SetParent(_pelvis, false);
            TorsoPivot.localPosition = new Vector3(0f, 0.08f, 0f);
            AttachModelPart(TorsoPivot, "Character/Sniper_TorsoRig", Vector3.zero, Quaternion.identity, Vector3.one, "torso", onHit, new Vector3(0.44f, 0.56f, 0.34f));
            AddGhillieFoliageCluster(TorsoPivot, "body", 22, new Vector3(0.28f, 0.24f, 0.22f), new Vector3(0f, 0.38f, -0.08f), 0.14f, 41);

            // 2. Sculpted Balaclava + Ballistic Goggles + Draped Open-Visor Sniper Hood + 3D Netting + 68 Burlap Strips
            HeadPivot = new GameObject("Head").transform;
            HeadPivot.SetParent(TorsoPivot, false);
            HeadPivot.localPosition = new Vector3(0f, 0.54f, 0.01f);
            AttachModelPart(HeadPivot, "Character/Sniper_HeadHood", Vector3.zero, Quaternion.identity, Vector3.one, "head", onHit, new Vector3(0.28f, 0.32f, 0.30f));
            AddGhillieFoliageCluster(HeadPivot, "head", 6, new Vector3(0.10f, 0.06f, 0.09f), new Vector3(0f, 0.14f, -0.08f), 0.085f, 17);

            // 3. Articulated BDU Sleeves + Elbow Pads + 5-Finger Armored Tactical Gloves + Burlap Fringe
            _leftArm = new GameObject("LeftArm").transform;
            _leftArm.SetParent(TorsoPivot, false);
            _leftArm.localPosition = new Vector3(-0.24f, 0.44f, 0.02f);
            AttachModelPart(_leftArm, "Character/Sniper_UpperArm", new Vector3(0f, -0.14f, 0.07f), Quaternion.Euler(-34f, 0f, 8f), Vector3.one, "limb", onHit, new Vector3(0.15f, 0.30f, 0.15f));
            AttachModelPart(_leftArm, "Character/Sniper_ForeArmGlove", new Vector3(0.06f, -0.27f, 0.27f), Quaternion.Euler(-78f, 22f, 0f), Vector3.one, "limb", onHit, Vector3.zero);
            AddGhillieFoliageCluster(_leftArm, "hands", 6, new Vector3(0.09f, 0.14f, 0.11f), new Vector3(-0.02f, -0.10f, 0.06f), 0.095f, 73);

            _rightArm = new GameObject("RightArm").transform;
            _rightArm.SetParent(TorsoPivot, false);
            _rightArm.localPosition = new Vector3(0.24f, 0.44f, 0.02f);
            AttachModelPart(_rightArm, "Character/Sniper_UpperArm", new Vector3(0f, -0.14f, 0.07f), Quaternion.Euler(-38f, 0f, -8f), Vector3.one, "limb", onHit, new Vector3(0.15f, 0.30f, 0.15f));
            AttachModelPart(_rightArm, "Character/Sniper_ForeArmGlove", new Vector3(-0.06f, -0.26f, 0.27f), Quaternion.Euler(-80f, -20f, 0f), Vector3.one, "limb", onHit, Vector3.zero);
            AddGhillieFoliageCluster(_rightArm, "hands", 6, new Vector3(0.09f, 0.14f, 0.11f), new Vector3(0.02f, -0.10f, 0.06f), 0.095f, 89);

            // 4. Sculpted Cargo Trousers + Hardshell Strapped Knee Pads + 3D Burlap Fringe (flush pelvis-to-thigh overlap!)
            _leftLeg = new GameObject("LeftLeg").transform;
            _leftLeg.SetParent(_pelvis, false);
            _leftLeg.localPosition = new Vector3(-0.125f, -0.01f, 0f);
            AttachModelPart(_leftLeg, "Character/Sniper_Thigh", new Vector3(0f, -0.17f, 0.01f), Quaternion.Euler(4f, 0f, 0f), Vector3.one, "limb", onHit, new Vector3(0.22f, 0.42f, 0.22f));
            AttachModelPart(_leftLeg, "Character/Sniper_Shin", new Vector3(0f, -0.56f, -0.02f), Quaternion.Euler(-4f, 0f, 0f), Vector3.one, "limb", onHit, new Vector3(0.18f, 0.40f, 0.18f));
            AddGhillieFoliageCluster(_leftLeg, "legs", 12, new Vector3(0.13f, 0.34f, 0.13f), new Vector3(0f, -0.34f, -0.02f), 0.125f, 107);

            _rightLeg = new GameObject("RightLeg").transform;
            _rightLeg.SetParent(_pelvis, false);
            _rightLeg.localPosition = new Vector3(0.125f, -0.01f, 0f);
            AttachModelPart(_rightLeg, "Character/Sniper_Thigh", new Vector3(0f, -0.17f, 0.01f), Quaternion.Euler(4f, 0f, 0f), Vector3.one, "limb", onHit, new Vector3(0.22f, 0.42f, 0.22f));
            AttachModelPart(_rightLeg, "Character/Sniper_Shin", new Vector3(0f, -0.56f, -0.02f), Quaternion.Euler(-4f, 0f, 0f), Vector3.one, "limb", onHit, new Vector3(0.18f, 0.40f, 0.18f));
            AddGhillieFoliageCluster(_rightLeg, "legs", 12, new Vector3(0.13f, 0.34f, 0.13f), new Vector3(0f, -0.34f, -0.02f), 0.125f, 121);

            // 5. Detailed Laced Vibram-Sole Military Combat Boots
            _leftBoot = new GameObject("LeftBoot").transform;
            _leftBoot.SetParent(_leftLeg, false);
            _leftBoot.localPosition = new Vector3(0f, -0.82f, 0.02f);
            AttachModelPart(_leftBoot, "Character/Sniper_CombatBoot", Vector3.zero, Quaternion.identity, Vector3.one, "limb", onHit, new Vector3(0.14f, 0.16f, 0.28f));
            AddGhillieFoliageCluster(_leftBoot, "feet", 3, new Vector3(0.06f, 0.04f, 0.08f), new Vector3(0f, 0.06f, -0.02f), 0.08f, 139);

            _rightBoot = new GameObject("RightBoot").transform;
            _rightBoot.SetParent(_rightLeg, false);
            _rightBoot.localPosition = new Vector3(0f, -0.82f, 0.02f);
            AttachModelPart(_rightBoot, "Character/Sniper_CombatBoot", Vector3.zero, Quaternion.identity, Vector3.one, "limb", onHit, new Vector3(0.14f, 0.16f, 0.28f));
            AddGhillieFoliageCluster(_rightBoot, "feet", 3, new Vector3(0.06f, 0.04f, 0.08f), new Vector3(0f, 0.06f, -0.02f), 0.08f, 151);

            // Rifle Mount
            RifleMount = new GameObject("RifleMount").transform;
            RifleMount.SetParent(TorsoPivot, false);
            RifleMount.localPosition = new Vector3(0.16f, 0.34f, 0.34f);

            var rifleGo = new GameObject("SniperRifleRig");
            rifleGo.transform.SetParent(RifleMount, false);
            Rifle = rifleGo.AddComponent<SniperRifleRig>();
            var slot = weaponSlot ?? GameConfig.ActiveLoadout;
            Rifle.BuildRifle(slot.rifleId, slot.finishId, slot.foliageWrap, slot.suppressor, slot.bipod, Loadout.body, isLocal);

            ApplyCamo(Loadout, 0f);
        }

        private void AttachModelPart(Transform parent, string modelPath, Vector3 pos, Quaternion rot, Vector3 scale, string part, System.Action<string, string, float, Vector3> onHit, Vector3 hitboxSize)
        {
            var pf = GameConfig.LoadModelPrefab(modelPath);
            GameObject go;
            if (pf != null)
            {
                go = Instantiate(pf, parent);
                go.transform.localPosition = pos;
                go.transform.localRotation = rot;
                go.transform.localScale = scale;
                foreach (var mr in go.GetComponentsInChildren<MeshRenderer>(true))
                    _characterRenderers.Add(mr);
            }
            else
            {
                // Procedural fallback only if Blender FBX missing
                go = new GameObject(modelPath);
                go.transform.SetParent(parent, false);
                go.transform.localPosition = pos;
                go.transform.localRotation = rot;
                go.AddComponent<MeshFilter>().sharedMesh = WeaponMeshFactory.BuildSculptedBodySegment(modelPath, 0.4f, 0.12f, 0.14f, 0.12f);
                _characterRenderers.Add(go.AddComponent<MeshRenderer>());
            }

            if (!IsLocalPlayer && hitboxSize.sqrMagnitude > 0.0001f)
            {
                var bc = go.AddComponent<BoxCollider>();
                bc.size = hitboxSize;
                bc.center = part == "torso" ? new Vector3(0, 0.28f, 0) : (part == "head" ? new Vector3(0, 0.14f, 0) : Vector3.zero);
                var hb = go.AddComponent<SniperHitbox>();
                hb.ownerId = OwnerId;
                hb.bodyPart = part;
                hb.isPlayer = false;
                hb.OnHit = onHit;
            }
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
                // Keep front goggles, MOLLE chest rig & rifle sightline unobstructed!
                if (zone == "head" && dir.z > 0.15f) dir.z = -Mathf.Abs(dir.z) * 0.6f;
                if (zone == "body" && dir.z > 0.25f) dir.z = -Mathf.Abs(dir.z) * 0.5f;
                card.transform.localPosition = center + Vector3.Scale(dir, spread);
                card.transform.localRotation = Quaternion.FromToRotation(Vector3.up, dir + Vector3.down * 0.35f) * Quaternion.Euler(0, (float)(rng.NextDouble() * 360f), 0);
                float sc = 0.68f + (float)rng.NextDouble() * 0.60f;
                card.transform.localScale = Vector3.one * sc;

                card.AddComponent<MeshFilter>().sharedMesh = mesh;
                var mr = card.AddComponent<MeshRenderer>();
                _zoneTuftRenderers[zone].Add(mr);
                if (i % 3 == 0) _windTuftNodes.Add(card.transform);
            }
        }

        public void ApplyCamo(CamoLoadout camo, float wetness = 0f)
        {
            if (camo == null) return;
            Loadout = camo.Clone();
            _wetnessApplied = wetness;

            foreach (var m in _ownedMats) if (m != null) Destroy(m);
            _ownedMats.Clear();

            float wetDark = Mathf.Lerp(1.0f, 0.74f, wetness);
            float wetSmooth = Mathf.Lerp(0.14f, 0.56f, wetness);

            // Build per-zone PBR material table from CC0 Poly Haven ripstop cloth, real hessian burlap, leather, bark & steel!
            var matMap = new Dictionary<string, Material>();
            Material Track(Material m) { if (m != null) _ownedMats.Add(m); return m; }

            var bodyPreset = GameConfig.GetCamo(Loadout.body);
            Color bodyPri = GameConfig.ParseHex(bodyPreset.primaryColor, new Color(0.30f, 0.36f, 0.22f));
            Color bodySec = GameConfig.ParseHex(bodyPreset.secondaryColor, new Color(0.22f, 0.26f, 0.18f));

            matMap["Mat_Balaclava"] = Track(GameConfig.CreatePBRMaterial("cloth_bdu", new Color(0.15f, 0.16f, 0.14f) * wetDark, 1.15f, 4.0f, wetSmooth));
            matMap["Mat_GogglesFrame"] = Track(GameConfig.CreatePBRMaterial("weapon_polymer", new Color(0.16f, 0.17f, 0.15f), 1.0f, 2.5f, 0.35f));
            matMap["Mat_GogglesLens"] = Track(GameConfig.CreateSolidColorMaterial(new Color(0.14f, 0.24f, 0.28f), 0.98f, 0.58f));
            matMap["Mat_PlateCarrier"] = Track(GameConfig.CreatePBRMaterial("cloth_bdu", Color.Lerp(new Color(0.26f, 0.28f, 0.22f), bodySec, 0.45f) * wetDark, 1.25f, 3.2f, wetSmooth + 0.08f));
            matMap["Mat_GearLeather"] = Track(GameConfig.CreatePBRMaterial("gear_leather", new Color(0.46f, 0.38f, 0.30f) * wetDark, 1.2f, 2.6f, wetSmooth + 0.18f));
            matMap["Mat_Rubber"] = Track(GameConfig.CreateSolidColorMaterial(new Color(0.09f, 0.095f, 0.09f), 0.24f, 0.04f));
            matMap["Mat_MetalBuckles"] = Track(GameConfig.CreatePBRMaterial("weapon_steel_ph", new Color(0.28f, 0.29f, 0.31f), 1.0f, 2.0f, 0.65f));
            matMap["Mat_MetalBuckles"].SetFloat("_Metallic", 0.85f);
            matMap["Mat_Twig"] = Track(GameConfig.CreatePBRMaterial("pine_bark_real", new Color(0.76f, 0.70f, 0.62f) * wetDark, 1.35f, 2.2f, 0.18f));
            matMap["Mat_GhillieNet"] = Track(GameConfig.CreatePBRMaterial("ghillie_burlap", Color.Lerp(Color.white, bodySec * 1.15f, 0.62f) * wetDark, 1.4f, 4.0f, wetSmooth));

            string[] zones = { "head", "body", "hands", "legs", "feet" };
            string[] caps = { "Head", "Body", "Hands", "Legs", "Feet" };
            for (int zi = 0; zi < zones.Length; zi++)
            {
                string z = zones[zi];
                string cap = caps[zi];
                var preset = GameConfig.GetCamo(Loadout.GetZone(z));
                Color pri = GameConfig.ParseHex(preset.primaryColor, new Color(0.32f, 0.38f, 0.24f));
                Color acc = GameConfig.ParseHex(preset.accentColor, new Color(0.48f, 0.54f, 0.34f));

                // Field mud/wear darkening near knees & combat boots!
                float mudWear = z == "feet" ? 0.78f : (z == "legs" ? 0.90f : 1.0f);

                // Layer 1: Base Ripstop BDU cloth or leather combat boots
                string baseTex = z == "feet" ? "gear_leather" : "cloth_bdu";
                Color clothTint = z == "feet"
                    ? Color.Lerp(new Color(0.34f, 0.27f, 0.20f), pri, 0.42f) * wetDark * mudWear
                    : Color.Lerp(Color.white, pri * 1.12f, 0.76f) * wetDark * mudWear;
                matMap[$"Mat_BDU_{cap}"] = Track(GameConfig.CreatePBRMaterial(baseTex, clothTint, 1.3f, 3.4f, wetSmooth + 0.08f));

                // Layer 3: Real CC0 Poly Haven Woven Hessian Burlap 3D Jute Strands (double-sided!)
                Color burlapTint = Color.Lerp(Color.white, Color.Lerp(pri, acc, 0.45f) * 1.25f, 0.68f) * wetDark * mudWear;
                var burlMat = Track(GameConfig.CreatePBRMaterial("ghillie_hessian", burlapTint, 1.45f, 3.8f, wetSmooth));
                burlMat.SetFloat("_DoubleSidedEnable", 1f);
                burlMat.SetFloat("_DoubleSidedNormalMode", 0f);
                burlMat.EnableKeyword("_DOUBLESIDED_ON");
                matMap[$"Mat_Burlap_{cap}"] = burlMat;

                // Layer 4: Natural Botanical Foliage Clusters tied into the rope netting!
                string tuftBase = preset.tuftTexture.Replace(".png", "");
                Color tuftTint = Color.Lerp(Color.white, Color.Lerp(pri, acc, 0.55f) * 1.32f, 0.58f) * wetDark * mudWear;
                var tuftMat = Track(GameConfig.CreateFoliageMaterial(tuftBase, tuftTint, 0.30f, Mathf.Min(0.18f, wetSmooth)));
                tuftMat.SetFloat("_DoubleSidedNormalMode", 0f);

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

            // Assign exact mapped HDRP PBR material to every submesh slot across all Blender FBX body parts!
            foreach (var mr in _characterRenderers)
            {
                if (mr == null) continue;
                var orig = mr.sharedMaterials;
                var mapped = new Material[orig.Length];
                for (int i = 0; i < orig.Length; i++)
                {
                    string mName = orig[i] != null ? orig[i].name : "";
                    // Unity appends " (Instance)" if cloned — strip cleanly
                    int sp = mName.IndexOf(' ');
                    if (sp > 0) mName = mName.Substring(0, sp);
                    if (matMap.TryGetValue(mName, out Material found)) mapped[i] = found;
                    else mapped[i] = matMap["Mat_BDU_Body"];
                }
                mr.sharedMaterials = mapped;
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

            // Subtle natural wind & stride flutter on Layer-4 foliage cards!
            float windSpd = HDRPWeatherController.Instance != null ? HDRPWeatherController.Instance.WindSpeed : 2f;
            float flutter = (windSpd * 0.45f + moveSpeed * 0.9f);
            if (flutter > 0.3f)
            {
                float tNow = Time.time * (2.6f + windSpd * 0.4f);
                for (int i = 0; i < _windTuftNodes.Count; i++)
                {
                    var n = _windTuftNodes[i];
                    if (n == null) continue;
                    n.localScale = Vector3.one * (0.96f + Mathf.Sin(tNow + i * 1.3f) * Mathf.Min(0.08f, flutter * 0.014f));
                }
            }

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
