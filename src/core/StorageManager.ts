import { GAME_CONFIG, getCareerLevelFromXp } from './ConfigData';
import type { CareerProfile, GameSettings, LoadoutPreset, MatchHistoryEntry } from '../types/game';

const STORAGE_KEY = 'ghillie_wars_replica_profile_v1';

export function createDefaultLoadoutPresets(): LoadoutPreset[] {
  return [
    {
      id: 'preset_woodland',
      name: 'Woodland Ghost',
      camoLoadout: {
        head: 'bramble_brush',
        body: 'bramble_brush',
        hands: 'forest_moss',
        legs: 'forest_moss',
        feet: 'mud_bark'
      },
      selectedRifle: 'm24',
      selectedAttachments: ['foliage_wrap', 'suppressor', 'field_bipod'],
      selectedFinish: 'standard',
      selectedFieldGear: ['soft_step', 'honeycomb_cover']
    },
    {
      id: 'preset_alpine',
      name: 'Alpine White',
      camoLoadout: {
        head: 'snow',
        body: 'snow',
        hands: 'snow',
        legs: 'snow',
        feet: 'stone'
      },
      selectedRifle: 'm40a3',
      selectedAttachments: ['foliage_wrap', 'field_bipod', 'stability_grip'],
      selectedFinish: 'standard',
      selectedFieldGear: ['honeycomb_cover']
    },
    {
      id: 'preset_urban',
      name: 'Ruined City',
      camoLoadout: {
        head: 'urban_rubble',
        body: 'urban_rubble',
        hands: 'concrete',
        legs: 'concrete',
        feet: 'stone'
      },
      selectedRifle: 'vss',
      selectedAttachments: ['foliage_wrap', 'ext_mag', 'recoil_buttstock'],
      selectedFinish: 'standard',
      selectedFieldGear: ['soft_step', 'quick_hands']
    }
  ];
}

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
    serverUrl: `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`,
    voiceEnabled: false,
    killCamEnabled: true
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
    loadoutPresets: createDefaultLoadoutPresets(),
    matchHistory: [],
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
        selectedFieldGear: Array.isArray(parsed.selectedFieldGear) ? parsed.selectedFieldGear : [],
        loadoutPresets: Array.isArray(parsed.loadoutPresets) && parsed.loadoutPresets.length > 0 ? parsed.loadoutPresets : def.loadoutPresets,
        matchHistory: Array.isArray(parsed.matchHistory) ? parsed.matchHistory.slice(0, 15) : []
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
    if (trinketId.startsWith('city_')) this.unlockAchievement('trinket_city');
    this.save();
    return true;
  }

  recordMatchHistory(entry: MatchHistoryEntry): void {
    this.profile.matchHistory.unshift(entry);
    if (this.profile.matchHistory.length > 15) {
      this.profile.matchHistory = this.profile.matchHistory.slice(0, 15);
    }
    this.save();
  }

  saveLoadoutToPreset(slotIndex: number, name?: string): void {
    const p = this.profile;
    if (!p.loadoutPresets[slotIndex]) return;
    p.loadoutPresets[slotIndex] = {
      ...p.loadoutPresets[slotIndex],
      name: name ?? p.loadoutPresets[slotIndex].name,
      camoLoadout: { ...p.camoLoadout },
      selectedRifle: p.selectedRifle,
      selectedAttachments: [...p.selectedAttachments],
      selectedFinish: p.selectedFinish,
      selectedFieldGear: [...p.selectedFieldGear]
    };
    this.save();
  }

  applyLoadoutPreset(slotIndex: number): void {
    const preset = this.profile.loadoutPresets[slotIndex];
    if (!preset) return;
    this.profile.camoLoadout = { ...preset.camoLoadout };
    this.profile.selectedRifle = preset.selectedRifle;
    this.profile.selectedAttachments = [...preset.selectedAttachments];
    this.profile.selectedFinish = preset.selectedFinish;
    this.profile.selectedFieldGear = [...preset.selectedFieldGear];
    this.save();
  }

  resetProgress(): void {
    const settings = this.profile.settings;
    this.profile = createDefaultProfile();
    this.profile.settings = settings;
    this.save();
  }
}
