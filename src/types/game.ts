export type CamoZone = 'head' | 'body' | 'hands' | 'legs' | 'feet';

export type CamoPresetId =
  | 'meadow_grass'
  | 'dry_grass'
  | 'forest_moss'
  | 'forest_dirt'
  | 'stone'
  | 'snow'
  | 'sand'
  | 'concrete'
  | 'rust';

export type CamoLoadout = Record<CamoZone, CamoPresetId>;

export type SurfaceType =
  | 'meadow_grass'
  | 'dry_grass'
  | 'forest_moss'
  | 'forest_dirt'
  | 'stone'
  | 'snow'
  | 'sand'
  | 'concrete'
  | 'rust'
  | 'water';

export type RifleId = 'm24' | 'm40a3' | 'vz54' | 'vss';

export type AttachmentId =
  | 'foliage_wrap'
  | 'recoil_buttstock'
  | 'stability_grip'
  | 'ext_mag'
  | 'muzzle_brake'
  | 'suppressor'
  | 'field_bipod';

export type FinishId =
  | 'standard'
  | 'signal_orange'
  | 'electric_blue'
  | 'hot_pink'
  | 'champion_gold';

export type FieldGearId =
  | 'quick_hands'
  | 'soft_step'
  | 'endurance_pants'
  | 'trail_pants'
  | 'boundary_liner'
  | 'recovery_rig'
  | 'quick_sling'
  | 'honeycomb_cover';

export type MapId =
  | 'forest_ravine'
  | 'meadows'
  | 'snow_mountains'
  | 'factory_desert'
  | 'coast_dunes'
  | 'tutorial'
  | 'shooting_range';

export type TimeOfDay = 'day' | 'dusk' | 'night' | 'overcast';

export type GameModeId = 'battle_royale' | 'deathmatch' | 'tdm' | 'ctf' | 'tutorial' | 'range';

export type Stance = 'stand' | 'crouch' | 'prone';

export type OpticMode = 'none' | 'binoculars' | 'scope';

export type TeamId = 0 | 1 | 2; // 0 = FFA, 1 = Alpha (green), 2 = Bravo (amber/red)

export type ReticleStyle = 'mildot' | 'bdc' | 'nvg';

export type GraphicsQuality = 'low' | 'balanced' | 'high';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface CamoPresetConfig {
  id: CamoPresetId;
  name: string;
  shortName: string;
  description: string;
  style: 'ghillie' | 'surface';
  tuftTexture: string;
  surfaceTexture: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  swatch: string;
  affinities: Record<SurfaceType, number>;
}

export interface RifleConfig {
  id: RifleId;
  name: string;
  action: 'bolt' | 'semi';
  unlockLevel: number;
  description: string;
  muzzleVelocity: number;
  magSize: number;
  reserveAmmo: number;
  boltTime: number;
  reloadTime: number;
  headDamage: number;
  torsoDamage: number;
  limbDamage: number;
  swayMultiplier: number;
  recoilPitch: number;
  length: number;
  stockColor: string;
  metalColor: string;
  integratedSuppressor?: boolean;
}

export interface AttachmentConfig {
  id: AttachmentId;
  name: string;
  slot: 'wrap' | 'stock' | 'grip' | 'mag' | 'barrel' | 'underbarrel';
  unlockLevel: number;
  desc: string;
}

export interface FinishConfig {
  id: FinishId;
  name: string;
  unlockRifleLevel: number;
  color: string;
  swatch: string;
}

export interface FieldGearConfig {
  id: FieldGearId;
  name: string;
  slot: 'hands' | 'boots' | 'pants' | 'chest' | 'sling' | 'optic';
  unlockLevel: number;
  desc: string;
}

export interface TrinketDef {
  id: string;
  name: string;
  x: number;
  z: number;
  hint: string;
}

export interface MapConfig {
  id: MapId;
  name: string;
  subtitle: string;
  size: number;
  playableRadius: number;
  defaultCamo: CamoPresetId;
  defaultSurface: SurfaceType;
  defaultTime: TimeOfDay;
  fogDensity: number;
  waterLevel: number;
  hasWaterfall: boolean;
  hasSnowfall: boolean;
  grassDensity: number;
  treeCount: number;
  windSpeed: number;
  skyTop: string;
  skyHorizon: string;
  fogColor: string;
  ambientColor: string;
  sunColor: string;
  sunIntensity: number;
  trinkets: TrinketDef[];
}

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  xp: number;
}

export interface ZoneStageConfig {
  holdSeconds: number;
  shrinkSeconds: number;
  radiusFraction: number;
  damagePerSecond: number;
}

export interface ConcealmentBreakdown {
  total: number;
  camoMatch: number;
  stanceFactor: number;
  foliageCover: number;
  movementPenalty: number;
  exposurePenalty: number;
  surface: SurfaceType;
  label: 'INVISIBLE' | 'CONCEALED' | 'PARTIAL' | 'EXPOSED';
}

export interface HitboxSphere {
  part: 'head' | 'torso' | 'limb';
  center: Vec3;
  radius: number;
}

export interface MatchConfig {
  mode: GameModeId;
  mapId: MapId;
  timeOfDay: TimeOfDay;
  botCount: number;
  durationSeconds: number;
  botDifficulty: 'rookie' | 'hunter' | 'ghost';
  isMultiplayer?: boolean;
  roomCode?: string;
  fillBots?: boolean;
  maxPlayers?: number;
  onlineInit?: OnlineMatchInit;
}

export interface RemotePlayerRosterEntry {
  id: string;
  name: string;
  ready: boolean;
  isHost: boolean;
  camoLoadout: CamoLoadout;
  alive: boolean;
  kills: number;
  deaths: number;
}

export interface OnlineMatchInit {
  matchSeed: number;
  zoneAngle: number;
  windDirRad: number;
  spawns: Record<string, { x: number; z: number; yaw: number }>;
}

export interface ChatMessage {
  id: string;
  name: string;
  text: string;
  timestamp: number;
}

export interface GameSettings {
  graphicsQuality: GraphicsQuality;
  grassDensityScale: number;
  shadowsEnabled: boolean;
  sensitivity: number;
  scopedSensitivity: number;
  fov: number;
  masterVolume: number;
  reticleStyle: ReticleStyle;
  showHud: boolean;
  bullseyeCursor: boolean;
  sandboxUnlockAll: boolean;
  playerName: string;
  serverUrl: string;
}

export interface CareerProfile {
  xp: number;
  level: number;
  brWins: number;
  brMatches: number;
  dmWins: number;
  dmMatches: number;
  kills: number;
  headshots: number;
  deaths: number;
  longestShot: number;
  rifleXp: Record<RifleId, number>;
  selectedRifle: RifleId;
  selectedAttachments: AttachmentId[];
  selectedFinish: FinishId;
  selectedFieldGear: FieldGearId[];
  camoLoadout: CamoLoadout;
  trinketsFound: string[];
  achievements: string[];
  rangeTargetsHit: number[];
  tutorialCompleted: boolean;
  settings: GameSettings;
}

export interface KillFeedEntry {
  id: number;
  killerName: string;
  victimName: string;
  distanceMeters: number;
  isHeadshot: boolean;
  isPlayerKiller: boolean;
  isPlayerVictim: boolean;
  timestamp: number;
}

export interface MatchSummary {
  victory: boolean;
  mode: GameModeId;
  mapName: string;
  placement: number;
  totalParticipants: number;
  kills: number;
  headshots: number;
  longestShot: number;
  xpEarned: number;
  reason: string;
  newAchievements: string[];
}

export interface FlagHudState {
  team: 1 | 2;
  worldX: number;
  worldY: number;
  worldZ: number;
  carrierName: string | null;
  distance: number;
  isAtBase: boolean;
}

export interface HudSnapshot {
  mode: GameModeId;
  mapId: MapId;
  mapName: string;
  phase: 'prep' | 'live' | 'killcam' | 'spectate' | 'ended';
  phaseTimer: number;
  roundTimer: number;
  zoneStage: number;
  zoneShrinking: boolean;
  zoneCountdown: number;
  inSafeZone: boolean;
  distanceToSafe: number;
  aliveCount: number;
  totalCount: number;
  scoreAlpha: number;
  scoreBravo: number;
  playerKills: number;
  playerDeaths: number;
  health: number;
  maxHealth: number;
  stamina: number;
  maxStamina: number;
  breath: number;
  maxBreath: number;
  holdingBreath: boolean;
  stance: Stance;
  speed: number;
  submergedWarning: boolean;
  onLadder: boolean;
  headingDeg: number;
  opticMode: OpticMode;
  zoomLevel: number;
  zeroingMeters: number;
  nvgActive: boolean;
  rifleId: RifleId;
  rifleName: string;
  ammoInMag: number;
  magSize: number;
  reserveAmmo: number;
  reloading: boolean;
  boltProgress: number;
  windSpeed: number;
  windDirRad: number;
  rangefinderDistance: number | null;
  rangefinderSurface: SurfaceType | null;
  rangefinderBearing: number;
  rangefinderElevDeg: number;
  swayOffsetX: number;
  swayOffsetY: number;
  concealment: ConcealmentBreakdown;
  uavActive: boolean;
  uavWarningSeconds: number;
  uavNextIn: number;
  nearbyTrinketName: string | null;
  killFeed: KillFeedEntry[];
  tutorialStep: number;
  tutorialText: string;
  tutorialProgress: string;
  rangeHitsCount: number;
  rangeLastHitText: string;
  rangeTracerEnabled: boolean;
  killcamInfo: {
    killerName: string;
    distance: number;
    isHeadshot: boolean;
    rifleName: string;
    camoSummary: string;
    remainingSeconds: number;
  } | null;
  spectateTargetName: string | null;
  hitMarker: 'none' | 'body' | 'head' | 'kill';
  damageFlash: number;
  flags: FlagHudState[];
  fps: number;
}
