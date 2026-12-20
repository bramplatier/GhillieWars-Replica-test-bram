using UnityEngine;

namespace GhillieWars
{
    // Tactical Utility AI + Sniper FSM (Shoot-and-Scoot, Cover Utility Scoring, Lateral Flanking, Suppression Dive, 3 Difficulty Tiers)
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

        public System.Action<SniperAIController, string, float, bool> OnEliminated;

        private Vector3 _waypoint;
        private Vector3 _lastFirePos;
        private float _stateTimer;
        private float _spotProgress;
        private float _fireCooldown;
        private float _suppressTimer;
        private int _shotsFromCurrentNest;
        private Vector3 _investigatePos;
        private float _investigateTimer;
        private bool _isAiming;
        private bool _relocating;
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
            _shotsFromCurrentNest = 0;
            _relocating = false;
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
            PickBestUtilityCoverWaypoint(135f, false);
        }

        public void AlertToSound(Vector3 soundPos, float hearRadius)
        {
            if (!IsAlive) return;
            float dist = Vector3.Distance(transform.position, soundPos);
            if (dist <= hearRadius)
            {
                // Acoustic triangulation: tighter precision for close/loud sounds, lateral flanking offset so AI doesn't walk straight in!
                float err = Mathf.Clamp(dist * 0.14f, 3f, 22f);
                Vector3 toSound = (soundPos - transform.position);
                toSound.y = 0f;
                Vector3 flankSide = Vector3.Cross(Vector3.up, toSound.normalized) * (Random.value > 0.5f ? 1f : -1f);
                _investigatePos = soundPos + flankSide * Random.Range(6f, 16f) + new Vector3(Random.Range(-err, err), 0f, Random.Range(-err, err));
                _investigateTimer = 10.5f;
            }
        }

        public void NotifyNearMiss(Vector3 passPos)
        {
            if (!IsAlive) return;
            if (Vector3.Distance(transform.position, passPos) < 11f)
            {
                // Immediate suppression dive + relocate!
                _suppressTimer = Random.Range(2.0f, 3.6f);
                CurrentStance = Stance.Prone;
                _relocating = true;
                PickBestUtilityCoverWaypoint(120f, true);
            }
        }

        private void HandleHit(string ownerId, string part, float dist, Vector3 hitPos)
        {
            if (!IsAlive) return;
            float dmg = part == "head" ? 100f : (part == "torso" ? 95f : 58f);
            Health = Mathf.Max(0f, Health - dmg);
            _suppressTimer = 1.6f;

            if (Health <= 0f)
            {
                IsAlive = false;
                Deaths++;
                EcologicalFoliageSystem.Instance?.UpdateSniperState(FoliageSlotIndex, transform.position, Vector3.zero, Stance.Prone, false);
                transform.rotation = Quaternion.Euler(86f, _yaw, 18f);
                OnEliminated?.Invoke(this, "local", dist, part == "head");
            }
            else
            {
                CurrentStance = Stance.Prone;
                _relocating = true;
                PickBestUtilityCoverWaypoint(110f, true);
            }
        }

        public void TickAI(PlayerSniperController player, float zoneRadius, float dt)
        {
            if (!IsAlive || Rig == null) return;
            var world = TerrainWorldBuilder.Instance;
            if (_fireCooldown > 0f) _fireCooldown -= dt;
            if (_investigateTimer > 0f) _investigateTimer -= dt;
            if (_suppressTimer > 0f) _suppressTimer -= dt;

            var diff = GameConfig.Profile?.settings?.aiDifficulty ?? AIDifficulty.Marksman;
            float spotMul = diff == AIDifficulty.Recruit ? 0.65f : (diff == AIDifficulty.Ghost ? 1.45f : 1.0f);
            float spreadMul = diff == AIDifficulty.Recruit ? 1.65f : (diff == AIDifficulty.Ghost ? 0.62f : 1.0f);
            float hitMul = diff == AIDifficulty.Recruit ? 0.36f : (diff == AIDifficulty.Ghost ? 0.72f : 0.54f);

            bool isHider = Role == "hider";
            bool canEngagePlayer = player != null && player.IsAlive && (Team == 0 || Team != 1) && !isHider && _suppressTimer <= 0f;

            float detectRate = 0f;
            if (canEngagePlayer)
            {
                detectRate = ConcealmentSystem.ComputeDetectionRate(Rig.EyePosition, player.transform.position + Vector3.up * 0.7f, player.Concealment, 215f) * spotMul;
                if (detectRate > 0.02f) _spotProgress = Mathf.Min(1f, _spotProgress + detectRate * dt);
                else _spotProgress = Mathf.Max(0f, _spotProgress - dt * 0.32f);
            }
            else _spotProgress = Mathf.Max(0f, _spotProgress - dt * 0.5f);

            Vector3 moveDir = Vector3.zero;
            float moveSpeed = 0f;
            _isAiming = false;

            if (_suppressTimer > 0f)
            {
                // Suppressed: hug the ground prone, zero peeking!
                CurrentStance = Stance.Prone;
            }
            else if (_spotProgress >= 0.85f && canEngagePlayer && !_relocating)
            {
                CurrentStance = Stance.Prone;
                _isAiming = true;
                Vector3 toP = (player.transform.position + Vector3.up * 0.85f) - Rig.EyePosition;
                float targetYaw = Mathf.Atan2(toP.x, toP.z) * Mathf.Rad2Deg;
                _yaw = Mathf.MoveTowardsAngle(_yaw, targetYaw, dt * (115f * spotMul));
                _pitch = Mathf.Clamp(-Mathf.Asin(Mathf.Clamp(toP.y / Mathf.Max(1f, toP.magnitude), -0.9f, 0.9f)) * Mathf.Rad2Deg, -45f, 45f);

                if (_fireCooldown <= 0f && Mathf.Abs(Mathf.DeltaAngle(_yaw, targetYaw)) < 7f)
                {
                    _fireCooldown = Random.Range(2.1f, 3.8f) / spotMul;
                    float dist = toP.magnitude;
                    Vector3 aim = (toP.normalized + new Vector3(Random.Range(-0.024f, 0.024f), Random.Range(-0.018f, 0.018f), Random.Range(-0.024f, 0.024f)) * spreadMul).normalized;
                    BallisticsSystem.Instance?.FireShot(BotId, false, Rig.Rifle.Def, Rig.Rifle.MuzzlePoint.position, aim, Mathf.Clamp(dist, 100f, 600f), Rig.Rifle.HasSuppressor);
                    EcologicalFoliageSystem.Instance?.TriggerMuzzleBlast(Rig.Rifle.MuzzlePoint.position, aim, Rig.Rifle.HasSuppressor, true);
                    Rig.Rifle.TriggerFireVisuals();

                    // Realistic hit chance vs player concealment + Killcam attribution!
                    float hitProb = Mathf.Clamp01((1f - player.Concealment.total) * hitMul);
                    if (Random.value < hitProb)
                    {
                        float dmg = Random.Range(34f, 62f) * (diff == AIDifficulty.Ghost ? 1.2f : 1.0f);
                        player.TakeDamage(dmg, transform.position, $"ELIMINATED BY {Callsign} · {Rig.Rifle.Def.name} · {dist:F0}m");
                    }
                    else
                    {
                        player.TriggerNearMissFlinch(player.transform.position + Random.insideUnitSphere * 2.5f);
                    }

                    // Shoot-and-Scoot doctrine: displace to a fresh bush/ridge after 2 shots!
                    _shotsFromCurrentNest++;
                    _lastFirePos = transform.position;
                    if (_shotsFromCurrentNest >= (diff == AIDifficulty.Recruit ? 3 : 2))
                    {
                        _shotsFromCurrentNest = 0;
                        _relocating = true;
                        PickBestUtilityCoverWaypoint(zoneRadius * 0.85f, true);
                    }
                }
            }
            else if (_investigateTimer > 0f && !_relocating)
            {
                // Cautious lateral flank toward triangulated gunshot / birds / pebble!
                CurrentStance = Stance.Crouch;
                Vector3 toS = _investigatePos - transform.position;
                toS.y = 0f;
                if (toS.magnitude > 12f)
                {
                    moveDir = toS.normalized;
                    moveSpeed = 2.05f;
                }
                _yaw = Mathf.MoveTowardsAngle(_yaw, Mathf.Atan2(toS.x, toS.z) * Mathf.Rad2Deg, dt * 95f);
            }
            else
            {
                float distFromCenter = new Vector2(transform.position.x, transform.position.z).magnitude;
                if (distFromCenter > zoneRadius * 0.84f)
                    PickBestUtilityCoverWaypoint(zoneRadius * 0.72f, false);

                Vector3 toWp = _waypoint - transform.position;
                toWp.y = 0f;
                if (toWp.magnitude > 2.8f && !(isHider && _stateTimer > 1f))
                {
                    CurrentStance = (_relocating || distFromCenter > zoneRadius * 0.84f) ? Stance.Stand : Stance.Crouch;
                    moveDir = toWp.normalized;
                    moveSpeed = CurrentStance == Stance.Stand ? 4.0f : 2.15f;
                    _yaw = Mathf.MoveTowardsAngle(_yaw, Mathf.Atan2(moveDir.x, moveDir.z) * Mathf.Rad2Deg, dt * 115f);
                }
                else
                {
                    _relocating = false;
                    CurrentStance = Stance.Prone;
                    _yaw += Mathf.Sin(Time.time * 0.48f + FoliageSlotIndex * 1.7f) * 16f * dt;
                    _stateTimer -= dt;
                    if (_stateTimer <= 0f) PickBestUtilityCoverWaypoint(zoneRadius * 0.85f, false);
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

        // Contextual Utility AI: evaluates 8 candidate ambush spots by foliage enclosure, shade, elevation & displacement!
        private void PickBestUtilityCoverWaypoint(float maxRadius, bool displaceFarFromLastFire)
        {
            var world = TerrainWorldBuilder.Instance;
            var foliage = EcologicalFoliageSystem.Instance;
            float bestScore = -999f;
            Vector3 bestPos = transform.position;

            for (int i = 0; i < 8; i++)
            {
                float r = Random.Range(18f, Mathf.Max(26f, maxRadius));
                float a = Random.Range(0f, Mathf.PI * 2f);
                Vector3 cand = new Vector3(Mathf.Cos(a) * r, 0f, Mathf.Sin(a) * r);
                if (world != null)
                {
                    cand.y = world.SampleHeight(cand.x, cand.z);
                    if (cand.y < world.CurrentMap.waterLevel + 0.4f) continue;
                }

                float foliageDens = 0f;
                if (foliage != null) foliage.SampleBrushInteraction(cand, 0f, out foliageDens);
                float shade = foliage != null ? foliage.GetShadeFactor(cand) : 0f;
                float elevBonus = Mathf.Clamp(cand.y * 0.04f, -0.3f, 0.5f);
                float displaceBonus = displaceFarFromLastFire ? Mathf.Clamp01(Vector3.Distance(cand, _lastFirePos) / 48f) * 1.1f : 0f;
                float score = foliageDens * 1.4f + shade * 0.75f + elevBonus + displaceBonus + Random.Range(0f, 0.25f);

                if (score > bestScore) { bestScore = score; bestPos = cand; }
            }

            _waypoint = bestPos;
            _stateTimer = Random.Range(8f, 18f);
        }
    }
}
