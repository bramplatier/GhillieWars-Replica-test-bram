using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace GhillieWars
{
    public class TacticalUIManager : MonoBehaviour
    {
        private GameBootstrap _game;
        private Texture2D _whiteTex;
        private Texture2D _panelBgTex;
        private Texture2D _cardBgTex;
        private Texture2D _accentTex;
        private Texture2D _blackTex;
        private Texture2D _scopeVignette;
        private Texture2D _scopeOpticGlass;

        private GUIStyle _titleStyle, _h2Style, _bodyStyle, _smallStyle, _btnStyle, _btnActiveStyle, _hudBoldStyle, _centerHudStyle;
        private bool _stylesBuilt;

        private int _menuTab; // 0=Deploy, 1=5P Online, 2=Stats, 3=Settings
        private string _joinCodeInput = "";
        private string _serverUrlInput = "ws://localhost:3001/ws";
        private string _chatInput = "";
        private bool _chatOpen;
        private string _selectedZone = "body";
        private string _rebindingKey;

        public void Bind(GameBootstrap game)
        {
            _game = game;
            _whiteTex = MakeSolid(Color.white);
            _panelBgTex = MakeSolid(new Color(0.055f, 0.068f, 0.058f, 0.90f));
            _cardBgTex = MakeSolid(new Color(0.10f, 0.125f, 0.105f, 0.92f));
            _accentTex = MakeSolid(new Color(0.42f, 0.56f, 0.26f, 0.96f));
            _blackTex = MakeSolid(new Color(0.01f, 0.012f, 0.01f, 1f));
            _scopeVignette = GameConfig.LoadTexture("scope_vignette");
            _scopeOpticGlass = GameConfig.LoadTexture("scope_optic_glass");
        }

        private static Texture2D MakeSolid(Color c)
        {
            var t = new Texture2D(2, 2);
            t.SetPixels(new[] { c, c, c, c });
            t.Apply();
            return t;
        }

        private void EnsureStyles()
        {
            if (_stylesBuilt) return;
            _stylesBuilt = true;

            _titleStyle = new GUIStyle(GUI.skin.label) { fontSize = 30, fontStyle = FontStyle.Bold, normal = { textColor = new Color(0.92f, 0.95f, 0.86f) } };
            _h2Style = new GUIStyle(GUI.skin.label) { fontSize = 15, fontStyle = FontStyle.Bold, normal = { textColor = new Color(0.76f, 0.88f, 0.62f) } };
            _bodyStyle = new GUIStyle(GUI.skin.label) { fontSize = 13, wordWrap = true, normal = { textColor = new Color(0.88f, 0.90f, 0.86f) } };
            _smallStyle = new GUIStyle(GUI.skin.label) { fontSize = 11, normal = { textColor = new Color(0.72f, 0.76f, 0.70f) } };
            _hudBoldStyle = new GUIStyle(GUI.skin.label) { fontSize = 14, fontStyle = FontStyle.Bold, normal = { textColor = new Color(0.94f, 0.96f, 0.90f) } };
            _centerHudStyle = new GUIStyle(_hudBoldStyle) { alignment = TextAnchor.MiddleCenter };

            _btnStyle = new GUIStyle(GUI.skin.button)
            {
                fontSize = 13, fontStyle = FontStyle.Bold,
                normal = { background = _cardBgTex, textColor = new Color(0.90f, 0.93f, 0.86f) },
                hover = { background = _accentTex, textColor = Color.white },
                active = { background = _accentTex, textColor = Color.white }
            };
            _btnActiveStyle = new GUIStyle(_btnStyle)
            {
                normal = { background = _accentTex, textColor = Color.white }
            };
        }

        private void Update()
        {
            if (_game == null) return;
            if (_game.CurrentScreen == AppScreen.Playing && Input.GetKeyDown(KeyCode.Return))
            {
                if (_chatOpen)
                {
                    if (!string.IsNullOrWhiteSpace(_chatInput))
                    {
                        UnityMultiplayerClient.Instance?.SendChat(_chatInput);
                        _game.PushKillFeed($"[{GameConfig.Profile.callsign}] {_chatInput}", new Color(0.75f, 0.92f, 1f));
                    }
                    _chatInput = "";
                    _chatOpen = false;
                    Cursor.lockState = CursorLockMode.Locked;
                    Cursor.visible = false;
                    if (_game.LocalPlayer != null) _game.LocalPlayer.InputEnabled = true;
                }
                else
                {
                    _chatOpen = true;
                    Cursor.lockState = CursorLockMode.None;
                    Cursor.visible = true;
                    if (_game.LocalPlayer != null) _game.LocalPlayer.InputEnabled = false;
                }
            }
        }

        private void OnGUI()
        {
            if (_game == null) return;
            EnsureStyles();

            switch (_game.CurrentScreen)
            {
                case AppScreen.MainMenu: DrawMainMenu(); break;
                case AppScreen.Customize: DrawCustomizeUI(); break;
                case AppScreen.Playing: DrawPlayingHUD(); break;
                case AppScreen.Pause: DrawPlayingHUD(); DrawPauseOverlay(); break;
                case AppScreen.MatchOver: DrawPlayingHUD(); DrawMatchOverOverlay(); break;
            }
        }

        private void DrawMainMenu()
        {
            float w = Screen.width, h = Screen.height;
            float panelW = Mathf.Min(540f, w * 0.44f);
            Rect panel = new Rect(28f, 24f, panelW, h - 48f);
            GUI.DrawTexture(panel, _panelBgTex);
            DrawBorder(panel, new Color(0.45f, 0.56f, 0.34f, 0.65f));

            GUILayout.BeginArea(new Rect(panel.x + 16f, panel.y + 12f, panel.width - 32f, panel.height - 24f));
            GUILayout.Label("GHILLIE WARS", _titleStyle);
            GUILayout.Label("UNITY 6 HDRP  ·  WINDOWS DX12 & LINUX OMARCHY VULKAN  ·  5P SNIPER", _smallStyle);
            GUILayout.Space(6);

            GUILayout.BeginHorizontal();
            if (GUILayout.Button("SOLO", _menuTab == 0 ? _btnActiveStyle : _btnStyle, GUILayout.Height(26))) _menuTab = 0;
            if (GUILayout.Button("5P ONLINE", _menuTab == 1 ? _btnActiveStyle : _btnStyle, GUILayout.Height(26))) _menuTab = 1;
            if (GUILayout.Button("STUDIO", _btnStyle, GUILayout.Height(26))) _game.OpenCustomizeStudio();
            if (GUILayout.Button("SETTINGS", _menuTab == 3 ? _btnActiveStyle : _btnStyle, GUILayout.Height(26))) _menuTab = 3;
            if (GUILayout.Button("STATS", _menuTab == 2 ? _btnActiveStyle : _btnStyle, GUILayout.Height(26))) _menuTab = 2;
            GUILayout.EndHorizontal();
            GUILayout.Space(8);

            if (_menuTab == 0) DrawDeployTab();
            else if (_menuTab == 1) DrawOnlineLobbyTab();
            else if (_menuTab == 3) DrawSettingsTab();
            else DrawStatsTab();

            GUILayout.FlexibleSpace();
            GUILayout.Label("Controls: WASD Move · C Crouch · X Kneel · Z Prone · Q/E Roll · Space Vault · RMB Scope · V/Scroll Zoom · [/] Zero · Shift Breath · 3 Stone · 4 Smoke · N NVG · F5 3rd-Person", _smallStyle);
            GUILayout.EndArea();

            // Live Loadout Badge top-right
            var slot = GameConfig.ActiveLoadout;
            Rect badge = new Rect(w - 300f, 24f, 272f, 96f);
            GUI.DrawTexture(badge, _panelBgTex);
            DrawBorder(badge, new Color(0.45f, 0.56f, 0.34f, 0.55f));
            GUILayout.BeginArea(new Rect(badge.x + 12f, badge.y + 10f, badge.width - 24f, badge.height - 20f));
            GUILayout.Label($"{GameConfig.Profile.callsign}  ·  LVL {GameConfig.Profile.level}", _h2Style);
            GUILayout.Label($"Loadout: {slot.name} ({GameConfig.GetRifle(slot.rifleId).name})", _smallStyle);
            GUILayout.Label($"Ghillie: {GameConfig.GetCamo(slot.camo.head).shortName} / {GameConfig.GetCamo(slot.camo.body).shortName} / {GameConfig.GetCamo(slot.camo.legs).shortName}", _smallStyle);
            GUILayout.EndArea();
        }

        private void DrawDeployTab()
        {
            GUILayout.Label("MAP SELECTION  ·  3 HAND-CRAFTED TACTICAL MAPS", _h2Style);
            foreach (var m in GameConfig.Maps)
            {
                bool sel = _game.SelectedMapId == m.id;
                if (GUILayout.Button(sel ? $"▶  {m.name.ToUpperInvariant()}" : m.name, sel ? _btnActiveStyle : _btnStyle, GUILayout.Height(30)))
                {
                    _game.SelectedMapId = m.id;
                    _game.PreviewMenuBackdrop(m.id);
                }
            }
            var curMap = GameConfig.GetMap(_game.SelectedMapId);
            GUILayout.Label(curMap.subtitle, _smallStyle);
            GUILayout.Space(6);

            GUILayout.Label("GAME MODE (5-PLAYER TACTICAL)", _h2Style);
            GameModeType[] modes = { GameModeType.BattleRoyale, GameModeType.TeamSnipers, GameModeType.HideSeek, GameModeType.Deathmatch, GameModeType.TargetHunt };
            string[] modeNames = { "Sniper Hunt (BR 1-Life)", "Team Snipers (2v3)", "Hide & Seek", "Deathmatch", "Target Hunt" };
            for (int i = 0; i < modes.Length; i += 2)
            {
                GUILayout.BeginHorizontal();
                for (int j = 0; j < 2 && i + j < modes.Length; j++)
                {
                    bool sel = _game.SelectedMode == modes[i + j];
                    if (GUILayout.Button(modeNames[i + j], sel ? _btnActiveStyle : _btnStyle, GUILayout.Height(24)))
                    {
                        _game.SelectedMode = modes[i + j];
                    }
                }
                GUILayout.EndHorizontal();
            }
            GUILayout.Space(6);

            GUILayout.Label("TIME OF DAY & WEATHER", _h2Style);
            GUILayout.BeginHorizontal();
            foreach (TimeOfDayType t in System.Enum.GetValues(typeof(TimeOfDayType)))
            {
                if (GUILayout.Button(t.ToString(), _game.SelectedTime == t ? _btnActiveStyle : _btnStyle, GUILayout.Height(21)))
                {
                    _game.SelectedTime = t;
                    _game.PreviewMenuBackdrop(_game.SelectedMapId);
                }
            }
            GUILayout.EndHorizontal();
            GUILayout.BeginHorizontal();
            foreach (WeatherType wt in System.Enum.GetValues(typeof(WeatherType)))
            {
                if (GUILayout.Button(wt.ToString(), _game.SelectedWeather == wt ? _btnActiveStyle : _btnStyle, GUILayout.Height(21)))
                {
                    _game.SelectedWeather = wt;
                    _game.PreviewMenuBackdrop(_game.SelectedMapId);
                }
            }
            GUILayout.EndHorizontal();

            GUILayout.Space(4);
            GUILayout.Label("UTILITY AI DIFFICULTY", _h2Style);
            GUILayout.BeginHorizontal();
            foreach (AIDifficulty d in System.Enum.GetValues(typeof(AIDifficulty)))
            {
                if (GUILayout.Button(d.ToString().ToUpperInvariant(), GameConfig.Profile.settings.aiDifficulty == d ? _btnActiveStyle : _btnStyle, GUILayout.Height(22)))
                {
                    GameConfig.Profile.settings.aiDifficulty = d;
                    GameConfig.SaveProfile();
                }
            }
            GUILayout.EndHorizontal();

            GUILayout.Space(6);
            if (GUILayout.Button("DEPLOY INTO MATCH (5 SNIPERS)", _btnActiveStyle, GUILayout.Height(34)))
            {
                _game.StartSoloMatch();
            }
        }

        private void DrawOnlineLobbyTab()
        {
            var mp = UnityMultiplayerClient.Instance;
            GUILayout.Label($"5-PLAYER ONLINE MULTIPLAYER  ({mp?.StatusText ?? "Offline"})", _h2Style);
            GUILayout.BeginHorizontal();
            _serverUrlInput = GUILayout.TextField(_serverUrlInput, GUILayout.Height(26));
            if (GUILayout.Button(mp != null && mp.IsConnected ? "REFRESH" : "CONNECT", _btnActiveStyle, GUILayout.Width(95), GUILayout.Height(26)))
            {
                if (mp != null && mp.IsConnected) mp.RequestRoomList();
                else mp?.Connect(_serverUrlInput);
            }
            GUILayout.EndHorizontal();
            GUILayout.Space(6);

            if (mp != null && mp.IsConnected)
            {
                if (string.IsNullOrEmpty(mp.RoomCode))
                {
                    GUILayout.BeginHorizontal();
                    if (GUILayout.Button("CREATE 5P ROOM", _btnActiveStyle, GUILayout.Height(30)))
                        mp.CreateRoom(GameConfig.Profile.callsign, _game.SelectedMapId, _game.SelectedMode, _game.SelectedTime, _game.SelectedWeather, 5, true);
                    _joinCodeInput = GUILayout.TextField(_joinCodeInput, 8, GUILayout.Width(96), GUILayout.Height(30));
                    if (GUILayout.Button("JOIN CODE", _btnStyle, GUILayout.Width(95), GUILayout.Height(30)))
                        mp.JoinRoom(_joinCodeInput, GameConfig.Profile.callsign);
                    GUILayout.EndHorizontal();

                    GUILayout.Space(8);
                    GUILayout.Label($"SERVER BROWSER ({mp.AvailableRooms.Count} rooms)", _h2Style);
                    foreach (var r in mp.AvailableRooms)
                    {
                        string code = r.Value<string>("code");
                        string rName = r.Value<string>("name");
                        int pc = r.Value<int>("playerCount");
                        int maxP = r.Value<int>("maxPlayers");
                        GUILayout.BeginHorizontal();
                        GUILayout.Label($"{rName} [{code}]  {pc}/{maxP}  ({r.Value<string>("mapId")})", _bodyStyle);
                        if (GUILayout.Button("JOIN", _btnStyle, GUILayout.Width(64))) mp.JoinRoom(code, GameConfig.Profile.callsign);
                        GUILayout.EndHorizontal();
                    }
                }
                else
                {
                    GUILayout.Label($"ROOM CODE: {mp.RoomCode}  ·  {(mp.IsHost ? "YOU ARE HOST" : "SQUAD MEMBER")}", _h2Style);
                    foreach (var p in mp.Roster)
                    {
                        string tag = p.isHost ? "[HOST] " : "";
                        string st = p.ready ? "READY" : "WAITING";
                        GUILayout.Label($"  {tag}{p.name}  —  {st}  (K:{p.kills} D:{p.deaths})", _bodyStyle);
                    }
                    GUILayout.Space(8);
                    GUILayout.BeginHorizontal();
                    if (GUILayout.Button("TOGGLE READY", _btnStyle, GUILayout.Height(30))) mp.SetReady(true);
                    if (mp.IsHost && GUILayout.Button("START 5P MATCH", _btnActiveStyle, GUILayout.Height(30))) mp.StartMatch();
                    if (GUILayout.Button("LEAVE", _btnStyle, GUILayout.Width(72), GUILayout.Height(30))) mp.LeaveRoom();
                    GUILayout.EndHorizontal();
                }
            }
            else
            {
                GUILayout.Label("Start the included 5-player server via host-5p.bat (ws://localhost:3001/ws), then click CONNECT.", _smallStyle);
            }
        }

        private void DrawStatsTab()
        {
            var p = GameConfig.Profile;
            GUILayout.Label("CAREER DOSSIER (FAIR PROGRESSION · ZERO PAY-TO-WIN)", _h2Style);
            GUILayout.BeginHorizontal();
            GUILayout.Label("Callsign:", _bodyStyle, GUILayout.Width(70));
            p.callsign = GUILayout.TextField(p.callsign, 18, GUILayout.Width(180));
            if (GUILayout.Button("SAVE", _btnStyle, GUILayout.Width(64))) GameConfig.SaveProfile();
            GUILayout.EndHorizontal();

            float hsRate = p.totalKills > 0 ? (100f * p.totalHeadshots / p.totalKills) : 0f;
            float avgDist = p.totalKills > 0 ? (p.sumKillDistance / p.totalKills) : 0f;
            float winRate = p.matchesPlayed > 0 ? (100f * p.wins / p.matchesPlayed) : 0f;
            float accRate = p.shotsFired > 0 ? (100f * p.shotsHit / p.shotsFired) : 0f;

            GUILayout.Label($"Level {p.level}  ({p.xp} XP)", _bodyStyle);
            GUILayout.Label($"Eliminations: {p.totalKills}   |   Accuracy: {accRate:F0}% ({p.shotsHit}/{p.shotsFired})   |   Headshot: {hsRate:F0}%", _bodyStyle);
            GUILayout.Label($"Longest Kill: {p.longestKill:F0}m   |   Avg Dist: {avgDist:F0}m   |   Win Rate: {winRate:F0}% ({p.wins}/{p.matchesPlayed})", _bodyStyle);

            GUILayout.Space(8);
            GUILayout.Label($"ACHIEVEMENTS ({p.unlockedAchievements.Count})", _h2Style);
            if (p.unlockedAchievements.Count == 0) GUILayout.Label("No ribbons unlocked yet — score a headshot or 180m+ kill!", _smallStyle);
            else foreach (var a in p.unlockedAchievements) GUILayout.Label($"  ★ {a}", _smallStyle);

            GUILayout.Space(8);
            GUILayout.Label("RECENT MATCH HISTORY", _h2Style);
            int show = Mathf.Min(5, p.history.Count);
            for (int i = 0; i < show; i++)
            {
                var h = p.history[i];
                GUILayout.Label($"  {h.date} · {h.mapId} · {(h.victory ? "WIN" : "LOSS")} · {h.kills}K/{h.deaths}D · Max {h.longestShot:F0}m", _smallStyle);
            }
        }

        private void DrawSettingsTab()
        {
            var s = GameConfig.Profile.settings;
            GUILayout.Label("GRAPHICS & AUDIO SETTINGS (WINDOWS DX12 · LINUX OMARCHY VULKAN)", _h2Style);
            GUILayout.Space(6);

            GUILayout.Label("HDRP GRAPHICS QUALITY PRESET", _bodyStyle);
            string[] tiers = { "LOW", "MEDIUM", "HIGH", "ULTRA" };
            GUILayout.BeginHorizontal();
            for (int i = 0; i < tiers.Length; i++)
            {
                if (GUILayout.Button(tiers[i], s.qualityTier == i ? _btnActiveStyle : _btnStyle, GUILayout.Height(28)))
                {
                    s.qualityTier = i;
                    HDRPWeatherController.Instance?.ApplyGraphicsQuality(i);
                    GameConfig.SaveProfile();
                }
            }
            GUILayout.EndHorizontal();
            GUILayout.Space(8);

            GUILayout.Label($"Field of View: {s.fov:F0}°", _bodyStyle);
            s.fov = GUILayout.HorizontalSlider(s.fov, 58f, 85f);

            GUILayout.Label($"Mouse Sensitivity: {s.mouseSensitivity:F2}x", _bodyStyle);
            s.mouseSensitivity = GUILayout.HorizontalSlider(s.mouseSensitivity, 0.4f, 2.5f);

            GUILayout.Label($"Master Audio Volume: {Mathf.RoundToInt(s.masterVolume * 100f)}%", _bodyStyle);
            s.masterVolume = GUILayout.HorizontalSlider(s.masterVolume, 0f, 1f);
            AudioListener.volume = s.masterVolume;

            GUILayout.Space(6);
            GUILayout.BeginHorizontal();
            if (GUILayout.Button($"HDRP SSGI: {(s.enableSSGI ? "ON" : "OFF")}", s.enableSSGI ? _btnActiveStyle : _btnStyle, GUILayout.Height(26)))
            {
                s.enableSSGI = !s.enableSSGI;
                HDRPWeatherController.Instance?.ApplyGraphicsQuality(s.qualityTier);
                GameConfig.SaveProfile();
            }
            if (GUILayout.Button($"Dynamic Upscaling: {(s.dynamicUpscaling ? "ON" : "OFF")}", s.dynamicUpscaling ? _btnActiveStyle : _btnStyle, GUILayout.Height(26)))
            {
                s.dynamicUpscaling = !s.dynamicUpscaling;
                HDRPWeatherController.Instance?.ApplyGraphicsQuality(s.qualityTier);
                GameConfig.SaveProfile();
            }
            if (GUILayout.Button($"Audio Occlusion: {(s.audioOcclusion ? "ON" : "OFF")}", s.audioOcclusion ? _btnActiveStyle : _btnStyle, GUILayout.Height(26)))
            {
                s.audioOcclusion = !s.audioOcclusion;
                GameConfig.SaveProfile();
            }
            GUILayout.EndHorizontal();

            GUILayout.Space(8);
            GUILayout.Label("KEYBINDINGS (CLICK TO REBIND)", _h2Style);
            if (!string.IsNullOrEmpty(_rebindingKey) && Event.current.type == EventType.KeyDown && Event.current.keyCode != KeyCode.None)
            {
                var kc = Event.current.keyCode;
                if (kc != KeyCode.Escape)
                {
                    if (_rebindingKey == "crouch") s.keys.crouch = kc;
                    else if (_rebindingKey == "kneel") s.keys.kneel = kc;
                    else if (_rebindingKey == "prone") s.keys.prone = kc;
                    else if (_rebindingKey == "reload") s.keys.reload = kc;
                    else if (_rebindingKey == "nvg") s.keys.nvg = kc;
                    else if (_rebindingKey == "bino") s.keys.binoculars = kc;
                    GameConfig.SaveProfile();
                }
                _rebindingKey = null;
            }
            GUILayout.BeginHorizontal();
            KeyButton("Crouch", "crouch", s.keys.crouch);
            KeyButton("Kneel", "kneel", s.keys.kneel);
            KeyButton("Prone", "prone", s.keys.prone);
            GUILayout.EndHorizontal();
            GUILayout.BeginHorizontal();
            KeyButton("Reload", "reload", s.keys.reload);
            KeyButton("Binoculars", "bino", s.keys.binoculars);
            KeyButton("NVG", "nvg", s.keys.nvg);
            GUILayout.EndHorizontal();

            GUILayout.Space(8);
            if (GUILayout.Button("SAVE & APPLY SETTINGS", _btnActiveStyle, GUILayout.Height(30)))
            {
                HDRPWeatherController.Instance?.ApplyGraphicsQuality(s.qualityTier);
                AudioListener.volume = s.masterVolume;
                GameConfig.SaveProfile();
            }
        }

        private void KeyButton(string label, string id, KeyCode cur)
        {
            string txt = _rebindingKey == id ? $"{label}: [PRESS KEY]" : $"{label}: [{cur}]";
            if (GUILayout.Button(txt, _rebindingKey == id ? _btnActiveStyle : _btnStyle, GUILayout.Height(24)))
                _rebindingKey = id;
        }

        private void DrawCustomizeUI()
        {
            float w = Screen.width, h = Screen.height;
            Rect panel = new Rect(20f, 20f, Mathf.Min(420f, w * 0.36f), h - 40f);
            GUI.DrawTexture(panel, _panelBgTex);
            DrawBorder(panel, new Color(0.45f, 0.56f, 0.34f, 0.65f));

            var slot = GameConfig.ActiveLoadout;
            GUILayout.BeginArea(new Rect(panel.x + 14f, panel.y + 14f, panel.width - 28f, panel.height - 28f));
            GUILayout.Label("GHILLIE & RIFLE STUDIO", _titleStyle);
            GUILayout.Label("Drag right side to orbit 360°  ·  5-Zone Layered Camouflage", _smallStyle);
            GUILayout.Space(8);

            // 3 Loadout Presets
            GUILayout.Label("LOADOUT PRESETS", _h2Style);
            GUILayout.BeginHorizontal();
            for (int i = 0; i < GameConfig.Profile.slots.Count; i++)
            {
                if (GUILayout.Button(GameConfig.Profile.slots[i].name, GameConfig.Profile.activeSlot == i ? _btnActiveStyle : _btnStyle, GUILayout.Height(24)))
                {
                    GameConfig.Profile.activeSlot = i;
                    GameConfig.SaveProfile();
                    _game.RefreshCustomizeStudio();
                }
            }
            GUILayout.EndHorizontal();
            GUILayout.Space(8);

            // 5 Body Zones
            GUILayout.Label("1. SELECT GHILLIE ZONE", _h2Style);
            GUILayout.BeginHorizontal();
            string[] zones = { "head", "body", "hands", "legs", "feet" };
            foreach (var z in zones)
            {
                if (GUILayout.Button(z.ToUpperInvariant(), _selectedZone == z ? _btnActiveStyle : _btnStyle, GUILayout.Height(24)))
                    _selectedZone = z;
            }
            GUILayout.EndHorizontal();
            GUILayout.Space(6);

            // All 13 Camo Presets
            GUILayout.Label($"2. MATERIAL FOR {_selectedZone.ToUpperInvariant()} (13 NATURAL & URBAN PATTERNS)", _h2Style);
            for (int i = 0; i < GameConfig.CamoPresets.Count; i += 3)
            {
                GUILayout.BeginHorizontal();
                for (int j = 0; j < 3 && i + j < GameConfig.CamoPresets.Count; j++)
                {
                    var cp = GameConfig.CamoPresets[i + j];
                    bool cur = slot.camo.GetZone(_selectedZone) == cp.id;
                    if (GUILayout.Button(cp.shortName, cur ? _btnActiveStyle : _btnStyle, GUILayout.Height(24)))
                    {
                        slot.camo.SetZone(_selectedZone, cp.id);
                        GameConfig.SaveProfile();
                        _game.RefreshCustomizeStudio();
                    }
                }
                GUILayout.EndHorizontal();
            }
            if (GUILayout.Button("APPLY TO ALL 5 ZONES", _btnStyle, GUILayout.Height(24)))
            {
                string pId = slot.camo.GetZone(_selectedZone);
                foreach (var z in zones) slot.camo.SetZone(z, pId);
                GameConfig.SaveProfile();
                _game.RefreshCustomizeStudio();
            }

            GUILayout.Space(8);
            GUILayout.Label("3. SNIPER RIFLE & ATTACHMENTS", _h2Style);
            GUILayout.BeginHorizontal();
            foreach (var r in GameConfig.Rifles)
            {
                if (GUILayout.Button(r.name, slot.rifleId == r.id ? _btnActiveStyle : _btnStyle, GUILayout.Height(24)))
                {
                    slot.rifleId = r.id;
                    GameConfig.SaveProfile();
                    _game.RefreshCustomizeStudio();
                }
            }
            GUILayout.EndHorizontal();
            GUILayout.BeginHorizontal();
            if (GUILayout.Button(slot.foliageWrap ? "Wrap: ON" : "Wrap: OFF", slot.foliageWrap ? _btnActiveStyle : _btnStyle, GUILayout.Height(24)))
            {
                slot.foliageWrap = !slot.foliageWrap; GameConfig.SaveProfile(); _game.RefreshCustomizeStudio();
            }
            if (GUILayout.Button(slot.suppressor ? "Suppressor: ON" : "Suppressor: OFF", slot.suppressor ? _btnActiveStyle : _btnStyle, GUILayout.Height(24)))
            {
                slot.suppressor = !slot.suppressor; GameConfig.SaveProfile(); _game.RefreshCustomizeStudio();
            }
            if (GUILayout.Button(slot.bipod ? "Bipod: ON" : "Bipod: OFF", slot.bipod ? _btnActiveStyle : _btnStyle, GUILayout.Height(24)))
            {
                slot.bipod = !slot.bipod; GameConfig.SaveProfile(); _game.RefreshCustomizeStudio();
            }
            GUILayout.EndHorizontal();

            GUILayout.Space(4);
            GUILayout.Label("4. OPTIC RETICLE (FAIR COSMETIC)", _h2Style);
            string[] retIds = { "mildot", "pso1", "night_cross" };
            string[] retNames = { "FFP Mil-Dot", "PSO-1 Chevron", "Night Cross" };
            GUILayout.BeginHorizontal();
            for (int ri = 0; ri < retIds.Length; ri++)
            {
                bool rSel = (slot.reticleId ?? "mildot") == retIds[ri];
                if (GUILayout.Button(retNames[ri], rSel ? _btnActiveStyle : _btnStyle, GUILayout.Height(22)))
                {
                    slot.reticleId = retIds[ri];
                    GameConfig.SaveProfile();
                }
            }
            GUILayout.EndHorizontal();

            GUILayout.FlexibleSpace();
            if (GUILayout.Button("BACK TO MENU", _btnActiveStyle, GUILayout.Height(36))) _game.CloseCustomizeStudio();
            GUILayout.EndArea();
        }

        private void DrawPlayingHUD()
        {
            var p = _game.LocalPlayer;
            if (p == null) return;
            float w = Screen.width, h = Screen.height;

            if (p.DamageFlashAlpha > 0.01f)
            {
                GUI.color = new Color(0.85f, 0.08f, 0.06f, p.DamageFlashAlpha * 0.36f);
                GUI.DrawTexture(new Rect(0, 0, w, h), _whiteTex);
                GUI.color = Color.white;
            }
            if (p.KillcamActive)
            {
                Rect kcr = new Rect(w * 0.5f - 240f, h - 92f, 480f, 44f);
                GUI.DrawTexture(kcr, _panelBgTex);
                DrawBorder(kcr, new Color(0.9f, 0.25f, 0.2f, 0.9f));
                GUI.Label(kcr, $"KILLCAM  ·  {p.KillcamLabel}  [SPACE SKIP]", _centerHudStyle);
            }

            // 1. Optical FFP Mil-Dot Scope or Binoculars overlay (waits for smooth ADS lift!)
            if (p.ShowScopeOptic) DrawScopeOverlay(w, h, p);
            else if (p.IsBinoculars) DrawBinocularsOverlay(w, h, p);
            else if (p.IsAlive && !p.IsThirdPerson && !p.IsScoped)
            {
                // Minimal subtle hip center dot (no huge arcade crosshair)
                GUI.color = new Color(1f, 1f, 1f, 0.35f);
                GUI.DrawTexture(new Rect(w * 0.5f - 1.5f, h * 0.5f - 1.5f, 3f, 3f), _whiteTex);
                GUI.color = Color.white;
            }

            // 2. Top Tactical Compass + Acoustic Direction Arc
            DrawCompass(w, p);

            // 3. Top-right Match Status (Alive snipers, Zone timer, Kill Feed)
            Rect statusRect = new Rect(w - 255f, 14f, 240f, 54f);
            GUI.DrawTexture(statusRect, _panelBgTex);
            GUILayout.BeginArea(new Rect(statusRect.x + 10f, statusRect.y + 6f, statusRect.width - 20f, 44f));
            GUILayout.Label($"ALIVE: {_game.AliveCount}/5   ·   KILLS: {_game.LocalKills}", _hudBoldStyle);
            string zStr = _game.SelectedMode == GameModeType.BattleRoyale
                ? $"ZONE RADIUS: {_game.ZoneRadius:F0}m   ·   {_game.MatchTimeLeft:F0}s"
                : $"{_game.SelectedMode}   ·   {_game.MatchTimeLeft:F0}s";
            GUILayout.Label(zStr, _smallStyle);
            GUILayout.EndArea();

            float kfY = 76f;
            foreach (var kf in _game.KillFeed)
            {
                Rect kr = new Rect(w - 320f, kfY, 305f, 22f);
                GUI.DrawTexture(kr, _panelBgTex);
                GUI.color = kf.color;
                GUI.Label(new Rect(kr.x + 8f, kr.y + 2f, kr.width - 16f, 20f), kf.text, _smallStyle);
                GUI.color = Color.white;
                kfY += 24f;
            }

            // 4. Tactical Kill Ribbon OR Live Acoustic Masking Sound Window Banner (Sniper Elite style!)
            if (!string.IsNullOrEmpty(_game.ActiveRibbonText))
            {
                Rect rr = new Rect(w * 0.5f - 190f, 64f, 380f, 34f);
                GUI.DrawTexture(rr, _accentTex);
                GUI.Label(rr, _game.ActiveRibbonText, _centerHudStyle);
            }
            else if (HDRPWeatherController.Instance != null && HDRPWeatherController.Instance.IsAcousticMaskActive)
            {
                Rect mr = new Rect(w * 0.5f - 175f, 48f, 350f, 26f);
                GUI.color = new Color(0.16f, 0.24f, 0.14f, 0.88f);
                GUI.DrawTexture(mr, _whiteTex);
                GUI.color = Color.white;
                DrawBorder(mr, new Color(0.55f, 0.88f, 0.45f, 0.9f));
                GUI.Label(mr, $"⚡ {HDRPWeatherController.Instance.AcousticMaskLabel}  (-75% NOISE)", _centerHudStyle);
            }

            // 5. Bottom-Left: Stance, Bipod/Braced, Heart Rate BPM, Concealment, Health, Stamina, Breath
            Rect bl = new Rect(16f, h - 134f, 300f, 118f);
            GUI.DrawTexture(bl, _panelBgTex);
            DrawBorder(bl, new Color(0.42f, 0.52f, 0.34f, 0.5f));
            var c = p.Concealment;
            string stabTag = p.IsBipodDeployed ? " [BIPOD]" : (p.IsWeaponBraced ? " [BRACED]" : "");
            GUI.Label(new Rect(bl.x + 10f, bl.y + 8f, 222f, 22f), $"{p.CurrentStance.ToString().ToUpperInvariant()}{stabTag} · {c.surface.ToUpperInvariant()}", _hudBoldStyle);
            GUI.color = p.HeartRateBpm > 115f ? new Color(1f, 0.36f, 0.28f) : (p.HeartRateBpm > 92f ? new Color(0.96f, 0.82f, 0.34f) : new Color(0.62f, 0.94f, 0.58f));
            GUI.Label(new Rect(bl.x + 234f, bl.y + 8f, 60f, 22f), $"♥ {Mathf.RoundToInt(p.HeartRateBpm)}", _hudBoldStyle);
            GUI.color = Color.white;

            Color concCol = c.total >= 0.72f ? new Color(0.45f, 0.85f, 0.42f) : (c.total >= 0.44f ? new Color(0.92f, 0.78f, 0.34f) : new Color(0.92f, 0.36f, 0.28f));
            DrawBar(new Rect(bl.x + 10f, bl.y + 34f, 280f, 14f), c.total, concCol, $"CONCEALMENT {Mathf.RoundToInt(c.total * 100f)}% ({c.stateLabel})");
            DrawBar(new Rect(bl.x + 10f, bl.y + 54f, 280f, 14f), p.Health / 100f, new Color(0.76f, 0.28f, 0.24f), $"HEALTH {Mathf.CeilToInt(p.Health)}");
            DrawBar(new Rect(bl.x + 10f, bl.y + 74f, 280f, 14f), p.Stamina / 100f, new Color(0.42f, 0.68f, 0.42f), $"STAMINA {Mathf.RoundToInt(p.Stamina)}%");
            DrawBar(new Rect(bl.x + 10f, bl.y + 94f, 280f, 14f), p.Breath / 100f, new Color(0.46f, 0.74f, 0.90f), p.IsHoldingBreath ? "HOLDING BREATH" : "BREATH");

            // 6. Bottom-Right: Weapon, Ammo, Zeroing, Wind, Tactical Tools
            Rect br = new Rect(w - 294f, h - 118f, 278f, 102f);
            GUI.DrawTexture(br, _panelBgTex);
            DrawBorder(br, new Color(0.42f, 0.52f, 0.34f, 0.5f));
            var rDef = p.CharacterRig?.Rifle?.Def;
            Vector3 wind = HDRPWeatherController.Instance != null ? HDRPWeatherController.Instance.WindVector : Vector3.zero;
            GUI.Label(new Rect(br.x + 10f, br.y + 8f, 258f, 22f), $"{rDef?.name ?? "M24 SWS"}   {p.AmmoInMag} / {p.ReserveAmmo}", _hudBoldStyle);
            GUI.Label(new Rect(br.x + 10f, br.y + 32f, 258f, 20f), $"ZERO: {p.ZeroDistance:F0}m · ZOOM: {p.ScopeZoom:F0}x · WIND: {wind.magnitude:F1} m/s", _smallStyle);
            GUI.Label(new Rect(br.x + 10f, br.y + 54f, 258f, 20f), $"[3] STONE({p.StonesLeft}) · [4] SMOKE({p.SmokeLeft}) · [5] FLARE({p.FlaresLeft})", _smallStyle);
            if (!p.IsAlive)
                GUI.Label(new Rect(br.x + 10f, br.y + 76f, 258f, 20f), "SPECTATOR MODE — WAITING FOR ROUND END", _smallStyle);
            else if (BallisticsSystem.Instance != null && BallisticsSystem.Instance.BulletCamActive)
                GUI.Label(new Rect(w * 0.5f - 120f, h - 48f, 240f, 24f), "BULLET CAM — [SPACE] SKIP", _centerHudStyle);
            else
                GUI.Label(new Rect(br.x + 10f, br.y + 76f, 258f, 20f), "[K] DOPE CARD  ·  [B+F] BINO SPOT  ·  [N] NVG", _smallStyle);

            // 7. Scoreboard [Tab / F1]
            if (Input.GetKey(KeyCode.Tab) || Input.GetKey(KeyCode.F1)) DrawScoreboard(w, h);

            // 8. Chat box [Enter]
            if (_chatOpen)
            {
                Rect cr = new Rect(16f, h - 178f, 340f, 32f);
                GUI.DrawTexture(cr, _panelBgTex);
                GUI.SetNextControlName("ChatField");
                _chatInput = GUI.TextField(new Rect(cr.x + 6f, cr.y + 4f, cr.width - 12f, 24f), _chatInput, 120);
                GUI.FocusControl("ChatField");
            }
        }

        private void DrawScopeOverlay(float w, float h, PlayerSniperController p)
        {
            // Machined 1:1 circular riflescope glass housing + dynamic eye-relief parallax shift!
            float side = Mathf.Min(w, h) * 1.04f;
            Vector2 pOff = p.ScopeParallaxOffset * (side * 0.09f);
            float sx = (w - side) * 0.5f + pOff.x;
            float sy = (h - side) * 0.5f + pOff.y;

            // Solid matte-black outer masks around square optic bezel so screen edges never bleed!
            if (sx > 0f) GUI.DrawTexture(new Rect(0f, 0f, sx + 2f, h), _blackTex);
            if (sx + side < w) GUI.DrawTexture(new Rect(sx + side - 2f, 0f, w - (sx + side) + 4f, h), _blackTex);
            if (sy > 0f) GUI.DrawTexture(new Rect(0f, 0f, w, sy + 2f), _blackTex);
            if (sy + side < h) GUI.DrawTexture(new Rect(0f, sy + side - 2f, w, h - (sy + side) + 4f), _blackTex);

            Texture2D opticTex = _scopeOpticGlass != null ? _scopeOpticGlass : _scopeVignette;
            if (opticTex != null) GUI.DrawTexture(new Rect(sx, sy, side, side), opticTex);

            float cx = w * 0.5f, cy = h * 0.5f;
            float r = side * 0.415f;

            // Selectable Authentic Military Reticles (FFP Christmas-Tree Mil-Dot / PSO-1 Chevron / Illuminated Night Cross)
            string retId = GameConfig.ActiveLoadout?.reticleId ?? "mildot";
            float milPx = r * 0.115f;
            if (retId == "pso1")
            {
                GUI.color = new Color(0.05f, 0.06f, 0.05f, 0.90f);
                GUI.DrawTexture(new Rect(cx - r, cy - 1.2f, r * 0.88f, 2.4f), _whiteTex);
                GUI.DrawTexture(new Rect(cx + r * 0.12f, cy - 1.2f, r * 0.88f, 2.4f), _whiteTex);
                GUI.DrawTexture(new Rect(cx - 1.0f, cy + milPx * 0.4f, 2.0f, r * 0.88f), _whiteTex);
                // Illuminated PSO-1 Chevron caret stack
                GUI.color = new Color(0.95f, 0.22f, 0.14f, 0.94f);
                for (int cIdx = 0; cIdx < 3; cIdx++)
                {
                    float yOff = cy + cIdx * milPx * 0.9f;
                    GUI.DrawTexture(new Rect(cx - 7f, yOff + 4f, 7f, 2f), _whiteTex);
                    GUI.DrawTexture(new Rect(cx, yOff + 4f, 7f, 2f), _whiteTex);
                    GUI.DrawTexture(new Rect(cx - 2f, yOff, 4f, 4f), _whiteTex);
                }
            }
            else if (retId == "night_cross")
            {
                GUI.color = new Color(0.28f, 0.98f, 0.42f, 0.86f);
                GUI.DrawTexture(new Rect(cx - r * 0.82f, cy - 0.8f, r * 1.64f, 1.6f), _whiteTex);
                GUI.DrawTexture(new Rect(cx - 0.8f, cy - r * 0.82f, 1.6f, r * 1.64f), _whiteTex);
                for (int m = -4; m <= 4; m++)
                {
                    if (m == 0) continue;
                    GUI.DrawTexture(new Rect(cx + m * milPx - 1f, cy - 5f, 2f, 10f), _whiteTex);
                    GUI.DrawTexture(new Rect(cx - 5f, cy + m * milPx - 1f, 10f, 2f), _whiteTex);
                }
            }
            else
            {
                // Default: First-Focal-Plane (FFP) Military Christmas-Tree Mil-Dot Etched Glass Reticle
                GUI.color = new Color(0.04f, 0.05f, 0.04f, 0.90f);
                GUI.DrawTexture(new Rect(cx - r, cy - 1.6f, r * 0.42f, 3.2f), _whiteTex);
                GUI.DrawTexture(new Rect(cx + r * 0.58f, cy - 1.6f, r * 0.42f, 3.2f), _whiteTex);
                GUI.DrawTexture(new Rect(cx - 1.6f, cy + r * 0.58f, 3.2f, r * 0.42f), _whiteTex);
                GUI.DrawTexture(new Rect(cx - r * 0.58f, cy - 0.65f, r * 1.16f, 1.3f), _whiteTex);
                GUI.DrawTexture(new Rect(cx - 0.65f, cy - r * 0.65f, 1.3f, r * 1.23f), _whiteTex);

                for (int m = -5; m <= 5; m++)
                {
                    if (m == 0) continue;
                    float tick = (m % 2 == 0) ? 7.5f : 4.0f;
                    GUI.DrawTexture(new Rect(cx + m * milPx - 0.75f, cy - tick, 1.5f, tick * 2f), _whiteTex);
                    GUI.DrawTexture(new Rect(cx - tick, cy + m * milPx - 0.75f, tick * 2f, 1.5f), _whiteTex);
                }
                for (int row = 1; row <= 4; row++)
                {
                    float dy = cy + row * milPx;
                    for (int col = -row; col <= row; col++)
                    {
                        if (col == 0) continue;
                        GUI.DrawTexture(new Rect(cx + col * milPx - 1.5f, dy - 1.5f, 3f, 3f), _whiteTex);
                    }
                }
                GUI.color = new Color(0.96f, 0.16f, 0.12f, 0.94f);
                GUI.DrawTexture(new Rect(cx - 2.0f, cy - 2.0f, 4.0f, 4.0f), _whiteTex);
            }
            GUI.color = Color.white;

            // ACE3-Style Live Laminated DOPE Ballistic Range Card ([K] toggle) clipped to left bezel!
            if (p.ShowDopeCard)
            {
                var rifle = p.CharacterRig?.Rifle?.Def ?? GameConfig.GetRifle("m24");
                Vector3 wVec = HDRPWeatherController.Instance != null ? HDRPWeatherController.Instance.WindVector : Vector3.zero;
                float crossWind = p.PlayerCam != null ? Vector3.Dot(wVec, p.PlayerCam.transform.right) : wVec.magnitude;
                Rect dope = new Rect(16f, h * 0.5f - 84f, 198f, 162f);
                GUI.color = new Color(0.11f, 0.12f, 0.09f, 0.92f);
                GUI.DrawTexture(dope, _whiteTex);
                GUI.color = Color.white;
                DrawBorder(dope, new Color(0.62f, 0.72f, 0.44f, 0.75f));
                GUI.Label(new Rect(dope.x + 8f, dope.y + 5f, 182f, 24f), $"DOPE CARD · {rifle.name}", _h2Style);
                GUI.Label(new Rect(dope.x + 8f, dope.y + 29f, 182f, 18f), $"ZERO {p.ZeroDistance:F0}m · XWND {crossWind:+0.0;-0.0}m/s", _smallStyle);
                GUI.Label(new Rect(dope.x + 8f, dope.y + 47f, 182f, 18f), "RNG     DROP     WIND", _smallStyle);
                float[] ranges = { 100f, 200f, 300f, 400f, 500f };
                for (int ri = 0; ri < ranges.Length; ri++)
                {
                    BallisticsSystem.ComputeDopeHoldMils(rifle.muzzleVelocity, p.ZeroDistance, ranges[ri], crossWind, out float dMil, out float wMil);
                    GUI.Label(new Rect(dope.x + 8f, dope.y + 65f + ri * 18f, 182f, 18f),
                        $"{ranges[ri],3:F0}m   {dMil:+0.0;-0.0}m   {wMil:+0.0;-0.0}m", _smallStyle);
                }
            }

            // Integrated Tactical Laser Rangefinder & Ballistic Turret Readout inside lower-right glass (crisp high-contrast phosphor!)
            string rf = p.RangefinderDist > 1f ? $"{p.RangefinderDist:F0}m" : "---";
            Vector3 wind = HDRPWeatherController.Instance != null ? HDRPWeatherController.Instance.WindVector : Vector3.zero;
            float rx = cx + r * 0.34f, ry = cy + r * 0.20f;
            GUI.color = new Color(0.02f, 0.04f, 0.02f, 0.65f);
            GUI.DrawTexture(new Rect(rx - 6f, ry - 4f, 128f, 82f), _whiteTex);
            GUI.color = new Color(0.72f, 1.0f, 0.64f, 0.98f);
            GUI.Label(new Rect(rx, ry, 120f, 20f), $"LRF   {rf}", _hudBoldStyle);
            GUI.Label(new Rect(rx, ry + 20f, 120f, 18f), $"ELEV  {p.ZeroDistance:F0}m", _smallStyle);
            GUI.Label(new Rect(rx, ry + 36f, 120f, 18f), $"MAG   {p.ScopeZoom:F0}x FFP", _smallStyle);
            GUI.Label(new Rect(rx, ry + 52f, 120f, 18f), $"WIND  {wind.magnitude:F1} m/s", _smallStyle);
            GUI.color = Color.white;
        }

        private void DrawBinocularsOverlay(float w, float h, PlayerSniperController p)
        {
            if (_scopeVignette != null) GUI.DrawTexture(new Rect(0, 0, w, h), _scopeVignette);
            float cx = w * 0.5f, cy = h * 0.5f;
            GUI.color = new Color(0.85f, 0.95f, 0.85f, 0.55f);
            GUI.DrawTexture(new Rect(cx - 28f, cy - 1f, 56f, 2f), _whiteTex);
            GUI.DrawTexture(new Rect(cx - 1f, cy - 28f, 2f, 56f), _whiteTex);
            GUI.color = Color.white;
            string rf = p.RangefinderDist > 1f ? $"RANGEFINDER: {p.RangefinderDist:F0}m" : "RANGEFINDER: ---";
            GUI.Label(new Rect(cx - 110f, cy + 44f, 220f, 24f), rf, _centerHudStyle);
        }

        private void DrawCompass(float w, PlayerSniperController p)
        {
            float cw = 320f, cx = w * 0.5f;
            Rect cr = new Rect(cx - cw * 0.5f, 12f, cw, 30f);
            GUI.DrawTexture(cr, _panelBgTex);
            float yaw = Mathf.Repeat(p.YawDeg + p.FreelookYawOffset, 360f);
            string[] dirs = { "N", "NE", "E", "SE", "S", "SW", "W", "NW" };
            int idx = Mathf.RoundToInt(yaw / 45f) % 8;
            GUI.Label(cr, $"{dirs[idx]}   {yaw:000}°", _centerHudStyle);

            // Acoustic shot / twig-snap directional pips on compass!
            foreach (var ping in _game.SoundPings)
            {
                Vector3 toS = ping.worldPos - p.transform.position;
                float ang = Mathf.Atan2(toS.x, toS.z) * Mathf.Rad2Deg;
                float delta = Mathf.DeltaAngle(yaw, ang);
                if (Mathf.Abs(delta) < 80f)
                {
                    float px = cx + (delta / 80f) * (cw * 0.46f);
                    GUI.color = ping.isGunshot ? new Color(1f, 0.35f, 0.22f, 0.95f) : new Color(0.95f, 0.82f, 0.38f, 0.85f);
                    GUI.DrawTexture(new Rect(px - 6f, cr.yMax - 5f, 12f, 4f), _whiteTex);
                    GUI.color = Color.white;
                }
            }
        }

        private void DrawScoreboard(float w, float h)
        {
            Rect r = new Rect(w * 0.5f - 240f, h * 0.5f - 140f, 480f, 280f);
            GUI.DrawTexture(r, _panelBgTex);
            DrawBorder(r, new Color(0.5f, 0.65f, 0.35f, 0.8f));
            GUILayout.BeginArea(new Rect(r.x + 16f, r.y + 14f, r.width - 32f, r.height - 28f));
            GUILayout.Label($"SCOREBOARD  ·  {GameConfig.GetMap(_game.SelectedMapId).name.ToUpperInvariant()}", _h2Style);
            GUILayout.Space(8);
            GUILayout.Label($"  {GameConfig.Profile.callsign,-20}  ALIVE:{(_game.LocalPlayer.IsAlive ? "YES" : "NO ")}   K:{_game.LocalKills}   D:{_game.LocalDeaths}", _hudBoldStyle);
            foreach (var bot in _game.Bots)
            {
                if (bot == null) continue;
                GUILayout.Label($"  {bot.Callsign,-20}  ALIVE:{(bot.IsAlive ? "YES" : "NO ")}   K:{bot.Kills}   D:{bot.Deaths}", _bodyStyle);
            }
            if (UnityMultiplayerClient.Instance != null)
            {
                foreach (var entry in UnityMultiplayerClient.Instance.Roster)
                {
                    if (entry.id == UnityMultiplayerClient.Instance.ClientId) continue;
                    GUILayout.Label($"  {entry.name,-20}  ALIVE:{(entry.alive ? "YES" : "NO ")}   K:{entry.kills}   D:{entry.deaths}", _bodyStyle);
                }
            }
            GUILayout.EndArea();
        }

        private void DrawPauseOverlay()
        {
            float w = Screen.width, h = Screen.height;
            Rect r = new Rect(w * 0.5f - 160f, h * 0.5f - 110f, 320f, 220f);
            GUI.DrawTexture(r, _panelBgTex);
            DrawBorder(r, new Color(0.45f, 0.58f, 0.35f, 0.8f));
            GUILayout.BeginArea(new Rect(r.x + 20f, r.y + 18f, r.width - 40f, r.height - 36f));
            GUILayout.Label("PAUSED", _titleStyle);
            GUILayout.Space(12);
            if (GUILayout.Button("RESUME", _btnActiveStyle, GUILayout.Height(34))) _game.ResumeMatch();
            if (GUILayout.Button("RESTART ROUND", _btnStyle, GUILayout.Height(32))) _game.StartSoloMatch();
            if (GUILayout.Button("RETURN TO MAIN MENU", _btnStyle, GUILayout.Height(32))) _game.ReturnToMainMenu();
            GUILayout.EndArea();
        }

        private void DrawMatchOverOverlay()
        {
            float w = Screen.width, h = Screen.height;
            Rect r = new Rect(w * 0.5f - 230f, h * 0.5f - 165f, 460f, 330f);
            GUI.DrawTexture(r, _panelBgTex);
            DrawBorder(r, new Color(0.55f, 0.72f, 0.36f, 0.9f));
            GUILayout.BeginArea(new Rect(r.x + 20f, r.y + 18f, r.width - 40f, r.height - 36f));
            GUILayout.Label(_game.MatchOutcomeTitle, _titleStyle);
            GUILayout.Label(_game.MatchOutcomeSubtitle, _bodyStyle);
            GUILayout.Space(10);

            var mp = UnityMultiplayerClient.Instance;
            if (mp != null && mp.VoteState != null && mp.VoteState["candidates"] is JArray cands)
            {
                GUILayout.Label("VOTE FOR NEXT MAP", _h2Style);
                foreach (var c in cands)
                {
                    string mId = c.ToString();
                    int cnt = mp.VoteState["counts"]?[mId]?.Value<int>() ?? 0;
                    if (GUILayout.Button($"{GameConfig.GetMap(mId).name}  ({cnt} votes)", _btnStyle, GUILayout.Height(28)))
                        mp.VoteMap(mId);
                }
                if (mp.IsHost && GUILayout.Button("START NEXT ROUND", _btnActiveStyle, GUILayout.Height(34)))
                    mp.NextRound();
            }
            else
            {
                if (GUILayout.Button("PLAY AGAIN / REMATCH", _btnActiveStyle, GUILayout.Height(36))) _game.StartSoloMatch();
            }
            GUILayout.Space(6);
            if (GUILayout.Button("MAIN MENU", _btnStyle, GUILayout.Height(30))) _game.ReturnToMainMenu();
            GUILayout.EndArea();
        }

        private void DrawBar(Rect r, float fill, Color col, string label)
        {
            GUI.color = new Color(0.10f, 0.12f, 0.10f, 0.94f);
            GUI.DrawTexture(r, _whiteTex);
            GUI.color = col;
            GUI.DrawTexture(new Rect(r.x, r.y, r.width * Mathf.Clamp01(fill), r.height), _whiteTex);
            // Crisp dark drop-shadow + high-contrast white text
            GUI.color = new Color(0f, 0f, 0f, 0.92f);
            GUI.Label(new Rect(r.x + 7f, r.y - 1f, r.width - 10f, r.height + 4f), label, _smallStyle);
            GUI.color = new Color(0.98f, 0.99f, 0.96f, 1f);
            GUI.Label(new Rect(r.x + 6f, r.y - 2f, r.width - 10f, r.height + 4f), label, _smallStyle);
            GUI.color = Color.white;
        }

        private void DrawBorder(Rect r, Color col)
        {
            GUI.color = col;
            GUI.DrawTexture(new Rect(r.x, r.y, r.width, 1.5f), _whiteTex);
            GUI.DrawTexture(new Rect(r.x, r.yMax - 1.5f, r.width, 1.5f), _whiteTex);
            GUI.DrawTexture(new Rect(r.x, r.y, 1.5f, r.height), _whiteTex);
            GUI.DrawTexture(new Rect(r.xMax - 1.5f, r.y, 1.5f, r.height), _whiteTex);
            GUI.color = Color.white;
        }
    }
}
