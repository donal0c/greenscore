declare module "@turf/boolean-point-in-polygon" {
  const booleanPointInPolygon: (
    target: unknown,
    polygon: unknown,
    options?: unknown,
  ) => boolean;

  export default booleanPointInPolygon;
}

declare module "@turf/helpers" {
  export function point(coordinates: [number, number]): unknown;
}
