import gameConfigRaw from '../../config/gameConfig.json';
import mapsConfigRaw from '../../config/mapsConfig.json';
import camoConfigRaw from '../../config/camoConfig.json';
import weaponsConfigRaw from '../../config/weaponsConfig.json';
import type {
  AchievementDef,
  AttachmentConfig,
  AttachmentId,
  CamoPresetConfig,
  CamoPresetId,
  CamoZone,
  FieldGearConfig,
  FieldGearId,
  FinishConfig,
  FinishId,
  MapConfig,
  MapId,
  RifleConfig,
  RifleId,
  ZoneStageConfig
} from '../types/game';

export const GAME_CONFIG = gameConfigRaw as {
  title: string;
  tagline: string;
  physics: {
    gravity: number;
    airDrag: number;
    maxBulletLifetime: number;
    bulletSubsteps: number;
  };
  player: {
    maxHealth: number;
    maxStamina: number;
    maxBreath: number;
    standHeight: number;
    crouchHeight: number;
    proneHeight: number;
    standSpeed: number;
    sprintSpeed: number;
    crouchSpeed: number;
    proneSpeed: number;
    ladderSpeed: number;
    ladderFastSpeed: number;
    footstepHearRadius: number;
    shotHearRadius: number;
    suppressedShotHearRadius: number;
    waterWaistDepth: number;
    waterProneLimit: number;
    breathDrainRate: number;
    breathRegenRate: number;
    staminaSprintDrain: number;
    staminaRegenRate: number;
  };
  matchDefaults: {
    battleRoyale: {
      prepDuration: number;
      roundDuration: number;
      maxPlayers: number;
      botCount: number;
      zoneStages: ZoneStageConfig[];
    };
    deathmatch: {
      duration: number;
      scoreLimit: number;
      botCount: number;
      respawnDelay: number;
      uavEnabled: boolean;
      uavIntervalSeconds: number;
      uavDurationSeconds: number;
    };
    tdm: {
      duration: number;
      scoreLimit: number;
      teamSize: number;
      respawnDelay: number;
    };
    ctf: {
      duration: number;
      scoreLimit: number;
      teamSize: number;
      respawnDelay: number;
    };
  };
  xp: {
    killBase: number;
    headshotBonus: number;
    longRangeBonusPer100m: number;
    winBonus: number;
    flagCaptureBonus: number;
    trinketBonus: number;
    tutorialComplete: number;
    cleanSweepBonus: number;
    xpPerLevel: number;
  };
  achievements: AchievementDef[];
};

export const MAPS_CONFIG = mapsConfigRaw.maps as MapConfig[];

export const CAMO_ZONES = camoConfigRaw.zones as { id: CamoZone; label: string; weight: number }[];
export const CAMO_PRESETS = camoConfigRaw.presets as CamoPresetConfig[];

export const RIFLES_CONFIG = weaponsConfigRaw.rifles as RifleConfig[];
export const ATTACHMENTS_CONFIG = weaponsConfigRaw.attachments as AttachmentConfig[];
export const FINISHES_CONFIG = weaponsConfigRaw.finishes as FinishConfig[];
export const FIELD_GEAR_CONFIG = weaponsConfigRaw.fieldGear as FieldGearConfig[];

export function getMapConfig(id: MapId): MapConfig {
  return MAPS_CONFIG.find((m) => m.id === id) ?? MAPS_CONFIG[0];
}

export function getCamoPreset(id: CamoPresetId): CamoPresetConfig {
  return CAMO_PRESETS.find((c) => c.id === id) ?? CAMO_PRESETS[0];
}

export function getRifleConfig(id: RifleId): RifleConfig {
  return RIFLES_CONFIG.find((r) => r.id === id) ?? RIFLES_CONFIG[0];
}

export function getAttachmentConfig(id: AttachmentId): AttachmentConfig | undefined {
  return ATTACHMENTS_CONFIG.find((a) => a.id === id);
}

export function getFinishConfig(id: FinishId): FinishConfig {
  return FINISHES_CONFIG.find((f) => f.id === id) ?? FINISHES_CONFIG[0];
}

export function getFieldGearConfig(id: FieldGearId): FieldGearConfig | undefined {
  return FIELD_GEAR_CONFIG.find((g) => g.id === id);
}

export function getRifleLevelFromXp(xp: number): number {
  return Math.max(1, Math.floor(xp / 250) + 1);
}

export function getCareerLevelFromXp(xp: number): number {
  return Math.max(1, Math.floor(xp / GAME_CONFIG.xp.xpPerLevel) + 1);
}
