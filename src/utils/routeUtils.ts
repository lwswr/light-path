import type { Coordinate } from "../types/routes";
import { routeSelfOverlapScore } from "./routeOverlap";
export { routeSelfOverlapScore } from "./routeOverlap";
import { pointInPolygon, routeEntersPolygonInterior } from "./parkGeometry";
export { pointInPolygon, routeEntersPolygonInterior } from "./parkGeometry";

export function routeParkCrossings(
  routeCoordinates: Coordinate[],
  parks: Coordinate[][],
) {
  return parks.reduce(
    (count, park) =>
      count + (routeEntersPolygonInterior(routeCoordinates, park) ? 1 : 0),
    0,
  );
}

export function findParkDetourCandidates(
  routeCoordinates: Coordinate[],
  parks: Coordinate[][],
) {
  const crossedParks = parks.filter((park) =>
    routeEntersPolygonInterior(routeCoordinates, park),
  );

  const candidates: Coordinate[] = [];
  for (const park of crossedParks) {
    const lats = park.map(([lat]) => lat);
    const lons = park.map(([, lon]) => lon);
    const centerLat = (Math.min(...lats) + Math.max(...lats)) / 2;
    const centerLon = (Math.min(...lons) + Math.max(...lons)) / 2;

    for (const radius of [0.002, 0.004, 0.006, 0.008]) {
      for (let angle = 0; angle < 360; angle += 45) {
        const radians = (angle * Math.PI) / 180;
        const lon = centerLon + Math.cos(radians) * radius;
        const lat = centerLat + Math.sin(radians) * radius * 1.25;
        if (!pointInPolygon(lat, lon, park)) candidates.push([lat, lon]);
      }
    }
  }

  return candidates.slice(0, 32);
}

export function formatDistance(metres: number) {
  return metres >= 1000
    ? `${(metres / 1000).toFixed(1)} km`
    : `${Math.round(metres)} m`;
}

export function formatDuration(seconds: number) {
  return `${Math.max(1, Math.round(seconds / 60))} min`;
}

export function routeLengthMeters(points: Coordinate[]) {
  if (points.length < 2) return 0;

  return points.reduce((total, current, index) => {
    if (index === 0) return 0;
    return total + haversineMeters(points[index - 1], current);
  }, 0);
}

export function routeStraightLineMeters(start: Coordinate, end: Coordinate) {
  return haversineMeters(start, end);
}

export type RouteLike = {
  distance: number;
  duration: number;
  geometry: { coordinates: Coordinate[] };
};

export function scoreRouteCandidate(
  route: RouteLike,
  start: Coordinate,
  end: Coordinate,
  parks: Coordinate[][] = [],
  options?: {
    parkPenalty?: number;
    reversalPenalty?: number;
    detourWeight?: number;
  },
) {
  const directDistance = routeStraightLineMeters(start, end);
  const detourExcess = Math.max(0, route.distance - directDistance);
  const stretchRatio = directDistance > 0 ? route.distance / directDistance : 1;
  const stretchPenalty = Math.max(0, stretchRatio - 1) * 1_000_000;
  const crossings = routeParkCrossings(route.geometry.coordinates, parks);
  const reverses = hasMajorProgressReversal(
    route.geometry.coordinates,
    start,
    end,
  );
  const selfOverlap = routeSelfOverlapScore(route.geometry.coordinates);
  const detourWeight = options?.detourWeight ?? 2;
  const parkPenalty = options?.parkPenalty ?? 0;
  const reversalPenalty = options?.reversalPenalty ?? 0;

  return (
    route.duration * 1000 +
    route.distance +
    detourExcess * detourWeight +
    stretchPenalty +
    selfOverlap * 2_000_000 +
    crossings * parkPenalty +
    (reverses ? reversalPenalty : 0)
  );
}

export function coordinateToRoutePoint([lat, lon]: Coordinate): [
  number,
  number,
] {
  return [lon, lat];
}

export function coordinatesToRoutePoints(points: Coordinate[]) {
  return points.map(coordinateToRoutePoint);
}

function haversineMeters(a: Coordinate, b: Coordinate) {
  const earthRadius = 6_371_000;
  const lat1 = (a[0] * Math.PI) / 180;
  const lat2 = (b[0] * Math.PI) / 180;
  const deltaLat = ((b[0] - a[0]) * Math.PI) / 180;
  const deltaLon = ((b[1] - a[1]) * Math.PI) / 180;

  const sinLat = Math.sin(deltaLat / 2);
  const sinLon = Math.sin(deltaLon / 2);
  const root =
    sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;

  return 2 * earthRadius * Math.atan2(Math.sqrt(root), Math.sqrt(1 - root));
}

export function findParkSidePairs(
  routeCoordinates: Coordinate[],
  parks: Coordinate[][],
  start: Coordinate,
  end: Coordinate,
) {
  const crossedParks = parks.filter((park) =>
    routeEntersPolygonInterior(routeCoordinates, park),
  );

  const pairs: [Coordinate, Coordinate][] = [];

  for (const park of crossedParks) {
    const lats = park.map(([lat]) => lat);
    const lons = park.map(([, lon]) => lon);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLon = Math.min(...lons);
    const maxLon = Math.max(...lons);
    const centerLat = (minLat + maxLat) / 2;
    const centerLon = (minLon + maxLon) / 2;
    const latMargin = Math.max(0.001, (maxLat - minLat) * 0.35);
    const lonMargin = Math.max(0.001, (maxLon - minLon) * 0.35);

    const sidePoints: Coordinate[] = (
      [
        [centerLat, minLon - lonMargin],
        [centerLat, maxLon + lonMargin],
        [minLat - latMargin, centerLon],
        [maxLat + latMargin, centerLon],
      ] as Coordinate[]
    ).filter(([lat, lon]) => !pointInPolygon(lat, lon, park));

    for (let i = 0; i < sidePoints.length; i++) {
      for (let j = i + 1; j < sidePoints.length; j++) {
        const p1 = sidePoints[i];
        const p2 = sidePoints[j];
        const ordered: [Coordinate, Coordinate] =
          distanceSquared(p1, start) + distanceSquared(p2, end) <=
          distanceSquared(p2, start) + distanceSquared(p1, end)
            ? [p1, p2]
            : [p2, p1];
        pairs.push(ordered);
      }
    }
  }

  const uniquePairs = new Map<string, [Coordinate, Coordinate]>();
  for (const pair of pairs) {
    const key = pair
      .map(([lat, lon]) => `${lat.toFixed(5)},${lon.toFixed(5)}`)
      .join("|");
    uniquePairs.set(key, pair);
  }

  return [...uniquePairs.values()]
    .sort((a, b) => {
      const aCost = distanceSquared(a[0], start) + distanceSquared(a[1], end);
      const bCost = distanceSquared(b[0], start) + distanceSquared(b[1], end);
      return aCost - bCost;
    })
    .slice(0, 24);
}

function distanceSquared(a: Coordinate, b: Coordinate) {
  const latDelta = a[0] - b[0];
  const lonDelta = a[1] - b[1];
  return latDelta * latDelta + lonDelta * lonDelta;
}

export function hasMajorProgressReversal(
  routeCoordinates: Coordinate[],
  start: Coordinate,
  end: Coordinate,
) {
  if (routeCoordinates.length < 3) return false;

  const directionLon = end[1] - start[1];
  const directionLat = end[0] - start[0];
  const lengthSquared =
    directionLon * directionLon + directionLat * directionLat;
  if (lengthSquared === 0) return false;

  let previousProgress = -Infinity;
  let reversals = 0;

  for (const [lon, lat] of routeCoordinates) {
    const progress =
      ((lon - start[1]) * directionLon + (lat - start[0]) * directionLat) /
      lengthSquared;

    // Consider a route to be backtracking if it makes a clear move away from the
    // destination after already making substantial progress toward it.
    if (previousProgress > 0.35 && progress < previousProgress - 0.08) {
      reversals++;
    }
    previousProgress = Math.max(previousProgress, progress);
  }

  return reversals > 0;
}
