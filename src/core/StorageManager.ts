import { GAME_CONFIG, getCareerLevelFromXp } from './ConfigData';
import type { CareerProfile, GameSettings } from '../types/game';

const STORAGE_KEY = 'ghillie_wars_replica_profile_v1';

export function createDefaultSettings(): GameSettings {
  return {
    graphicsQuality: 'balanced',
    grassDensityScale: 1.0,
    shadowsEnabled: true,
    sensitivity: 1.0,
    scopedSensitivity: 0.45,
    fov: 62,
    masterVolume: 0.7,
    reticleStyle: 'mildot',
    showHud: true,
    bullseyeCursor: false,
    sandboxUnlockAll: true, // Fair play out of the box — matches original level playing field!
    playerName: 'GhostSniper',
    serverUrl: `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`
  };
}

export function createDefaultProfile(): CareerProfile {
  return {
    xp: 0,
    level: 1,
    brWins: 0,
    brMatches: 0,
    dmWins: 0,
    dmMatches: 0,
    kills: 0,
    headshots: 0,
    deaths: 0,
    longestShot: 0,
    rifleXp: { m24: 0, m40a3: 0, vz54: 0, vss: 0 },
    selectedRifle: 'm24',
    selectedAttachments: ['foliage_wrap'],
    selectedFinish: 'standard',
    selectedFieldGear: [],
    camoLoadout: {
      head: 'dry_grass',
      body: 'dry_grass',
      hands: 'dry_grass',
      legs: 'forest_moss',
      feet: 'forest_dirt'
    },
    trinketsFound: [],
    achievements: [],
    rangeTargetsHit: [],
    tutorialCompleted: false,
    settings: createDefaultSettings()
  };
}

export class StorageManager {
  profile: CareerProfile;

  constructor() {
    this.profile = this.load();
  }

  private load(): CareerProfile {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultProfile();
      const parsed = JSON.parse(raw) as Partial<CareerProfile>;
      const def = createDefaultProfile();
      return {
        ...def,
        ...parsed,
        rifleXp: { ...def.rifleXp, ...(parsed.rifleXp ?? {}) },
        camoLoadout: { ...def.camoLoadout, ...(parsed.camoLoadout ?? {}) },
        settings: { ...def.settings, ...(parsed.settings ?? {}) },
        trinketsFound: Array.isArray(parsed.trinketsFound) ? parsed.trinketsFound : [],
        achievements: Array.isArray(parsed.achievements) ? parsed.achievements : [],
        rangeTargetsHit: Array.isArray(parsed.rangeTargetsHit) ? parsed.rangeTargetsHit : [],
        selectedAttachments: Array.isArray(parsed.selectedAttachments) ? parsed.selectedAttachments : ['foliage_wrap'],
        selectedFieldGear: Array.isArray(parsed.selectedFieldGear) ? parsed.selectedFieldGear : []
      };
    } catch {
      return createDefaultProfile();
    }
  }

  save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.profile));
    } catch {
      // Storage full or disabled
    }
  }

  addXp(amount: number): void {
    this.profile.xp = Math.max(0, this.profile.xp + Math.round(amount));
    this.profile.level = getCareerLevelFromXp(this.profile.xp);
    if (this.profile.level >= 5) {
      this.unlockAchievement('linked_cartridges');
    }
    this.save();
  }

  unlockAchievement(id: string): boolean {
    if (this.profile.achievements.includes(id)) return false;
    const def = GAME_CONFIG.achievements.find((a) => a.id === id);
    if (!def) return false;
    this.profile.achievements.push(id);
    this.profile.xp += def.xp;
    this.profile.level = getCareerLevelFromXp(this.profile.xp);
    this.save();
    return true;
  }

  discoverTrinket(trinketId: string): boolean {
    if (this.profile.trinketsFound.includes(trinketId)) return false;
    this.profile.trinketsFound.push(trinketId);
    this.addXp(GAME_CONFIG.xp.trinketBonus);
    if (trinketId.startsWith('forest_')) this.unlockAchievement('trinket_forest');
    if (trinketId.startsWith('meadows_')) this.unlockAchievement('trinket_meadows');
    if (trinketId.startsWith('snow_')) this.unlockAchievement('trinket_snow');
    if (trinketId.startsWith('factory_')) this.unlockAchievement('trinket_factory');
    if (trinketId.startsWith('coast_')) this.unlockAchievement('trinket_coast');
    this.save();
    return true;
  }

  resetProgress(): void {
    const settings = this.profile.settings;
    this.profile = createDefaultProfile();
    this.profile.settings = settings;
    this.save();
  }
}
