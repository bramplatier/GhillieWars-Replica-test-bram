using UnityEngine;

namespace GhillieWars
{
    public static class ConcealmentSystem
    {
        public static ConcealmentBreakdown Evaluate(
            Vector3 position,
            Stance stance,
            float moveSpeed,
            CamoLoadout camo,
            bool recentlyFired,
            bool isScoped,
            float viewerDist = 60f)
        {
            GameConfig.EnsureLoaded();
            var world = TerrainWorldBuilder.Instance;
            var foliage = EcologicalFoliageSystem.Instance;
            var weather = HDRPWeatherController.Instance;

            string surface = world != null ? world.SampleSurface(position.x, position.z) : "dry_grass";

            // 1. Weighted 5-zone camouflage affinity against actual underlying terrain surface
            float weightedAffinity = 0f;
            float weightSum = 0f;
            foreach (var z in GameConfig.CamoZones)
            {
                var preset = GameConfig.GetCamo(camo.GetZone(z.id));
                weightedAffinity += preset.GetAffinity(surface) * z.weight;
                weightSum += z.weight;
            }
            float camoAff = weightSum > 0f ? weightedAffinity / weightSum : 0.45f;

            // 2. Foliage density / bush enclosure around the sniper
            float foliageCover = 0f;
            if (foliage != null)
            {
                foliage.SampleBrushInteraction(position, 0f, out foliageCover);
            }

            // 3. Posture silhouette breakup (prone in tall grass/bushes dramatically hides outline)
            float posture = stance == Stance.Prone ? 1.0f : (stance == Stance.Kneel ? 0.72f : (stance == Stance.Crouch ? 0.64f : 0.24f));

            // 4. Movement detection penalty (human eye spots motion rapidly!)
            float movePen = Mathf.Clamp01(moveSpeed / 4.2f) * (stance == Stance.Prone ? 0.55f : 0.90f);

            // 5. Light, canopy shade, time of day & fog/mist weather cover
            float shade = foliage != null ? foliage.GetShadeFactor(position) : 0f;
            float amb = weather != null ? weather.AmbientLightFactor : 1f;
            float fogBonus = weather != null && (weather.CurrentWeather == WeatherType.Mist || weather.CurrentWeather == WeatherType.HeavyRain) ? 0.16f : 0f;
            float lightCover = Mathf.Clamp01(shade * 0.42f + (1f - amb) * 0.48f + fogBonus);

            // 6. Skyline ridge exposure penalty (silhouetted against sky on hillcrest!)
            float skylinePen = 0f;
            if (world != null && stance != Stance.Prone)
            {
                float hHere = world.SampleHeight(position.x, position.z);
                float avgAround = (world.SampleHeight(position.x + 8f, position.z) + world.SampleHeight(position.x - 8f, position.z)
                                 + world.SampleHeight(position.x, position.z + 8f) + world.SampleHeight(position.x, position.z - 8f)) * 0.25f;
                if (hHere > avgAround + 1.4f && foliageCover < 0.3f)
                    skylinePen = Mathf.Clamp01((hHere - avgAround - 1.4f) * 0.12f);
            }

            // 7. Distance falloff + flash/scope glint exposure
            float distBonus = Mathf.Clamp01((viewerDist - 18f) / 140f) * 0.14f;
            float flashPen = (recentlyFired ? 0.48f : 0f) + (isScoped && amb > 0.7f ? 0.08f : 0f);

            // Combine coherently — mismatch camo on open ground gets punished, matching ghillie prone in thicket thrives!
            float baseHide = camoAff * 0.44f + foliageCover * 0.30f + posture * 0.24f + lightCover * 0.16f + distBonus;
            // Synergistic bonus when prone + matching camo + surrounded by foliage
            if (stance == Stance.Prone && camoAff > 0.70f && foliageCover > 0.32f)
                baseHide += 0.14f;
            // Penalty when wearing blatantly mismatched camo (e.g. Snow camo in dark forest!)
            if (camoAff < 0.28f)
                baseHide -= (0.28f - camoAff) * 0.85f;

            float total = Mathf.Clamp(baseHide - movePen * 0.46f - skylinePen * 0.32f - flashPen, 0.04f, 0.94f);
            string label = total >= 0.72f ? "WELL CONCEALED" : (total >= 0.44f ? "PARTIAL COVER" : "EXPOSED");

            return new ConcealmentBreakdown
            {
                total = total,
                camoAffinity = camoAff,
                foliageCover = foliageCover,
                postureFactor = posture,
                movementPenalty = movePen,
                lightShade = lightCover,
                skylinePenalty = skylinePen,
                surface = surface,
                stateLabel = label
            };
        }

        // Real detection probability per second for AI looking at target through actual foliage & smoke obstruction
        public static float ComputeDetectionRate(Vector3 observerEye, Vector3 targetPos, ConcealmentBreakdown conceal, float maxRange = 210f)
        {
            Vector3 toTarget = targetPos - observerEye;
            float dist = toTarget.magnitude;
            if (dist > maxRange) return 0f;

            // Hard LOS check (terrain/buildings/boulders)
            if (Physics.Raycast(observerEye, toTarget.normalized, out RaycastHit hit, dist - 0.6f))
            {
                if (hit.collider.GetComponent<SniperHitbox>() == null) return 0f;
            }

            // Soft optical obstruction through bushes, brambles & billowing smoke canisters!
            float obs = EcologicalFoliageSystem.Instance != null
                ? EcologicalFoliageSystem.Instance.GetFoliageObstruction(observerEye, targetPos)
                : 0f;
            if (obs >= 0.92f) return 0f;

            float vis = (1f - conceal.total) * (1f - obs * 0.88f);
            float distFactor = Mathf.Clamp01(1f - dist / maxRange);
            return Mathf.Clamp01(vis * (0.45f + distFactor * 1.15f)) * 1.35f;
        }
    }
}
