import { useEffect, useRef, useState } from "react";
import {
  geocodeLocation,
  getMapFeatures,
  getWalkingRoutes,
  getWalkingRouteWithWaypoints,
  type MapBounds,
  type WalkingRoute,
} from "../api/osmApi";
import type {
  Coordinate,
  ParkDataStatus,
  RouteCollection,
} from "../types/routes";
import {
  formatDistance,
  formatDuration,
  hasMajorProgressReversal,
  routeParkCrossings,
  routeSelfOverlapScore,
  scoreRouteCandidate,
} from "../utils/routeUtils";
import {
  createDetourWaypointSets,
  findFirstValidDetour,
} from "../utils/routeSearch";

export const fallbackRoutes: RouteCollection = {
  fastest: {
    name: "Fastest route",
    distance: "Calculating…",
    time: "Calculating…",
    extra: "",
    level: "Live OSM route",
    color: "#e06b48",
    parkRisk: "Avoids parks",
    points: [
      [51.5234, -0.1078],
      [51.5177, -0.1088],
    ],
  },
  safer: {
    name: "Alternative route",
    distance: "Calculating…",
    time: "Calculating…",
    extra: "",
    level: "OSM alternative",
    color: "#2d9d78",
    parkRisk: "Avoids parks",
    points: [
      [51.5234, -0.1078],
      [51.5177, -0.1088],
    ],
  },
};

type EvaluatedRoute = {
  route: WalkingRoute;
  score: number;
  crossings: number;
  reverses: boolean;
  selfOverlap: number;
};

type EveningRouteSnapshot = {
  searchKey: string;
  routes: RouteCollection;
  selected: "fastest" | "safer";
  parks: Coordinate[][];
  lamps: Coordinate[];
  startPoint: Coordinate;
  endPoint: Coordinate;
};

function routeSearchKey(from: string, to: string) {
  const normalize = (value: string) =>
    value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
  return `${normalize(from)}\u0000${normalize(to)}`;
}

function routeCorridorBounds(walkingRoutes: WalkingRoute[]): MapBounds {
  const coordinates = walkingRoutes.flatMap(
    (route) => route.geometry.coordinates,
  );
  const longitudes = coordinates.map(([lon]) => lon);
  const latitudes = coordinates.map(([, lat]) => lat);
  const padding = 0.012;
  return {
    south: Math.min(...latitudes) - padding,
    west: Math.min(...longitudes) - padding,
    north: Math.max(...latitudes) + padding,
    east: Math.max(...longitudes) + padding,
  };
}

function evaluateRouteCandidate(
  route: WalkingRoute,
  start: Coordinate,
  end: Coordinate,
  parks: Coordinate[][],
  scoreOptions: {
    parkPenalty: number;
    reversalPenalty: number;
    detourWeight: number;
  },
): EvaluatedRoute {
  const crossings = routeParkCrossings(route.geometry.coordinates, parks);
  const reverses = hasMajorProgressReversal(
    route.geometry.coordinates,
    start,
    end,
  );
  const selfOverlap = routeSelfOverlapScore(route.geometry.coordinates);

  return {
    route,
    crossings,
    reverses,
    selfOverlap,
    score: scoreRouteCandidate(route, start, end, parks, scoreOptions),
  };
}

export function useRoutePlanner(
  from: string,
  to: string,
  nightMode: boolean,
  roadFirstMode = false,
  searchRevision = 0,
) {
  const [selected, setSelected] = useState<"fastest" | "safer">("safer");
  const [routes, setRoutes] = useState<RouteCollection>(fallbackRoutes);
  const [loading, setLoading] = useState(false);
  const [routeError, setRouteError] = useState("");
  const [parks, setParks] = useState<Coordinate[][]>([]);
  const [lamps, setLamps] = useState<Coordinate[]>([]);
  const [startPoint, setStartPoint] = useState<Coordinate | null>(null);
  const [endPoint, setEndPoint] = useState<Coordinate | null>(null);
  const [routeAvailable, setRouteAvailable] = useState(false);
  const [parkDataStatus, setParkDataStatus] =
    useState<ParkDataStatus>("loading");
  const [eveningRouteCache, setEveningRouteCache] =
    useState<EveningRouteSnapshot | null>(null);
  const eveningRouteCacheRef = useRef<EveningRouteSnapshot | null>(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    const timeout = window.setTimeout(async () => {
      if (!from.trim() || !to.trim() || searchRevision === 0) return;

      const savedEveningRoute =
        nightMode &&
        eveningRouteCacheRef.current?.searchKey === routeSearchKey(from, to)
          ? eveningRouteCacheRef.current
          : null;

      setLoading(true);
      setRouteAvailable(savedEveningRoute !== null);
      setRouteError("");
      setParkDataStatus(savedEveningRoute ? "loaded" : "loading");
      setStartPoint(savedEveningRoute?.startPoint ?? null);
      setEndPoint(savedEveningRoute?.endPoint ?? null);
      setParks(savedEveningRoute?.parks ?? []);
      setLamps(savedEveningRoute?.lamps ?? []);
      if (savedEveningRoute) {
        setRoutes(savedEveningRoute.routes);
        setSelected(savedEveningRoute.selected);
      }

      try {
        const [start, end] = await Promise.all([
          geocodeLocation(from),
          geocodeLocation(to),
        ]);
        if (!active) return;

        const startCoordinate: Coordinate = [start.lat, start.lon];
        const endCoordinate: Coordinate = [end.lat, end.lon];
        setStartPoint(startCoordinate);
        setEndPoint(endCoordinate);

        let walkingRoutes: WalkingRoute[];
        try {
          walkingRoutes = await getWalkingRoutes(start, end, controller.signal);
        } catch {
          throw new Error(
            "Could not load walking routes. Please check your connection and try again.",
          );
        }
        if (!active) return;
        const searchDetours = (
          seed: WalkingRoute,
          searchParks: Coordinate[][],
        ) =>
          findFirstValidDetour({
            waypointSets: createDetourWaypointSets(
              seed.geometry.coordinates,
              searchParks,
              startCoordinate,
              endCoordinate,
            ),
            signal: controller.signal,
            requestRoute: (waypoints, signal) =>
              getWalkingRouteWithWaypoints(
                start,
                end,
                waypoints.map(([lat, lon]) => ({ lat, lon })),
                signal,
              ),
            isAcceptable: (route) =>
              routeSelfOverlapScore(route.geometry.coordinates) === 0 &&
              routeParkCrossings(route.geometry.coordinates, searchParks) === 0,
            onRoute: () => {},
          });

        if (roadFirstMode || !nightMode) {
          try {
            const features = await getMapFeatures(
              routeCorridorBounds(walkingRoutes),
            );
            if (!active) return;
            setParks(features.parks);
            setLamps(features.lamps);
            setParkDataStatus("loaded");
          } catch {
            if (!active) return;
            // Park overlays are useful for road-first mode but don't block a draft route.
            setParks([]);
            setLamps([]);
            setParkDataStatus("unavailable");
          }

          const evaluatedRoutes = walkingRoutes
            .map((route) =>
              evaluateRouteCandidate(
                route,
                startCoordinate,
                endCoordinate,
                [],
                {
                  detourWeight: 2.5,
                  reversalPenalty: 500_000,
                  parkPenalty: 0,
                },
              ),
            )
            .sort((a, b) => a.score - b.score);

          const cleanRoutes = evaluatedRoutes.filter(
            (entry) => entry.selfOverlap === 0,
          );
          const candidate =
            cleanRoutes[0]?.route ??
            (await searchDetours(evaluatedRoutes[0].route, []));
          if (!active) return;
          if (!candidate) {
            throw new Error(
              "No walking route without retracing was found after trying the available detours.",
            );
          }
          const fastest = candidate;
          const alternative = cleanRoutes[1]?.route ?? fastest;
          setRouteAvailable(true);

          const normalRoute = (
            route: WalkingRoute,
            name: string,
            color: string,
          ) => ({
            name,
            distance: formatDistance(route.distance),
            time: formatDuration(route.duration),
            extra: "",
            level: roadFirstMode ? "Optimized draft" : "Optimized route",
            color,
            points: route.geometry.coordinates.map(
              ([lon, lat]) => [lat, lon] as Coordinate,
            ),
            parkRisk: roadFirstMode
              ? ("Avoids parks" as const)
              : routeParkCrossings(route.geometry.coordinates, []) === 0
                ? ("Avoids parks" as const)
                : ("Crosses park" as const),
          });

          setRoutes({
            fastest: normalRoute(
              fastest,
              roadFirstMode ? "Main-roads draft" : "Optimized route",
              "#e06b48",
            ),
            safer: normalRoute(
              alternative,
              roadFirstMode
                ? "Paths-first alternative"
                : "Optimized alternative",
              "#2d9d78",
            ),
          });
          setSelected("fastest");
          return;
        }

        let routeMapFeatures;
        try {
          routeMapFeatures = await getMapFeatures(
            routeCorridorBounds(walkingRoutes),
          );
        } catch (error) {
          if (active) setParkDataStatus("unavailable");
          throw new Error(
            error instanceof Error
              ? error.message
              : "Park data unavailable. Route withheld until park coverage is loaded.",
          );
        }

        const routedParks = routeMapFeatures.parks;
        const routedLamps = routeMapFeatures.lamps;
        if (!active) return;
        setParkDataStatus("loaded");
        setParks(routedParks);
        setLamps(routedLamps);

        const rankedRoutes = walkingRoutes
          .map((route) =>
            evaluateRouteCandidate(
              route,
              startCoordinate,
              endCoordinate,
              routedParks,
              {
                parkPenalty: 3_600_000,
                reversalPenalty: 1_800_000,
                detourWeight: 2.5,
              },
            ),
          )
          .sort((a, b) => a.score - b.score);

        if (!active) return;
        const parkFreeRoutes = rankedRoutes
          .filter((item) => item.crossings === 0 && item.selfOverlap === 0)
          .sort((a, b) => a.score - b.score);

        let safer = parkFreeRoutes[0]?.route ?? rankedRoutes[0].route;
        let fastest = safer;

        let saferCrossings = routeParkCrossings(
          safer.geometry.coordinates,
          routedParks,
        );

        const parkFreeDetours: Array<{
          route: WalkingRoute;
          score: number;
          reverses: boolean;
          crossings: number;
          waypoints: Coordinate[];
        }> = [];

        if (!parkFreeRoutes.length) {
          const detour = await searchDetours(fastest, routedParks);
          if (!active) return;
          if (detour) {
            const evaluated = evaluateRouteCandidate(
              detour,
              startCoordinate,
              endCoordinate,
              routedParks,
              {
                parkPenalty: 3_600_000,
                reversalPenalty: 1_800_000,
                detourWeight: 2.5,
              },
            );
            parkFreeDetours.push({ ...evaluated, waypoints: [] });
            safer = detour;
            saferCrossings = 0;
          }
        }

        if (
          saferCrossings > 0 ||
          (!parkFreeRoutes.length && !parkFreeDetours.length)
        ) {
          const refreshError =
            "No park-free walking route without retracing was found after trying the available detours.";
          if (savedEveningRoute) {
            setRoutes(savedEveningRoute.routes);
            setParks(savedEveningRoute.parks);
            setLamps(savedEveningRoute.lamps);
            setStartPoint(savedEveningRoute.startPoint);
            setEndPoint(savedEveningRoute.endPoint);
            setParkDataStatus("loaded");
            setRouteAvailable(true);
            setRouteError(
              `Refresh failed; showing the saved evening route. ${refreshError}`,
            );
          } else {
            setRouteAvailable(false);
            setRouteError(refreshError);
          }
          setLoading(false);
          return;
        }

        const validParkFreeRoutes = [
          ...parkFreeRoutes.map((item) => item.route),
          ...parkFreeDetours.map((item) => item.route),
        ].sort((a, b) => {
          const aScore = evaluateRouteCandidate(
            a,
            startCoordinate,
            endCoordinate,
            routedParks,
            {
              parkPenalty: 3_600_000,
              reversalPenalty: 1_800_000,
              detourWeight: 2.5,
            },
          ).score;
          const bScore = evaluateRouteCandidate(
            b,
            startCoordinate,
            endCoordinate,
            routedParks,
            {
              parkPenalty: 3_600_000,
              reversalPenalty: 1_800_000,
              detourWeight: 2.5,
            },
          ).score;
          return aScore - bScore;
        });

        if (validParkFreeRoutes.length > 0) {
          fastest = validParkFreeRoutes[0];
        }

        const extraMinutes = Math.max(
          0,
          Math.round(safer.duration / 60 - fastest.duration / 60),
        );

        const toRouteOption = (
          route: WalkingRoute,
          name: string,
          color: string,
          extra = "",
        ) => ({
          name,
          distance: formatDistance(route.distance),
          time: formatDuration(route.duration),
          extra,
          level: roadFirstMode ? "Optimized draft" : "Optimized route",
          color,
          points: route.geometry.coordinates.map(
            ([lon, lat]) => [lat, lon] as Coordinate,
          ),
          parkRisk: roadFirstMode
            ? ("Avoids parks" as const)
            : routeParkCrossings(route.geometry.coordinates, routedParks) === 0
              ? ("Avoids parks" as const)
              : ("Crosses park" as const),
        });

        setRouteAvailable(true);
        const fastestCrossings = routeParkCrossings(
          fastest.geometry.coordinates,
          routedParks,
        );
        const saferCrossingsAfterSelection = routeParkCrossings(
          safer.geometry.coordinates,
          routedParks,
        );

        const completedRoutes: RouteCollection = {
          fastest: toRouteOption(
            fastest,
            fastestCrossings === 0
              ? "Fastest park-free route"
              : "Closest available route",
            "#e06b48",
          ),
          safer: toRouteOption(
            safer,
            saferCrossingsAfterSelection === 0
              ? "Park-avoiding alternative"
              : "Closest available route",
            "#2d9d78",
            extraMinutes > 0 ? `+${extraMinutes} min` : "",
          ),
        };
        setRoutes(completedRoutes);
        if (saferCrossingsAfterSelection === 0) {
          setSelected("safer");
        } else {
          setSelected("fastest");
        }

        const eveningSnapshot: EveningRouteSnapshot = {
          searchKey: routeSearchKey(from, to),
          routes: completedRoutes,
          selected: saferCrossingsAfterSelection === 0 ? "safer" : "fastest",
          parks: routedParks,
          lamps: routedLamps,
          startPoint: startCoordinate,
          endPoint: endCoordinate,
        };
        eveningRouteCacheRef.current = eveningSnapshot;
        setEveningRouteCache(eveningSnapshot);
      } catch (error) {
        if (!active) return;
        const message =
          error instanceof Error ? error.message : "Could not load route";
        if (
          message.toLowerCase().includes("park data") ||
          message.includes("temporarily")
        ) {
          setParkDataStatus("unavailable");
        }
        if (savedEveningRoute) {
          setRoutes(savedEveningRoute.routes);
          setParks(savedEveningRoute.parks);
          setLamps(savedEveningRoute.lamps);
          setStartPoint(savedEveningRoute.startPoint);
          setEndPoint(savedEveningRoute.endPoint);
          setParkDataStatus("loaded");
          setRouteAvailable(true);
          setRouteError(
            `Refresh failed; showing the saved evening route. ${message}`,
          );
        } else {
          setRouteAvailable(false);
          setRouteError(message);
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 700);

    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [from, to, nightMode, roadFirstMode, searchRevision]);

  return {
    selected,
    setSelected,
    routes,
    loading,
    routeError,
    parks,
    lamps,
    startPoint,
    endPoint,
    routeAvailable,
    parkDataStatus,
    eveningRouteCache,
  };
}
