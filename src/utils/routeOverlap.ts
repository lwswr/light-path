import type { Coordinate } from "../types/routes";

/** Below this length, repeated geometry is treated as snapping/rounding noise. */
export const MIN_RETRACED_METRES = 5;
const POSITION_TOLERANCE_METRES = 0.75;
const MIN_DIRECTION_ALIGNMENT = Math.cos(Math.PI / 180);

type Segment = {
  x: number;
  y: number;
  dx: number;
  dy: number;
  length: number;
};

/**
 * Fraction of route length walked for a second (or subsequent) time.
 * Input is GeoJSON/OSRM [longitude, latitude], NOT Leaflet [latitude, longitude].
 * Matches shared stretches in either direction, including immediate U-turns and
 * differently subdivided segments. A crossing at a single point is not overlap.
 * Coordinates alone cannot distinguish stacked paths at different elevations.
 */
export function routeSelfOverlapScore(coordinates: Coordinate[]): number {
  if (coordinates.length < 3) return 0;
  const [originLon, originLat] = coordinates[0];
  const metresPerDegree = (Math.PI * 6_371_000) / 180;
  const longitudeScale =
    metresPerDegree * Math.cos((originLat * Math.PI) / 180);
  const points = coordinates.map(([lon, lat]) => ({
    x: (lon - originLon) * longitudeScale,
    y: (lat - originLat) * metresPerDegree,
  }));
  const segments: Segment[] = [];
  let totalLength = 0;
  let repeatedLength = 0;

  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1];
    const b = points[index];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (length < 0.01) continue;
    const ux = dx / length;
    const uy = dy / length;
    const intervals: Array<[number, number]> = [];

    for (const prior of segments) {
      // Require near-collinearity, not just an intersection or nearby vertex.
      const alignment = Math.abs(
        (dx * prior.dx + dy * prior.dy) / (length * prior.length),
      );
      if (alignment < MIN_DIRECTION_ALIGNMENT) continue;
      const px = prior.x - a.x;
      const py = prior.y - a.y;
      if (
        Math.abs(px * uy - py * ux) > POSITION_TOLERANCE_METRES ||
        Math.abs((px + prior.dx) * uy - (py + prior.dy) * ux) >
          POSITION_TOLERANCE_METRES
      )
        continue;
      const projectionA = px * ux + py * uy;
      const projectionB = (px + prior.dx) * ux + (py + prior.dy) * uy;
      const from = Math.max(0, Math.min(projectionA, projectionB));
      const to = Math.min(length, Math.max(projectionA, projectionB));
      if (to > from) intervals.push([from, to]);
    }

    // Union intervals so a third visit is not counted multiple times per metre.
    intervals.sort((left, right) => left[0] - right[0]);
    let coveredUntil = 0;
    for (const [from, to] of intervals) {
      repeatedLength += Math.max(0, to - Math.max(from, coveredUntil));
      coveredUntil = Math.max(coveredUntil, to);
    }
    totalLength += length;
    segments.push({ x: a.x, y: a.y, dx, dy, length });
  }

  return repeatedLength >= MIN_RETRACED_METRES && totalLength > 0
    ? Math.min(1, repeatedLength / totalLength)
    : 0;
}
