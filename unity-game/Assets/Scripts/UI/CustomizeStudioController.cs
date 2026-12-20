using UnityEngine;
using UnityEngine.Rendering.HighDefinition;

namespace GhillieWars
{
    public class CustomizeStudioController : MonoBehaviour
    {
        public bool IsActive { get; private set; }
        public GhillieCharacterRig PreviewRig { get; private set; }
        public float OrbitYaw { get; set; } = 24f;

        private GameObject _studioRoot;
        private Camera _cam;
        private Vector3 _studioOrigin;

        public void EnterStudio(Camera cam, LoadoutSlot slot)
        {
            _cam = cam;
            IsActive = true;
            // Place studio on a scenic sunlit forest ridge overlooking the valley (perfect HDRP daylight!)
            float sx = 28f, sz = -28f;
            float sy = TerrainWorldBuilder.Instance != null ? TerrainWorldBuilder.Instance.SampleHeight(sx, sz) : 2f;
            _studioOrigin = new Vector3(sx, sy + 0.12f, sz);
            HDRPWeatherController.Instance?.SetStudioExposure(true);
            BuildStudio(slot);
        }

        public void ExitStudio()
        {
            IsActive = false;
            HDRPWeatherController.Instance?.SetStudioExposure(false);
            if (_studioRoot != null) Destroy(_studioRoot);
            _studioRoot = null;
            PreviewRig = null;
        }

        public void RefreshPreview(LoadoutSlot slot)
        {
            if (PreviewRig == null) { BuildStudio(slot); return; }
            PreviewRig.BuildRig("preview", false, slot.camo, slot, null);
            PreviewRig.UpdatePose(Stance.Stand, 0f, 0f, false, 0f, 1f);
        }

        private void BuildStudio(LoadoutSlot slot)
        {
            if (_studioRoot != null) Destroy(_studioRoot);
            _studioRoot = new GameObject("GhillieCustomizeStudio");
            _studioRoot.transform.position = _studioOrigin;

            // Natural mossy slate rock pedestal nestled in the sunlit clearing
            var ped = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            Destroy(ped.GetComponent<Collider>());
            ped.transform.SetParent(_studioRoot.transform, false);
            ped.transform.localPosition = new Vector3(0f, -0.16f, 0f);
            ped.transform.localScale = new Vector3(2.8f, 0.18f, 2.8f);
            ped.GetComponent<MeshRenderer>().sharedMaterial = GameConfig.CreatePBRMaterial("terrain_rock", new Color(0.76f, 0.78f, 0.74f), 1.3f, 2f, 0.25f);

            // Balanced daylight HDRP fill & key lights (rich natural matte foliage without clipping!)
            CreateStudioLight("Studio_KeyLight", new Vector3(-2.6f, 2.8f, -2.8f), new Color(1.0f, 0.95f, 0.86f), 220000f, 18f);
            CreateStudioLight("Studio_FillLight", new Vector3(2.8f, 2.2f, -2.4f), new Color(0.84f, 0.92f, 1.0f), 110000f, 16f);
            CreateStudioLight("Studio_RimLight", new Vector3(0.4f, 3.2f, 2.8f), new Color(1.0f, 0.94f, 0.80f), 160000f, 16f);

            // Lush decorative fern ring framing the pedestal
            var fernMesh = ProceduralMeshFactory.BuildFernRosette(7, 1.0f, 0.50f, 0.48f);
            var fernMat = GameConfig.CreateFoliageMaterial("fern_cluster", new Color(0.82f, 0.88f, 0.74f), 0.34f, 0.24f);
            for (int i = 0; i < 8; i++)
            {
                float a = (i / 8f) * Mathf.PI * 2f;
                var f = new GameObject($"StudioFern_{i}");
                f.transform.SetParent(_studioRoot.transform, false);
                f.transform.localPosition = new Vector3(Mathf.Cos(a) * 1.35f, -0.04f, Mathf.Sin(a) * 1.35f);
                f.transform.localRotation = Quaternion.Euler(0, i * 45f, 0);
                f.AddComponent<MeshFilter>().sharedMesh = fernMesh;
                f.AddComponent<MeshRenderer>().sharedMaterial = fernMat;
            }

            var rigGo = new GameObject("StudioPreviewSniper");
            rigGo.transform.SetParent(_studioRoot.transform, false);
            rigGo.transform.localPosition = Vector3.zero;
            rigGo.transform.localRotation = Quaternion.Euler(0f, 180f, 0f); // Face toward the studio camera!
            PreviewRig = rigGo.AddComponent<GhillieCharacterRig>();
            PreviewRig.BuildRig("preview", false, slot.camo, slot, null);
            PreviewRig.UpdatePose(Stance.Stand, 0f, 0f, false, 0f, 1f);
            OrbitYaw = 18f;
        }

        private void CreateStudioLight(string name, Vector3 localPos, Color col, float lumens, float range)
        {
            var go = new GameObject(name);
            go.transform.SetParent(_studioRoot.transform, false);
            go.transform.localPosition = localPos;
            var l = go.AddComponent<Light>();
            l.type = LightType.Point;
            l.color = col;
            l.range = range;
            l.intensity = lumens;
            var hd = go.AddComponent<HDAdditionalLightData>();
            hd.EnableShadows(false);
        }

        private void LateUpdate()
        {
            if (!IsActive || _cam == null || _studioRoot == null) return;

            if (Input.GetMouseButton(0) && Input.mousePosition.x > Screen.width * 0.36f)
                OrbitYaw += Input.GetAxis("Mouse X") * 5.2f;
            else
                OrbitYaw += Time.deltaTime * 10f;

            Vector3 target = _studioOrigin + new Vector3(-0.32f, 1.02f, 0f);
            Quaternion rot = Quaternion.Euler(8f, OrbitYaw, 0f);
            _cam.fieldOfView = 40f;
            _cam.transform.position = target + rot * new Vector3(0f, 0.14f, -3.15f);
            _cam.transform.LookAt(target + Vector3.right * 0.20f);
        }
    }
}
