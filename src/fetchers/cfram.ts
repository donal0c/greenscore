import type { CframFeatureCollection } from "../types.js";

const CFRAM_URL = "https://gis.epa.ie/geoserver/EPA/wfs";

export async function fetchFloodZones(
  easting: number,
  northing: number,
): Promise<{ fluvialCount: number; coastalCount: number }> {
  try {
    const [fluvialCount, coastalCount] = await Promise.all([
      queryLayer("EPA:CFRAM_FluvialFloodZone_A", easting, northing),
      queryLayer("EPA:CFRAM_CoastalFloodZone_A", easting, northing),
    ]);

    return { fluvialCount, coastalCount };
  } catch {
    return { fluvialCount: -1, coastalCount: -1 };
  }
}

async function queryLayer(
  layerName: string,
  easting: number,
  northing: number,
): Promise<number> {
  const minX = easting - 500;
  const minY = northing - 500;
  const maxX = easting + 500;
  const maxY = northing + 500;

  const params = new URLSearchParams({
    SERVICE: "WFS",
    VERSION: "2.0.0",
    REQUEST: "GetFeature",
    TYPENAMES: layerName,
    BBOX: `${minX},${minY},${maxX},${maxY},urn:ogc:def:crs:EPSG::29902`,
    OUTPUTFORMAT: "application/json",
  });

  const response = await fetch(`${CFRAM_URL}?${params.toString()}`, {
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) {
    throw new Error("CFRAM query failed");
  }

  const payload = (await response.json()) as CframFeatureCollection;
  return Array.isArray(payload.features) ? payload.features.length : 0;
}
