using UnityEngine;

namespace GhillieWars
{
    public class PlayerSniperController : MonoBehaviour
    {
        public Camera PlayerCam { get; private set; }
        public GhillieCharacterRig CharacterRig { get; private set; }
        public Stance CurrentStance { get; private set; } = Stance.Crouch;
        public bool IsScoped { get; private set; }
        public bool IsBinoculars { get; private set; }
        public bool IsHoldingBreath { get; private set; }
        public bool IsBipodDeployed { get; private set; }
        public bool IsWeaponBraced { get; private set; }
        public bool IsOnLadder { get; private set; }
        public bool IsThirdPerson { get; set; }
        public bool IsAlive { get; private set; } = true;
        public bool InputEnabled { get; set; } = true;

        public float Health { get; private set; } = 100f;
        public float Stamina { get; private set; } = 100f;
        public float Breath { get; private set; } = 100f;
        public int AmmoInMag { get; private set; } = 5;
        public int ReserveAmmo { get; private set; } = 30;
        public float ZeroDistance { get; private set; } = 100f;
        public float ScopeZoom { get; private set; } = 8f; // 4x, 8x, 12x
        public float RangefinderDist { get; private set; }
        public int StonesLeft { get; private set; } = 3;
        public int SmokeLeft { get; private set; } = 2;
        public int FlaresLeft { get; private set; } = 1;
        public float HeartRateBpm { get; private set; } = 66f;
        public bool ShowDopeCard { get; set; } = true;
        public float YawDeg { get; private set; }
        public float PitchDeg { get; private set; }
        public float FreelookYawOffset { get; private set; }
        public Vector3 Velocity { get; private set; }
        public ConcealmentBreakdown Concealment { get; private set; }
        public bool RecentlyFired => Time.time - _lastShotTime < 3.2f;
        public float DamageFlashAlpha { get; private set; }
        public float SuppressionFlinch { get; private set; }
        public bool KillcamActive => _killcamTimer > 0f;
        public string KillcamLabel { get; private set; } = "";
        public float AdsBlend { get; private set; }
        public bool ShowScopeOptic => IsScoped && AdsBlend >= 0.84f;
        public Vector2 ScopeParallaxOffset => new Vector2(_scopeLagX, _scopeLagY);

        public System.Action<Vector3, Vector3, string, bool> OnLocalFired; // (origin, aimDir, rifleId, suppressed)
        public System.Action<string, Vector3> OnLocalToolUsed; // ("smoke"/"decoy"/"tripwire_flare", pos)
        public System.Action<Vector3, float> OnBinocularSpotPing; // (worldPos, distMeters)

        private static readonly float[] ZeroSteps = { 100, 200, 300, 450, 600, 750, 900, 1050, 1200, 1400, 1609 };
        private int _zeroIdx;
        private float _boltCooldown;
        private float _reloadTimer;
        private float _lastShotTime = -10f;
        private float _stepAccum;
        private float _rollTimer;
        private float _rollDir;
        private float _vaultTimer;
        private Vector3 _vaultStart, _vaultEnd;
        private float _eyeHeight = 1.15f;
        private float _swayPhase;
        private float _walkBobPhase;
        private float _barrelFoldBlend;
        private float _cameraTrauma;
        private float _recoilPitchVel;
        private bool _wasHoldingBreath;
        private bool _wasBipod;
        private float _concealEvalTimer;
        private float _killcamTimer;
        private Vector3 _killcamTargetPos;
        private float _scopeLagX;
        private float _scopeLagY;
        private float _heartbeatPhase;
        private float _heartbeatAudioTimer;

        public void Initialize(Camera cam, LoadoutSlot slot, Vector3 spawnPos, float facingYawDeg)
        {
            PlayerCam = cam;
            transform.position = spawnPos;
            YawDeg = facingYawDeg;
            PitchDeg = 0f;
            FreelookYawOffset = 0f;
            CurrentStance = Stance.Crouch;
            Health = 100f;
            Stamina = 100f;
            Breath = 100f;
            IsAlive = true;
            IsScoped = false;
            IsBinoculars = false;
            StonesLeft = 3;
            SmokeLeft = 2;
            FlaresLeft = 1;
            HeartRateBpm = 66f;
            ShowDopeCard = true;
            _zeroIdx = 0;
            ZeroDistance = ZeroSteps[0];
            ScopeZoom = 8f;

            var rifleDef = GameConfig.GetRifle(slot.rifleId);
            AmmoInMag = rifleDef.magSize;
            ReserveAmmo = rifleDef.reserveAmmo;

            if (CharacterRig == null)
            {
                var rigGo = new GameObject("LocalSniperRig");
                rigGo.transform.SetParent(transform, false);
                CharacterRig = rigGo.AddComponent<GhillieCharacterRig>();
            }
            CharacterRig.BuildRig("local", true, slot.camo, slot, null);
            CharacterRig.SetFirstPersonVisibility(!IsThirdPerson, IsScoped || IsBinoculars);
            transform.rotation = Quaternion.Euler(0f, YawDeg, 0f);
        }

        public void ForcePoseForQA(Vector3 pos, float yawDeg, float pitchDeg, Stance stance, bool scoped, bool thirdPerson)
        {
            transform.position = pos;
            YawDeg = yawDeg;
            PitchDeg = pitchDeg;
            CurrentStance = stance;
            IsScoped = scoped;
            AdsBlend = scoped ? 1f : 0f;
            _scopeLagX = 0f; _scopeLagY = 0f;
            IsThirdPerson = thirdPerson;
            IsBinoculars = false;
            FreelookYawOffset = 0f;
            transform.rotation = Quaternion.Euler(0f, YawDeg, 0f);
            if (CharacterRig != null)
            {
                CharacterRig.SetFirstPersonVisibility(!thirdPerson, ShowScopeOptic || IsBinoculars);
                CharacterRig.UpdatePose(stance, 0f, pitchDeg, scoped, 0f, 1f);
            }
            UpdateCameraTransform(0.016f);
            if ((scoped || IsBinoculars) && PlayerCam != null)
            {
                RangefinderDist = Physics.Raycast(PlayerCam.transform.position, PlayerCam.transform.forward, out RaycastHit rfHit, 1800f) ? rfHit.distance : 0f;
            }
            Concealment = ConcealmentSystem.Evaluate(transform.position, CurrentStance, 0f, CharacterRig.Loadout, RecentlyFired, IsScoped);
            EcologicalFoliageSystem.Instance?.UpdateSniperState(0, transform.position, Vector3.zero, CurrentStance, true);
        }

        public void TakeDamage(float dmg, Vector3? killerPos = null, string killerInfo = null)
        {
            if (!IsAlive) return;
            Health = Mathf.Max(0f, Health - dmg);
            DamageFlashAlpha = Mathf.Min(1f, DamageFlashAlpha + 0.72f);
            _cameraTrauma = Mathf.Min(1f, _cameraTrauma + 0.55f);
            HeartRateBpm = Mathf.Min(158f, HeartRateBpm + 34f);
            if (Health <= 0f)
            {
                IsAlive = false;
                IsScoped = false;
                IsBinoculars = false;
                if (killerPos.HasValue)
                {
                    _killcamTargetPos = killerPos.Value;
                    _killcamTimer = 4.5f;
                    KillcamLabel = killerInfo ?? "ELIMINATED BY HOSTILE SNIPER";
                }
            }
        }

        public void TriggerNearMissFlinch(Vector3 passPos)
        {
            if (!IsAlive) return;
            if (Vector3.Distance(transform.position + Vector3.up * _eyeHeight, passPos) < 9.5f)
            {
                SuppressionFlinch = Mathf.Min(1f, SuppressionFlinch + 0.65f);
                _cameraTrauma = Mathf.Min(1f, _cameraTrauma + 0.35f);
                HeartRateBpm = Mathf.Min(158f, HeartRateBpm + 22f);
                SpatialAudioManager.Instance?.Play2D("bullet_whizz", 0.88f, 0.08f);
            }
        }

        private void Update()
        {
            if (PlayerCam == null || CharacterRig == null) return;
            float dt = Time.deltaTime;

            if (BallisticsSystem.Instance != null && BallisticsSystem.Instance.BulletCamActive)
            {
                PlayerCam.fieldOfView = 42f;
                PlayerCam.transform.position = BallisticsSystem.Instance.BulletCamPos;
                PlayerCam.transform.LookAt(BallisticsSystem.Instance.BulletCamLookAt);
                return;
            }

            if (!IsAlive)
            {
                // Post-death Tactical Killcam (frames killer sniper position, skippable with Space)
                if (_killcamTimer > 0f)
                {
                    _killcamTimer -= dt;
                    if (Input.GetKeyDown(KeyCode.Space)) _killcamTimer = 0f;
                    Vector3 dir = (_killcamTargetPos - transform.position).normalized;
                    Vector3 camP = _killcamTargetPos - dir * 5.2f + Vector3.up * 2.2f;
                    PlayerCam.fieldOfView = 52f;
                    PlayerCam.transform.position = Vector3.Lerp(PlayerCam.transform.position, camP, Mathf.Min(1f, dt * 4f));
                    PlayerCam.transform.LookAt(_killcamTargetPos + Vector3.up * 0.9f);
                    return;
                }
                // Spectator free-orbit view
                if (InputEnabled && Cursor.lockState == CursorLockMode.Locked)
                {
                    YawDeg += Input.GetAxis("Mouse X") * 2.2f;
                    PitchDeg = Mathf.Clamp(PitchDeg - Input.GetAxis("Mouse Y") * 2.2f, -65f, 65f);
                }
                Vector3 orbit = Quaternion.Euler(PitchDeg + 25f, YawDeg, 0f) * new Vector3(0, 0, -14f);
                PlayerCam.fieldOfView = 68f;
                PlayerCam.transform.position = transform.position + Vector3.up * 3f + orbit;
                PlayerCam.transform.LookAt(transform.position + Vector3.up * 1.2f);
                return;
            }

            DamageFlashAlpha = Mathf.Max(0f, DamageFlashAlpha - dt * 1.45f);
            SuppressionFlinch = Mathf.Max(0f, SuppressionFlinch - dt * 1.85f);
            _cameraTrauma = Mathf.Max(0f, _cameraTrauma - dt * 2.4f);

            // ACE3-Style Sniper Heart Rate Physiology (BPM rises on sprint/roll/suppression, calms prone & on breath-hold!)
            float hSpdNow = new Vector2(Velocity.x, Velocity.z).magnitude;
            float targetBpm = CurrentStance == Stance.Prone ? 60f : (CurrentStance == Stance.Stand ? 74f : 67f);
            if (hSpdNow > 4.2f) targetBpm = 142f;
            else if (hSpdNow > 1.8f) targetBpm = 104f;
            else if (hSpdNow > 0.3f) targetBpm = 84f;
            if (IsHoldingBreath) targetBpm -= 10f;
            float bpmRate = targetBpm > HeartRateBpm ? 18f : (CurrentStance == Stance.Prone ? 13f : 8f);
            HeartRateBpm = Mathf.Clamp(Mathf.MoveTowards(HeartRateBpm, targetBpm, bpmRate * dt), 56f, 158f);
            _heartbeatPhase += dt * (HeartRateBpm / 60f) * Mathf.PI * 2f;
            if (HeartRateBpm > 108f && (IsScoped || Health < 55f))
            {
                _heartbeatAudioTimer -= dt;
                if (_heartbeatAudioTimer <= 0f)
                {
                    _heartbeatAudioTimer = 60f / HeartRateBpm;
                    SpatialAudioManager.Instance?.Play2D("heartbeat_thump", Mathf.Clamp((HeartRateBpm - 102f) / 70f, 0.16f, 0.62f), 0.02f);
                }
            }

            if (InputEnabled)
            {
                HandleLookInput(dt);
                HandleStanceAndActions(dt);
                HandleMovement(dt);
                HandleCombatAndTools(dt);
            }

            // Smooth concealment evaluation (every 0.12s)
            _concealEvalTimer -= dt;
            if (_concealEvalTimer <= 0f)
            {
                _concealEvalTimer = 0.12f;
                Concealment = ConcealmentSystem.Evaluate(transform.position, CurrentStance, Velocity.magnitude, CharacterRig.Loadout, RecentlyFired, IsScoped);
            }

            // Smooth ADS eye-relief transition (lifts 3D scope to eye before opening optical glass!)
            AdsBlend = Mathf.MoveTowards(AdsBlend, IsScoped ? 1f : 0f, dt * 5.2f);
            _scopeLagX = Mathf.Lerp(_scopeLagX, 0f, Mathf.Min(1f, dt * 9.5f));
            _scopeLagY = Mathf.Lerp(_scopeLagY, 0f, Mathf.Min(1f, dt * 9.5f));

            // Update foliage flattening & character rig animation
            EcologicalFoliageSystem.Instance?.UpdateSniperState(0, transform.position, Velocity, CurrentStance, IsAlive);
            float rollAngle = _rollTimer > 0f ? Mathf.Lerp(360f * _rollDir, 0f, _rollTimer / 0.52f) : 0f;
            CharacterRig.SetFirstPersonVisibility(!IsThirdPerson, ShowScopeOptic || IsBinoculars);
            CharacterRig.UpdatePose(CurrentStance, Velocity.magnitude, PitchDeg, IsScoped, rollAngle, dt);
            UpdateCameraTransform(dt);
        }

        private void HandleLookInput(float dt)
        {
            if (Cursor.lockState != CursorLockMode.Locked) return;
            float userSens = GameConfig.Profile?.settings?.mouseSensitivity ?? 1.0f;
            float sens = (IsScoped ? (1.4f / (ScopeZoom * 0.42f)) : (IsBinoculars ? 0.6f : 2.1f)) * userSens;
            float mx = Input.GetAxis("Mouse X") * sens;
            float my = Input.GetAxis("Mouse Y") * sens;
            _scopeLagX = Mathf.Clamp(_scopeLagX + mx * 0.045f, -0.35f, 0.35f);
            _scopeLagY = Mathf.Clamp(_scopeLagY - my * 0.045f, -0.35f, 0.35f);

            if (Input.GetKey(KeyCode.LeftAlt) && !IsScoped)
            {
                FreelookYawOffset = Mathf.Clamp(FreelookYawOffset + mx, -85f, 85f);
            }
            else
            {
                YawDeg += mx;
                FreelookYawOffset = Mathf.MoveTowards(FreelookYawOffset, 0f, dt * 320f);
            }
            PitchDeg = Mathf.Clamp(PitchDeg - my, -72f, 76f);
            transform.rotation = Quaternion.Euler(0f, YawDeg, 0f);
        }

        private void HandleStanceAndActions(float dt)
        {
            var keys = GameConfig.Profile?.settings?.keys ?? new KeybindConfig();
            if (Input.GetKeyDown(keys.thirdPerson)) IsThirdPerson = !IsThirdPerson;
            if (Input.GetKeyDown(keys.nvg)) HDRPWeatherController.Instance?.ToggleNvg();

            if (Input.GetKeyDown(keys.crouch)) CurrentStance = CurrentStance == Stance.Crouch ? Stance.Stand : Stance.Crouch;
            if (Input.GetKeyDown(keys.kneel)) CurrentStance = CurrentStance == Stance.Kneel ? Stance.Stand : Stance.Kneel;
            if (Input.GetKeyDown(keys.prone)) CurrentStance = CurrentStance == Stance.Prone ? Stance.Crouch : Stance.Prone;

            // Prone tactical roll left/right (rebindable Q/E) + dry dust puff!
            if (CurrentStance == Stance.Prone && _rollTimer <= 0f && Stamina > 18f)
            {
                if (Input.GetKeyDown(keys.rollLeft))
                {
                    _rollTimer = 0.52f; _rollDir = -1f; Stamina -= 16f;
                    HeartRateBpm = Mathf.Min(158f, HeartRateBpm + 20f);
                    SpatialAudioManager.Instance?.Play2D("vault_cloth", 0.55f);
                    EcologicalFoliageSystem.Instance?.SpawnDustPuff(transform.position, 0.85f, 8);
                }
                if (Input.GetKeyDown(keys.rollRight))
                {
                    _rollTimer = 0.52f; _rollDir = 1f; Stamina -= 16f;
                    HeartRateBpm = Mathf.Min(158f, HeartRateBpm + 20f);
                    SpatialAudioManager.Instance?.Play2D("vault_cloth", 0.55f);
                    EcologicalFoliageSystem.Instance?.SpawnDustPuff(transform.position, 0.85f, 8);
                }
            }

            // Vault low obstacles (Space)
            if (Input.GetKeyDown(KeyCode.Space) && _vaultTimer <= 0f && !IsOnLadder)
            {
                if (CurrentStance == Stance.Prone) { CurrentStance = Stance.Crouch; }
                else if (TryStartVault()) { }
            }

            // Scope & Binoculars
            if (Input.GetKeyDown(keys.binoculars))
            {
                IsBinoculars = !IsBinoculars;
                if (IsBinoculars) IsScoped = false;
                SpatialAudioManager.Instance?.Play2D("scope_click", 0.45f);
            }
            if (Input.GetMouseButtonDown(1))
            {
                IsScoped = !IsScoped;
                if (IsScoped) IsBinoculars = false;
                SpatialAudioManager.Instance?.Play2D("scope_click", 0.55f);
            }

            // Variable scope zoom (4x / 8x / 12x)
            if (IsScoped)
            {
                float scroll = Input.GetAxis("Mouse ScrollWheel");
                if (scroll > 0.05f || Input.GetKeyDown(KeyCode.V))
                {
                    ScopeZoom = ScopeZoom < 6f ? 8f : (ScopeZoom < 10f ? 12f : 4f);
                    SpatialAudioManager.Instance?.Play2D("scope_click", 0.4f);
                }
                else if (scroll < -0.05f)
                {
                    ScopeZoom = ScopeZoom > 10f ? 8f : (ScopeZoom > 6f ? 4f : 12f);
                    SpatialAudioManager.Instance?.Play2D("scope_click", 0.4f);
                }
            }

            // Zeroing (100m - 1609m)
            if (Input.GetKeyDown(KeyCode.PageUp) || Input.GetKeyDown(KeyCode.RightBracket))
            {
                _zeroIdx = Mathf.Min(ZeroSteps.Length - 1, _zeroIdx + 1);
                ZeroDistance = ZeroSteps[_zeroIdx];
                SpatialAudioManager.Instance?.Play2D("scope_click", 0.35f, 0.01f);
            }
            if (Input.GetKeyDown(KeyCode.PageDown) || Input.GetKeyDown(KeyCode.LeftBracket))
            {
                _zeroIdx = Mathf.Max(0, _zeroIdx - 1);
                ZeroDistance = ZeroSteps[_zeroIdx];
                SpatialAudioManager.Instance?.Play2D("scope_click", 0.35f, 0.01f);
            }
        }

        private bool TryStartVault()
        {
            Vector3 fwd = new Vector3(transform.forward.x, 0f, transform.forward.z).normalized;
            if (Physics.Raycast(transform.position + Vector3.up * 0.65f, fwd, out RaycastHit hit, 1.5f))
            {
                if (!Physics.Raycast(transform.position + Vector3.up * 1.45f, fwd, 1.8f))
                {
                    _vaultStart = transform.position;
                    _vaultEnd = transform.position + fwd * 2.1f;
                    if (TerrainWorldBuilder.Instance != null)
                        _vaultEnd.y = Mathf.Max(transform.position.y, TerrainWorldBuilder.Instance.SampleHeight(_vaultEnd.x, _vaultEnd.z));
                    _vaultTimer = 0.38f;
                    SpatialAudioManager.Instance?.Play2D("vault_cloth", 0.65f);
                    return true;
                }
            }
            return false;
        }

        private void HandleMovement(float dt)
        {
            var world = TerrainWorldBuilder.Instance;

            if (_vaultTimer > 0f)
            {
                _vaultTimer -= dt;
                float u = 1f - Mathf.Clamp01(_vaultTimer / 0.38f);
                Vector3 p = Vector3.Lerp(_vaultStart, _vaultEnd, u);
                p.y += Mathf.Sin(u * Mathf.PI) * 0.72f;
                transform.position = p;
                Velocity = (_vaultEnd - _vaultStart) / 0.38f;
                return;
            }

            // Ladder detection & climbing
            IsOnLadder = false;
            if (world != null)
            {
                foreach (var lad in world.Ladders)
                {
                    float hDist = Vector2.Distance(new Vector2(transform.position.x, transform.position.z), new Vector2(lad.bottom.x, lad.bottom.z));
                    if (hDist < 1.25f && transform.position.y >= lad.bottom.y - 0.5f && transform.position.y <= lad.bottom.y + lad.height + 0.5f)
                    {
                        float vIn = Input.GetAxisRaw("Vertical");
                        if (Mathf.Abs(vIn) > 0.1f || transform.position.y > lad.bottom.y + 0.6f)
                        {
                            IsOnLadder = true;
                            CurrentStance = Stance.Stand;
                            Vector3 p = transform.position;
                            p.y = Mathf.Clamp(p.y + vIn * 3.4f * dt, lad.bottom.y, lad.bottom.y + lad.height);
                            transform.position = p;
                            Velocity = Vector3.up * (vIn * 3.4f);
                            return;
                        }
                    }
                }
            }

            float hIn = Input.GetAxisRaw("Horizontal");
            float vIn2 = Input.GetAxisRaw("Vertical");
            Vector3 moveInput = (transform.forward * vIn2 + transform.right * hIn);
            if (moveInput.sqrMagnitude > 1f) moveInput.Normalize();

            bool shiftHeld = Input.GetKey(KeyCode.LeftShift);
            bool slowHeld = Input.GetKey(KeyCode.LeftControl);

            if (_rollTimer > 0f)
            {
                _rollTimer -= dt;
                moveInput = transform.right * _rollDir;
            }

            float baseSpeed = 3.8f;
            if (CurrentStance == Stance.Stand) baseSpeed = shiftHeld && Stamina > 5f && !IsScoped ? 5.9f : (slowHeld ? 2.0f : 3.7f);
            else if (CurrentStance == Stance.Crouch) baseSpeed = slowHeld ? 1.45f : 2.35f;
            else if (CurrentStance == Stance.Kneel) baseSpeed = slowHeld ? 1.15f : 1.75f;
            else if (CurrentStance == Stance.Prone)
            {
                // Realistic directional crawl: slower backward & sideways, fast crawl with Shift
                float crawlMul = vIn2 < -0.1f ? 0.68f : (Mathf.Abs(hIn) > 0.5f && Mathf.Abs(vIn2) < 0.2f ? 0.78f : 1.0f);
                baseSpeed = (_rollTimer > 0f ? 2.9f : (shiftHeld && Stamina > 5f ? 1.85f : (slowHeld ? 0.62f : 1.12f))) * crawlMul;
            }

            if (IsScoped || IsBinoculars) baseSpeed *= 0.52f;

            // Soft bush drag + rustle/twig snap interaction!
            float brushDrag = 1f;
            if (EcologicalFoliageSystem.Instance != null)
                brushDrag = EcologicalFoliageSystem.Instance.SampleBrushInteraction(transform.position, moveInput.magnitude * baseSpeed, out _);

            float finalSpeed = baseSpeed * brushDrag;
            Vector3 horizontal = moveInput * finalSpeed;

            // Stamina consumption / recovery
            if (shiftHeld && moveInput.sqrMagnitude > 0.1f && !IsScoped && (CurrentStance == Stance.Stand || CurrentStance == Stance.Prone))
                Stamina = Mathf.Max(0f, Stamina - 18f * dt);
            else
                Stamina = Mathf.Min(100f, Stamina + (moveInput.sqrMagnitude < 0.1f ? 22f : 10f) * dt);

            // Solid obstacle push-out (tree trunks, boulders, logs, walls) + terrain ground snap
            Vector3 nextPos = transform.position + horizontal * dt;
            if (world != null)
            {
                float maxR = world.CurrentMap.playableRadius + 14f;
                float r = Mathf.Sqrt(nextPos.x * nextPos.x + nextPos.z * nextPos.z);
                if (r > maxR) { nextPos.x *= maxR / r; nextPos.z *= maxR / r; }

                // Horizontal raycast against solid walls/buildings
                if (horizontal.sqrMagnitude > 0.0001f)
                {
                    float bodyY = CurrentStance == Stance.Prone ? 0.32f : 0.9f;
                    if (Physics.Raycast(transform.position + Vector3.up * bodyY, horizontal.normalized, out RaycastHit wallHit, finalSpeed * dt + 0.42f))
                    {
                        if (wallHit.collider.GetComponent<TerrainCollider>() == null && wallHit.collider.GetComponent<SniperHitbox>() == null)
                        {
                            Vector3 slide = Vector3.ProjectOnPlane(horizontal, wallHit.normal);
                            nextPos = transform.position + slide * dt;
                        }
                    }
                }

                // Support walking inside buildings & on rooftops as well as terrain
                float groundY = world.SampleHeight(nextPos.x, nextPos.z);
                if (Physics.Raycast(new Vector3(nextPos.x, transform.position.y + 1.35f, nextPos.z), Vector3.down, out RaycastHit floorHit, 3.5f))
                {
                    if (floorHit.collider.GetComponent<SniperHitbox>() == null)
                        groundY = Mathf.Max(groundY, floorHit.point.y);
                }
                nextPos.y = Mathf.Lerp(transform.position.y, groundY, Mathf.Min(1f, dt * 18f));
            }

            Velocity = (nextPos - transform.position) / Mathf.Max(0.0001f, dt);
            transform.position = nextPos;

            // Footstep & snow/mud footprint cadence
            float spd = new Vector2(Velocity.x, Velocity.z).magnitude;
            if (spd > 0.25f)
            {
                _stepAccum += spd * dt;
                float stride = CurrentStance == Stance.Prone ? 0.85f : (CurrentStance == Stance.Stand ? 1.55f : 1.15f);
                if (_stepAccum >= stride)
                {
                    _stepAccum = 0f;
                    string surf = world != null ? world.SampleSurface(transform.position.x, transform.position.z) : "dry_grass";
                    SpatialAudioManager.Instance?.PlayFootstep(surf, transform.position, CurrentStance, Mathf.Clamp01(spd / 5f));
                    EcologicalFoliageSystem.Instance?.StampFootprint(transform.position, YawDeg, surf, CurrentStance == Stance.Prone);
                    if (spd > 4.2f && (surf == "sand" || surf == "rubble" || surf == "dry_grass"))
                        EcologicalFoliageSystem.Instance?.SpawnDustPuff(transform.position, 0.7f, 6);
                }
            }

            // Auto Bipod (prone stationary) & Weapon Bracing (near cover ledges / windows / logs)
            IsBipodDeployed = CurrentStance == Stance.Prone && CharacterRig.Rifle.HasBipod && spd < 0.25f;
            IsWeaponBraced = false;
            if (!IsBipodDeployed && spd < 0.35f && world != null)
            {
                foreach (var ledge in world.CoverLedges)
                {
                    if (Vector2.Distance(new Vector2(transform.position.x, transform.position.z), new Vector2(ledge.position.x, ledge.position.z)) < ledge.width * 0.55f + 1.1f)
                    {
                        float dy = ledge.topY - transform.position.y;
                        if (dy >= 0.45f && dy <= 1.65f) { IsWeaponBraced = true; break; }
                    }
                }
            }
            if ((IsBipodDeployed || IsWeaponBraced) && !_wasBipod)
                SpatialAudioManager.Instance?.Play2D("bipod_deploy", 0.42f);
            _wasBipod = IsBipodDeployed || IsWeaponBraced;
        }

        private void HandleCombatAndTools(float dt)
        {
            if (_boltCooldown > 0f) _boltCooldown -= dt;
            if (_reloadTimer > 0f)
            {
                _reloadTimer -= dt;
                if (_reloadTimer <= 0f)
                {
                    var def = CharacterRig.Rifle.Def;
                    int need = def.magSize - AmmoInMag;
                    int take = Mathf.Min(need, ReserveAmmo);
                    AmmoInMag += take;
                    ReserveAmmo -= take;
                }
            }

            // Hold breath (Shift while scoped) with inhale/exhale audio
            bool wantHold = IsScoped && Input.GetKey(KeyCode.LeftShift) && Breath > 4f;
            if (wantHold)
            {
                IsHoldingBreath = true;
                Breath = Mathf.Max(0f, Breath - 26f * dt);
                if (!_wasHoldingBreath) SpatialAudioManager.Instance?.Play2D("breath_inhale", 0.5f, 0.02f);
            }
            else
            {
                if (_wasHoldingBreath) SpatialAudioManager.Instance?.Play2D("breath_exhale", 0.52f, 0.02f);
                IsHoldingBreath = false;
                Breath = Mathf.Min(100f, Breath + 22f * dt);
            }
            _wasHoldingBreath = IsHoldingBreath;

            // Live Rangefinder when scoped or in binoculars
            if (IsScoped || IsBinoculars)
            {
                if (Physics.Raycast(PlayerCam.transform.position, PlayerCam.transform.forward, out RaycastHit rfHit, 1800f))
                    RangefinderDist = rfHit.distance;
                else
                    RangefinderDist = 0f;
            }

            // Reload (rebindable R)
            var rKey = GameConfig.Profile?.settings?.keys?.reload ?? KeyCode.R;
            if (Input.GetKeyDown(rKey) && _reloadTimer <= 0f && ReserveAmmo > 0 && AmmoInMag < CharacterRig.Rifle.Def.magSize)
            {
                _reloadTimer = CharacterRig.Rifle.Def.reloadTime;
                CharacterRig.Rifle.TriggerReloadAnimation(_reloadTimer);
            }

            // Fire [LMB]
            if (Input.GetMouseButtonDown(0) && Cursor.lockState == CursorLockMode.Locked && _boltCooldown <= 0f && _reloadTimer <= 0f && !IsBinoculars)
            {
                if (AmmoInMag > 0)
                {
                    AmmoInMag--;
                    var def = CharacterRig.Rifle.Def;
                    _boltCooldown = def.boltTime;
                    _lastShotTime = Time.time;

                    Vector3 origin = IsScoped ? PlayerCam.transform.position + PlayerCam.transform.forward * 0.45f : CharacterRig.Rifle.MuzzlePoint.position;
                    Vector3 dir = PlayerCam.transform.forward;
                    if (!IsScoped)
                    {
                        dir += new Vector3(Random.Range(-0.025f, 0.025f), Random.Range(-0.025f, 0.025f), 0f);
                        dir.Normalize();
                    }

                    BallisticsSystem.Instance?.FireShot("local", true, def, origin, dir, ZeroDistance, CharacterRig.Rifle.HasSuppressor, true);
                    EcologicalFoliageSystem.Instance?.TriggerMuzzleBlast(origin, dir, CharacterRig.Rifle.HasSuppressor, CurrentStance == Stance.Prone);
                    CharacterRig.Rifle.TriggerFireVisuals();
                    _cameraTrauma = Mathf.Min(1f, _cameraTrauma + (CharacterRig.Rifle.HasSuppressor ? 0.22f : 0.42f));
                    _scopeLagY = Mathf.Clamp(_scopeLagY + 0.26f, -0.35f, 0.35f);

                    // Recoil kick (reduced by prone/bipod/bracing!)
                    float stab = IsBipodDeployed ? 0.42f : (IsWeaponBraced ? 0.58f : (CurrentStance == Stance.Prone ? 0.65f : 1.0f));
                    _recoilPitchVel = def.recoilPitch * 110f * stab;
                    OnLocalFired?.Invoke(origin, dir, def.id, CharacterRig.Rifle.HasSuppressor);
                }
                else if (ReserveAmmo > 0)
                {
                    _reloadTimer = CharacterRig.Rifle.Def.reloadTime;
                    CharacterRig.Rifle.TriggerReloadAnimation(_reloadTimer);
                }
            }

            // [3] Distraction Stone
            if (Input.GetKeyDown(KeyCode.Alpha3) && StonesLeft > 0)
            {
                StonesLeft--;
                Vector3 throwPos = PlayerCam.transform.position + PlayerCam.transform.forward * 0.6f;
                BallisticsSystem.Instance?.ThrowDistractionStone(throwPos, PlayerCam.transform.forward);
                OnLocalToolUsed?.Invoke("decoy", throwPos);
            }

            // [4] Spotter Smoke Canister (LOS-blocking!)
            if (Input.GetKeyDown(KeyCode.Alpha4) && SmokeLeft > 0)
            {
                SmokeLeft--;
                Vector3 dropPos = transform.position + transform.forward * 5.5f;
                if (TerrainWorldBuilder.Instance != null)
                    dropPos.y = TerrainWorldBuilder.Instance.SampleHeight(dropPos.x, dropPos.z);
                EcologicalFoliageSystem.Instance?.SpawnSmokeCanister(dropPos, 22f);
                OnLocalToolUsed?.Invoke("smoke", dropPos);
            }

            // [5] Perimeter Tripwire Alarm Flare (flank security behind nest!)
            if (Input.GetKeyDown(KeyCode.Alpha5) && FlaresLeft > 0)
            {
                FlaresLeft--;
                Vector3 plantPos = transform.position + transform.forward * 1.4f;
                if (TerrainWorldBuilder.Instance != null)
                    plantPos.y = TerrainWorldBuilder.Instance.SampleHeight(plantPos.x, plantPos.z);
                EcologicalFoliageSystem.Instance?.PlantTripwireFlare("local", plantPos, YawDeg);
                OnLocalToolUsed?.Invoke("tripwire_flare", plantPos);
            }

            // [K] Toggle Laminated DOPE Ballistic Range Card in scope
            if (Input.GetKeyDown(KeyCode.K))
            {
                ShowDopeCard = !ShowDopeCard;
                SpatialAudioManager.Instance?.Play2D("scope_click", 0.28f, 0.02f);
            }

            // [F] Binocular Tactical Spot-Ping (compass bearing ping only — zero wallhacks!)
            if (IsBinoculars && Input.GetKeyDown(KeyCode.F) && Physics.Raycast(PlayerCam.transform.position, PlayerCam.transform.forward, out RaycastHit spotHit, 1600f))
            {
                OnBinocularSpotPing?.Invoke(spotHit.point, spotHit.distance);
                SpatialAudioManager.Instance?.Play2D("uav_ping", 0.45f, 0.02f);
            }
        }

        private void PlayBoltSound() => SpatialAudioManager.Instance?.Play2D("bolt_cycle", 0.55f);

        private void UpdateCameraTransform(float dt)
        {
            float targetEye = CurrentStance == Stance.Prone ? 0.36f : (CurrentStance == Stance.Kneel ? 0.88f : (CurrentStance == Stance.Crouch ? 1.12f : 1.66f));
            _eyeHeight = Mathf.Lerp(_eyeHeight, targetEye, Mathf.Min(1f, dt * 11f));

            // Realistic breathing weapon sway modulated by posture, bipod/bracing & breath-hold
            _swayPhase += dt * (IsHoldingBreath ? 0.4f : 1.85f);
            float swayBase = CurrentStance == Stance.Prone ? 0.14f : (CurrentStance == Stance.Kneel ? 0.36f : (CurrentStance == Stance.Crouch ? 0.45f : 0.82f));
            if (IsBipodDeployed) swayBase *= 0.25f;
            else if (IsWeaponBraced) swayBase *= 0.42f;
            if (IsHoldingBreath) swayBase *= 0.12f;
            swayBase *= (CharacterRig.Rifle != null ? CharacterRig.Rifle.Def.swayMultiplier : 1f);

            if (_recoilPitchVel > 0.01f)
            {
                PitchDeg = Mathf.Clamp(PitchDeg - _recoilPitchVel * dt * 5f, -72f, 76f);
                _recoilPitchVel = Mathf.Lerp(_recoilPitchVel, 0f, dt * 9f);
            }

            // Realistic heart-rate micro-pulse jump on scope reticle (spiked after sprint/suppression!)
            float pulseExc = Mathf.Clamp01((HeartRateBpm - 72f) / 80f);
            float heartKick = Mathf.Pow(Mathf.Max(0f, Mathf.Sin(_heartbeatPhase)), 8f) * pulseExc * (IsHoldingBreath ? 0.10f : 0.34f);
            float swayPitch = (IsScoped || IsBinoculars) ? (Mathf.Sin(_swayPhase * 1.1f) * swayBase - heartKick) : 0f;
            float swayYaw = (IsScoped || IsBinoculars) ? (Mathf.Cos(_swayPhase * 0.72f) * swayBase * 0.85f + heartKick * 0.35f) : 0f;

            // Subtle camera recoil trauma & near-miss flinch + stride walk bob
            float hSpeed = new Vector2(Velocity.x, Velocity.z).magnitude;
            if (hSpeed > 0.2f) _walkBobPhase += dt * (4.2f + hSpeed * 1.35f);
            float bobY = (!IsScoped && !IsThirdPerson) ? Mathf.Sin(_walkBobPhase * 2f) * Mathf.Clamp01(hSpeed / 5f) * 0.032f : 0f;
            float traumaPitch = Mathf.Sin(Time.time * 42f) * _cameraTrauma * _cameraTrauma * 1.35f;
            float traumaRoll = Mathf.Cos(Time.time * 36f) * (_cameraTrauma * _cameraTrauma * 1.1f + SuppressionFlinch * 1.8f);

            Quaternion camRot = Quaternion.Euler(PitchDeg + swayPitch + traumaPitch, YawDeg + FreelookYawOffset + swayYaw, traumaRoll);
            if (IsThirdPerson && !IsScoped && !IsBinoculars)
            {
                Vector3 anchor = transform.position + Vector3.up * (_eyeHeight + 0.35f);
                Vector3 offset = camRot * new Vector3(0.75f, 0.85f, -2.55f);
                PlayerCam.transform.position = anchor + offset;
                PlayerCam.transform.LookAt(anchor + camRot * Vector3.forward * 2.2f);
                if (CharacterRig != null && CharacterRig.Rifle != null)
                    CharacterRig.Rifle.transform.localScale = Vector3.one;
            }
            else
            {
                PlayerCam.transform.position = transform.position + Vector3.up * (_eyeHeight + bobY);
                PlayerCam.transform.rotation = camRot;

                // Tarkov / Ready-or-Not Barrel Obstruction Folding + Smooth ADS Eye-Relief Lift + Breath/Stride Sway!
                if (CharacterRig != null && CharacterRig.Rifle != null && !ShowScopeOptic && !IsBinoculars)
                {
                    bool obstructed = !IsScoped && Physics.Raycast(PlayerCam.transform.position, PlayerCam.transform.forward, out RaycastHit wHit, 0.95f)
                                      && wHit.collider.GetComponent<SniperHitbox>() == null;
                    _barrelFoldBlend = Mathf.MoveTowards(_barrelFoldBlend, obstructed ? 1f : 0f, dt * 6.5f);

                    float adsT = Mathf.SmoothStep(0f, 1f, AdsBlend);
                    float hipSwayX = (Mathf.Cos(_swayPhase * 0.85f) * 0.007f + Mathf.Sin(_walkBobPhase) * Mathf.Clamp01(hSpeed / 4f) * 0.015f) * (1f - adsT);
                    float hipSwayY = (Mathf.Sin(_swayPhase * 1.7f) * 0.005f + Mathf.Abs(Mathf.Cos(_walkBobPhase)) * Mathf.Clamp01(hSpeed / 4f) * -0.012f) * (1f - adsT);
                    Vector3 hipLocal = new Vector3(0.21f + hipSwayX, -0.185f + hipSwayY, 0.46f);
                    Vector3 adsLocal = new Vector3(0.0f, -0.102f, 0.25f);
                    Vector3 foldLocal = new Vector3(0.18f, -0.32f, 0.22f);
                    Vector3 targetLocal = Vector3.Lerp(Vector3.Lerp(hipLocal, adsLocal, adsT), foldLocal, _barrelFoldBlend);
                    CharacterRig.Rifle.transform.position = PlayerCam.transform.TransformPoint(targetLocal);

                    Quaternion hipRot = Quaternion.Euler(1.2f, -4.5f, 0f);
                    Quaternion adsRot = Quaternion.identity;
                    Quaternion foldRot = Quaternion.Euler(-48f, -26f, 16f);
                    Quaternion targetRot = Quaternion.Slerp(Quaternion.Slerp(hipRot, adsRot, adsT), foldRot, _barrelFoldBlend);
                    CharacterRig.Rifle.transform.rotation = PlayerCam.transform.rotation * targetRot;
                    CharacterRig.Rifle.transform.localScale = Vector3.one * Mathf.Lerp(0.84f, 0.96f, adsT);
                }
            }

            float baseFov = GameConfig.Profile?.settings?.fov ?? 68f;
            float targetFov = ShowScopeOptic ? (62f / ScopeZoom) : (IsScoped ? Mathf.Lerp(baseFov, 36f, AdsBlend) : (IsBinoculars ? 14f : baseFov));
            PlayerCam.fieldOfView = Mathf.Lerp(PlayerCam.fieldOfView, targetFov, Mathf.Min(1f, dt * 16f));
            HDRPWeatherController.Instance?.SetVignette(ShowScopeOptic ? 0.44f : (Health < 40f ? 0.38f : 0.16f));
        }
    }
}
