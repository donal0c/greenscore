import proj4 from "proj4";

import type { IrishGrid, LatLng } from "./types.js";

const WGS84 = "WGS84";
const IRISH_GRID = "IRISH_GRID";

const IRISH_GRID_PROJECTION =
  "+proj=tmerc +lat_0=53.5 +lon_0=-8 +k=1.000035 +x_0=200000 +y_0=250000 +ellps=mod_airy +towgs84=482.5,-130.6,564.6,-1.042,-0.214,-0.631,8.15 +units=m +no_defs";

proj4.defs(IRISH_GRID, IRISH_GRID_PROJECTION);

export function toIrishGrid(lat: number, lng: number): IrishGrid {
  const [easting, northing] = proj4(WGS84, IRISH_GRID, [lng, lat]);

  return { easting, northing };
}

export function haversineKm(a: LatLng, b: LatLng): number {
  const earthRadiusKm = 6371;
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const deltaLat = toRadians(b.lat - a.lat);
  const deltaLng = toRadians(b.lng - a.lng);

  const sinLat = Math.sin(deltaLat / 2);
  const sinLng = Math.sin(deltaLng / 2);
  const haversine =
    sinLat * sinLat +
    Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;

  const centralAngle =
    2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));

  return earthRadiusKm * centralAngle;
}

function toRadians(value: number): number {
  return (value * Math.PI) / 180;
}
