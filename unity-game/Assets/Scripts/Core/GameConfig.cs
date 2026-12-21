using System;
using System.Collections.Generic;
using System.IO;
using Newtonsoft.Json;
using UnityEngine;

namespace GhillieWars
{
    public static class GameConfig
    {
        public static List<MapDef> Maps { get; private set; } = new List<MapDef>();
        public static List<RifleDef> Rifles { get; private set; } = new List<RifleDef>();
        public static List<FinishDef> Finishes { get; private set; } = new List<FinishDef>();
        public static List<CamoZoneDef> CamoZones { get; private set; } = new List<CamoZoneDef>();
        public static List<CamoPresetDef> CamoPresets { get; private set; } = new List<CamoPresetDef>();
        public static PlayerProfile Profile { get; private set; }

        private static readonly Dictionary<string, Texture2D> _texCache = new Dictionary<string, Texture2D>();
        private static readonly Dictionary<string, Material> _matTemplateCache = new Dictionary<string, Material>();
        private static readonly Dictionary<string, GameObject> _photoPrefabCache = new Dictionary<string, GameObject>();
        private static bool _loaded;

        public static GameObject LoadPhotogrammetryPrefab(string id)
        {
            if (string.IsNullOrEmpty(id)) return null;
            if (_photoPrefabCache.TryGetValue(id, out var cached)) return cached;
            var pf = Resources.Load<GameObject>($"PhotogrammetryPrefabs/{id}");
            _photoPrefabCache[id] = pf;
            return pf;
        }

        public static GameObject LoadModelPrefab(string relativePath)
        {
            if (string.IsNullOrEmpty(relativePath)) return null;
            string key = "Model:" + relativePath;
            if (_photoPrefabCache.TryGetValue(key, out var cached)) return cached;
            var pf = Resources.Load<GameObject>($"Models/{relativePath}");
            _photoPrefabCache[key] = pf;
            return pf;
        }

        public static bool TryGetPhotogrammetryMesh(string id, out Mesh mesh, out Material mat)
        {
            mesh = null; mat = null;
            if (!TryGetPhotogrammetryMeshMulti(id, out mesh, out Material[] mats) || mats == null || mats.Length == 0) return false;
            mat = mats[0];
            return mat != null;
        }

        public static bool TryGetPhotogrammetryMeshMulti(string id, out Mesh mesh, out Material[] mats)
        {
            mesh = null; mats = null;
            var pf = LoadPhotogrammetryPrefab(id);
            if (pf == null) return false;
            var mf = pf.GetComponentInChildren<MeshFilter>();
            var mr = pf.GetComponentInChildren<MeshRenderer>();
            if (mf == null || mf.sharedMesh == null || mr == null || mr.sharedMaterials == null || mr.sharedMaterials.Length == 0) return false;
            mesh = mf.sharedMesh;
            mats = mr.sharedMaterials;
            return true;
        }

        public static void EnsureLoaded()
        {
            if (_loaded) return;
            _loaded = true;

            LoadJson<MapsRoot>("Config/mapsConfig", r => Maps = r?.maps ?? new List<MapDef>());
            LoadJson<WeaponsRoot>("Config/weaponsConfig", r =>
            {
                Rifles = r?.rifles ?? new List<RifleDef>();
                Finishes = r?.finishes ?? new List<FinishDef>();
            });
            LoadJson<CamoRoot>("Config/camoConfig", r =>
            {
                CamoZones = r?.zones ?? new List<CamoZoneDef>();
                CamoPresets = r?.presets ?? new List<CamoPresetDef>();
            });

            LoadProfile();
        }

        private static void LoadJson<T>(string resourcePath, Action<T> onLoaded) where T : class
        {
            TextAsset ta = Resources.Load<TextAsset>(resourcePath);
            if (ta == null)
            {
                Debug.LogWarning($"[GameConfig] Missing Resources/{resourcePath}.json");
                return;
            }
            try
            {
                T data = JsonConvert.DeserializeObject<T>(ta.text);
                onLoaded(data);
            }
            catch (Exception ex)
            {
                Debug.LogError($"[GameConfig] Failed parsing {resourcePath}: {ex.Message}");
            }
        }

        public static MapDef GetMap(string id)
        {
            EnsureLoaded();
            foreach (var m in Maps) if (m.id == id) return m;
            return Maps.Count > 0 ? Maps[0] : new MapDef { id = "dense_forest", name = "Dense Forest" };
        }

        public static RifleDef GetRifle(string id)
        {
            EnsureLoaded();
            foreach (var r in Rifles) if (r.id == id) return r;
            return Rifles.Count > 0 ? Rifles[0] : new RifleDef { id = "m24", name = "M24 SWS" };
        }

        public static FinishDef GetFinish(string id)
        {
            EnsureLoaded();
            foreach (var f in Finishes) if (f.id == id) return f;
            return Finishes.Count > 0 ? Finishes[0] : new FinishDef { id = "standard", name = "Standard Matte", color = "#2f332e" };
        }

        public static CamoPresetDef GetCamo(string id)
        {
            EnsureLoaded();
            foreach (var c in CamoPresets) if (c.id == id) return c;
            return CamoPresets.Count > 0 ? CamoPresets[0] : new CamoPresetDef { id = "forest_moss", name = "Forest Moss" };
        }

        public static Color ParseHex(string hex, Color fallback)
        {
            if (string.IsNullOrEmpty(hex)) return fallback;
            return ColorUtility.TryParseHtmlString(hex, out Color c) ? c : fallback;
        }

        public static Texture2D LoadTexture(string baseName)
        {
            if (string.IsNullOrEmpty(baseName)) return null;
            if (baseName.EndsWith(".png", StringComparison.OrdinalIgnoreCase))
                baseName = baseName.Substring(0, baseName.Length - 4);
            if (_texCache.TryGetValue(baseName, out var cached)) return cached;
            var tex = Resources.Load<Texture2D>($"Textures/{baseName}");
            _texCache[baseName] = tex;
            return tex;
        }

        public static Material CloneTemplateMaterial(string templateName)
        {
            if (!_matTemplateCache.TryGetValue(templateName, out var tpl) || tpl == null)
            {
                tpl = Resources.Load<Material>($"Materials/{templateName}");
                _matTemplateCache[templateName] = tpl;
            }
            if (tpl != null) return new Material(tpl);

            // Fallback in Editor if template not built yet
            Shader sh = Shader.Find("HDRP/Lit");
            if (templateName.Contains("Terrain")) sh = Shader.Find("HDRP/TerrainLit");
            else if (templateName.Contains("Unlit")) sh = Shader.Find("HDRP/Unlit");
            if (sh == null) sh = Shader.Find("Standard");
            return new Material(sh);
        }

        public static Material CreatePBRMaterial(string surfaceBaseName, Color tint, float normalScale = 1.0f, float tiling = 1.0f, float smoothnessMax = 0.72f)
        {
            var mat = CloneTemplateMaterial("HDRP_Lit_Opaque");
            var alb = LoadTexture($"{surfaceBaseName}_albedo");
            var nrm = LoadTexture($"{surfaceBaseName}_normal");
            var msk = LoadTexture($"{surfaceBaseName}_mask");

            if (alb != null) mat.SetTexture("_BaseColorMap", alb);
            mat.SetColor("_BaseColor", tint);
            mat.SetVector("_BaseColorMap_ST", new Vector4(tiling, tiling, 0, 0));
            if (alb != null) mat.SetTextureScale("_BaseColorMap", new Vector2(tiling, tiling));

            if (nrm != null)
            {
                mat.SetTexture("_NormalMap", nrm);
                mat.SetTextureScale("_NormalMap", new Vector2(tiling, tiling));
                mat.SetFloat("_NormalScale", normalScale);
                mat.EnableKeyword("_NORMALMAP");
                mat.EnableKeyword("_NORMALMAP_TANGENT_SPACE");
            }
            if (msk != null)
            {
                mat.SetTexture("_MaskMap", msk);
                mat.SetTextureScale("_MaskMap", new Vector2(tiling, tiling));
                mat.EnableKeyword("_MASKMAP");
                mat.SetFloat("_SmoothnessRemapMin", 0.04f);
                mat.SetFloat("_SmoothnessRemapMax", smoothnessMax);
            }
            else
            {
                mat.SetFloat("_Smoothness", smoothnessMax * 0.45f);
            }
            mat.enableInstancing = true;
            return mat;
        }

        public static Material CreateFoliageMaterial(string cardBaseName, Color tint, float cutoff = 0.36f, float smoothness = 0.24f)
        {
            var mat = CloneTemplateMaterial("HDRP_Lit_Foliage");
            var tex = LoadTexture(cardBaseName);
            if (tex != null) mat.SetTexture("_BaseColorMap", tex);
            mat.SetColor("_BaseColor", tint);
            mat.SetFloat("_AlphaCutoffEnable", 1f);
            mat.SetFloat("_AlphaCutoff", cutoff);
            mat.SetFloat("_AlphaCutoffShadow", cutoff);
            mat.SetFloat("_DoubleSidedEnable", 1f);
            mat.SetFloat("_Smoothness", smoothness);
            mat.SetFloat("_Metallic", 0f);
            mat.EnableKeyword("_ALPHATEST_ON");
            mat.EnableKeyword("_DOUBLESIDED_ON");
            mat.enableInstancing = true;
            return mat;
        }

        public static Material CreateSolidColorMaterial(Color color, float smoothness = 0.35f, float metallic = 0f)
        {
            var mat = CloneTemplateMaterial("HDRP_Lit_Solid");
            mat.SetTexture("_BaseColorMap", null);
            mat.SetTexture("_NormalMap", null);
            mat.SetTexture("_MaskMap", null);
            mat.DisableKeyword("_NORMALMAP");
            mat.DisableKeyword("_NORMALMAP_TANGENT_SPACE");
            mat.DisableKeyword("_MASKMAP");
            mat.SetColor("_BaseColor", color);
            mat.SetFloat("_Smoothness", smoothness);
            mat.SetFloat("_Metallic", metallic);
            mat.enableInstancing = true;
            return mat;
        }

        public static LoadoutSlot ActiveLoadout
        {
            get
            {
                EnsureLoaded();
                if (Profile.slots.Count == 0) InitDefaultSlots(Profile);
                int idx = Mathf.Clamp(Profile.activeSlot, 0, Profile.slots.Count - 1);
                return Profile.slots[idx];
            }
        }

        private static string ProfilePath => Path.Combine(Application.persistentDataPath, "ghillie_wars_profile.json");

        private static void InitDefaultSlots(PlayerProfile p)
        {
            p.slots = new List<LoadoutSlot>
            {
                new LoadoutSlot
                {
                    name = "Forest Recon",
                    camo = CamoLoadout.ForMap("dense_forest"),
                    rifleId = "m24", foliageWrap = false, suppressor = true, bipod = true, finishId = "standard"
                },
                new LoadoutSlot
                {
                    name = "Countryside Marksman",
                    camo = CamoLoadout.ForMap("meadow_countryside"),
                    rifleId = "vz54", foliageWrap = false, suppressor = false, bipod = true, finishId = "standard"
                },
                new LoadoutSlot
                {
                    name = "Alpine Ghost",
                    camo = CamoLoadout.ForMap("snow_mountain"),
                    rifleId = "m40a3", foliageWrap = true, suppressor = true, bipod = true, finishId = "standard"
                }
            };
        }

        public static void LoadProfile()
        {
            try
            {
                if (File.Exists(ProfilePath))
                {
                    Profile = JsonConvert.DeserializeObject<PlayerProfile>(File.ReadAllText(ProfilePath));
                }
            }
            catch { Profile = null; }

            if (Profile == null)
            {
                Profile = new PlayerProfile();
                InitDefaultSlots(Profile);
            }
            if (Profile.slots == null || Profile.slots.Count < 3) InitDefaultSlots(Profile);
            if (Profile.settings == null) Profile.settings = new GraphicsSettingsData();
            if (Profile.settings.keys == null) Profile.settings.keys = new KeybindConfig();
        }

        public static void SaveProfile()
        {
            if (Profile == null) return;
            try
            {
                File.WriteAllText(ProfilePath, JsonConvert.SerializeObject(Profile, Formatting.Indented));
            }
            catch (Exception ex)
            {
                Debug.LogWarning($"[GameConfig] Could not save profile: {ex.Message}");
            }
        }

        public static void RecordKill(float distMeters, bool headshot)
        {
            EnsureLoaded();
            Profile.totalKills++;
            if (headshot) Profile.totalHeadshots++;
            Profile.sumKillDistance += distMeters;
            if (distMeters > Profile.longestKill) Profile.longestKill = distMeters;
            int gain = 120 + (headshot ? 80 : 0) + Mathf.RoundToInt(distMeters * 0.5f);
            AddXp(gain);

            if (distMeters >= 180f) UnlockAchievement("Long Shot (180m+)");
            if (distMeters >= 1500f) UnlockAchievement("1-Mile Marksman");
            if (headshot) UnlockAchievement("Silent Surgeon");
            SaveProfile();
        }

        public static void RecordMatch(string mapId, string mode, int kills, int deaths, float longest, bool won)
        {
            EnsureLoaded();
            Profile.matchesPlayed++;
            Profile.totalDeaths += deaths;
            if (won) Profile.wins++;
            AddXp(won ? 350 : 125);
            Profile.history.Insert(0, new MatchHistoryEntry
            {
                date = DateTime.Now.ToString("yyyy-MM-dd HH:mm"),
                mapId = mapId,
                mode = mode,
                kills = kills,
                deaths = deaths,
                longestShot = Mathf.Round(longest),
                victory = won
            });
            if (Profile.history.Count > 25) Profile.history.RemoveRange(25, Profile.history.Count - 25);
            SaveProfile();
        }

        public static void AddXp(int amount)
        {
            Profile.xp += Mathf.Max(0, amount);
            while (Profile.xp >= XpForLevel(Profile.level + 1))
            {
                Profile.level++;
            }
        }

        public static int XpForLevel(int lvl) => (lvl - 1) * (lvl - 1) * 220;

        public static void UnlockAchievement(string name)
        {
            if (!Profile.unlockedAchievements.Contains(name))
                Profile.unlockedAchievements.Add(name);
        }

        public static string ModeToServerString(GameModeType mode)
        {
            switch (mode)
            {
                case GameModeType.BattleRoyale: return "battle_royale";
                case GameModeType.TeamSnipers: return "team_snipers";
                case GameModeType.HideSeek: return "hide_seek";
                case GameModeType.Deathmatch: return "deathmatch";
                case GameModeType.TargetHunt: return "target_hunt";
                default: return "battle_royale";
            }
        }

        public static GameModeType ServerStringToMode(string s)
        {
            switch (s)
            {
                case "team_snipers": return GameModeType.TeamSnipers;
                case "hide_seek": return GameModeType.HideSeek;
                case "deathmatch": return GameModeType.Deathmatch;
                case "target_hunt": return GameModeType.TargetHunt;
                default: return GameModeType.BattleRoyale;
            }
        }
    }
}
