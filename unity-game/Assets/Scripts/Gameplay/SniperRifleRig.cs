using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.HighDefinition;

namespace GhillieWars
{
    // Realistic military sniper rifle assembly: sculpted contoured stock/chassis, fluted barrel,
    // MIL-STD-1913 Picatinny rail, dual-ring variable scope with elevation/windage/parallax turrets,
    // Harris-style notched bipod, 1P gloved sniper hands, animated bolt/mag reload & ejecting brass!
    public class SniperRifleRig : MonoBehaviour
    {
        public RifleDef Def { get; private set; }
        public bool HasSuppressor { get; private set; }
        public bool HasBipod { get; private set; }
        public bool HasWrap { get; private set; }
        public Transform MuzzlePoint { get; private set; }
        public Transform ScopeLensPoint { get; private set; }
        public Transform EjectionPort { get; private set; }

        private Transform _boltHandle;
        private Transform _magazine;
        private Transform _firstPersonHandsRoot;
        private Transform _leftHand;
        private Transform _rightHand;
        private Light _muzzleLight;
        private GameObject _glintQuad;
        private readonly List<Renderer> _wrapRenderers = new List<Renderer>();
        private readonly List<Renderer> _handRenderers = new List<Renderer>();
        private readonly List<Material> _ownedMats = new List<Material>();
        private Material _brassMat;

        private float _muzzleFlashTimer;
        private float _boltAnim;
        private float _reloadAnim;
        private float _reloadDuration = 2.4f;
        private bool _shellEjectedThisCycle;
        private bool _boltOpenPlayed;
        private bool _boltClosePlayed;
        private bool _magOutPlayed;
        private bool _magInPlayed;
        private Vector3 _baseLocalPos;
        private Vector3 _magBaseLocalPos;
        private Vector3 _rightHandBasePos;
        private Quaternion _rightHandBaseRot;
        private float _recoilKick;
        private bool _isLocal1P;

        private void OnDestroy()
        {
            foreach (var m in _ownedMats) if (m != null) Destroy(m);
            _ownedMats.Clear();
        }

        public void BuildRifle(string rifleId, string finishId, bool foliageWrap, bool suppressor, bool bipod, string wrapCamoId, bool isLocalFirstPerson = false)
        {
            foreach (Transform ch in transform) Destroy(ch.gameObject);
            _wrapRenderers.Clear();
            _handRenderers.Clear();
            foreach (var m in _ownedMats) if (m != null) Destroy(m);
            _ownedMats.Clear();

            _isLocal1P = isLocalFirstPerson;
            Def = GameConfig.GetRifle(rifleId);
            HasSuppressor = suppressor || Def.integratedSuppressor;
            HasBipod = bipod;
            HasWrap = foliageWrap;

            bool isVss = Def.id == "vss";
            bool isWood = Def.id == "vz54" || isVss;

            var finish = GameConfig.GetFinish(finishId);
            Color stockTint = finishId == "standard"
                ? GameConfig.ParseHex(Def.stockColor, new Color(0.24f, 0.27f, 0.22f))
                : GameConfig.ParseHex(finish.color, new Color(0.25f, 0.27f, 0.24f));
            Color metalTint = GameConfig.ParseHex(Def.metalColor, new Color(0.18f, 0.19f, 0.21f));

            // Authentic worn PBR weapon materials (rich hand-oiled Poly Haven walnut / steel / leather + parkerized gunmetal & stippled polymer!)
            Material stockMat = isWood
                ? TrackMat(GameConfig.CreatePBRMaterial("weapon_walnut", new Color(0.36f, 0.20f, 0.10f), 1.35f, 2.6f, 0.36f))
                : TrackMat(GameConfig.CreatePBRMaterial("weapon_polymer", Color.Lerp(Color.white, stockTint * 1.45f, 0.65f), 1.25f, 3.0f, 0.28f));

            Material gunmetalMat = TrackMat(GameConfig.CreatePBRMaterial("weapon_gunmetal", Color.Lerp(Color.white, metalTint * 2.1f, 0.48f), 1.1f, 2.4f, 0.68f));
            gunmetalMat.SetFloat("_Metallic", 0.78f);

            Material darkSteelMat = TrackMat(GameConfig.CreatePBRMaterial("weapon_steel_ph", new Color(0.24f, 0.25f, 0.27f), 1.0f, 2.0f, 0.62f));
            darkSteelMat.SetFloat("_Metallic", 0.85f);

            Material cheekPadMat = TrackMat(GameConfig.CreatePBRMaterial("weapon_leather", new Color(0.42f, 0.36f, 0.30f), 1.1f, 2.5f, 0.34f));
            Material rubberMat = TrackMat(GameConfig.CreateSolidColorMaterial(new Color(0.08f, 0.085f, 0.09f), 0.22f, 0.04f));
            Material boltSteelMat = TrackMat(GameConfig.CreateSolidColorMaterial(new Color(0.56f, 0.58f, 0.60f), 0.84f, 0.94f));
            Material opticGlassMat = TrackMat(GameConfig.CreateSolidColorMaterial(new Color(0.06f, 0.22f, 0.24f), 0.98f, 0.35f));
            _brassMat = TrackMat(GameConfig.CreateSolidColorMaterial(new Color(0.84f, 0.68f, 0.28f), 0.86f, 0.95f));

            // 1. Sculpted ergonomic chassis/wood stock + rubber buttpad + raised cheek rest + pistol grip
            AddMeshPart("StockChassis", WeaponMeshFactory.BuildRifleStock(isWood, isVss), Vector3.zero, Quaternion.identity, Vector3.one, stockMat);
            if (!isVss)
            {
                AddMeshPart("CheekRiser", WeaponMeshFactory.BuildCheekRiser(), Vector3.zero, Quaternion.identity, Vector3.one, isWood ? cheekPadMat : rubberMat);
                AddMeshPart("RecoilButtpad", WeaponMeshFactory.BuildTurnedZ("Buttpad", new[] { -0.452f, -0.428f }, new[] { 0.018f, 0.020f }, 12),
                    new Vector3(0f, -0.028f, 0f), Quaternion.identity, new Vector3(1f, 3.1f, 1f), rubberMat);
                AddMeshPart("PistolGrip", WeaponMeshFactory.BuildPistolGrip(), Vector3.zero, Quaternion.identity, Vector3.one, isWood ? stockMat : rubberMat);
            }

            // 2. Machined cylindrical receiver + stainless bolt body + ejection port + Picatinny 1913 rail
            AddMeshPart("Receiver", WeaponMeshFactory.BuildMachinedReceiver(), new Vector3(0f, 0.036f, 0f), Quaternion.identity, Vector3.one, gunmetalMat);
            AddMeshPart("BoltBodyExposed", WeaponMeshFactory.BuildTurnedZ("BoltCyl", new[] { -0.02f, 0.095f }, new[] { 0.010f, 0.010f }, 14),
                new Vector3(0.014f, 0.038f, 0.012f), Quaternion.identity, Vector3.one, boltSteelMat);
            AddMeshPart("PicatinnyRail", WeaponMeshFactory.BuildPicatinnyRail(0.21f, 12), new Vector3(0f, 0.056f, -0.028f), Quaternion.identity, Vector3.one, darkSteelMat);

            // Trigger guard & curved match trigger
            AddMeshPart("TriggerGuard", WeaponMeshFactory.BuildTriggerGuard(), new Vector3(0f, -0.022f, -0.014f), Quaternion.identity, Vector3.one, darkSteelMat);

            // Detachable ribbed box magazine (animated during reload!)
            var magGo = AddMeshPart("Magazine", WeaponMeshFactory.BuildMagazine(isVss), new Vector3(0f, -0.028f, 0.095f),
                Quaternion.Euler(isVss ? 14f : 4f, 0f, 0f), Vector3.one, darkSteelMat);
            _magazine = magGo.transform;
            _magBaseLocalPos = _magazine.localPosition;

            // 3. Fluted free-floating match barrel + multi-baffle muzzle brake or knurled suppressor
            float barrelStartZ = 0.185f;
            float barrelLen = isVss ? 0.18f : Mathf.Clamp(Def.length * 0.56f, 0.56f, 0.72f);
            AddMeshPart("FlutedBarrel", WeaponMeshFactory.BuildFlutedBarrel(barrelLen, !isWood),
                new Vector3(0f, 0.037f, barrelStartZ), Quaternion.identity, Vector3.one, gunmetalMat);

            float muzzleZ = barrelStartZ + barrelLen;
            if (HasSuppressor)
            {
                AddMeshPart("Suppressor", WeaponMeshFactory.BuildSuppressor(isVss),
                    new Vector3(0f, 0.037f, isVss ? 0.34f : muzzleZ - 0.015f), Quaternion.identity, Vector3.one, darkSteelMat);
                muzzleZ = isVss ? 0.77f : muzzleZ + 0.24f;
            }
            else
            {
                AddMeshPart("MuzzleBrake", WeaponMeshFactory.BuildMuzzleBrake(),
                    new Vector3(0f, 0.037f, muzzleZ - 0.004f), Quaternion.identity, Vector3.one, darkSteelMat);
                muzzleZ += 0.072f;
            }

            // 4. Precision Variable Tactical Scope + Dual Mount Rings + Elevation/Windage/Parallax Turrets + Coated Objective Lens
            Vector3 scopeOrigin = new Vector3(0f, 0.102f, 0.072f);
            AddMeshPart("ScopeTube", WeaponMeshFactory.BuildTacticalScopeTube(), scopeOrigin, Quaternion.identity, Vector3.one, darkSteelMat);
            AddMeshPart("ScopeObjectiveGlass", WeaponMeshFactory.BuildTurnedZ("ScopeGlass", new[] { 0f, 0.005f }, new[] { 0.027f, 0.027f }, 22),
                scopeOrigin + new Vector3(0f, 0f, 0.224f), Quaternion.identity, Vector3.one, opticGlassMat);
            AddMeshPart("ScopeOcularGlass", WeaponMeshFactory.BuildTurnedZ("ScopeOcular", new[] { -0.004f, 0f }, new[] { 0.019f, 0.019f }, 20),
                scopeOrigin + new Vector3(0f, 0f, -0.172f), Quaternion.identity, Vector3.one, opticGlassMat);

            // Dual 30mm tactical mount rings with rail clamp bases
            float[] ringZs = { 0.012f, 0.132f };
            foreach (float rz in ringZs)
            {
                AddMeshPart("ScopeRingCollar", WeaponMeshFactory.BuildTurnedZ("RingCollar", new[] { -0.011f, 0.011f }, new[] { 0.0225f, 0.0225f }, 18),
                    new Vector3(0f, 0.102f, rz), Quaternion.identity, Vector3.one, gunmetalMat);
                AddMeshPart("ScopeRingClamp", WeaponMeshFactory.BuildTurnedZ("RingClamp", new[] { -0.010f, 0.010f }, new[] { 0.014f, 0.014f }, 8),
                    new Vector3(0f, 0.074f, rz), Quaternion.identity, new Vector3(1.1f, 1.5f, 1f), gunmetalMat);
            }
            // Stepped knurled Elevation (top), Windage (right) & Side-Focus Parallax (left) Turrets!
            AddMeshPart("TurretElevation", WeaponMeshFactory.BuildScopeTurret(), scopeOrigin + new Vector3(0f, 0.014f, 0.004f), Quaternion.Euler(-90f, 0f, 0f), Vector3.one, gunmetalMat);
            AddMeshPart("TurretWindage", WeaponMeshFactory.BuildScopeTurret(), scopeOrigin + new Vector3(0.014f, 0f, 0.004f), Quaternion.Euler(0f, 90f, 0f), Vector3.one, gunmetalMat);
            AddMeshPart("TurretParallax", WeaponMeshFactory.BuildScopeTurret(), scopeOrigin + new Vector3(-0.014f, 0f, 0.004f), Quaternion.Euler(0f, -90f, 0f), Vector3.one * 0.88f, gunmetalMat);

            ScopeLensPoint = new GameObject("ScopeLensPoint").transform;
            ScopeLensPoint.SetParent(transform, false);
            ScopeLensPoint.localPosition = scopeOrigin + new Vector3(0f, 0f, 0.232f);

            // Subtle directional sun scope glint (enemies aiming directly at viewer)
            _glintQuad = GameObject.CreatePrimitive(PrimitiveType.Quad);
            Destroy(_glintQuad.GetComponent<Collider>());
            _glintQuad.transform.SetParent(ScopeLensPoint, false);
            _glintQuad.transform.localScale = Vector3.one * 0.24f;
            var glintMat = TrackMat(GameConfig.CloneTemplateMaterial("HDRP_Unlit_Smoke"));
            glintMat.SetTexture("_UnlitColorMap", GameConfig.LoadTexture("smoke_puff"));
            glintMat.SetColor("_UnlitColor", new Color(1.6f, 1.5f, 1.25f, 0.85f));
            _glintQuad.GetComponent<MeshRenderer>().sharedMaterial = glintMat;
            _glintQuad.SetActive(false);

            // Ejection Port anchor for spinning 7.62 brass casings!
            EjectionPort = new GameObject("EjectionPort").transform;
            EjectionPort.SetParent(transform, false);
            EjectionPort.localPosition = new Vector3(0.026f, 0.044f, 0.048f);

            // 5. Swept Tactical Bolt Handle + Knurled Teardrop Bolt Knob
            _boltHandle = new GameObject("BoltPivot").transform;
            _boltHandle.SetParent(transform, false);
            _boltHandle.localPosition = new Vector3(0.016f, 0.039f, -0.016f);
            AddMeshPart("BoltStem", WeaponMeshFactory.BuildTurnedZ("BoltStem", new[] { 0f, 0.042f }, new[] { 0.0055f, 0.0048f }, 10),
                new Vector3(0f, 0f, 0f), Quaternion.Euler(14f, 84f, 0f), Vector3.one, boltSteelMat, _boltHandle);
            AddMeshPart("BoltKnob", WeaponMeshFactory.BuildTurnedZ("BoltKnob", new[] { 0f, 0.006f, 0.018f, 0.028f }, new[] { 0.005f, 0.0105f, 0.0115f, 0.006f }, 14, 0.0008f, 10, 0.006f, 0.022f),
                new Vector3(0.040f, -0.009f, -0.004f), Quaternion.Euler(18f, 84f, 0f), Vector3.one, darkSteelMat, _boltHandle);

            // 6. Articulated Harris-style Notched Bipod with swivel mount & rubber feet
            if (HasBipod && !isVss)
            {
                AddMeshPart("BipodMount", WeaponMeshFactory.BuildTurnedZ("BipodMount", new[] { -0.022f, 0.022f }, new[] { 0.016f, 0.016f }, 10),
                    new Vector3(0f, -0.032f, 0.43f), Quaternion.identity, Vector3.one, darkSteelMat);
                var legMesh = WeaponMeshFactory.BuildTurnedZ("BipodLeg", new[] { 0f, 0.015f, 0.16f, 0.175f, 0.24f }, new[] { 0.0095f, 0.0082f, 0.0078f, 0.0065f, 0.0085f }, 12);
                AddMeshPart("BipodLegL", legMesh, new Vector3(-0.018f, -0.035f, 0.43f), Quaternion.Euler(66f, 0f, -24f), Vector3.one, darkSteelMat);
                AddMeshPart("BipodLegR", legMesh, new Vector3( 0.018f, -0.035f, 0.43f), Quaternion.Euler(66f, 0f,  24f), Vector3.one, darkSteelMat);
            }

            // 7. Camo-matched ghillie Foliage Wrap (positioned forward on barrel & top of scope — never blocking 1P bolt/receiver view!)
            if (HasWrap)
            {
                Mesh wrapMesh = ProceduralMeshFactory.BuildGrassClump(2, 0.12f, 0.13f, 0.035f);
                for (int i = 0; i < 8; i++)
                {
                    float z = Mathf.Lerp(0.18f, muzzleZ - 0.10f, i / 7f);
                    var wGo = new GameObject($"RifleWrap_{i}");
                    wGo.transform.SetParent(transform, false);
                    wGo.transform.localPosition = new Vector3((i % 2 == 0 ? 0.020f : -0.020f), 0.048f + (i < 2 ? 0.055f : 0f), z);
                    wGo.transform.localRotation = Quaternion.Euler(22f, i * 82f, (i % 2 == 0 ? 32f : -32f));
                    wGo.AddComponent<MeshFilter>().sharedMesh = wrapMesh;
                    var mr = wGo.AddComponent<MeshRenderer>();
                    _wrapRenderers.Add(mr);
                }
                UpdateFoliageWrapColor(wrapCamoId);
            }

            // 8. Sculpted 1P Gloved Sniper Hands + BDU Sleeves (support hand cradling forend + right hand on grip/bolt!)
            if (_isLocal1P)
            {
                BuildFirstPersonHands(wrapCamoId);
            }

            // 9. Muzzle point & HDRP Flash Point Light
            MuzzlePoint = new GameObject("MuzzlePoint").transform;
            MuzzlePoint.SetParent(transform, false);
            MuzzlePoint.localPosition = new Vector3(0f, 0.037f, muzzleZ + 0.025f);

            var flashGo = new GameObject("MuzzleFlashLight");
            flashGo.transform.SetParent(MuzzlePoint, false);
            _muzzleLight = flashGo.AddComponent<Light>();
            _muzzleLight.type = LightType.Point;
            _muzzleLight.color = new Color(1f, 0.72f, 0.34f);
            _muzzleLight.range = 8f;
            _muzzleLight.intensity = 0f;
            var hd = flashGo.AddComponent<HDAdditionalLightData>();
            hd.EnableShadows(false);

            _baseLocalPos = transform.localPosition;
        }

        private void BuildFirstPersonHands(string camoId)
        {
            var preset = GameConfig.GetCamo(camoId);
            Color sleeveTint = Color.Lerp(new Color(0.18f, 0.21f, 0.16f), GameConfig.ParseHex(preset.primaryColor, new Color(0.24f, 0.30f, 0.20f)) * 0.72f, 0.55f);
            Material gloveMat = TrackMat(GameConfig.CreatePBRMaterial("weapon_leather", new Color(0.22f, 0.20f, 0.18f), 1.1f, 2.8f, 0.24f));
            Material sleeveMat = TrackMat(GameConfig.CreatePBRMaterial("cloth_bdu", sleeveTint, 1.25f, 3.6f, 0.14f));

            _firstPersonHandsRoot = new GameObject("FirstPersonHands").transform;
            _firstPersonHandsRoot.SetParent(transform, false);

            // Left Support Hand cradling underside of forend + tucked BDU forearm wrist
            _leftHand = new GameObject("LeftSupportHand").transform;
            _leftHand.SetParent(_firstPersonHandsRoot, false);
            _leftHand.localPosition = new Vector3(-0.014f, -0.028f, 0.305f);
            _leftHand.localRotation = Quaternion.Euler(4f, 12f, -10f);
            AddHandPart("LeftGlove", WeaponMeshFactory.BuildGlovedHand(true), Vector3.zero, Quaternion.identity, Vector3.one, gloveMat, _leftHand);
            AddHandPart("LeftForearm", WeaponMeshFactory.BuildSculptedBodySegment("FP_ForearmL", 0.32f, 0.042f, 0.046f, 0.034f, 0.92f, 0.08f),
                new Vector3(-0.042f, -0.095f, -0.175f), Quaternion.Euler(70f, 12f, -8f), Vector3.one, sleeveMat, _leftHand);

            // Right Trigger / Bolt Hand on pistol grip (animates up to cycle bolt & swap magazine!)
            _rightHand = new GameObject("RightGripHand").transform;
            _rightHand.SetParent(_firstPersonHandsRoot, false);
            _rightHandBasePos = new Vector3(0.028f, -0.068f, -0.088f);
            _rightHandBaseRot = Quaternion.Euler(22f, -16f, 14f);
            _rightHand.localPosition = _rightHandBasePos;
            _rightHand.localRotation = _rightHandBaseRot;
            AddHandPart("RightGlove", WeaponMeshFactory.BuildGlovedHand(false), Vector3.zero, Quaternion.identity, Vector3.one, gloveMat, _rightHand);
            AddHandPart("RightForearm", WeaponMeshFactory.BuildSculptedBodySegment("FP_ForearmR", 0.32f, 0.044f, 0.052f, 0.040f, 0.92f, 0.07f),
                new Vector3(0.052f, -0.042f, -0.19f), Quaternion.Euler(80f, -14f, 10f), Vector3.one, sleeveMat, _rightHand);
        }

        private void AddHandPart(string n, Mesh mesh, Vector3 pos, Quaternion rot, Vector3 scale, Material mat, Transform parent)
        {
            var go = AddMeshPart(n, mesh, pos, rot, scale, mat, parent);
            _handRenderers.Add(go.GetComponent<MeshRenderer>());
        }

        public void SetFirstPersonHandsVisible(bool visible)
        {
            foreach (var r in _handRenderers) if (r != null) r.enabled = visible;
        }

        private Material TrackMat(Material m) { if (m != null) _ownedMats.Add(m); return m; }

        public void UpdateFoliageWrapColor(string camoId)
        {
            if (_wrapRenderers.Count == 0) return;
            var preset = GameConfig.GetCamo(camoId);
            Color pri = GameConfig.ParseHex(preset.primaryColor, new Color(0.35f, 0.42f, 0.28f));
            Color acc = GameConfig.ParseHex(preset.accentColor, new Color(0.55f, 0.62f, 0.38f));
            var mat = TrackMat(GameConfig.CreateFoliageMaterial(preset.tuftTexture.Replace(".png", ""), Color.Lerp(Color.white, Color.Lerp(pri, acc, 0.5f) * 1.2f, 0.45f), 0.30f, 0.20f));
            foreach (var r in _wrapRenderers) if (r != null) r.sharedMaterial = mat;
        }

        private GameObject AddMeshPart(string n, Mesh mesh, Vector3 pos, Quaternion rot, Vector3 scale, Material mat, Transform parent = null)
        {
            var go = new GameObject(n);
            go.transform.SetParent(parent != null ? parent : transform, false);
            go.transform.localPosition = pos;
            go.transform.localRotation = rot;
            go.transform.localScale = scale;
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            go.AddComponent<MeshRenderer>().sharedMaterial = mat;
            return go;
        }

        public void TriggerFireVisuals()
        {
            _muzzleFlashTimer = HasSuppressor ? 0.035f : 0.075f;
            _recoilKick = 1f;
            if (Def.action == "bolt")
            {
                _boltAnim = 1f;
                _shellEjectedThisCycle = false;
                _boltOpenPlayed = false;
                _boltClosePlayed = false;
            }
            else
            {
                // Semi-auto VSS ejects immediately!
                EjectBrassCasing();
            }
            if (_muzzleLight != null) _muzzleLight.intensity = HasSuppressor ? 260f : 2200f;
        }

        public void TriggerReloadAnimation(float duration)
        {
            _reloadDuration = Mathf.Max(1.2f, duration);
            _reloadAnim = 1f;
            _magOutPlayed = false;
            _magInPlayed = false;
        }

        private void EjectBrassCasing()
        {
            if (EjectionPort == null || _brassMat == null) return;
            var go = new GameObject("EjectedBrass762");
            go.transform.position = EjectionPort.position;
            go.transform.rotation = EjectionPort.rotation;
            go.AddComponent<MeshFilter>().sharedMesh = WeaponMeshFactory.BuildBrassCasing();
            go.AddComponent<MeshRenderer>().sharedMaterial = _brassMat;
            var shell = go.AddComponent<EjectedBrassShell>();
            Vector3 ejectVel = transform.right * Random.Range(1.4f, 2.2f) + transform.up * Random.Range(1.2f, 1.9f) - transform.forward * Random.Range(0.2f, 0.6f);
            shell.Launch(ejectVel, _isLocal1P);
        }

        public void SetScopeGlint(bool visible, Camera viewerCam)
        {
            if (_glintQuad == null) return;
            if (!visible || viewerCam == null) { _glintQuad.SetActive(false); return; }
            Vector3 toViewer = (viewerCam.transform.position - ScopeLensPoint.position).normalized;
            float align = Vector3.Dot(transform.forward, toViewer);
            bool show = align > 0.88f;
            _glintQuad.SetActive(show);
            if (show) _glintQuad.transform.LookAt(viewerCam.transform.position);
        }

        private void Update()
        {
            float dt = Time.deltaTime;
            if (_muzzleFlashTimer > 0f)
            {
                _muzzleFlashTimer -= dt;
                if (_muzzleFlashTimer <= 0f && _muzzleLight != null) _muzzleLight.intensity = 0f;
            }
            if (_recoilKick > 0f)
            {
                _recoilKick = Mathf.Max(0f, _recoilKick - dt * 5.2f);
                if (!_isLocal1P)
                    transform.localPosition = _baseLocalPos + new Vector3(0f, 0.01f * _recoilKick, -0.065f * _recoilKick);
            }

            // Realistic 4-stage Bolt-Action Cycling (lift -> pull back + eject spinning brass -> push forward -> lock down!)
            if (_boltAnim > 0f && _boltHandle != null)
            {
                float prev = _boltAnim;
                _boltAnim = Mathf.Max(0f, _boltAnim - dt / Mathf.Max(0.55f, Def.boltTime));
                float u = 1f - _boltAnim; // 0 -> 1 across bolt cycle

                float lift = 0f;
                float pull = 0f;
                if (u < 0.22f)
                {
                    lift = Mathf.SmoothStep(0f, 68f, u / 0.22f);
                }
                else if (u < 0.52f)
                {
                    lift = 68f;
                    pull = Mathf.SmoothStep(0f, -0.072f, (u - 0.22f) / 0.30f);
                    if (!_boltOpenPlayed && _isLocal1P) { _boltOpenPlayed = true; SpatialAudioManager.Instance?.Play2D("bolt_open", 0.62f, 0.03f); }
                    if (!_shellEjectedThisCycle && u >= 0.42f) { _shellEjectedThisCycle = true; EjectBrassCasing(); }
                }
                else if (u < 0.80f)
                {
                    lift = 68f;
                    pull = Mathf.SmoothStep(-0.072f, 0f, (u - 0.52f) / 0.28f);
                    if (!_boltClosePlayed && _isLocal1P && u >= 0.72f) { _boltClosePlayed = true; SpatialAudioManager.Instance?.Play2D("bolt_close", 0.65f, 0.03f); }
                }
                else
                {
                    lift = Mathf.SmoothStep(68f, 0f, (u - 0.80f) / 0.20f);
                }

                _boltHandle.localRotation = Quaternion.Euler(0f, 0f, lift);
                _boltHandle.localPosition = new Vector3(0.016f, 0.039f, -0.016f + pull);

                // Right hand physically reaches up & grips bolt knob through the cycle!
                if (_rightHand != null && _reloadAnim <= 0f)
                {
                    float gripBlend = Mathf.Sin(u * Mathf.PI);
                    Vector3 boltHandPos = new Vector3(0.056f, 0.036f + (lift / 68f) * 0.025f, -0.035f + pull);
                    _rightHand.localPosition = Vector3.Lerp(_rightHandBasePos, boltHandPos, Mathf.Clamp01(gripBlend * 1.4f));
                    _rightHand.localRotation = Quaternion.Slerp(_rightHandBaseRot, Quaternion.Euler(6f, -24f, 38f), Mathf.Clamp01(gripBlend * 1.4f));
                }
            }
            else if (_reloadAnim > 0f && _magazine != null)
            {
                // Realistic Magazine Swap Animation (unlock & pull mag down -> seat fresh mag -> cycle bolt!)
                _reloadAnim = Mathf.Max(0f, _reloadAnim - dt / _reloadDuration);
                float u = 1f - _reloadAnim; // 0 -> 1

                float dropY = 0f;
                if (u < 0.35f)
                {
                    if (!_magOutPlayed && _isLocal1P && u > 0.12f) { _magOutPlayed = true; SpatialAudioManager.Instance?.Play2D("mag_out", 0.68f, 0.02f); }
                    dropY = Mathf.SmoothStep(0f, -0.22f, u / 0.35f);
                }
                else if (u < 0.58f)
                {
                    dropY = -0.22f;
                }
                else if (u < 0.85f)
                {
                    dropY = Mathf.SmoothStep(-0.22f, 0f, (u - 0.58f) / 0.27f);
                    if (!_magInPlayed && _isLocal1P && u > 0.78f) { _magInPlayed = true; SpatialAudioManager.Instance?.Play2D("mag_in", 0.72f, 0.02f); }
                }
                else
                {
                    dropY = 0f;
                    if (u > 0.88f && _boltAnim <= 0f && Def.action == "bolt")
                        SpatialAudioManager.Instance?.Play2D("bolt_close", 0.58f, 0.02f);
                }
                _magazine.localPosition = _magBaseLocalPos + new Vector3(0f, dropY, 0f);
                if (_rightHand != null)
                {
                    float magBlend = Mathf.Sin(Mathf.Clamp01(u / 0.85f) * Mathf.PI);
                    _rightHand.localPosition = Vector3.Lerp(_rightHandBasePos, _magazine.localPosition + new Vector3(0.03f, -0.02f, -0.03f), magBlend);
                }
            }
            else if (_rightHand != null)
            {
                _rightHand.localPosition = Vector3.Lerp(_rightHand.localPosition, _rightHandBasePos, Mathf.Min(1f, dt * 12f));
                _rightHand.localRotation = Quaternion.Slerp(_rightHand.localRotation, _rightHandBaseRot, Mathf.Min(1f, dt * 12f));
                if (_magazine != null) _magazine.localPosition = _magBaseLocalPos;
            }
        }
    }

    // Tiny physics-driven ejected brass shell casing with metallic ground clink!
    public class EjectedBrassShell : MonoBehaviour
    {
        private Vector3 _vel;
        private Vector3 _angVel;
        private bool _clinked;
        private bool _playAudio;
        private float _age;

        public void Launch(Vector3 vel, bool playAudio)
        {
            _vel = vel;
            _playAudio = playAudio;
            _angVel = new Vector3(Random.Range(420f, 820f), Random.Range(-360f, 360f), Random.Range(320f, 640f));
        }

        private void Update()
        {
            float dt = Time.deltaTime;
            _age += dt;
            if (_age > 3.5f) { Destroy(gameObject); return; }

            _vel += Vector3.down * (9.81f * dt);
            transform.position += _vel * dt;
            transform.Rotate(_angVel * dt, Space.Self);

            float groundY = TerrainWorldBuilder.Instance != null ? TerrainWorldBuilder.Instance.SampleHeight(transform.position.x, transform.position.z) + 0.015f : 0f;
            if (transform.position.y <= groundY)
            {
                Vector3 p = transform.position; p.y = groundY; transform.position = p;
                if (!_clinked)
                {
                    _clinked = true;
                    if (_playAudio) SpatialAudioManager.Instance?.Play3D("brass_clink", p, 0.34f, 14f, 0.14f);
                }
                _vel.y = -_vel.y * 0.28f;
                _vel.x *= 0.55f;
                _vel.z *= 0.55f;
                _angVel *= 0.45f;
            }
        }
    }
}
