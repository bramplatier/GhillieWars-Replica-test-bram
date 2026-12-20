using System.IO;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.Rendering.HighDefinition;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.HighDefinition;

public static class GhillieWarsBuilder
{
    private const string TexRoot = "Assets/Resources/Textures";
    private const string MatRoot = "Assets/Resources/Materials";
    private const string ScenePath = "Assets/Scenes/GhillieWarsMain.unity";
    private const string BuildExePath = "Builds/GhillieWars.exe";

    [MenuItem("Ghillie Wars/Build Fast (Scripts + Windows .exe only)")]
    public static void BuildFast()
    {
        Debug.Log("[GhillieWarsBuilder] Fast Build: Rebuilding Windows64 Executable...");
        ConfigurePipelineQuality();
        BuildWindowsExecutable();
    }

    [MenuItem("Ghillie Wars/Build All (Import, Materials, Scene & Windows .exe)")]
    public static void BuildAll()
    {
        Debug.Log("[GhillieWarsBuilder] Step 1/5: Configuring 1024px HDRP PBR & Botanical Texture Importers...");
        ConfigureAllTextures();

        Debug.Log("[GhillieWarsBuilder] Step 2/5: Creating HDRP Template Materials (zero shader stripping)...");
        CreateHDRPTemplateMaterials();

        Debug.Log("[GhillieWarsBuilder] Step 3/5: Configuring HDRP High Fidelity Render Pipeline...");
        ConfigurePipelineQuality();

        Debug.Log("[GhillieWarsBuilder] Step 4/5: Generating Assets/Scenes/GhillieWarsMain.unity...");
        BuildMainScene();

        Debug.Log("[GhillieWarsBuilder] Step 5/5: Building Standalone Windows64 Executable...");
        BuildWindowsExecutable();
    }

    private static void ConfigureAllTextures()
    {
        string[] guids = AssetDatabase.FindAssets("t:Texture2D", new[] { TexRoot });
        AssetDatabase.StartAssetEditing();
        try
        {
            foreach (string guid in guids)
            {
                string path = AssetDatabase.GUIDToAssetPath(guid);
                var imp = AssetImporter.GetAtPath(path) as TextureImporter;
                if (imp == null) continue;
                string name = Path.GetFileNameWithoutExtension(path).ToLowerInvariant();
                bool dirty = false;

                if (name.EndsWith("_normal") || name == "water_normals")
                {
                    if (imp.textureType != TextureImporterType.NormalMap) { imp.textureType = TextureImporterType.NormalMap; dirty = true; }
                    if (imp.sRGBTexture) { imp.sRGBTexture = false; dirty = true; }
                    if (imp.wrapMode != TextureWrapMode.Repeat) { imp.wrapMode = TextureWrapMode.Repeat; dirty = true; }
                }
                else if (name.EndsWith("_mask"))
                {
                    if (imp.textureType != TextureImporterType.Default) { imp.textureType = TextureImporterType.Default; dirty = true; }
                    if (imp.sRGBTexture) { imp.sRGBTexture = false; dirty = true; }
                    if (imp.alphaIsTransparency) { imp.alphaIsTransparency = false; dirty = true; }
                    if (imp.wrapMode != TextureWrapMode.Repeat) { imp.wrapMode = TextureWrapMode.Repeat; dirty = true; }
                }
                else if (name.EndsWith("_albedo"))
                {
                    if (!imp.sRGBTexture) { imp.sRGBTexture = true; dirty = true; }
                    if (imp.wrapMode != TextureWrapMode.Repeat) { imp.wrapMode = TextureWrapMode.Repeat; dirty = true; }
                    if (imp.anisoLevel < 8) { imp.anisoLevel = 8; dirty = true; }
                }
                else
                {
                    // Alpha-cutout botanical/ghillie cards, smoke puff, scope vignette, footprint decal
                    bool isUtil = name == "smoke_puff" || name == "scope_vignette" || name == "footprint_decal";
                    if (!imp.sRGBTexture) { imp.sRGBTexture = true; dirty = true; }
                    if (!imp.alphaIsTransparency) { imp.alphaIsTransparency = true; dirty = true; }
                    if (imp.wrapMode != TextureWrapMode.Clamp) { imp.wrapMode = TextureWrapMode.Clamp; dirty = true; }
                    if (!isUtil)
                    {
                        // CRITICAL: Prevents distant bushes/grass/canopies from thinning out on mipmaps!
                        if (!imp.mipMapsPreserveCoverage) { imp.mipMapsPreserveCoverage = true; dirty = true; }
                        if (Mathf.Abs(imp.alphaTestReferenceValue - 0.36f) > 0.02f) { imp.alphaTestReferenceValue = 0.36f; dirty = true; }
                    }
                }

                if (imp.maxTextureSize < 1024) { imp.maxTextureSize = 1024; dirty = true; }
                if (dirty) imp.SaveAndReimport();
            }
        }
        finally
        {
            AssetDatabase.StopAssetEditing();
        }
        AssetDatabase.Refresh();
    }

    private static void CreateHDRPTemplateMaterials()
    {
        if (!AssetDatabase.IsValidFolder(MatRoot))
        {
            if (!AssetDatabase.IsValidFolder("Assets/Resources")) AssetDatabase.CreateFolder("Assets", "Resources");
            AssetDatabase.CreateFolder("Assets/Resources", "Materials");
        }

        Shader lit = Shader.Find("HDRP/Lit");
        Shader unlit = Shader.Find("HDRP/Unlit");
        Shader terrainLit = Shader.Find("HDRP/TerrainLit");

        // 1. Opaque PBR Lit (with Normal + MaskMap keywords pre-warmed so standalone builds include variants!)
        var opaque = new Material(lit);
        opaque.SetFloat("_SurfaceType", 0f);
        opaque.SetFloat("_NormalScale", 1f);
        opaque.SetFloat("_Smoothness", 0.5f);
        opaque.SetTexture("_NormalMap", AssetDatabase.LoadAssetAtPath<Texture2D>($"{TexRoot}/terrain_forest_normal.png"));
        opaque.SetTexture("_MaskMap", AssetDatabase.LoadAssetAtPath<Texture2D>($"{TexRoot}/terrain_forest_mask.png"));
        opaque.enableInstancing = true;
        HDShaderUtils.ResetMaterialKeywords(opaque);
        SaveMat(opaque, $"{MatRoot}/HDRP_Lit_Opaque.mat");

        // 1b. Clean Solid Color PBR Lit (NO normal/mask map — used for sniper rifle metal/stock!)
        var solid = new Material(lit);
        solid.SetFloat("_SurfaceType", 0f);
        solid.SetFloat("_Smoothness", 0.42f);
        solid.SetFloat("_Metallic", 0.2f);
        solid.enableInstancing = true;
        HDShaderUtils.ResetMaterialKeywords(solid);
        SaveMat(solid, $"{MatRoot}/HDRP_Lit_Solid.mat");

        // 2. Double-Sided Alpha-Cutout Foliage Lit
        var foliage = new Material(lit);
        foliage.SetFloat("_SurfaceType", 0f);
        foliage.SetFloat("_AlphaCutoffEnable", 1f);
        foliage.SetFloat("_AlphaCutoff", 0.34f);
        foliage.SetFloat("_AlphaCutoffShadow", 0.34f);
        foliage.SetFloat("_DoubleSidedEnable", 1f);
        foliage.SetFloat("_DoubleSidedNormalMode", 1f); // Flip
        foliage.SetFloat("_Smoothness", 0.22f);
        foliage.SetTexture("_BaseColorMap", AssetDatabase.LoadAssetAtPath<Texture2D>($"{TexRoot}/grass_tuft.png"));
        foliage.enableInstancing = true;
        HDShaderUtils.ResetMaterialKeywords(foliage);
        SaveMat(foliage, $"{MatRoot}/HDRP_Lit_Foliage.mat");

        // 3. Reflective Transparent Water Lit
        var water = new Material(lit);
        water.SetFloat("_SurfaceType", 1f); // Transparent
        water.SetFloat("_BlendMode", 0f);   // Alpha
        water.SetColor("_BaseColor", new Color(0.07f, 0.16f, 0.16f, 0.84f));
        water.SetFloat("_Smoothness", 0.94f);
        water.SetFloat("_Metallic", 0.08f);
        water.SetTexture("_NormalMap", AssetDatabase.LoadAssetAtPath<Texture2D>($"{TexRoot}/water_normals.png"));
        HDShaderUtils.ResetMaterialKeywords(water);
        SaveMat(water, $"{MatRoot}/HDRP_Lit_Water.mat");

        // 4. Transparent Soft Smoke / Decals / Particles Unlit
        var smoke = new Material(unlit);
        smoke.SetFloat("_SurfaceType", 1f); // Transparent
        smoke.SetFloat("_BlendMode", 0f);   // Alpha
        smoke.SetFloat("_ZWrite", 0f);
        smoke.SetColor("_UnlitColor", new Color(0.9f, 0.9f, 0.9f, 0.65f));
        smoke.SetTexture("_UnlitColorMap", AssetDatabase.LoadAssetAtPath<Texture2D>($"{TexRoot}/smoke_puff.png"));
        HDShaderUtils.ResetMaterialKeywords(smoke);
        SaveMat(smoke, $"{MatRoot}/HDRP_Unlit_Smoke.mat");

        // 5. Native HDRP TerrainLit with Normal + MaskMap variants explicitly preserved!
        var terrain = new Material(terrainLit);
        terrain.EnableKeyword("_NORMALMAP");
        terrain.EnableKeyword("_MASKMAP");
        terrain.SetFloat("_EnableInstancedPerPixelNormal", 0f);
        HDShaderUtils.ResetMaterialKeywords(terrain);
        terrain.EnableKeyword("_NORMALMAP");
        terrain.EnableKeyword("_MASKMAP");
        SaveMat(terrain, $"{MatRoot}/HDRP_TerrainLit.mat");

        AssetDatabase.SaveAssets();
        AssetDatabase.Refresh();
    }

    private static void SaveMat(Material mat, string assetPath)
    {
        if (File.Exists(assetPath)) AssetDatabase.DeleteAsset(assetPath);
        AssetDatabase.CreateAsset(mat, assetPath);
    }

    private static void ConfigurePipelineQuality()
    {
        var hiFi = AssetDatabase.LoadAssetAtPath<RenderPipelineAsset>("Assets/Settings/HDRP High Fidelity.asset");
        if (hiFi == null) hiFi = AssetDatabase.LoadAssetAtPath<RenderPipelineAsset>("Assets/Settings/HDRP Balanced.asset");
        if (hiFi != null)
        {
            GraphicsSettings.defaultRenderPipeline = hiFi;
            for (int q = 0; q < QualitySettings.names.Length; q++)
            {
                QualitySettings.SetQualityLevel(q, false);
                QualitySettings.renderPipeline = hiFi;
            }
            QualitySettings.SetQualityLevel(QualitySettings.names.Length - 1, true);
        }
        PlayerSettings.companyName = "GhillieWarsStudio";
        PlayerSettings.productName = "Ghillie Wars";
        PlayerSettings.defaultScreenWidth = 1280;
        PlayerSettings.defaultScreenHeight = 720;
        PlayerSettings.fullScreenMode = FullScreenMode.Windowed;
        PlayerSettings.runInBackground = true;
    }

    private static void BuildMainScene()
    {
        if (!AssetDatabase.IsValidFolder("Assets/Scenes")) AssetDatabase.CreateFolder("Assets", "Scenes");
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);

        var camGo = new GameObject("Main Camera");
        camGo.tag = "MainCamera";
        var cam = camGo.AddComponent<Camera>();
        cam.nearClipPlane = 0.08f;
        cam.farClipPlane = 2800f;
        cam.fieldOfView = 68f;
        camGo.AddComponent<AudioListener>();
        var hdCam = camGo.AddComponent<HDAdditionalCameraData>();
        hdCam.antialiasing = HDAdditionalCameraData.AntialiasingMode.TemporalAntialiasing;

        var bootGo = new GameObject("GameBootstrap");
        bootGo.AddComponent<GhillieWars.GameBootstrap>();

        // Hidden tiny reference Terrain with 4 PBR TerrainLayers so Unity NEVER strips HDRP/TerrainLit normal/mask shader variants!
        var refTd = new TerrainData { heightmapResolution = 33, alphamapResolution = 16, size = new Vector3(4, 1, 4) };
        var refLayers = new TerrainLayer[4];
        string[] refNames = { "terrain_forest", "terrain_meadow", "terrain_rock", "terrain_mud" };
        for (int i = 0; i < 4; i++)
        {
            var tl = new TerrainLayer
            {
                diffuseTexture = AssetDatabase.LoadAssetAtPath<Texture2D>($"{TexRoot}/{refNames[i]}_albedo.png"),
                normalMapTexture = AssetDatabase.LoadAssetAtPath<Texture2D>($"{TexRoot}/{refNames[i]}_normal.png"),
                maskMapTexture = AssetDatabase.LoadAssetAtPath<Texture2D>($"{TexRoot}/{refNames[i]}_mask.png"),
                normalScale = 1.4f,
                tileSize = new Vector2(8, 8)
            };
            string tlPath = $"{MatRoot}/RefLayer_{i}.terrainlayer";
            if (File.Exists(tlPath)) AssetDatabase.DeleteAsset(tlPath);
            AssetDatabase.CreateAsset(tl, tlPath);
            refLayers[i] = tl;
        }
        refTd.terrainLayers = refLayers;
        string tdPath = $"{MatRoot}/RefTerrainData.asset";
        if (File.Exists(tdPath)) AssetDatabase.DeleteAsset(tdPath);
        AssetDatabase.CreateAsset(refTd, tdPath);
        var refTerrainGo = Terrain.CreateTerrainGameObject(refTd);
        refTerrainGo.name = "HDRP_TerrainShaderKeeper";
        refTerrainGo.transform.position = new Vector3(0f, -900f, 0f);
        refTerrainGo.GetComponent<Terrain>().materialTemplate = AssetDatabase.LoadAssetAtPath<Material>($"{MatRoot}/HDRP_TerrainLit.mat");

        EditorSceneManager.SaveScene(scene, ScenePath);
        EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
    }

    private static void BuildWindowsExecutable()
    {
        Directory.CreateDirectory(Path.GetDirectoryName(BuildExePath));
        var opts = new BuildPlayerOptions
        {
            scenes = new[] { ScenePath },
            locationPathName = BuildExePath,
            target = BuildTarget.StandaloneWindows64,
            options = BuildOptions.None
        };
        BuildReport report = BuildPipeline.BuildPlayer(opts);
        if (report.summary.result != BuildResult.Succeeded)
        {
            throw new System.Exception($"Windows build failed: {report.summary.result} (errors={report.summary.totalErrors})");
        }
        Debug.Log($"[GhillieWarsBuilder] Build SUCCEEDED! Size={report.summary.totalSize / (1024 * 1024)} MB -> {BuildExePath}");
    }
}
