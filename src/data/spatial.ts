import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import { point } from "@turf/helpers";

import type { GeoJsonFeature } from "../types.js";

const CELL_SIZE = 0.1;

export function createSpatialLookup<TProperties>(
  features: Array<GeoJsonFeature<TProperties>>,
): {
  find(lat: number, lng: number): GeoJsonFeature<TProperties> | null;
} {
  const buckets = new Map<string, Array<GeoJsonFeature<TProperties>>>();

  for (const feature of features) {
    const [minLng, minLat, maxLng, maxLat] = getBounds(feature.geometry);
    const minLngCell = Math.floor(minLng / CELL_SIZE);
    const maxLngCell = Math.floor(maxLng / CELL_SIZE);
    const minLatCell = Math.floor(minLat / CELL_SIZE);
    const maxLatCell = Math.floor(maxLat / CELL_SIZE);

    for (let lngCell = minLngCell; lngCell <= maxLngCell; lngCell += 1) {
      for (let latCell = minLatCell; latCell <= maxLatCell; latCell += 1) {
        const key = `${latCell}:${lngCell}`;
        const existing = buckets.get(key) ?? [];
        existing.push(feature);
        buckets.set(key, existing);
      }
    }
  }

  return {
    find(lat: number, lng: number) {
      const key = `${Math.floor(lat / CELL_SIZE)}:${Math.floor(lng / CELL_SIZE)}`;
      const candidates = buckets.get(key) ?? features;
      const target = point([lng, lat]);

      for (const feature of candidates) {
        if (booleanPointInPolygon(target, feature as any)) {
          return feature;
        }
      }

      return null;
    },
  };
}

function getBounds(geometry: GeoJsonFeature["geometry"]): [number, number, number, number] {
  let minLng = Number.POSITIVE_INFINITY;
  let minLat = Number.POSITIVE_INFINITY;
  let maxLng = Number.NEGATIVE_INFINITY;
  let maxLat = Number.NEGATIVE_INFINITY;

  const polygons =
    geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;

  for (const polygon of polygons) {
    for (const ring of polygon) {
      for (const [lng, lat] of ring) {
        minLng = Math.min(minLng, lng);
        minLat = Math.min(minLat, lat);
        maxLng = Math.max(maxLng, lng);
        maxLat = Math.max(maxLat, lat);
      }
    }
  }

  return [minLng, minLat, maxLng, maxLat];
}
