using System.Collections.Generic;
using UnityEngine;

namespace GhillieWars
{
    public class SniperAIController : MonoBehaviour
    {
        public string BotId { get; private set; }
        public string Callsign { get; private set; }
        public int Team { get; private set; }
        public string Role { get; private set; } = "none";
        public bool IsAlive { get; private set; } = true;
        public float Health { get; private set; } = 100f;
        public int Kills { get; set; }
        public int Deaths { get; set; }
        public Stance CurrentStance { get; private set; } = Stance.Crouch;
        public GhillieCharacterRig Rig { get; private set; }
        public int FoliageSlotIndex { get; set; } = 1;

        public System.Action<SniperAIController, string, float, bool> OnEliminated; // (bot, killerId, dist, headshot)

        private Vector3 _waypoint;
        private float _stateTimer;
        private float _spotProgress;
        private float _fireCooldown;
        private Vector3 _investigatePos;
        private float _investigateTimer;
        private bool _isAiming;
        private float _yaw;
        private float _pitch;
        private Vector3 _vel;

        public void Initialize(string botId, string callsign, string mapId, Vector3 spawnPos, int slotIndex, int team = 0, string role = "none")
        {
            BotId = botId;
            Callsign = callsign;
            Team = team;
            Role = role;
            FoliageSlotIndex = slotIndex;
            IsAlive = true;
            Health = 100f;
            transform.position = spawnPos;
            _yaw = Mathf.Atan2(-spawnPos.x, -spawnPos.z) * Mathf.Rad2Deg;
            transform.rotation = Quaternion.Euler(0, _yaw, 0);

            var camo = CamoLoadout.ForMap(mapId);
            var slot = new LoadoutSlot
            {
                camo = camo,
                rifleId = Random.value > 0.5f ? "m24" : "m40a3",
                foliageWrap = true,
                suppressor = Random.value > 0.4f,
                bipod = true,
                finishId = "standard"
            };

            Rig = gameObject.AddComponent<GhillieCharacterRig>();
            Rig.BuildRig(botId, false, camo, slot, HandleHit);
            PickNewCoverWaypoint();
        }

        public void AlertToSound(Vector3 soundPos, float hearRadius)
        {
            if (!IsAlive) return;
            if (Vector3.Distance(transform.position, soundPos) <= hearRadius)
            {
                _investigatePos = soundPos;
                _investigateTimer = 8.5f;
            }
        }

        private void HandleHit(string ownerId, string part, float dist, Vector3 hitPos)
        {
            if (!IsAlive) return;
            float dmg = part == "head" ? 100f : (part == "torso" ? 95f : 58f);
            Health = Mathf.Max(0f, Health - dmg);
            _investigateTimer = 6f;

            if (Health <= 0f)
            {
                IsAlive = false;
                Deaths++;
                EcologicalFoliageSystem.Instance?.UpdateSniperState(FoliageSlotIndex, transform.position, Vector3.zero, Stance.Prone, false);
                // Ragdoll collapse pose
                transform.rotation = Quaternion.Euler(86f, _yaw, 18f);
                OnEliminated?.Invoke(this, "local", dist, part == "head");
            }
            else
            {
                CurrentStance = Stance.Prone;
            }
        }

        public void TickAI(PlayerSniperController player, float zoneRadius, float dt)
        {
            if (!IsAlive || Rig == null) return;
            var world = TerrainWorldBuilder.Instance;
            if (_fireCooldown > 0f) _fireCooldown -= dt;
            if (_investigateTimer > 0f) _investigateTimer -= dt;

            // Hide & Seek: Hiders prefer staying deep prone inside cover!
            bool isHider = Role == "hider";

            // Evaluate genuine concealment-driven detection of player
            bool canEngagePlayer = player != null && player.IsAlive && (Team == 0 || Team != 1) && !isHider;
            float detectRate = 0f;
            if (canEngagePlayer)
            {
                detectRate = ConcealmentSystem.ComputeDetectionRate(Rig.EyePosition, player.transform.position + Vector3.up * 0.7f, player.Concealment, 200f);
                if (detectRate > 0.02f) _spotProgress = Mathf.Min(1f, _spotProgress + detectRate * dt);
                else _spotProgress = Mathf.Max(0f, _spotProgress - dt * 0.35f);
            }
            else _spotProgress = 0f;

            Vector3 moveDir = Vector3.zero;
            float moveSpeed = 0f;
            _isAiming = false;

            if (_spotProgress >= 0.85f && canEngagePlayer)
            {
                // Engaged target — go prone/kneel, track aim & fire realistic ballistic shot!
                CurrentStance = Stance.Prone;
                _isAiming = true;
                Vector3 toP = (player.transform.position + Vector3.up * 0.85f) - Rig.EyePosition;
                float targetYaw = Mathf.Atan2(toP.x, toP.z) * Mathf.Rad2Deg;
                _yaw = Mathf.MoveTowardsAngle(_yaw, targetYaw, dt * 130f);
                _pitch = Mathf.Clamp(-Mathf.Asin(Mathf.Clamp(toP.y / Mathf.Max(1f, toP.magnitude), -0.9f, 0.9f)) * Mathf.Rad2Deg, -45f, 45f);

                if (_fireCooldown <= 0f && Mathf.Abs(Mathf.DeltaAngle(_yaw, targetYaw)) < 8f)
                {
                    _fireCooldown = Random.Range(2.4f, 4.2f);
                    float dist = toP.magnitude;
                    Vector3 aim = (toP.normalized + new Vector3(Random.Range(-0.028f, 0.028f), Random.Range(-0.02f, 0.02f), Random.Range(-0.028f, 0.028f))).normalized;
                    BallisticsSystem.Instance?.FireShot(BotId, false, Rig.Rifle.Def, Rig.Rifle.MuzzlePoint.position, aim, Mathf.Clamp(dist, 100f, 600f), Rig.Rifle.HasSuppressor);
                    Rig.Rifle.TriggerFireVisuals();
                    // Apply realistic hit chance onto local player if unobstructed
                    float hitProb = Mathf.Clamp01((1f - player.Concealment.total) * 0.55f);
                    if (Random.value < hitProb)
                    {
                        player.TakeDamage(Random.Range(32f, 56f));
                        SpatialAudioManager.Instance?.Play2D("bullet_whizz", 0.85f);
                    }
                    else
                    {
                        SpatialAudioManager.Instance?.Play3D("bullet_whizz", player.transform.position + Random.insideUnitSphere * 2f, 0.72f, 40f);
                    }
                }
            }
            else if (_investigateTimer > 0f)
            {
                // Turn cautiously toward gunshot or distraction pebble!
                CurrentStance = Stance.Crouch;
                Vector3 toS = _investigatePos - transform.position;
                toS.y = 0f;
                if (toS.magnitude > 14f)
                {
                    moveDir = toS.normalized;
                    moveSpeed = 1.9f;
                }
                _yaw = Mathf.MoveTowardsAngle(_yaw, Mathf.Atan2(toS.x, toS.z) * Mathf.Rad2Deg, dt * 90f);
            }
            else
            {
                // Stay inside shrinking Battle Royale zone and ambush from bushes/ridges
                float distFromCenter = new Vector2(transform.position.x, transform.position.z).magnitude;
                if (distFromCenter > zoneRadius * 0.86f)
                {
                    _waypoint = transform.position.normalized * (zoneRadius * 0.55f);
                    _stateTimer = 4f;
                }

                Vector3 toWp = _waypoint - transform.position;
                toWp.y = 0f;
                if (toWp.magnitude > 2.8f && !(isHider && _stateTimer > 1f))
                {
                    CurrentStance = distFromCenter > zoneRadius * 0.86f ? Stance.Stand : Stance.Crouch;
                    moveDir = toWp.normalized;
                    moveSpeed = CurrentStance == Stance.Stand ? 3.8f : 2.1f;
                    _yaw = Mathf.MoveTowardsAngle(_yaw, Mathf.Atan2(moveDir.x, moveDir.z) * Mathf.Rad2Deg, dt * 110f);
                }
                else
                {
                    // Concealed prone ambush scan
                    CurrentStance = Stance.Prone;
                    _yaw += Mathf.Sin(Time.time * 0.45f + FoliageSlotIndex * 1.7f) * 14f * dt;
                    _stateTimer -= dt;
                    if (_stateTimer <= 0f) PickNewCoverWaypoint();
                }
            }

            Vector3 prev = transform.position;
            Vector3 next = prev + moveDir * (moveSpeed * dt);
            if (world != null) next.y = world.SampleHeight(next.x, next.z);
            transform.position = next;
            transform.rotation = Quaternion.Euler(0f, _yaw, 0f);
            _vel = (next - prev) / Mathf.Max(0.0001f, dt);

            Rig.UpdatePose(CurrentStance, _vel.magnitude, _pitch, _isAiming, 0f, dt);
            Rig.Rifle?.SetScopeGlint(_isAiming, Camera.main);
            EcologicalFoliageSystem.Instance?.UpdateSniperState(FoliageSlotIndex, transform.position, _vel, CurrentStance, IsAlive);
        }

        private void PickNewCoverWaypoint()
        {
            float r = Random.Range(24f, 118f);
            float a = Random.Range(0f, Mathf.PI * 2f);
            _waypoint = new Vector3(Mathf.Cos(a) * r, 0f, Mathf.Sin(a) * r);
            _stateTimer = Random.Range(7f, 16f);
        }
    }
}
