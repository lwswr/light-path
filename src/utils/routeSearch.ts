import type { WalkingRoute } from "../api/osmApi";
import type { Coordinate } from "../types/routes";
import {
  findParkDetourCandidates,
  findParkSidePairs,
  pointInPolygon,
} from "./routeUtils";

/** Waypoints use the app's [latitude, longitude] convention. */
export function createDetourWaypointSets(
  routeCoordinates: Coordinate[],
  parks: Coordinate[][],
  start: Coordinate,
  end: Coordinate,
): Coordinate[][] {
  const sets: Coordinate[][] = [];
  const seen = new Set<string>();
  const add = (waypoints: Coordinate[]) => {
    if (
      waypoints.some(([lat, lon]) =>
        parks.some((park) => pointInPolygon(lat, lon, park)),
      )
    )
      return;
    const key = waypoints
      .map(([lat, lon]) => `${lat.toFixed(6)},${lon.toFixed(6)}`)
      .join(";");
    if (seen.has(key)) return;
    seen.add(key);
    sets.push(waypoints);
  };
  const metresPerDegree = (Math.PI * 6_371_000) / 180;
  const longitudeScale =
    metresPerDegree * Math.cos((((start[0] + end[0]) / 2) * Math.PI) / 180);
  const dx = (end[1] - start[1]) * longitudeScale;
  const dy = (end[0] - start[0]) * metresPerDegree;
  const length = Math.hypot(dx, dy);
  const normalX = length ? -dy / length : 1;
  const normalY = length ? dx / length : 0;
  const offsetPoint = (fraction: number, offset: number): Coordinate => [
    start[0] +
      (end[0] - start[0]) * fraction +
      (normalY * offset) / metresPerDegree,
    start[1] +
      (end[1] - start[1]) * fraction +
      (normalX * offset) / longitudeScale,
  ];

  // Try nearby bypasses before wider detours; none imposes a route-time limit.
  for (const radius of [25, 50, 100, 200, 400, 800]) {
    for (const side of [-1, 1]) {
      for (const fraction of [0.5, 0.25, 0.75])
        add([offsetPoint(fraction, radius * side)]);
      add([offsetPoint(0.25, radius * side), offsetPoint(0.75, radius * side)]);
    }
    if (radius === 50) {
      for (const pair of findParkSidePairs(routeCoordinates, parks, start, end))
        add(pair);
      for (const candidate of findParkDetourCandidates(routeCoordinates, parks))
        add([candidate]);
    }
  }
  return sets;
}

function throwIfAborted(signal: AbortSignal) {
  if (signal.aborted)
    throw new DOMException("Route search cancelled", "AbortError");
}

function pauseBetweenRequests(signal: AbortSignal): Promise<void> {
  throwIfAborted(signal);
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      reject(new DOMException("Route search cancelled", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, 1100);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Request distinct candidates sequentially and stop at the FIRST acceptable
 * route. No distance/duration cap. Exhaustion returns null; provider failures
 * propagate instead of starting an infinite network retry loop.
 */
export async function findFirstValidDetour({
  waypointSets,
  requestRoute,
  isAcceptable,
  onRoute,
  signal,
  betweenRequests = pauseBetweenRequests,
}: {
  waypointSets: Coordinate[][];
  requestRoute: (
    waypoints: Coordinate[],
    signal: AbortSignal,
  ) => Promise<WalkingRoute | null>;
  isAcceptable: (route: WalkingRoute) => boolean;
  onRoute: (
    route: WalkingRoute,
    waypoints: Coordinate[],
    attempt: number,
  ) => void;
  signal: AbortSignal;
  betweenRequests?: (signal: AbortSignal) => Promise<void>;
}): Promise<WalkingRoute | null> {
  const seen = new Set<string>();
  let attempt = 0;
  for (const waypoints of waypointSets) {
    throwIfAborted(signal);
    const key = waypoints
      .map(([lat, lon]) => `${lat.toFixed(6)},${lon.toFixed(6)}`)
      .join(";");
    if (seen.has(key)) continue;
    seen.add(key);
    if (attempt > 0) await betweenRequests(signal);
    throwIfAborted(signal);
    const route = await requestRoute(waypoints, signal);
    throwIfAborted(signal);
    attempt++;
    if (!route) continue;
    onRoute(route, waypoints, attempt);
    if (isAcceptable(route)) return route;
  }
  return null;
}
