import proj4 from "proj4";

import type { IrishGridPoint } from "./types.js";

const EPSG_29903 =
  "+proj=tmerc +lat_0=53.5 +lon_0=-8 +k=1.000035 +x_0=200000 +y_0=250000 " +
  "+ellps=mod_airy +towgs84=482.5,-130.6,564.6,-1.042,-0.214,-0.631,8.15 " +
  "+units=m +no_defs";

proj4.defs("EPSG:29903", EPSG_29903);

export function wgs84ToIrishGrid(lat: number, lon: number): IrishGridPoint {
  const [easting, northing] = proj4("EPSG:4326", "EPSG:29903", [lon, lat]);
  return { easting, northing };
}

export function irishGridToWgs84(
  easting: number,
  northing: number,
): { lat: number; lon: number } {
  const [lon, lat] = proj4("EPSG:29903", "EPSG:4326", [easting, northing]);
  return { lat, lon };
}

export function distanceMetres(a: IrishGridPoint, b: IrishGridPoint): number {
  const de = a.easting - b.easting;
  const dn = a.northing - b.northing;
  return Math.sqrt(de * de + dn * dn);
}
