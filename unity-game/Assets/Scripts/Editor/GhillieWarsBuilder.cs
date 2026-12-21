using System.IO;
using System.Linq;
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
    private const string PhotoSrcRoot = "Assets/Resources/Photogrammetry";
    private const string PhotoPrefabRoot = "Assets/Resources/PhotogrammetryPrefabs";
    private const string CustomModelsRoot = "Assets/Resources/Models";
    private const string ScenePath = "Assets/Scenes/GhillieWarsMain.unity";
    private const string WinBuildPath = "Builds/Windows/GhillieWars.exe";
    private const string LinuxBuildPath = "Builds/Linux/GhillieWars.x86_64";

    [MenuItem("Ghillie Wars/Build Cross-Platform All (Photogrammetry + Windows .exe + Linux Omarchy Vulkan)")]
    public static void BuildCrossPlatformAll()
    {
        Debug.Log("[GhillieWarsBuilder] 1/6: Packing Poly Haven CC0 ARM -> HDRP MaskMaps & Pine Twigs...");
        PackPolyHavenTextures();

        Debug.Log("[GhillieWarsBuilder] 2/6: Configuring 1024px/2048px HDRP Texture Importers...");
        ConfigureAllTextures();

        Debug.Log("[GhillieWarsBuilder] 3/6: Compiling 15 Poly Haven CC0 Photogrammetry FBX -> HDRP Prefabs...");
        BuildPhotogrammetryPrefabs();

        Debug.Log("[GhillieWarsBuilder] 4/6: Creating HDRP Template Materials & Scene...");
        CreateHDRPTemplateMaterials();
        ConfigurePipelineQuality();
        BuildMainScene();

        Debug.Log("[GhillieWarsBuilder] 5/6: Building Native Windows x64 (DirectX 12 / Vulkan)...");
        BuildWindowsExecutable();

        Debug.Log("[GhillieWarsBuilder] 6/6: Building Native Linux x86_64 (Vulkan for Omarchy / Arch / Hyprland)...");
        BuildLinuxExecutable();
    }

    [MenuItem("Ghillie Wars/Build All (Windows Only)")]
    public static void BuildAll()
    {
        PackPolyHavenTextures();
        ConfigureAllTextures();
        BuildPhotogrammetryPrefabs();
        CreateHDRPTemplateMaterials();
        ConfigurePipelineQuality();
        BuildMainScene();
        BuildWindowsExecutable();
    }

    [MenuItem("Ghillie Wars/Build Fast (Windows + Linux)")]
    public static void BuildFastCrossPlatform()
    {
        PackPolyHavenTextures();
        ConfigureAllTextures();
        ConfigureCustomBlenderModels();
        BuildPhotogrammetryPrefabs();
        CreateHDRPTemplateMaterials();
        ConfigurePipelineQuality();
        BuildWindowsExecutable();
        BuildLinuxExecutable();
    }

    [MenuItem("Ghillie Wars/Build Linux Omarchy Only")]
    public static void BuildLinuxOnly()
    {
        ConfigurePipelineQuality();
        BuildLinuxExecutable();
    }

    // Converts Poly Haven ARM (R=AO, G=Roughness, B=Metallic) into Unity HDRP MaskMap (R=Metal, G=AO, B=0.5, A=1-Roughness)
    private static void PackPolyHavenTextures()
    {
        string[] armFiles = Directory.GetFiles(TexRoot, "*_arm.*", SearchOption.TopDirectoryOnly)
            .Where(f => f.EndsWith(".jpg") || f.EndsWith(".png")).ToArray();

        foreach (string armPath in armFiles)
        {
            string assetPath = armPath.Replace("\\", "/");
            string maskPath = assetPath.Substring(0, assetPath.LastIndexOf("_arm.")) + "_mask.png";
            PackArmToHdrpMask(assetPath, maskPath);
        }
        AssetDatabase.Refresh();
    }

    private static string FindAssetPath(string folder, string baseName)
    {
        if (!Directory.Exists(folder)) return null;
        foreach (string ext in new[] { ".png", ".jpg", ".jpeg" })
        {
            string p = Path.Combine(folder, baseName + ext).Replace("\\", "/");
            if (File.Exists(p)) return p;
        }
        return null;
    }

    private static Texture2D LoadReadableTexture(string assetPath)
    {
        var imp = AssetImporter.GetAtPath(assetPath) as TextureImporter;
        if (imp == null) return null;
        bool prevRead = imp.isReadable;
        var prevComp = imp.textureCompression;
        bool prevSrgb = imp.sRGBTexture;
        if (!prevRead || prevComp != TextureImporterCompression.Uncompressed)
        {
            imp.isReadable = true;
            imp.textureCompression = TextureImporterCompression.Uncompressed;
            imp.SaveAndReimport();
        }
        return AssetDatabase.LoadAssetAtPath<Texture2D>(assetPath);
    }

    private static void PackArmToHdrpMask(string armAssetPath, string outMaskPath)
    {
        var imp = AssetImporter.GetAtPath(armAssetPath) as TextureImporter;
        if (imp == null) return;
        imp.isReadable = true;
        imp.sRGBTexture = false;
        imp.textureCompression = TextureImporterCompression.Uncompressed;
        imp.SaveAndReimport();

        var arm = AssetDatabase.LoadAssetAtPath<Texture2D>(armAssetPath);
        if (arm == null) return;
        int w = arm.width, h = arm.height;
        Color32[] src = arm.GetPixels32();
        Color32[] dst = new Color32[src.Length];
        for (int i = 0; i < src.Length; i++)
        {
            byte ao = src[i].r;
            byte rough = src[i].g;
            byte metal = src[i].b;
            byte smooth = (byte)Mathf.Clamp(255 - rough, 8, 235);
            dst[i] = new Color32(metal, ao, 128, smooth);
        }
        var tex = new Texture2D(w, h, TextureFormat.RGBA32, false, true);
        tex.SetPixels32(dst);
        tex.Apply();
        File.WriteAllBytes(outMaskPath, tex.EncodeToPNG());
        Object.DestroyImmediate(tex);
    }

    private static void CompositeDiffuseAlpha(string diffPath, string alphaPath, string outPngPath)
    {
        var diff = LoadReadableTexture(diffPath);
        var alpha = LoadReadableTexture(alphaPath);
        if (diff == null || alpha == null) return;

        int w = diff.width, h = diff.height;
        Color32[] dc = diff.GetPixels32();
        Color32[] dst = new Color32[dc.Length];
        bool sameSize = alpha.width == w && alpha.height == h;
        Color32[] ac = sameSize ? alpha.GetPixels32() : null;

        for (int y = 0; y < h; y++)
        {
            for (int x = 0; x < w; x++)
            {
                int i = y * w + x;
                byte aVal = sameSize
                    ? ac[i].r
                    : (byte)Mathf.RoundToInt(alpha.GetPixelBilinear((x + 0.5f) / w, (y + 0.5f) / h).r * 255f);
                dst[i] = new Color32(dc[i].r, dc[i].g, dc[i].b, aVal);
            }
        }
        var outTex = new Texture2D(w, h, TextureFormat.RGBA32, false, false);
        outTex.SetPixels32(dst);
        outTex.Apply();
        File.WriteAllBytes(outPngPath, outTex.EncodeToPNG());
        Object.DestroyImmediate(outTex);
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

                if (name.EndsWith("_normal") || name == "water_normals" || name.EndsWith("_nor"))
                {
                    if (imp.textureType != TextureImporterType.NormalMap) { imp.textureType = TextureImporterType.NormalMap; dirty = true; }
                    if (imp.sRGBTexture) { imp.sRGBTexture = false; dirty = true; }
                    if (imp.wrapMode != TextureWrapMode.Repeat) { imp.wrapMode = TextureWrapMode.Repeat; dirty = true; }
                }
                else if (name.EndsWith("_mask") || name.EndsWith("_arm"))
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
                    bool isUtil = name == "smoke_puff" || name == "scope_vignette" || name == "scope_optic_glass" || name == "footprint_decal";
                    if (!imp.sRGBTexture) { imp.sRGBTexture = true; dirty = true; }
                    if (!imp.alphaIsTransparency) { imp.alphaIsTransparency = true; dirty = true; }
                    if (imp.wrapMode != TextureWrapMode.Clamp) { imp.wrapMode = TextureWrapMode.Clamp; dirty = true; }
                    if (!isUtil)
                    {
                        if (!imp.mipMapsPreserveCoverage) { imp.mipMapsPreserveCoverage = true; dirty = true; }
                        if (Mathf.Abs(imp.alphaTestReferenceValue - 0.36f) > 0.02f) { imp.alphaTestReferenceValue = 0.36f; dirty = true; }
                    }
                }

                if (imp.isReadable) { imp.isReadable = false; dirty = true; }
                if (imp.textureCompression == TextureImporterCompression.Uncompressed) { imp.textureCompression = TextureImporterCompression.Compressed; dirty = true; }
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

    private static void ConfigureCustomBlenderModels()
    {
        if (!Directory.Exists(CustomModelsRoot)) return;
        string[] fbxs = Directory.GetFiles(CustomModelsRoot, "*.fbx", SearchOption.AllDirectories);
        foreach (string raw in fbxs)
        {
            string p = raw.Replace("\\", "/");
            var mi = AssetImporter.GetAtPath(p) as ModelImporter;
            if (mi == null) continue;
            bool dirty = false;
            if (mi.materialImportMode != ModelImporterMaterialImportMode.ImportStandard)
            {
                mi.materialImportMode = ModelImporterMaterialImportMode.ImportStandard;
                dirty = true;
            }
            if (!mi.importNormals.Equals(ModelImporterNormals.Import))
            {
                mi.importNormals = ModelImporterNormals.Import;
                dirty = true;
            }
            if (dirty) mi.SaveAndReimport();
        }
        AssetDatabase.Refresh();
    }

    // Multi-Material CC0 Photogrammetry Compiler: maps EACH submesh material slot (bark vs trunk vs leaves/twigs/needles)
    // to its exact HDRP/Lit opaque PBR or alpha-cutout double-sided foliage material!
    private static void BuildPhotogrammetryPrefabs()
    {
        if (!Directory.Exists(PhotoSrcRoot)) return;
        if (!AssetDatabase.IsValidFolder(PhotoPrefabRoot))
        {
            if (!AssetDatabase.IsValidFolder("Assets/Resources")) AssetDatabase.CreateFolder("Assets", "Resources");
            AssetDatabase.CreateFolder("Assets/Resources", "PhotogrammetryPrefabs");
        }

        Shader lit = Shader.Find("HDRP/Lit");
        int built = 0;

        foreach (string dir in Directory.GetDirectories(PhotoSrcRoot))
        {
            string id = Path.GetFileName(dir);
            string fbxPath = Path.Combine(dir, $"{id}.fbx").Replace("\\", "/");
            if (!File.Exists(fbxPath)) continue;

            // Keep FBX material slot names so multi-material trees (bark vs leaves/twigs) map accurately!
            var mi = AssetImporter.GetAtPath(fbxPath) as ModelImporter;
            if (mi != null && mi.materialImportMode != ModelImporterMaterialImportMode.ImportStandard)
            {
                mi.materialImportMode = ModelImporterMaterialImportMode.ImportStandard;
                mi.meshOptimizationFlags = MeshOptimizationFlags.Everything;
                mi.SaveAndReimport();
            }

            var fbxAsset = AssetDatabase.LoadAssetAtPath<GameObject>(fbxPath);
            if (fbxAsset == null) continue;
            var inst = (GameObject)PrefabUtility.InstantiatePrefab(fbxAsset);
            inst.name = id;

            string texId = id.EndsWith("_lod1") ? id.Substring(0, id.Length - 5) : id;
            string texDir = Path.Combine(PhotoSrcRoot, texId, "textures").Replace("\\", "/");
            var slotMatCache = new System.Collections.Generic.Dictionary<string, Material>();

            foreach (var r in inst.GetComponentsInChildren<MeshRenderer>(true))
            {
                var origMats = r.sharedMaterials;
                var newMats = new Material[Mathf.Max(1, origMats.Length)];
                for (int m = 0; m < newMats.Length; m++)
                {
                    string slotName = (m < origMats.Length && origMats[m] != null) ? origMats[m].name : texId;
                    string key = slotName.ToLowerInvariant();
                    if (!slotMatCache.TryGetValue(key, out Material builtMat))
                    {
                        builtMat = BuildSubmeshHdrpMaterial(lit, texId, slotName, texDir);
                        slotMatCache[key] = builtMat;
                    }
                    newMats[m] = builtMat;
                }
                r.sharedMaterials = newMats;
            }

            string pfPath = $"{PhotoPrefabRoot}/{id}.prefab";
            PrefabUtility.SaveAsPrefabAsset(inst, pfPath);
            Object.DestroyImmediate(inst);
            built++;
        }

        AssetDatabase.SaveAssets();
        AssetDatabase.Refresh();
        Debug.Log($"[GhillieWarsBuilder] Compiled {built} Multi-Material CC0 Photogrammetry HDRP Prefabs into {PhotoPrefabRoot}!");
    }

    private static Material BuildSubmeshHdrpMaterial(Shader lit, string modelId, string slotName, string texDir)
    {
        string safeSlot = System.Text.RegularExpressions.Regex.Replace(slotName, @"[^a-zA-Z0-9_]", "_");
        string slotLow = slotName.ToLowerInvariant();
        string idLow = modelId.ToLowerInvariant();

        // Derive best texture prefix for this submesh (e.g. fir_tree_01_twig, tree_small_02_leaves, pine_roots_a)
        string[] prefixes = BuildSlotPrefixes(slotLow, idLow);

        string diffPath = FindBestSlotTex(texDir, prefixes, "_diff", "_diffuse");
        string norPath = FindBestSlotTex(texDir, prefixes, "_nor_gl", "_nor");
        string armPath = FindBestSlotTex(texDir, prefixes, "_arm");
        string alphaPath = FindBestSlotTex(texDir, prefixes, "_alpha", "_opacity");

        // Never accidentally apply a twig/leaf alpha mask onto a bark/trunk submesh!
        bool slotLooksWoody = slotLow.Contains("bark") || slotLow.Contains("trunk") || slotLow.Contains("dead_branch") || slotLow.Contains("branches");
        if (slotLooksWoody && alphaPath != null && !alphaPath.ToLowerInvariant().Contains("branch")) alphaPath = null;

        bool isFoliage = !string.IsNullOrEmpty(alphaPath) && !string.IsNullOrEmpty(diffPath);
        string finalAlbedoPath = diffPath;
        if (isFoliage)
        {
            finalAlbedoPath = $"{texDir}/{safeSlot}_cutout.png";
            CompositeDiffuseAlpha(diffPath, alphaPath, finalAlbedoPath);
            AssetDatabase.ImportAsset(finalAlbedoPath);
            var ci = AssetImporter.GetAtPath(finalAlbedoPath) as TextureImporter;
            if (ci != null)
            {
                ci.sRGBTexture = true;
                ci.alphaIsTransparency = true;
                ci.mipMapsPreserveCoverage = true;
                ci.alphaTestReferenceValue = 0.34f;
                ci.isReadable = false;
                ci.textureCompression = TextureImporterCompression.Compressed;
                ci.SaveAndReimport();
            }
        }

        string maskPath = null;
        if (!string.IsNullOrEmpty(armPath))
        {
            maskPath = $"{texDir}/{safeSlot}_mask.png";
            PackArmToHdrpMask(armPath, maskPath);
            AssetDatabase.ImportAsset(maskPath);
            var mImp = AssetImporter.GetAtPath(maskPath) as TextureImporter;
            if (mImp != null)
            {
                mImp.sRGBTexture = false;
                mImp.alphaIsTransparency = false;
                mImp.isReadable = false;
                mImp.textureCompression = TextureImporterCompression.Compressed;
                mImp.SaveAndReimport();
            }
            var aImp = AssetImporter.GetAtPath(armPath) as TextureImporter;
            if (aImp != null) { aImp.isReadable = false; aImp.textureCompression = TextureImporterCompression.Compressed; aImp.SaveAndReimport(); }
        }

        if (!string.IsNullOrEmpty(norPath))
        {
            var nImp = AssetImporter.GetAtPath(norPath) as TextureImporter;
            if (nImp != null && nImp.textureType != TextureImporterType.NormalMap)
            {
                nImp.textureType = TextureImporterType.NormalMap;
                nImp.sRGBTexture = false;
                nImp.SaveAndReimport();
            }
        }

        var mat = new Material(lit);
        var albTex = !string.IsNullOrEmpty(finalAlbedoPath) ? AssetDatabase.LoadAssetAtPath<Texture2D>(finalAlbedoPath) : null;
        var norTex = !string.IsNullOrEmpty(norPath) ? AssetDatabase.LoadAssetAtPath<Texture2D>(norPath) : null;
        var mskTex = !string.IsNullOrEmpty(maskPath) ? AssetDatabase.LoadAssetAtPath<Texture2D>(maskPath) : null;

        if (albTex != null) mat.SetTexture("_BaseColorMap", albTex);
        mat.SetColor("_BaseColor", isFoliage ? new Color(0.92f, 0.96f, 0.88f) : Color.white);
        if (norTex != null) { mat.SetTexture("_NormalMap", norTex); mat.SetFloat("_NormalScale", 1.25f); }
        if (mskTex != null)
        {
            mat.SetTexture("_MaskMap", mskTex);
            mat.SetFloat("_SmoothnessRemapMin", 0.04f);
            mat.SetFloat("_SmoothnessRemapMax", isFoliage ? 0.24f : 0.46f);
        }
        else mat.SetFloat("_Smoothness", isFoliage ? 0.20f : 0.28f);

        if (isFoliage)
        {
            mat.SetFloat("_AlphaCutoffEnable", 1f);
            mat.SetFloat("_AlphaCutoff", 0.34f);
            mat.SetFloat("_AlphaCutoffShadow", 0.34f);
            mat.SetFloat("_DoubleSidedEnable", 1f);
            mat.SetFloat("_DoubleSidedNormalMode", 0f); // Upward-biased hemisphere normals — prevents jet-black photogrammetry foliage backfaces!
        }
        mat.enableInstancing = true;
        HDShaderUtils.ResetMaterialKeywords(mat);
        string matPath = $"{PhotoPrefabRoot}/{modelId}_{safeSlot}_HDRP.mat";
        SaveMat(mat, matPath);
        return AssetDatabase.LoadAssetAtPath<Material>(matPath);
    }

    private static string[] BuildSlotPrefixes(string slotLow, string idLow)
    {
        var list = new System.Collections.Generic.List<string> { slotLow };
        // Handle Poly Haven minor naming mismatches (e.g. tree_small_02_branches -> tree_small_02_branch, trunk_c -> trunk_b, dead_branches -> bark)
        if (slotLow.EndsWith("branches")) list.Add(slotLow.Substring(0, slotLow.Length - 2));
        if (slotLow.Contains("dead_branch")) list.Add(idLow + "_bark");
        if (slotLow.EndsWith("_trunk") || slotLow.EndsWith("_trunk_c")) list.Add(idLow + "_trunk_b");
        if (slotLow.EndsWith("_trunk")) list.Add(idLow + "_");
        if (slotLow.Contains("leaves")) list.Add(idLow + "_leaves");
        if (slotLow.Contains("twig")) list.Add(idLow + "_twig");
        list.Add(idLow);
        return list.ToArray();
    }

    private static string FindBestSlotTex(string dir, string[] prefixes, params string[] mapTypes)
    {
        if (!Directory.Exists(dir)) return null;
        string[] files = Directory.GetFiles(dir);
        bool isAlphaSearch = mapTypes.Length > 0 && (mapTypes[0].Contains("alpha") || mapTypes[0].Contains("opacity"));

        // Pass 1: EXACT prefix + mapType match (prevents trunk slot `island_tree_01` from grabbing `island_tree_01_leaves_alpha`!)
        foreach (string pref in prefixes)
        {
            foreach (string mt in mapTypes)
            {
                string exactPrefix = pref + mt;
                foreach (string ext in isAlphaSearch ? new[] { ".png", ".jpg" } : new[] { ".jpg", ".png" })
                {
                    foreach (string f in files)
                    {
                        string n = Path.GetFileName(f).ToLowerInvariant();
                        if (n.EndsWith(".meta") || n.EndsWith("_cutout.png") || n.EndsWith("_mask.png")) continue;
                        if (n.StartsWith(exactPrefix) && n.EndsWith(ext)) return f.Replace("\\", "/");
                    }
                }
            }
        }
        // Pass 2: Loose prefix match ONLY for non-alpha maps (e.g. Barrel_01_oxide_green_diff.jpg)
        if (!isAlphaSearch)
        {
            foreach (string pref in prefixes)
            {
                foreach (string mt in mapTypes)
                {
                    foreach (string ext in new[] { ".jpg", ".png" })
                    {
                        foreach (string f in files)
                        {
                            string n = Path.GetFileName(f).ToLowerInvariant();
                            if (n.EndsWith(".meta") || n.EndsWith("_cutout.png") || n.EndsWith("_mask.png")) continue;
                            if (n.StartsWith(pref) && n.Contains(mt) && n.EndsWith(ext)) return f.Replace("\\", "/");
                        }
                    }
                }
            }
            return FindFirstMatching(dir, mapTypes);
        }
        return null;
    }

    private static string FindFirstMatching(string dir, params string[] substrings)
    {
        if (!Directory.Exists(dir)) return null;
        string[] files = Directory.GetFiles(dir);
        foreach (string sub in substrings)
        {
            foreach (string f in files)
            {
                string n = Path.GetFileName(f).ToLowerInvariant();
                if (n.EndsWith(".meta") || n.EndsWith("_cutout.png") || n.EndsWith("_mask.png")) continue;
                if (n.Contains(sub) && (n.EndsWith(".jpg") || n.EndsWith(".png"))) return f.Replace("\\", "/");
            }
        }
        return null;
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

        var opaque = new Material(lit);
        opaque.SetFloat("_SurfaceType", 0f);
        opaque.SetFloat("_NormalScale", 1f);
        opaque.SetFloat("_Smoothness", 0.5f);
        string forestNor = FindAssetPath(TexRoot, "terrain_forest_normal");
        string forestMsk = FindAssetPath(TexRoot, "terrain_forest_mask");
        if (forestNor != null) opaque.SetTexture("_NormalMap", AssetDatabase.LoadAssetAtPath<Texture2D>(forestNor));
        if (forestMsk != null) opaque.SetTexture("_MaskMap", AssetDatabase.LoadAssetAtPath<Texture2D>(forestMsk));
        opaque.enableInstancing = true;
        HDShaderUtils.ResetMaterialKeywords(opaque);
        SaveMat(opaque, $"{MatRoot}/HDRP_Lit_Opaque.mat");

        var solid = new Material(lit);
        solid.SetFloat("_SurfaceType", 0f);
        solid.SetFloat("_Smoothness", 0.42f);
        solid.SetFloat("_Metallic", 0.2f);
        solid.enableInstancing = true;
        HDShaderUtils.ResetMaterialKeywords(solid);
        SaveMat(solid, $"{MatRoot}/HDRP_Lit_Solid.mat");

        var foliage = new Material(lit);
        foliage.SetFloat("_SurfaceType", 0f);
        foliage.SetFloat("_AlphaCutoffEnable", 1f);
        foliage.SetFloat("_AlphaCutoff", 0.34f);
        foliage.SetFloat("_AlphaCutoffShadow", 0.34f);
        foliage.SetFloat("_DoubleSidedEnable", 1f);
        foliage.SetFloat("_DoubleSidedNormalMode", 0f); // Upward-biased hemisphere normals — prevents black foliage backfaces!
        foliage.SetFloat("_Smoothness", 0.20f);
        foliage.SetTexture("_BaseColorMap", AssetDatabase.LoadAssetAtPath<Texture2D>($"{TexRoot}/grass_tuft.png"));
        foliage.enableInstancing = true;
        HDShaderUtils.ResetMaterialKeywords(foliage);
        SaveMat(foliage, $"{MatRoot}/HDRP_Lit_Foliage.mat");

        var water = new Material(lit);
        water.SetFloat("_SurfaceType", 1f);
        water.SetFloat("_BlendMode", 0f);
        water.SetColor("_BaseColor", new Color(0.07f, 0.16f, 0.16f, 0.84f));
        water.SetFloat("_Smoothness", 0.94f);
        water.SetFloat("_Metallic", 0.08f);
        water.SetTexture("_NormalMap", AssetDatabase.LoadAssetAtPath<Texture2D>($"{TexRoot}/water_normals.png"));
        HDShaderUtils.ResetMaterialKeywords(water);
        SaveMat(water, $"{MatRoot}/HDRP_Lit_Water.mat");

        var smoke = new Material(unlit);
        smoke.SetFloat("_SurfaceType", 1f);
        smoke.SetFloat("_BlendMode", 0f);
        smoke.SetFloat("_ZWrite", 0f);
        smoke.SetColor("_UnlitColor", new Color(0.9f, 0.9f, 0.9f, 0.65f));
        smoke.SetTexture("_UnlitColorMap", AssetDatabase.LoadAssetAtPath<Texture2D>($"{TexRoot}/smoke_puff.png"));
        HDShaderUtils.ResetMaterialKeywords(smoke);
        SaveMat(smoke, $"{MatRoot}/HDRP_Unlit_Smoke.mat");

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

        // Windows: DirectX 12 + Vulkan fallback | Linux (Omarchy/Arch/Hyprland): Native Vulkan ONLY!
        PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.StandaloneWindows64, false);
        PlayerSettings.SetGraphicsAPIs(BuildTarget.StandaloneWindows64, new[] { GraphicsDeviceType.Direct3D12, GraphicsDeviceType.Vulkan });

        PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.StandaloneLinux64, false);
        PlayerSettings.SetGraphicsAPIs(BuildTarget.StandaloneLinux64, new[] { GraphicsDeviceType.Vulkan });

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

        // Keep HDRP/TerrainLit PBR normal+mask shader variants alive in both Windows & Linux standalone builds!
        var refTd = new TerrainData { heightmapResolution = 33, alphamapResolution = 16, size = new Vector3(4, 1, 4) };
        var refLayers = new TerrainLayer[4];
        string[] refNames = { "terrain_forest", "terrain_meadow", "terrain_rock", "terrain_mud" };
        for (int i = 0; i < 4; i++)
        {
            string albP = FindAssetPath(TexRoot, $"{refNames[i]}_albedo");
            string norP = FindAssetPath(TexRoot, $"{refNames[i]}_normal");
            string mskP = FindAssetPath(TexRoot, $"{refNames[i]}_mask");
            var tl = new TerrainLayer
            {
                diffuseTexture = albP != null ? AssetDatabase.LoadAssetAtPath<Texture2D>(albP) : null,
                normalMapTexture = norP != null ? AssetDatabase.LoadAssetAtPath<Texture2D>(norP) : null,
                maskMapTexture = mskP != null ? AssetDatabase.LoadAssetAtPath<Texture2D>(mskP) : null,
                normalScale = 1.5f,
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
        Directory.CreateDirectory(Path.GetDirectoryName(WinBuildPath));
        var opts = new BuildPlayerOptions
        {
            scenes = new[] { ScenePath },
            locationPathName = WinBuildPath,
            target = BuildTarget.StandaloneWindows64,
            options = BuildOptions.None
        };
        BuildReport report = BuildPipeline.BuildPlayer(opts);
        if (report.summary.result != BuildResult.Succeeded)
            throw new System.Exception($"Windows build failed: {report.summary.result} (errors={report.summary.totalErrors})");
        Debug.Log($"[GhillieWarsBuilder] WINDOWS Build SUCCEEDED! Size={report.summary.totalSize / (1024 * 1024)} MB -> {WinBuildPath}");
    }

    private static void BuildLinuxExecutable()
    {
        Directory.CreateDirectory(Path.GetDirectoryName(LinuxBuildPath));
        var opts = new BuildPlayerOptions
        {
            scenes = new[] { ScenePath },
            locationPathName = LinuxBuildPath,
            target = BuildTarget.StandaloneLinux64,
            options = BuildOptions.None
        };
        BuildReport report = BuildPipeline.BuildPlayer(opts);
        if (report.summary.result != BuildResult.Succeeded)
            throw new System.Exception($"Linux build failed: {report.summary.result} (errors={report.summary.totalErrors})");
        Debug.Log($"[GhillieWarsBuilder] LINUX (Omarchy/Vulkan) Build SUCCEEDED! Size={report.summary.totalSize / (1024 * 1024)} MB -> {LinuxBuildPath}");
    }
}
