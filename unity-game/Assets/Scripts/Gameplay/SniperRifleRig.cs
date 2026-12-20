using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.HighDefinition;

namespace GhillieWars
{
    public class SniperRifleRig : MonoBehaviour
    {
        public RifleDef Def { get; private set; }
        public bool HasSuppressor { get; private set; }
        public bool HasBipod { get; private set; }
        public bool HasWrap { get; private set; }
        public Transform MuzzlePoint { get; private set; }
        public Transform ScopeLensPoint { get; private set; }

        private Transform _boltHandle;
        private Light _muzzleLight;
        private GameObject _glintQuad;
        private readonly List<Renderer> _wrapRenderers = new List<Renderer>();
        private float _muzzleFlashTimer;
        private float _boltAnim;
        private Vector3 _baseLocalPos;
        private float _recoilKick;

        public void BuildRifle(string rifleId, string finishId, bool foliageWrap, bool suppressor, bool bipod, string wrapCamoId)
        {
            foreach (Transform ch in transform) Destroy(ch.gameObject);
            _wrapRenderers.Clear();

            Def = GameConfig.GetRifle(rifleId);
            HasSuppressor = suppressor || Def.integratedSuppressor;
            HasBipod = bipod;
            HasWrap = foliageWrap;

            var finish = GameConfig.GetFinish(finishId);
            Color stockCol = finishId == "standard"
                ? GameConfig.ParseHex(Def.stockColor, new Color(0.24f, 0.26f, 0.22f))
                : GameConfig.ParseHex(finish.color, new Color(0.25f, 0.27f, 0.24f));
            Color metalCol = GameConfig.ParseHex(Def.metalColor, new Color(0.14f, 0.15f, 0.16f));

            var stockMat = GameConfig.CreateSolidColorMaterial(stockCol, 0.28f, 0.05f);
            var metalMat = GameConfig.CreateSolidColorMaterial(metalCol, 0.58f, 0.82f);
            var glassMat = GameConfig.CreateSolidColorMaterial(new Color(0.08f, 0.14f, 0.18f), 0.96f, 0.25f);

            float len = Def.length;

            // Ergonomic sculpted chassis / buttstock / forend / cheek riser
            AddPart("Buttstock", PrimitiveType.Cube, new Vector3(0f, -0.02f, -0.26f), new Vector3(0.052f, 0.115f, 0.34f), stockMat);
            AddPart("CheekRiser", PrimitiveType.Cube, new Vector3(0f, 0.045f, -0.24f), new Vector3(0.048f, 0.032f, 0.14f), stockMat);
            AddPart("Grip", PrimitiveType.Cube, new Vector3(0f, -0.075f, -0.06f), new Vector3(0.042f, 0.11f, 0.055f), stockMat, Quaternion.Euler(22f, 0, 0));
            AddPart("Forend", PrimitiveType.Cube, new Vector3(0f, -0.005f, 0.22f), new Vector3(0.055f, 0.062f, 0.44f), stockMat);
            AddPart("Receiver", PrimitiveType.Cube, new Vector3(0f, 0.032f, 0.06f), new Vector3(0.048f, 0.056f, 0.24f), metalMat);
            AddPart("Magazine", PrimitiveType.Cube, new Vector3(0f, -0.065f, 0.10f), new Vector3(0.038f, 0.11f, 0.09f), metalMat);

            // Free-floating barrel
            float barrelLen = len * 0.58f;
            AddPart("Barrel", PrimitiveType.Cylinder, new Vector3(0f, 0.044f, 0.18f + barrelLen * 0.5f), new Vector3(0.028f, barrelLen * 0.5f, 0.028f), metalMat, Quaternion.Euler(90f, 0, 0));

            // Suppressor or tactical muzzle brake
            float muzzleZ = 0.18f + barrelLen;
            if (HasSuppressor)
            {
                AddPart("Suppressor", PrimitiveType.Cylinder, new Vector3(0f, 0.044f, muzzleZ + 0.12f), new Vector3(0.048f, 0.14f, 0.048f), metalMat, Quaternion.Euler(90f, 0, 0));
                muzzleZ += 0.26f;
            }
            else
            {
                AddPart("MuzzleBrake", PrimitiveType.Cube, new Vector3(0f, 0.044f, muzzleZ + 0.035f), new Vector3(0.038f, 0.036f, 0.07f), metalMat);
                muzzleZ += 0.07f;
            }

            // Precision Variable Optic Scope + Objective Bell + Lens
            AddPart("ScopeRing1", PrimitiveType.Cube, new Vector3(0f, 0.072f, 0.01f), new Vector3(0.042f, 0.045f, 0.025f), metalMat);
            AddPart("ScopeRing2", PrimitiveType.Cube, new Vector3(0f, 0.072f, 0.15f), new Vector3(0.042f, 0.045f, 0.025f), metalMat);
            AddPart("ScopeTube", PrimitiveType.Cylinder, new Vector3(0f, 0.098f, 0.08f), new Vector3(0.038f, 0.16f, 0.038f), metalMat, Quaternion.Euler(90f, 0, 0));
            AddPart("ScopeBell", PrimitiveType.Cylinder, new Vector3(0f, 0.098f, 0.25f), new Vector3(0.056f, 0.052f, 0.056f), metalMat, Quaternion.Euler(90f, 0, 0));
            AddPart("ScopeLens", PrimitiveType.Cylinder, new Vector3(0f, 0.098f, 0.302f), new Vector3(0.050f, 0.004f, 0.050f), glassMat, Quaternion.Euler(90f, 0, 0));

            ScopeLensPoint = new GameObject("ScopeLensPoint").transform;
            ScopeLensPoint.SetParent(transform, false);
            ScopeLensPoint.localPosition = new Vector3(0f, 0.098f, 0.31f);

            // Scope glint sprite (subtle tactical sun flash when enemy scopes directly toward viewer)
            _glintQuad = GameObject.CreatePrimitive(PrimitiveType.Quad);
            Destroy(_glintQuad.GetComponent<Collider>());
            _glintQuad.transform.SetParent(ScopeLensPoint, false);
            _glintQuad.transform.localScale = Vector3.one * 0.24f;
            var glintMat = GameConfig.CloneTemplateMaterial("HDRP_Unlit_Smoke");
            glintMat.SetTexture("_UnlitColorMap", GameConfig.LoadTexture("smoke_puff"));
            glintMat.SetColor("_UnlitColor", new Color(1.6f, 1.5f, 1.25f, 0.85f));
            _glintQuad.GetComponent<MeshRenderer>().sharedMaterial = glintMat;
            _glintQuad.SetActive(false);

            // Animated Bolt Handle
            _boltHandle = new GameObject("BoltPivot").transform;
            _boltHandle.SetParent(transform, false);
            _boltHandle.localPosition = new Vector3(0.026f, 0.042f, 0.01f);
            AddPart("BoltStem", PrimitiveType.Cylinder, new Vector3(0.024f, 0f, 0f), new Vector3(0.012f, 0.025f, 0.012f), metalMat, Quaternion.Euler(0, 0, 90f), _boltHandle);
            AddPart("BoltKnob", PrimitiveType.Sphere, new Vector3(0.052f, 0f, 0f), new Vector3(0.024f, 0.024f, 0.024f), metalMat, Quaternion.identity, _boltHandle);

            // Folded / deployed Field Bipod legs
            if (HasBipod)
            {
                AddPart("BipodLeft", PrimitiveType.Cylinder, new Vector3(-0.075f, -0.10f, 0.42f), new Vector3(0.014f, 0.13f, 0.014f), metalMat, Quaternion.Euler(14f, 0, -24f));
                AddPart("BipodRight", PrimitiveType.Cylinder, new Vector3(0.075f, -0.10f, 0.42f), new Vector3(0.014f, 0.13f, 0.014f), metalMat, Quaternion.Euler(14f, 0, 24f));
            }

            // Camo-matched ghillie Foliage Wrap around barrel & scope!
            if (HasWrap)
            {
                Mesh wrapMesh = ProceduralMeshFactory.BuildGrassClump(2, 0.16f, 0.18f, 0.04f);
                for (int i = 0; i < 10; i++)
                {
                    float z = Mathf.Lerp(0.06f, muzzleZ - 0.12f, i / 9f);
                    var wGo = new GameObject($"RifleWrap_{i}");
                    wGo.transform.SetParent(transform, false);
                    wGo.transform.localPosition = new Vector3((i % 2 == 0 ? 0.02f : -0.02f), 0.055f + (i < 4 ? 0.05f : 0f), z);
                    wGo.transform.localRotation = Quaternion.Euler(25f, i * 74f, (i % 2 == 0 ? 35f : -35f));
                    wGo.AddComponent<MeshFilter>().sharedMesh = wrapMesh;
                    var mr = wGo.AddComponent<MeshRenderer>();
                    _wrapRenderers.Add(mr);
                }
                UpdateFoliageWrapColor(wrapCamoId);
            }

            // Muzzle point & HDRP Flash Point Light
            MuzzlePoint = new GameObject("MuzzlePoint").transform;
            MuzzlePoint.SetParent(transform, false);
            MuzzlePoint.localPosition = new Vector3(0f, 0.044f, muzzleZ + 0.03f);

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

        public void UpdateFoliageWrapColor(string camoId)
        {
            if (_wrapRenderers.Count == 0) return;
            var preset = GameConfig.GetCamo(camoId);
            Color pri = GameConfig.ParseHex(preset.primaryColor, new Color(0.35f, 0.42f, 0.28f));
            Color acc = GameConfig.ParseHex(preset.accentColor, new Color(0.55f, 0.62f, 0.38f));
            var mat = GameConfig.CreateFoliageMaterial(preset.tuftTexture.Replace(".png", ""), Color.Lerp(Color.white, Color.Lerp(pri, acc, 0.5f) * 1.2f, 0.45f), 0.30f, 0.20f);
            foreach (var r in _wrapRenderers) if (r != null) r.sharedMaterial = mat;
        }

        private GameObject AddPart(string n, PrimitiveType pt, Vector3 pos, Vector3 scale, Material mat, Quaternion? rot = null, Transform parent = null)
        {
            var go = GameObject.CreatePrimitive(pt);
            go.name = n;
            Destroy(go.GetComponent<Collider>());
            go.transform.SetParent(parent != null ? parent : transform, false);
            go.transform.localPosition = pos;
            go.transform.localRotation = rot ?? Quaternion.identity;
            go.transform.localScale = scale;
            go.GetComponent<MeshRenderer>().sharedMaterial = mat;
            return go;
        }

        public void TriggerFireVisuals()
        {
            _muzzleFlashTimer = HasSuppressor ? 0.035f : 0.075f;
            _recoilKick = 1f;
            _boltAnim = Def.action == "bolt" ? 1f : 0f;
            if (_muzzleLight != null) _muzzleLight.intensity = HasSuppressor ? 260f : 2200f;
        }

        public void SetScopeGlint(bool visible, Camera viewerCam)
        {
            if (_glintQuad == null) return;
            if (!visible || viewerCam == null) { _glintQuad.SetActive(false); return; }
            Vector3 toViewer = (viewerCam.transform.position - ScopeLensPoint.position).normalized;
            float align = Vector3.Dot(transform.forward, toViewer);
            bool show = align > 0.88f; // narrow realistic optical sun reflection cone!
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
                transform.localPosition = _baseLocalPos + new Vector3(0f, 0.01f * _recoilKick, -0.065f * _recoilKick);
            }
            if (_boltAnim > 0f && _boltHandle != null)
            {
                _boltAnim = Mathf.Max(0f, _boltAnim - dt / Mathf.Max(0.4f, Def.boltTime));
                float lift = Mathf.Sin(_boltAnim * Mathf.PI) * 58f;
                float pull = Mathf.Sin(_boltAnim * Mathf.PI) * -0.06f;
                _boltHandle.localRotation = Quaternion.Euler(0f, 0f, lift);
                _boltHandle.localPosition = new Vector3(0.026f, 0.042f, 0.01f + pull);
            }
        }
    }
}
