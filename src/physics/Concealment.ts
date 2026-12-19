import { CAMO_ZONES, getCamoPreset } from '../core/ConfigData';
import type {
  CamoLoadout,
  ConcealmentBreakdown,
  Stance,
  SurfaceType
} from '../types/game';

export interface ConcealmentInput {
  loadout: CamoLoadout;
  surface: SurfaceType;
  stance: Stance;
  speed: number;
  foliageDensity: number; // 0..1 from spatial hash grid
  shotExposure: number; // 0..1 temporary after firing
  glareExposure: number; // 0..1 while ADS toward enemy
}

/**
 * Computes weighted 5-zone camouflage match + stance + foliage + movement + exposure.
 * Returns normalized total concealment in [0, 1].
 */
export function computeConcealment(input: ConcealmentInput): ConcealmentBreakdown {
  let camoMatch = 0;
  for (const zone of CAMO_ZONES) {
    const preset = getCamoPreset(input.loadout[zone.id]);
    const affinity = preset.affinities[input.surface] ?? 0.35;
    camoMatch += affinity * zone.weight;
  }

  // Stance silhouette factor
  const stanceFactor =
    input.stance === 'prone' ? 1.0 : input.stance === 'crouch' ? 0.72 : 0.42;

  // Foliage cover bonus shines when crouched or prone inside grass/bushes
  const rawFoliage = Math.max(0, Math.min(1, input.foliageDensity));
  const foliageCover =
    input.stance === 'prone'
      ? rawFoliage * 0.28
      : input.stance === 'crouch'
        ? rawFoliage * 0.14
        : rawFoliage * 0.04;

  // Movement penalty
  let movementPenalty = 0;
  if (input.speed > 5.0) movementPenalty = 0.52;
  else if (input.speed > 2.8) movementPenalty = 0.30;
  else if (input.speed > 1.5) movementPenalty = 0.18;
  else if (input.speed > 0.25) movementPenalty = 0.09;

  // Exposure from firing flash or visible scope glare
  const exposurePenalty =
    Math.min(0.65, Math.max(0, input.shotExposure) * 0.58) +
    Math.min(0.28, Math.max(0, input.glareExposure) * 0.22);

  // Combine into authentic 0..1 concealment score
  const baseScore = camoMatch * 0.68 * (0.45 + stanceFactor * 0.55) + stanceFactor * 0.20 + foliageCover;
  const total = Math.max(0.02, Math.min(0.99, baseScore - movementPenalty - exposurePenalty));

  let label: ConcealmentBreakdown['label'] = 'EXPOSED';
  if (total >= 0.88) label = 'INVISIBLE';
  else if (total >= 0.66) label = 'CONCEALED';
  else if (total >= 0.42) label = 'PARTIAL';

  return {
    total,
    camoMatch,
    stanceFactor,
    foliageCover,
    movementPenalty,
    exposurePenalty,
    surface: input.surface,
    label
  };
}

/**
 * Returns the best matching camo preset ID for a given ground surface type.
 */
export function getBestCamoForSurface(surface: SurfaceType): CamoLoadout[keyof CamoLoadout] {
  switch (surface) {
    case 'meadow_grass':
      return 'meadow_grass';
    case 'dry_grass':
      return 'dry_grass';
    case 'forest_moss':
      return 'forest_moss';
    case 'forest_dirt':
      return 'forest_dirt';
    case 'stone':
      return 'stone';
    case 'snow':
      return 'snow';
    case 'sand':
      return 'sand';
    case 'concrete':
      return 'concrete';
    case 'rust':
      return 'rust';
    case 'water':
      return 'forest_moss';
  }
}

export function makeUniformCamo(presetId: CamoLoadout[keyof CamoLoadout]): CamoLoadout {
  return {
    head: presetId,
    body: presetId,
    hands: presetId,
    legs: presetId,
    feet: presetId
  };
}
