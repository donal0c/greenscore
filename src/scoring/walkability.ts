import type { FactorResult, OverpassPoi } from "../types.js";

export function scoreWalkability(
  pois: OverpassPoi[],
  error: string | null = null,
): FactorResult {
  if (error) {
    return {
      score: 50,
      fallback: true,
      detail: "Walkability data unavailable",
    };
  }

  const categories = new Set<string>();

  for (const poi of pois) {
    if (poi.tags.shop === "supermarket") {
      categories.add("supermarket");
    }
    if (poi.tags.amenity === "pharmacy") {
      categories.add("pharmacy");
    }
    if (poi.tags.amenity === "doctors") {
      categories.add("doctors");
    }
    if (poi.tags.amenity === "school") {
      categories.add("school");
    }
    if (poi.tags.leisure === "park") {
      categories.add("park");
    }
    if (poi.tags.amenity === "cafe") {
      categories.add("cafe");
    }
    if (poi.tags.amenity === "restaurant") {
      categories.add("restaurant");
    }
  }

  const scoreByCategoryCount = [0, 10, 25, 40, 55, 70, 85, 100];
  const count = categories.size;
  const score = scoreByCategoryCount[count] ?? 0;

  if (count === 0) {
    return {
      score,
      fallback: false,
      detail: "No amenities found within 1km",
    };
  }

  return {
    score,
    fallback: false,
    detail: `${count} of 7 amenity categories found within 1km`,
  };
}
