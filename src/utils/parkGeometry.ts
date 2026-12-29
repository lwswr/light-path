import type { Coordinate } from "../types/routes";

type Point = readonly [number, number];
const EARTH_RADIUS = 6_371_000;
// Numerical tolerance only, not a buffer allowing routes inside park land.
const BOUNDARY_EPSILON_METRES = 0.001;
const PARAMETER_EPSILON = 1e-10;

function cross(a: Point, b: Point) {
  return a[0] * b[1] - a[1] * b[0];
}

function subtract(a: Point, b: Point): Point {
  return [a[0] - b[0], a[1] - b[1]];
}

function createProjection([originLat, originLon]: Coordinate) {
  const scale = (Math.PI * EARTH_RADIUS) / 180;
  const longitudeScale = scale * Math.cos((originLat * Math.PI) / 180);
  return (lon: number, lat: number): Point => [
    (lon - originLon) * longitudeScale,
    (lat - originLat) * scale,
  ];
}

/** Boundary points are NOT inside. Rings may be open or explicitly closed. */
function strictlyInside(point: Point, ring: Point[]) {
  let inside = false;
  for (let index = 0; index < ring.length; index++) {
    const a = ring[index];
    const b = ring[(index + 1) % ring.length];
    const edge = subtract(b, a);
    const offset = subtract(point, a);
    const length = Math.hypot(...edge);
    if (length === 0) continue;
    const along = (offset[0] * edge[0] + offset[1] * edge[1]) / length;
    if (
      Math.abs(cross(edge, offset)) / length <= BOUNDARY_EPSILON_METRES &&
      along >= -BOUNDARY_EPSILON_METRES &&
      along <= length + BOUNDARY_EPSILON_METRES
    )
      return false;

    if (
      a[1] > point[1] !== b[1] > point[1] &&
      point[0] < a[0] + ((point[1] - a[1]) * edge[0]) / edge[1]
    )
      inside = !inside;
  }
  return inside;
}

/** Polygon coordinates use the app/Leaflet [latitude, longitude] convention. */
export function pointInPolygon(
  lat: number,
  lon: number,
  polygon: Coordinate[],
) {
  if (polygon.length < 3) return false;
  const project = createProjection(polygon[0]);
  return strictlyInside(
    project(lon, lat),
    polygon.map(([y, x]) => project(x, y)),
  );
}

/**
 * True only when the route enters a park's interior. Following an edge, touching
 * a corner or ending on the boundary is allowed. Route coordinates are OSRM/
 * GeoJSON [longitude, latitude]; polygon coordinates are [latitude, longitude].
 */
export function routeEntersPolygonInterior(
  routeCoordinates: Coordinate[],
  polygon: Coordinate[],
) {
  if (!routeCoordinates.length || polygon.length < 3) return false;
  const project = createProjection(polygon[0]);
  const ring = polygon.map(([lat, lon]) => project(lon, lat));
  const route = routeCoordinates.map(([lon, lat]) => project(lon, lat));
  if (route.some((point) => strictlyInside(point, ring))) return true;

  for (let index = 1; index < route.length; index++) {
    const a = route[index - 1];
    const direction = subtract(route[index], a);
    const length = Math.hypot(...direction);
    if (length <= BOUNDARY_EPSILON_METRES) continue;
    const cuts = [0, 1];
    const addCut = (value: number) => {
      if (value >= -PARAMETER_EPSILON && value <= 1 + PARAMETER_EPSILON) {
        cuts.push(Math.max(0, Math.min(1, value)));
      }
    };

    for (let edgeIndex = 0; edgeIndex < ring.length; edgeIndex++) {
      const c = ring[edgeIndex];
      const d = ring[(edgeIndex + 1) % ring.length];
      const edge = subtract(d, c);
      const edgeLength = Math.hypot(...edge);
      if (!edgeLength) continue;
      const offset = subtract(c, a);
      const denominator = cross(direction, edge);
      if (Math.abs(denominator) > length * edgeLength * 1e-12) {
        const t = cross(offset, edge) / denominator;
        const u = cross(offset, direction) / denominator;
        if (u >= -PARAMETER_EPSILON && u <= 1 + PARAMETER_EPSILON) addCut(t);
      } else if (
        Math.abs(cross(direction, offset)) / length <=
        BOUNDARY_EPSILON_METRES
      ) {
        // Collinear edges contribute their endpoints, but are not crossings.
        for (const vertex of [c, d]) {
          const relative = subtract(vertex, a);
          addCut(
            (relative[0] * direction[0] + relative[1] * direction[1]) /
              (length * length),
          );
        }
      }
    }

    // Interior/exterior cannot change between consecutive boundary contacts.
    // Test every such interval, not arbitrary samples that could miss a park.
    cuts.sort((left, right) => left - right);
    for (let cutIndex = 1; cutIndex < cuts.length; cutIndex++) {
      const from = cuts[cutIndex - 1];
      const to = cuts[cutIndex];
      if ((to - from) * length <= BOUNDARY_EPSILON_METRES) continue;
      const midpoint = (from + to) / 2;
      if (
        strictlyInside(
          [a[0] + direction[0] * midpoint, a[1] + direction[1] * midpoint],
          ring,
        )
      )
        return true;
    }
  }
  return false;
}
