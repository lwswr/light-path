import { useEffect, useState } from "react";
import {
  CircleMarker,
  MapContainer,
  Polygon,
  Polyline,
  TileLayer,
  Tooltip,
  useMap,
} from "react-leaflet";
import { latLngBounds } from "leaflet";
import "leaflet/dist/leaflet.css";
import "./App.css";

type RouteOption = {
  name: string;
  distance: string;
  time: string;
  extra: string;
  level: string;
  color: string;
  points: [number, number][];
  parkRisk: "Avoids parks" | "Crosses park";
};

type RouteCollection = Record<"fastest" | "safer", RouteOption>;

const fallbackRoutes: RouteCollection = {
  fastest: {
    name: "Fastest route",
    distance: "Calculating…",
    time: "Calculating…",
    extra: "",
    level: "Live OSM route",
    color: "#e06b48",
    parkRisk: "Avoids parks" as const,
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
    parkRisk: "Avoids parks" as const,
    points: [
      [51.5234, -0.1078],
      [51.5177, -0.1088],
    ],
  },
};

function FitRoute({ points }: { points: [number, number][] }) {
  const map = useMap();

  useEffect(() => {
    if (points.length > 1) {
      map.fitBounds(latLngBounds(points), { padding: [50, 50], maxZoom: 16 });
    }
  }, [map, points]);

  return null;
}

function pointInPolygon(lat: number, lon: number, polygon: [number, number][]) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [vertexLatA, vertexLonA] = polygon[i];
    const [vertexLatB, vertexLonB] = polygon[j];
    const intersects =
      vertexLatA > lat !== vertexLatB > lat &&
      lon <
        ((vertexLonB - vertexLonA) * (lat - vertexLatA)) /
          (vertexLatB - vertexLatA) +
          vertexLonA;
    if (intersects) inside = !inside;
  }
  return inside;
}

function findParkDetourCandidates(
  routeCoordinates: [number, number][],
  parks: [number, number][][],
) {
  const crossedParks = parks.filter((park) =>
    routeCoordinates.some(([lon, lat]) => pointInPolygon(lat, lon, park)),
  );

  const candidates: [number, number][] = [];
  for (const park of crossedParks) {
    const lats = park.map(([lat]) => lat);
    const lons = park.map(([, lon]) => lon);
    const centerLat = (Math.min(...lats) + Math.max(...lats)) / 2;
    const centerLon = (Math.min(...lons) + Math.max(...lons)) / 2;

    for (const radius of [0.002, 0.004, 0.006]) {
      for (let angle = 0; angle < 360; angle += 45) {
        const radians = (angle * Math.PI) / 180;
        const lon = centerLon + Math.cos(radians) * radius;
        const lat = centerLat + Math.sin(radians) * radius * 1.25;
        if (!pointInPolygon(lat, lon, park)) candidates.push([lon, lat]);
      }
    }
  }

  return candidates.slice(0, 12);
}

function routeParkCrossings(
  routeCoordinates: [number, number][],
  parks: [number, number][][],
) {
  let crossings = 0;

  const testPoint = (lon: number, lat: number) => {
    if (parks.some((park) => pointInPolygon(lat, lon, park))) crossings++;
  };

  for (let i = 0; i < routeCoordinates.length - 1; i++) {
    const [lonA, latA] = routeCoordinates[i];
    const [lonB, latB] = routeCoordinates[i + 1];
    const distanceSteps = 20;

    for (let step = 0; step <= distanceSteps; step++) {
      const ratio = step / distanceSteps;
      testPoint(lonA + (lonB - lonA) * ratio, latA + (latB - latA) * ratio);
    }
  }

  if (routeCoordinates.length === 1) {
    testPoint(routeCoordinates[0][0], routeCoordinates[0][1]);
  }

  return crossings;
}

function isClosedArea(polygon: [number, number][]) {
  if (polygon.length < 4) return false;
  const first = polygon[0];
  const last = polygon[polygon.length - 1];
  return (
    Math.abs(first[0] - last[0]) < 0.000001 &&
    Math.abs(first[1] - last[1]) < 0.000001
  );
}

type CachedMapFeatures = {
  parks: [number, number][][];
  lamps: [number, number][];
  expiresAt: number;
};

function mapFeatureCacheKey(
  south: number,
  west: number,
  north: number,
  east: number,
) {
  const round = (value: number) => value.toFixed(3);
  return `lightpath-map-features-v2:${round(south)},${round(west)},${round(north)},${round(east)}`;
}

function readMapFeatureCache(key: string): CachedMapFeatures | null {
  try {
    const cached = sessionStorage.getItem(key);
    if (!cached) return null;
    const value = JSON.parse(cached) as CachedMapFeatures;
    if (value.expiresAt < Date.now()) {
      sessionStorage.removeItem(key);
      return null;
    }
    return value;
  } catch {
    return null;
  }
}

function writeMapFeatureCache(
  key: string,
  features: Omit<CachedMapFeatures, "expiresAt">,
) {
  try {
    sessionStorage.setItem(
      key,
      JSON.stringify({
        ...features,
        expiresAt: Date.now() + 24 * 60 * 60 * 1000,
      }),
    );
  } catch {
    // Storage may be unavailable in private browsing; routing can continue without it.
  }
}

const OVERPASS_THROTTLE_KEY = "lightpath-overpass-throttle-until";

function overpassIsThrottled() {
  const until = Number(sessionStorage.getItem(OVERPASS_THROTTLE_KEY) ?? 0);
  return Number.isFinite(until) && until > Date.now();
}

function throttleOverpass(minutes = 15) {
  sessionStorage.setItem(
    OVERPASS_THROTTLE_KEY,
    String(Date.now() + minutes * 60 * 1000),
  );
}

function App() {
  const [selected, setSelected] = useState<"fastest" | "safer">("safer");
  const [nightMode, setNightMode] = useState(true);
  const [from, setFrom] = useState("The Garden Cinema");
  const [to, setTo] = useState("Lincoln Inn Chapel");
  const [routes, setRoutes] = useState<RouteCollection>(fallbackRoutes);
  const [loading, setLoading] = useState(false);
  const [routeError, setRouteError] = useState("");
  const [parks, setParks] = useState<[number, number][][]>([]);
  const [lamps, setLamps] = useState<[number, number][]>([]);
  const [routeAvailable, setRouteAvailable] = useState(true);
  const [parkDataStatus, setParkDataStatus] = useState<
    "loading" | "loaded" | "unavailable"
  >("loading");

  const swapLocations = () => {
    setFrom(to);
    setTo(from);
  };

  useEffect(() => {
    let active = true;

    const timeout = window.setTimeout(async () => {
      if (!from.trim() || !to.trim()) return;

      setLoading(true);
      setRouteError("");
      setParkDataStatus("loading");

      try {
        const geocode = async (query: string) => {
          const withRegion = query.toLowerCase().includes("london")
            ? query
            : `${query}, London, UK`;
          const response = await fetch(
            `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=gb&q=${encodeURIComponent(withRegion)}`,
          );
          if (!response.ok) throw new Error("Location search failed");
          const results = (await response.json()) as Array<{
            lat: string;
            lon: string;
          }>;
          if (!results[0]) throw new Error(`Could not find “${query}”`);
          return { lat: Number(results[0].lat), lon: Number(results[0].lon) };
        };

        const [start, end] = await Promise.all([geocode(from), geocode(to)]);
        const response = await fetch(
          `https://routing.openstreetmap.de/routed-foot/route/v1/driving/${start.lon},${start.lat};${end.lon},${end.lat}?overview=full&geometries=geojson&alternatives=3&steps=false&continue_straight=false`,
        );
        if (!response.ok) throw new Error("Walking route request failed");

        const data = (await response.json()) as {
          code: string;
          routes?: Array<{
            distance: number;
            duration: number;
            geometry: { coordinates: [number, number][] };
          }>;
        };

        if (data.code !== "Ok" || !data.routes?.length) {
          throw new Error("No walking route was found");
        }

        if (active) {
          const allRouteCoordinates = data.routes.flatMap(
            (route) => route.geometry.coordinates,
          );
          const longitudes = allRouteCoordinates.map(([lon]) => lon);
          const latitudes = allRouteCoordinates.map(([, lat]) => lat);
          const south = Math.min(...latitudes) - 0.008;
          const west = Math.min(...longitudes) - 0.008;
          const north = Math.max(...latitudes) + 0.008;
          const east = Math.max(...longitudes) + 0.008;

          let lampPoints: [number, number][] = [];
          let foundParks: [number, number][][] = [];
          let parkDataResolved = false;

          const featureCacheKey = mapFeatureCacheKey(south, west, north, east);
          const cachedFeatures = readMapFeatureCache(featureCacheKey);

          if (cachedFeatures) {
            foundParks = cachedFeatures.parks;
            lampPoints = cachedFeatures.lamps;
            parkDataResolved = true;
          } else {
            try {
              if (overpassIsThrottled()) {
                throw new Error("Overpass temporarily throttled");
              }

              const overpassQuery = `[out:json];(way["leisure"="park"](${south},${west},${north},${east});relation["leisure"="park"](${south},${west},${north},${east});way["landuse"="recreation_ground"](${south},${west},${north},${east});way["leisure"="garden"](${south},${west},${north},${east});way["landuse"="grass"](${south},${west},${north},${east});way["name"~"park",i](${south},${west},${north},${east});relation["name"~"park",i](${south},${west},${north},${east});node["highway"="street_lamp"](${south},${west},${north},${east}););out geom;`;
              let overpassResponse: Response | null = null;
              for (const endpoint of [
                "https://overpass-api.de/api/interpreter",
                "https://overpass.kumi.systems/api/interpreter",
              ]) {
                const candidate = await fetch(
                  `${endpoint}?data=${encodeURIComponent(overpassQuery)}`,
                ).catch(() => null);
                if (candidate?.ok) {
                  overpassResponse = candidate;
                  break;
                }
                if (candidate?.status === 429) {
                  throttleOverpass();
                }
              }

              if (overpassResponse) {
                const overpassData = (await overpassResponse.json()) as {
                  elements?: Array<{
                    type: string;
                    lat?: number;
                    lon?: number;
                    tags?: Record<string, string>;
                    geometry?: Array<{ lat: number; lon: number }>;
                    members?: Array<{
                      role?: string;
                      type?: string;
                      geometry?: Array<{ lat: number; lon: number }>;
                    }>;
                  }>;
                };
                const elements = overpassData.elements ?? [];
                foundParks = elements
                  .flatMap((element) => {
                    if (element.type === "way" && element.geometry) {
                      return [
                        element.geometry.map(
                          (point) => [point.lat, point.lon] as [number, number],
                        ),
                      ];
                    }
                    if (element.type === "relation" && element.members) {
                      return element.members
                        .filter(
                          (member) =>
                            member.role === "outer" &&
                            member.type === "way" &&
                            member.geometry,
                        )
                        .map((member) =>
                          member.geometry!.map(
                            (point) =>
                              [point.lat, point.lon] as [number, number],
                          ),
                        );
                    }
                    return [];
                  })
                  .filter(isClosedArea)
                  .slice(0, 40);
                lampPoints = elements
                  .filter(
                    (element) =>
                      element.type === "node" &&
                      element.lat !== undefined &&
                      element.lon !== undefined,
                  )
                  .slice(0, 150)
                  .map((element) => [element.lat!, element.lon!]);

                writeMapFeatureCache(featureCacheKey, {
                  parks: foundParks,
                  lamps: lampPoints,
                });
                parkDataResolved = true;
              } else {
                throw new Error(
                  "Park data unavailable: Overpass could not be reached",
                );
              }
            } catch {
              // Routing remains available if live park or lamp data is temporarily unavailable.
            }
          }

          if (!parkDataResolved) {
            setParkDataStatus("unavailable");
            throw new Error(
              "Park data unavailable. Route withheld until park coverage is loaded.",
            );
          }

          setParkDataStatus("loaded");
          setParks(foundParks);
          setLamps(lampPoints);

          console.group("[LightPath] Route calculation");
          console.log("Locations", { from, to, start, end, nightMode });
          console.log("OSRM returned", data.routes.length, "alternatives");
          console.log("Park data", {
            source: cachedFeatures ? "session cache" : "Overpass",
            parkCount: foundParks.length,
            lampCount: lampPoints.length,
            parkPolygons: foundParks,
          });

          const rankedRoutes = data.routes
            .map((route) => {
              const crossingCount = routeParkCrossings(
                route.geometry.coordinates,
                foundParks,
              );
              // In evening mode, each park-crossing coordinate receives a very large penalty.
              const parkPenalty = crossingCount * 3_600_000;
              console.log("Alternative", {
                distanceMetres: route.distance,
                durationSeconds: route.duration,
                crossingCount,
                firstPoint: route.geometry.coordinates[0],
                lastPoint:
                  route.geometry.coordinates[
                    route.geometry.coordinates.length - 1
                  ],
                geometry: route.geometry.coordinates,
              });
              return {
                route,
                crossingCount,
                score: route.duration * 1000 + parkPenalty,
              };
            })
            .sort((a, b) => a.score - b.score);

          const parkFreeRoutes = rankedRoutes
            .filter((item) => item.crossingCount === 0)
            .sort((a, b) => a.route.duration - b.route.duration);

          let safer = parkFreeRoutes[0]?.route;
          let fastest = parkFreeRoutes[0]?.route ?? parkFreeRoutes[1]?.route;

          if (!fastest) fastest = rankedRoutes[0].route;
          if (!safer) safer = rankedRoutes[0].route;

          const formatDistance = (metres: number) =>
            metres >= 1000
              ? `${(metres / 1000).toFixed(1)} km`
              : `${Math.round(metres)} m`;
          const formatDuration = (seconds: number) =>
            `${Math.max(1, Math.round(seconds / 60))} min`;

          let saferCrossings = routeParkCrossings(
            safer.geometry.coordinates,
            foundParks,
          );

          if (saferCrossings > 0) {
            const detourCandidates = findParkDetourCandidates(
              fastest.geometry.coordinates,
              foundParks,
            );

            for (const [candidateLon, candidateLat] of detourCandidates) {
              const detourResponse = await fetch(
                `https://routing.openstreetmap.de/routed-foot/route/v1/driving/${start.lon},${start.lat};${candidateLon},${candidateLat};${end.lon},${end.lat}?overview=full&geometries=geojson&steps=false&continue_straight=false`,
              ).catch(() => null);

              if (!detourResponse?.ok) continue;
              const detourData = (await detourResponse.json()) as {
                code?: string;
                routes?: Array<{
                  distance: number;
                  duration: number;
                  geometry: { coordinates: [number, number][] };
                }>;
              };
              const detour = detourData.routes?.[0];
              if (!detour) continue;

              const crossings = routeParkCrossings(
                detour.geometry.coordinates,
                foundParks,
              );
              console.log("Detour attempt", {
                candidate: [candidateLon, candidateLat],
                crossings,
                distanceMetres: detour.distance,
                durationSeconds: detour.duration,
                geometry: detour.geometry.coordinates,
              });
              if (crossings === 0) {
                safer = detour;
                saferCrossings = 0;
                break;
              }
            }
          }

          if (foundParks.length > 0 && saferCrossings > 0) {
            throw new Error("No park-free route could be found");
          }

          if (saferCrossings === 0) fastest = safer;

          const extraMinutes = Math.max(
            0,
            Math.round(safer.duration / 60 - fastest.duration / 60),
          );

          setRouteAvailable(true);
          setRoutes({
            fastest: {
              name: "Fastest park-free route",
              distance: formatDistance(fastest.distance),
              time: formatDuration(fastest.duration),
              extra: "",
              level: "Avoids mapped parks",
              color: "#e06b48",
              parkRisk: "Avoids parks",
              points: fastest.geometry.coordinates.map(([lon, lat]) => [
                lat,
                lon,
              ]),
            },
            safer: {
              name: "Park-avoiding alternative",
              distance: formatDistance(safer.distance),
              time: formatDuration(safer.duration),
              extra: extraMinutes > 0 ? `+${extraMinutes} min` : "",
              level: "Avoids mapped parks",
              color: "#2d9d78",
              points: safer.geometry.coordinates.map(([lon, lat]) => [
                lat,
                lon,
              ]),
              parkRisk: "Avoids parks",
            },
          });

          if (saferCrossings === 0) setSelected("safer");
        }
      } catch (error) {
        if (active) {
          const message =
            error instanceof Error ? error.message : "Could not load route";
          if (message.toLowerCase().includes("park data")) {
            setParkDataStatus("unavailable");
          }
          setRouteAvailable(false);
          setRouteError(message);
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 700);

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [from, to, nightMode]);

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <header className="brand">
          <div className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M12 21s7-6.1 7-12A7 7 0 0 0 5 9c0 5.9 7 12 7 12Z" />
              <circle cx="12" cy="9" r="2.3" />
            </svg>
          </div>
          <span>LightPath</span>
        </header>

        <section className="journey">
          <div className="location-stack">
            <label>
              <span>From</span>
              <input
                value={from}
                onChange={(event) => setFrom(event.target.value)}
              />
            </label>
            <button
              className="swap-button"
              onClick={swapLocations}
              aria-label="Swap start and destination"
            >
              <svg viewBox="0 0 24 24">
                <path d="M8 7h9l-3-3m3 3-3 3M16 17H7l3 3m-3-3 3-3" />
              </svg>
            </button>
            <label>
              <span>To</span>
              <input
                value={to}
                onChange={(event) => setTo(event.target.value)}
              />
            </label>
          </div>

          <button
            className={`night-toggle ${nightMode ? "active" : ""}`}
            onClick={() => setNightMode(!nightMode)}
            aria-pressed={nightMode}
          >
            <span className="toggle-icon">
              <svg viewBox="0 0 24 24">
                <path d="M20 15.1A8.5 8.5 0 0 1 8.9 4a8.5 8.5 0 1 0 11.1 11.1Z" />
              </svg>
            </span>
            <span>
              <strong>Evening route</strong>
              <small>Prefer well-lit paths</small>
            </span>
            <span className="switch">
              <span />
            </span>
          </button>
        </section>

        <section className="routes">
          <div className="section-heading">
            <h2>Choose a route</h2>
            <span>
              {loading
                ? "Finding routes…"
                : routeError
                  ? routeError
                  : "2 options"}
            </span>
          </div>

          {(Object.keys(routes) as (keyof typeof routes)[]).map((key) => {
            const route = routes[key];
            return (
              <button
                key={key}
                className={`route-card ${selected === key ? "selected" : ""}`}
                onClick={() => setSelected(key)}
              >
                <span className="route-radio">
                  <span />
                </span>
                <span className="route-content">
                  <span className="route-title">
                    <strong>{route.name}</strong>
                    {route.extra && <em>{route.extra}</em>}
                  </span>
                  <span className="route-meta">
                    <b>{route.time}</b>
                    <span>·</span>
                    <span>{route.distance}</span>
                  </span>
                  <span className={`route-level ${key}`}>
                    {key === "safer" && (
                      <svg viewBox="0 0 24 24">
                        <path d="m5 12 4 4L19 6" />
                      </svg>
                    )}
                    {route.level}
                  </span>
                </span>
              </button>
            );
          })}
        </section>

        {nightMode && (
          <div className="safety-note">
            <svg viewBox="0 0 24 24">
              <path d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0-14v5m0 3v.01" />
            </svg>
            <p>
              <strong>Live OSM data</strong>
              <br />
              Alternatives are not yet safety-ranked. Always stay alert.
              <br />
              Evening routes are heavily penalized for mapped park crossings.
            </p>
          </div>
        )}
      </aside>

      <section className="map-panel" aria-label="Route map">
        <MapContainer center={[51.5206, -0.1088]} zoom={15} scrollWheelZoom>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          {parks.map((park, index) => (
            <Polygon
              key={index}
              positions={park}
              pathOptions={{
                color: "#0066ff",
                fillColor: "#00a8ff",
                fillOpacity: 0.72,
                weight: 5,
                opacity: 1,
                dashArray: "10 6",
              }}
            >
              <Tooltip
                direction="center"
                permanent
                opacity={1}
                className="park-highlight-tooltip"
              >
                PARK #{index + 1}
              </Tooltip>
            </Polygon>
          ))}

          {nightMode &&
            lamps.map((lamp, index) => (
              <CircleMarker
                key={index}
                center={lamp}
                radius={5}
                pathOptions={{
                  color: "#e5b93c",
                  fillColor: "#ffd96a",
                  fillOpacity: 0.95,
                  weight: 2,
                }}
              />
            ))}

          {routeAvailable && (
            <>
              {(Object.keys(routes) as (keyof typeof routes)[]).map((key) => (
                <Polyline
                  key={key}
                  positions={routes[key].points}
                  pathOptions={{
                    color: key === selected ? routes[key].color : "#98a3a0",
                    opacity: key === selected ? 1 : 0.55,
                    weight: key === selected ? 7 : 4,
                  }}
                />
              ))}

              <CircleMarker
                center={routes[selected].points[0]}
                radius={9}
                pathOptions={{
                  color: "#fff",
                  fillColor: "#1d4d44",
                  fillOpacity: 1,
                  weight: 4,
                }}
              />
              <CircleMarker
                center={
                  routes[selected].points[routes[selected].points.length - 1]
                }
                radius={9}
                pathOptions={{
                  color: "#fff",
                  fillColor: "#1d4d44",
                  fillOpacity: 1,
                  weight: 4,
                }}
              />
            </>
          )}

          {routeAvailable && <FitRoute points={routes[selected].points} />}
        </MapContainer>

        {loading && (
          <div className="map-loading" role="status" aria-live="polite">
            <div className="loading-card">
              <span className="loading-spinner" aria-hidden="true" />
              <span>
                <strong>Calculating route</strong>
                <small>Checking paths and mapped parks…</small>
              </span>
            </div>
          </div>
        )}

        <div className="map-status">
          <span className="status-dot" />
          {!routeAvailable
            ? parkDataStatus === "unavailable"
              ? "Park data unavailable — routes withheld"
              : "No park-free route available"
            : selected === "safer"
              ? "Park-avoiding alternative selected"
              : "Fastest park-free route selected"}
        </div>
      </section>
    </main>
  );
}

export default App;
