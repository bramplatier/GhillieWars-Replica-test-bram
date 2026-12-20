using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace GhillieWars
{
    public class RemoteSniperProxy
    {
        public string id;
        public string name;
        public Vector3 targetPos;
        public float targetYaw;
        public float targetPitch;
        public Stance stance;
        public float speed;
        public bool alive = true;
        public bool isScoped;
        public int slotIndex;
        public GhillieCharacterRig rig;
    }

    // Native C# WebSocket client speaking the exact 5-player protocol of server/multiplayerServer.mjs!
    public class UnityMultiplayerClient : MonoBehaviour
    {
        public static UnityMultiplayerClient Instance { get; private set; }
        public static bool IsInOnlineMatch => Instance != null && Instance.IsConnected && !string.IsNullOrEmpty(Instance.RoomCode) && Instance.MatchStarted;

        public bool IsConnected => _ws != null && _ws.State == WebSocketState.Open;
        public string ClientId { get; private set; }
        public string SessionToken { get; private set; }
        public string RoomCode { get; private set; }
        public bool IsHost { get; private set; }
        public bool MatchStarted { get; private set; }
        public string ServerUrl { get; set; } = "ws://localhost:3001/ws";
        public string StatusText { get; private set; } = "Offline";

        public List<JObject> AvailableRooms { get; } = new List<JObject>();
        public List<RosterEntry> Roster { get; } = new List<RosterEntry>();
        public List<string> ChatLog { get; } = new List<string>();
        public Dictionary<string, RemoteSniperProxy> Remotes { get; } = new Dictionary<string, RemoteSniperProxy>();
        public JObject VoteState { get; private set; }

        public Action<JObject, JObject> OnMatchStarted; // (room, init)
        public Action<string, string, float, bool> OnPlayerEliminated; // (killer, victim, dist, hs)
        public Action<float, string> OnLocalDamaged; // (health, attackerName)
        public Action<JObject> OnRoundOver;
        public Action<string, Vector3> OnRemoteEnvEvent;

        private ClientWebSocket _ws;
        private CancellationTokenSource _cts;
        private readonly ConcurrentQueue<string> _incoming = new ConcurrentQueue<string>();
        private float _stateSendTimer;
        private float _pingTimer;
        private float _reconnectTimer;
        private bool _wantsReconnect;
        public int PingMs { get; private set; }

        private void Awake()
        {
            if (Instance != null && Instance != this) { Destroy(gameObject); return; }
            Instance = this;
        }

        public async void Connect(string url = null)
        {
            if (!string.IsNullOrEmpty(url)) ServerUrl = url;
            Disconnect(false);
            StatusText = "Connecting...";
            try
            {
                _ws = new ClientWebSocket();
                _cts = new CancellationTokenSource();
                await _ws.ConnectAsync(new Uri(ServerUrl), _cts.Token);
                StatusText = "Connected";
                _ = ReceiveLoop(_ws, _cts.Token);

                if (_wantsReconnect && !string.IsNullOrEmpty(SessionToken))
                {
                    SendJson(new { type = "reconnect_room", sessionToken = SessionToken });
                }
                else
                {
                    RequestRoomList();
                }
            }
            catch (Exception ex)
            {
                StatusText = $"Server offline ({ex.Message})";
            }
        }

        public void Disconnect(bool clearSession = true)
        {
            if (clearSession)
            {
                _wantsReconnect = false;
                RoomCode = null;
                MatchStarted = false;
                ClearRemotes();
            }
            try { _cts?.Cancel(); } catch { }
            try { _ws?.Dispose(); } catch { }
            _ws = null;
            _cts = null;
        }

        private async Task ReceiveLoop(ClientWebSocket ws, CancellationToken ct)
        {
            var buf = new byte[16384];
            var sb = new StringBuilder();
            try
            {
                while (ws.State == WebSocketState.Open && !ct.IsCancellationRequested)
                {
                    var res = await ws.ReceiveAsync(new ArraySegment<byte>(buf), ct);
                    if (res.MessageType == WebSocketMessageType.Close) break;
                    sb.Append(Encoding.UTF8.GetString(buf, 0, res.Count));
                    if (res.EndOfMessage)
                    {
                        _incoming.Enqueue(sb.ToString());
                        sb.Clear();
                    }
                }
            }
            catch { }
            if (!ct.IsCancellationRequested && !string.IsNullOrEmpty(RoomCode))
            {
                _wantsReconnect = true;
                _reconnectTimer = 2.0f;
            }
        }

        public async void SendJson(object payload)
        {
            if (!IsConnected) return;
            try
            {
                string json = JsonConvert.SerializeObject(payload);
                byte[] bytes = Encoding.UTF8.GetBytes(json);
                await _ws.SendAsync(new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, _cts.Token);
            }
            catch { }
        }

        public void RequestRoomList() => SendJson(new { type = "list_rooms" });

        public void CreateRoom(string playerName, string mapId, GameModeType mode, TimeOfDayType tod, WeatherType weather, int maxPlayers = 5, bool fillBots = true)
        {
            SendJson(new
            {
                type = "create_room",
                playerName,
                name = $"{playerName}'s 5P Hunt",
                mapId,
                mode = GameConfig.ModeToServerString(mode),
                timeOfDay = tod.ToString().ToLowerInvariant(),
                weather = weather.ToString().ToLowerInvariant(),
                maxPlayers,
                fillBots,
                uavEnabled = false,
                camoLoadout = GameConfig.ActiveLoadout.camo
            });
        }

        public void JoinRoom(string code, string playerName)
        {
            SendJson(new
            {
                type = "join_room",
                code = code.Trim().ToUpperInvariant(),
                playerName,
                camoLoadout = GameConfig.ActiveLoadout.camo
            });
        }

        public void SetReady(bool ready) => SendJson(new { type = "set_ready", ready, camoLoadout = GameConfig.ActiveLoadout.camo });
        public void StartMatch() => SendJson(new { type = "start_room" });
        public void NextRound(string mapId = null) => SendJson(mapId != null ? (object)new { type = "next_round", mapId } : new { type = "next_round" });
        public void VoteMap(string mapId) => SendJson(new { type = "vote_map", mapId });
        public void SendChat(string text) => SendJson(new { type = "chat", text });
        public void SendEnvEvent(string kind, Vector3 pos) => SendJson(new { type = "env_event", @event = new { kind, x = pos.x, y = pos.y, z = pos.z } });
        public void LeaveRoom() { SendJson(new { type = "leave_room" }); RoomCode = null; MatchStarted = false; ClearRemotes(); }

        public void SendShot(Vector3 origin, Vector3 velocity, string rifleId, bool suppressed)
        {
            SendJson(new
            {
                type = "shot",
                origin = new { x = origin.x, y = origin.y, z = origin.z },
                velocity = new { x = velocity.x, y = velocity.y, z = velocity.z },
                rifleId,
                suppressed
            });
        }

        public void SendHit(string targetId, string part, float damage, float distance, string rifleId, Vector3? hitPos = null)
        {
            SendJson(new
            {
                type = "hit",
                targetId,
                part,
                damage,
                distance,
                rifleId,
                clientTime = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                hitPos = hitPos.HasValue ? new { x = hitPos.Value.x, y = hitPos.Value.y, z = hitPos.Value.z } : null
            });
        }

        public void SendLocalState(PlayerSniperController p)
        {
            if (!IsConnected || string.IsNullOrEmpty(RoomCode) || p == null) return;
            _stateSendTimer -= Time.deltaTime;
            if (_stateSendTimer > 0f) return;
            _stateSendTimer = 0.05f; // 20Hz sync

            SendJson(new
            {
                type = "state",
                state = new
                {
                    x = p.transform.position.x,
                    y = p.transform.position.y,
                    z = p.transform.position.z,
                    yaw = p.YawDeg * Mathf.Deg2Rad,
                    pitch = p.PitchDeg * Mathf.Deg2Rad,
                    stance = p.CurrentStance.ToString().ToLowerInvariant(),
                    speed = p.Velocity.magnitude,
                    alive = p.IsAlive,
                    isScoped = p.IsScoped,
                    camoLoadout = p.CharacterRig?.Loadout
                }
            });
        }

        private void Update()
        {
            if (_wantsReconnect && !IsConnected)
            {
                _reconnectTimer -= Time.deltaTime;
                if (_reconnectTimer <= 0f) { _reconnectTimer = 3f; Connect(ServerUrl); }
            }
            if (IsConnected)
            {
                _pingTimer -= Time.deltaTime;
                if (_pingTimer <= 0f)
                {
                    _pingTimer = 3f;
                    SendJson(new { type = "ping", t = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() });
                }
            }

            while (_incoming.TryDequeue(out string raw))
            {
                try { HandleMessage(JObject.Parse(raw)); }
                catch (Exception ex) { Debug.LogWarning($"[MP] Parse error: {ex.Message}"); }
            }

            // Smoothly interpolate all remote snipers + drive their interactive grass flattening!
            float dt = Time.deltaTime;
            foreach (var kv in Remotes)
            {
                var r = kv.Value;
                if (r.rig == null) continue;
                r.rig.transform.position = Vector3.Lerp(r.rig.transform.position, r.targetPos, Mathf.Min(1f, dt * 14f));
                Quaternion targetRot = Quaternion.Euler(0, r.targetYaw, 0);
                r.rig.transform.rotation = Quaternion.Slerp(r.rig.transform.rotation, targetRot, Mathf.Min(1f, dt * 14f));
                r.rig.UpdatePose(r.stance, r.speed, r.targetPitch, r.isScoped, 0f, dt);
                r.rig.Rifle?.SetScopeGlint(r.isScoped, Camera.main);
                EcologicalFoliageSystem.Instance?.UpdateSniperState(r.slotIndex, r.rig.transform.position, Vector3.zero, r.stance, r.alive);
            }
        }

        private void HandleMessage(JObject msg)
        {
            string type = msg.Value<string>("type");
            switch (type)
            {
                case "welcome":
                    ClientId = msg.Value<string>("id");
                    if (string.IsNullOrEmpty(SessionToken)) SessionToken = msg.Value<string>("sessionToken");
                    break;

                case "pong":
                    long sent = msg.Value<long>("t");
                    if (sent > 0) PingMs = (int)Math.Max(1, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - sent);
                    break;

                case "rooms_list":
                    AvailableRooms.Clear();
                    if (msg["rooms"] is JArray arr) foreach (JObject r in arr) AvailableRooms.Add(r);
                    break;

                case "room_joined":
                    if (msg["id"] != null) ClientId = msg.Value<string>("id");
                    IsHost = msg.Value<bool>("host");
                    ParseRoom(msg["room"] as JObject);
                    StatusText = $"In Room {RoomCode}";
                    break;

                case "room_updated":
                    ParseRoom(msg["room"] as JObject);
                    break;

                case "host_promoted":
                    IsHost = true;
                    break;

                case "match_started":
                    MatchStarted = true;
                    VoteState = null;
                    ParseRoom(msg["room"] as JObject);
                    OnMatchStarted?.Invoke(msg["room"] as JObject, msg["init"] as JObject);
                    break;

                case "player_state":
                    UpdateRemoteState(msg.Value<string>("id"), msg.Value<string>("name"), msg["state"] as JObject);
                    break;

                case "player_shot":
                    var ori = msg["origin"];
                    var vel = msg["velocity"];
                    if (ori != null && vel != null)
                    {
                        Vector3 o = new Vector3(ori.Value<float>("x"), ori.Value<float>("y"), ori.Value<float>("z"));
                        Vector3 v = new Vector3(vel.Value<float>("x"), vel.Value<float>("y"), vel.Value<float>("z"));
                        var def = GameConfig.GetRifle(msg.Value<string>("rifleId") ?? "m24");
                        BallisticsSystem.Instance?.FireShot(msg.Value<string>("id"), false, def, o, v.normalized, 100f, msg.Value<bool>("suppressed"));
                    }
                    break;

                case "player_damaged":
                    OnLocalDamaged?.Invoke(msg.Value<float>("health"), msg.Value<string>("attackerName"));
                    break;

                case "player_eliminated":
                    ParseRoom(msg["room"] as JObject);
                    string vicId = msg.Value<string>("victimId");
                    if (Remotes.TryGetValue(vicId, out var deadR)) deadR.alive = false;
                    OnPlayerEliminated?.Invoke(msg.Value<string>("killerName"), msg.Value<string>("victimName"), msg.Value<float>("distance"), msg.Value<bool>("isHeadshot"));
                    break;

                case "round_over":
                    VoteState = msg["voteState"] as JObject;
                    ParseRoom(msg["room"] as JObject);
                    OnRoundOver?.Invoke(msg);
                    break;

                case "vote_update":
                    VoteState = msg["voteState"] as JObject;
                    break;

                case "env_event":
                    var ev = msg["event"] as JObject;
                    if (ev != null)
                    {
                        string kind = ev.Value<string>("kind");
                        Vector3 pos = new Vector3(ev.Value<float>("x"), ev.Value<float>("y"), ev.Value<float>("z"));
                        if (kind == "smoke") EcologicalFoliageSystem.Instance?.SpawnSmokeCanister(pos, 22f);
                        else if (kind == "tripwire_flare") EcologicalFoliageSystem.Instance?.PlantTripwireFlare(msg.Value<string>("id") ?? "remote", pos, 0f);
                        else if (kind == "twig_snap") SpatialAudioManager.Instance?.Play3D("twig_snap", pos, 0.65f, 65f);
                        else if (kind == "bush_rustle") SpatialAudioManager.Instance?.Play3D("bush_rustle", pos, 0.45f, 40f);
                        else if (kind == "decoy") SpatialAudioManager.Instance?.Play3D("pebble_clink", pos, 0.85f, 65f);
                        OnRemoteEnvEvent?.Invoke(kind, pos);
                    }
                    break;

                case "chat":
                    ChatLog.Add($"[{msg.Value<string>("name")}] {msg.Value<string>("text")}");
                    if (ChatLog.Count > 14) ChatLog.RemoveAt(0);
                    break;

                case "player_left":
                    string leftId = msg.Value<string>("id");
                    if (Remotes.TryGetValue(leftId, out var lr))
                    {
                        if (lr.rig != null) Destroy(lr.rig.gameObject);
                        Remotes.Remove(leftId);
                    }
                    break;

                case "error":
                    StatusText = msg.Value<string>("message") ?? "Server error";
                    break;
            }
        }

        private void ParseRoom(JObject r)
        {
            if (r == null) return;
            RoomCode = r.Value<string>("code");
            IsHost = r.Value<string>("hostId") == ClientId;
            Roster.Clear();
            if (r["roster"] is JArray arr)
            {
                foreach (JObject p in arr)
                {
                    Roster.Add(new RosterEntry
                    {
                        id = p.Value<string>("id"),
                        name = p.Value<string>("name"),
                        ready = p.Value<bool>("ready"),
                        isHost = p.Value<bool>("isHost"),
                        alive = p.Value<bool>("alive"),
                        kills = p.Value<int>("kills"),
                        deaths = p.Value<int>("deaths"),
                        roundWins = p.Value<int>("roundWins"),
                        team = p.Value<int>("team"),
                        role = p.Value<string>("role") ?? "none",
                        disconnected = p.Value<bool>("disconnected"),
                        camoLoadout = p["camoLoadout"]?.ToObject<CamoLoadout>() ?? new CamoLoadout()
                    });
                }
            }
        }

        private void UpdateRemoteState(string id, string name, JObject st)
        {
            if (string.IsNullOrEmpty(id) || id == ClientId || st == null) return;
            if (!Remotes.TryGetValue(id, out var proxy))
            {
                var go = new GameObject($"RemoteSniper_{id}");
                var rig = go.AddComponent<GhillieCharacterRig>();
                var camo = st["camoLoadout"]?.ToObject<CamoLoadout>() ?? new CamoLoadout();
                rig.BuildRig(id, false, camo, null, (ownerId, part, dist, hitPos) =>
                {
                    float dmg = part == "head" ? 100f : (part == "torso" ? 95f : 56f);
                    SendHit(ownerId, part, dmg, dist, GameConfig.ActiveLoadout.rifleId, hitPos);
                });
                proxy = new RemoteSniperProxy { id = id, name = name, rig = rig, slotIndex = Mathf.Clamp(Remotes.Count + 1, 1, 4) };
                Remotes[id] = proxy;
            }
            proxy.targetPos = new Vector3(st.Value<float>("x"), st.Value<float>("y"), st.Value<float>("z"));
            proxy.targetYaw = st.Value<float>("yaw") * Mathf.Rad2Deg;
            proxy.targetPitch = st.Value<float>("pitch") * Mathf.Rad2Deg;
            proxy.speed = st.Value<float>("speed");
            proxy.alive = st.Value<bool>("alive");
            proxy.isScoped = st.Value<bool>("isScoped");
            string s = st.Value<string>("stance") ?? "crouch";
            proxy.stance = s == "prone" ? Stance.Prone : (s == "kneel" ? Stance.Kneel : (s == "stand" ? Stance.Stand : Stance.Crouch));
        }

        public void ClearRemotes()
        {
            foreach (var kv in Remotes) if (kv.Value.rig != null) Destroy(kv.Value.rig.gameObject);
            Remotes.Clear();
        }

        private void OnDestroy() => Disconnect(true);
    }
}
