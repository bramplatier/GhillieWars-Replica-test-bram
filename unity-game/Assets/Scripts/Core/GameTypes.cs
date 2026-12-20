using System;
using System.Collections.Generic;
using UnityEngine;

namespace GhillieWars
{
    public enum Stance { Stand, Crouch, Kneel, Prone }
    public enum WeatherType { Clear, Overcast, Mist, Rain, HeavyRain, Snow }
    public enum TimeOfDayType { Morning, Day, Overcast, Dusk, Night }
    public enum GameModeType { BattleRoyale, TeamSnipers, HideSeek, Deathmatch, TargetHunt, ShootingRange }
    public enum AppScreen { MainMenu, Playing, Customize, Pause, MatchOver, Settings }
    public enum AIDifficulty { Recruit, Marksman, Ghost }

    [Serializable]
    public class KeybindConfig
    {
        public KeyCode crouch = KeyCode.C;
        public KeyCode kneel = KeyCode.X;
        public KeyCode prone = KeyCode.Z;
        public KeyCode reload = KeyCode.R;
        public KeyCode binoculars = KeyCode.B;
        public KeyCode nvg = KeyCode.N;
        public KeyCode thirdPerson = KeyCode.F5;
        public KeyCode rollLeft = KeyCode.Q;
        public KeyCode rollRight = KeyCode.E;
    }

    [Serializable]
    public class GraphicsSettingsData
    {
        public int qualityTier = 2; // 0=Low, 1=Medium, 2=High, 3=Ultra
        public float fov = 68f;
        public float mouseSensitivity = 1.0f;
        public float masterVolume = 0.85f;
        public float foliageDensity = 1.0f;
        public bool audioOcclusion = true;
        public bool enableSSGI = false; // Opt-in in Settings/Ultra (keeps default High at 120+ FPS!)
        public bool dynamicUpscaling = false; // Cross-platform HDRP Dynamic Resolution (STP / FSR2)
        public AIDifficulty aiDifficulty = AIDifficulty.Marksman;
        public KeybindConfig keys = new KeybindConfig();
    }

    [Serializable]
    public class TrinketDef
    {
        public string id;
        public string name;
        public float x;
        public float z;
        public string hint;
    }

    [Serializable]
    public class MapDef
    {
        public string id;
        public string name;
        public string subtitle;
        public float size = 360f;
        public float playableRadius = 165f;
        public string defaultCamo = "dry_grass";
        public string defaultSurface = "dry_grass";
        public string defaultTime = "day";
        public float fogDensity = 0.0038f;
        public float waterLevel = -2.2f;
        public bool hasWaterfall;
        public bool hasSnowfall;
        public int grassDensity = 32000;
        public int treeCount = 200;
        public float windSpeed = 2.0f;
        public string skyTop = "#5288c4";
        public string skyHorizon = "#d2e0e5";
        public string fogColor = "#c3d2d1";
        public string ambientColor = "#b8c7b6";
        public string sunColor = "#fff5dc";
        public float sunIntensity = 2.75f;
        public List<TrinketDef> trinkets = new List<TrinketDef>();
    }

    [Serializable]
    public class MapsRoot { public List<MapDef> maps = new List<MapDef>(); }

    [Serializable]
    public class RifleDef
    {
        public string id;
        public string name;
        public string action = "bolt";
        public int unlockLevel = 1;
        public string description;
        public float muzzleVelocity = 790f;
        public int magSize = 5;
        public int reserveAmmo = 30;
        public float boltTime = 1.15f;
        public float reloadTime = 2.4f;
        public float headDamage = 100f;
        public float torsoDamage = 92f;
        public float limbDamage = 56f;
        public float swayMultiplier = 1.0f;
        public float recoilPitch = 0.022f;
        public float length = 1.14f;
        public string stockColor = "#3c4038";
        public string metalColor = "#232628";
        public bool integratedSuppressor;
    }

    [Serializable]
    public class FinishDef
    {
        public string id;
        public string name;
        public int unlockRifleLevel;
        public string color = "#2f332e";
    }

    [Serializable]
    public class WeaponsRoot
    {
        public List<RifleDef> rifles = new List<RifleDef>();
        public List<FinishDef> finishes = new List<FinishDef>();
    }

    [Serializable]
    public class CamoZoneDef
    {
        public string id;
        public string label;
        public float weight;
    }

    [Serializable]
    public class CamoPresetDef
    {
        public string id;
        public string name;
        public string shortName;
        public string description;
        public string style = "ghillie";
        public string tuftTexture = "grass_tuft.png";
        public string surfaceTexture = "terrain_forest.png";
        public string primaryColor = "#4f6834";
        public string secondaryColor = "#3c5028";
        public string accentColor = "#6f8642";
        public Dictionary<string, float> affinities = new Dictionary<string, float>();

        public float GetAffinity(string surface)
        {
            if (affinities != null && !string.IsNullOrEmpty(surface) && affinities.TryGetValue(surface, out float v))
                return v;
            return 0.4f;
        }
    }

    [Serializable]
    public class CamoRoot
    {
        public List<CamoZoneDef> zones = new List<CamoZoneDef>();
        public List<CamoPresetDef> presets = new List<CamoPresetDef>();
    }

    [Serializable]
    public class CamoLoadout
    {
        public string head = "dry_grass";
        public string body = "dry_grass";
        public string hands = "dry_grass";
        public string legs = "forest_moss";
        public string feet = "forest_dirt";

        public CamoLoadout Clone() => new CamoLoadout
        {
            head = head, body = body, hands = hands, legs = legs, feet = feet
        };

        public string GetZone(string zoneId)
        {
            switch (zoneId)
            {
                case "head": return head;
                case "body": return body;
                case "hands": return hands;
                case "legs": return legs;
                case "feet": return feet;
                default: return body;
            }
        }

        public void SetZone(string zoneId, string presetId)
        {
            switch (zoneId)
            {
                case "head": head = presetId; break;
                case "body": body = presetId; break;
                case "hands": hands = presetId; break;
                case "legs": legs = presetId; break;
                case "feet": feet = presetId; break;
            }
        }

        public static CamoLoadout ForMap(string mapId)
        {
            switch (mapId)
            {
                case "snow_mountains":
                    return new CamoLoadout { head = "snow", body = "snow", hands = "snow", legs = "snow", feet = "stone" };
                case "meadows":
                    return new CamoLoadout { head = "meadow_grass", body = "meadow_grass", hands = "meadow_grass", legs = "meadow_grass", feet = "forest_dirt" };
                case "factory_desert":
                    return new CamoLoadout { head = "concrete", body = "concrete", hands = "stone", legs = "concrete", feet = "rust" };
                case "coast_dunes":
                    return new CamoLoadout { head = "sand", body = "dry_grass", hands = "sand", legs = "sand", feet = "sand" };
                case "destroyed_city":
                    return new CamoLoadout { head = "urban_rubble", body = "urban_rubble", hands = "concrete", legs = "urban_rubble", feet = "stone" };
                case "swamp":
                    return new CamoLoadout { head = "forest_moss", body = "mud_bark", hands = "forest_moss", legs = "mud_bark", feet = "mud_bark" };
                case "rocky_mountains":
                    return new CamoLoadout { head = "stone", body = "stone", hands = "stone", legs = "forest_dirt", feet = "stone" };
                default:
                    return new CamoLoadout { head = "bramble_brush", body = "forest_moss", hands = "bramble_brush", legs = "forest_moss", feet = "mud_bark" };
            }
        }
    }

    [Serializable]
    public class LoadoutSlot
    {
        public string name = "Woodland Recon";
        public CamoLoadout camo = new CamoLoadout();
        public string rifleId = "m24";
        public bool foliageWrap = true;
        public bool suppressor = true;
        public bool bipod = true;
        public string finishId = "standard";
    }

    [Serializable]
    public class MatchHistoryEntry
    {
        public string date;
        public string mapId;
        public string mode;
        public int kills;
        public int deaths;
        public float longestShot;
        public bool victory;
    }

    [Serializable]
    public class PlayerProfile
    {
        public string callsign = "GHOST-1";
        public int xp = 0;
        public int level = 1;
        public int totalKills = 0;
        public int totalHeadshots = 0;
        public int totalDeaths = 0;
        public int shotsFired = 0;
        public int shotsHit = 0;
        public int matchesPlayed = 0;
        public int wins = 0;
        public float longestKill = 0f;
        public float sumKillDistance = 0f;
        public int activeSlot = 0;
        public List<LoadoutSlot> slots = new List<LoadoutSlot>();
        public List<string> unlockedAchievements = new List<string>();
        public List<MatchHistoryEntry> history = new List<MatchHistoryEntry>();
        public GraphicsSettingsData settings = new GraphicsSettingsData();
    }

    public struct ConcealmentBreakdown
    {
        public float total;          // 0..0.94
        public float camoAffinity;   // 0..1
        public float foliageCover;   // 0..1
        public float postureFactor;  // 0..1
        public float movementPenalty;// 0..1
        public float lightShade;     // 0..1
        public float skylinePenalty; // 0..1
        public string surface;
        public string stateLabel;    // "HIDDEN", "PARTIAL", "EXPOSED"
    }

    public struct SniperInteractionState
    {
        public Vector3 position;
        public Vector3 velocity;
        public Stance stance;
        public bool active;
    }

    public struct SmokeCloud
    {
        public Vector3 center;
        public float radius;
        public float remaining;
        public float maxDuration;
        public GameObject root;
    }

    public struct SoundPing
    {
        public Vector3 worldPos;
        public float strength;
        public float timeLeft;
        public bool isGunshot;
    }

    public struct KillFeedItem
    {
        public string text;
        public Color color;
        public float timeLeft;
    }

    public struct RosterEntry
    {
        public string id;
        public string name;
        public bool ready;
        public bool isHost;
        public bool alive;
        public int kills;
        public int deaths;
        public int roundWins;
        public int team;
        public string role;
        public bool disconnected;
        public CamoLoadout camoLoadout;
    }

    public struct LadderVolume
    {
        public Vector3 bottom;
        public float height;
        public Vector3 facingNormal;
    }

    public struct CoverLedge
    {
        public Vector3 position;
        public Vector3 normal;
        public float width;
        public float topY;
    }

    public struct SolidObstacle
    {
        public Vector3 center;
        public float radius;
        public float height;
        public string surface;
    }
}
