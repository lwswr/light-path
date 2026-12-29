export type Coordinate = [number, number];

export type GeoPoint = {
  lat: number;
  lon: number;
};

export type MapBounds = {
  south: number;
  west: number;
  north: number;
  east: number;
};

export type WalkingRoute = {
  distance: number;
  duration: number;
  geometry: { coordinates: [number, number][] };
};

export type MapFeatures = {
  parks: Coordinate[][];
  lamps: Coordinate[];
};

type CachedMapFeatures = MapFeatures & {
  expiresAt: number;
};

const CACHE_PREFIX = "lightpath-map-features-v6";
const THROTTLE_KEY = "lightpath-overpass-throttle-until";

function cacheKey(bounds: MapBounds, prefix = CACHE_PREFIX) {
  const round = (value: number) => value.toFixed(3);
  return `${prefix}:${round(bounds.south)},${round(bounds.west)},${round(bounds.north)},${round(bounds.east)}`;
}

function readCache(bounds: MapBounds): MapFeatures | null {
  const prefixes = [
    CACHE_PREFIX,
    "lightpath-map-features-v5",
    "lightpath-map-features-v4",
    "lightpath-map-features-v3",
    "lightpath-map-features-v2",
  ];

  try {
    const suffix = cacheKey(bounds).slice(CACHE_PREFIX.length + 1);
    for (const prefix of prefixes) {
      const key = `${prefix}:${suffix}`;
      const cached = sessionStorage.getItem(key);
      if (!cached) continue;
      const value = JSON.parse(cached) as CachedMapFeatures;
      if (value.expiresAt >= Date.now() && Array.isArray(value.parks)) {
        return { parks: value.parks, lamps: value.lamps ?? [] };
      }
      sessionStorage.removeItem(key);
    }
  } catch {
    // Cache corruption or restricted storage should not prevent live lookup.
  }

  return null;
}

function writeCache(bounds: MapBounds, features: MapFeatures) {
  try {
    sessionStorage.setItem(
      cacheKey(bounds),
      JSON.stringify({
        ...features,
        expiresAt: Date.now() + 24 * 60 * 60 * 1000,
      }),
    );
  } catch {
    // Session storage can be unavailable in restricted browser contexts.
  }
}

export function isThrottled() {
  const until = Number(sessionStorage.getItem(THROTTLE_KEY) ?? 0);
  return Number.isFinite(until) && until > Date.now();
}

function throttle(minutes = 15) {
  sessionStorage.setItem(
    THROTTLE_KEY,
    String(Date.now() + minutes * 60 * 1000),
  );
}

function isClosedArea(polygon: Coordinate[]) {
  if (polygon.length < 4) return false;
  const first = polygon[0];
  const last = polygon[polygon.length - 1];
  return (
    Math.abs(first[0] - last[0]) < 0.000001 &&
    Math.abs(first[1] - last[1]) < 0.000001
  );
}

const geocodeCache = new Map<string, GeoPoint>();
const pendingGeocodes = new Map<string, Promise<GeoPoint>>();
let geocodeQueue: Promise<void> = Promise.resolve();
let lastGeocodeStartedAt = 0;
let geocodeBlockedUntil = 0;

export async function geocodeLocation(query: string): Promise<GeoPoint> {
  const normalized = query.trim().replace(/\s+/g, " ");
  if (!normalized) throw new Error("Enter a location to search for.");
  const key = normalized.toLowerCase();
  const cached = geocodeCache.get(key);
  if (cached) return cached;
  const pending = pendingGeocodes.get(key);
  if (pending) return pending;

  const request = geocodeQueue.then(async () => {
    if (geocodeBlockedUntil > Date.now()) {
      throw new Error(
        "Location search is rate-limited. Please wait a minute before trying again.",
      );
    }
    // Public Nominatim permits at most one search request per second.
    const delay = Math.max(0, lastGeocodeStartedAt + 1100 - Date.now());
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    lastGeocodeStartedAt = Date.now();
    const point = await requestGeocodeLocation(normalized);
    if (geocodeCache.size >= 100)
      geocodeCache.delete(geocodeCache.keys().next().value!);
    geocodeCache.set(key, point);
    return point;
  });
  pendingGeocodes.set(key, request);
  geocodeQueue = request.then(
    () => undefined,
    () => undefined,
  );
  try {
    return await request;
  } finally {
    pendingGeocodes.delete(key);
  }
}

async function requestGeocodeLocation(query: string): Promise<GeoPoint> {
  const withRegion = query.toLowerCase().includes("london")
    ? query
    : `${query}, London, UK`;

  type SearchResult = {
    lat: string;
    lon: string;
    display_name?: string;
    category?: string;
    type?: string;
    importance?: number;
  };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  let results: SearchResult[];
  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=gb&namedetails=1&extratags=1&q=${encodeURIComponent(withRegion)}`,
      { signal: controller.signal },
    );
    if (response.status === 429) {
      geocodeBlockedUntil = Date.now() + 60_000;
      throw new Error(
        "Location search is rate-limited. Please wait a minute before trying again.",
      );
    }
    if (response.status === 403) {
      throw new Error(
        "Location search provider denied access (HTTP 403). Please try again later.",
      );
    }
    if (!response.ok)
      throw new Error(
        `Location search failed (HTTP ${response.status}). Please try again later.`,
      );
    const data: unknown = await response.json();
    if (!Array.isArray(data))
      throw new Error(
        "Location search returned an invalid response. Please try again.",
      );
    results = data;
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(
        "Location search timed out. Please check your connection and try again.",
      );
    }
    if (error instanceof TypeError) {
      throw new Error(
        "Could not reach the location search provider. Check your connection or browser network blocking, then try again.",
      );
    }
    if (error instanceof SyntaxError) {
      throw new Error(
        "Location search returned an invalid response. Please try again later.",
      );
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }

  results = results.filter(
    (result) =>
      result &&
      result.lat !== undefined &&
      result.lon !== undefined &&
      Number.isFinite(Number(result.lat)) &&
      Math.abs(Number(result.lat)) <= 90 &&
      Number.isFinite(Number(result.lon)) &&
      Math.abs(Number(result.lon)) <= 180,
  );

  if (!results.length) throw new Error(`Could not find “${query}”`);

  const loweredQuery = query.toLowerCase();
  const tokens = loweredQuery
    .split(/[^a-z0-9]+/i)
    .map((token) => token.trim())
    .filter(Boolean);

  const scoreResult = (result: (typeof results)[number]) => {
    const displayName = (result.display_name ?? "").toLowerCase();
    const category = (result.category ?? "").toLowerCase();
    const type = (result.type ?? "").toLowerCase();

    let score = (result.importance ?? 0) * 100;

    for (const token of tokens) {
      if (displayName.includes(token)) score += 12;
    }

    if (loweredQuery.includes("park") || loweredQuery.includes("garden")) {
      if (category === "leisure" && (type === "park" || type === "garden")) {
        score += 100;
      }
      if (displayName.includes("park") || displayName.includes("garden")) {
        score += 40;
      }
    }

    if (loweredQuery.includes("station")) {
      if (category === "railway" && type === "station") {
        score += 100;
      }
      if (displayName.includes("station")) score += 40;
    }

    return score;
  };

  const bestResult = [...results].sort(
    (left, right) => scoreResult(right) - scoreResult(left),
  )[0];

  return {
    lat: Number(bestResult.lat),
    lon: Number(bestResult.lon),
  };
}

export async function getWalkingRoutes(
  start: GeoPoint,
  end: GeoPoint,
  signal?: AbortSignal,
): Promise<WalkingRoute[]> {
  const response = await fetch(
    `https://routing.openstreetmap.de/routed-foot/route/v1/driving/${start.lon},${start.lat};${end.lon},${end.lat}?overview=full&geometries=geojson&alternatives=3&steps=false&continue_straight=false`,
    { signal },
  );
  if (!response.ok) throw new Error("Walking route request failed");

  const data = (await response.json()) as {
    code: string;
    routes?: WalkingRoute[];
  };

  if (data.code !== "Ok" || !data.routes?.length) {
    throw new Error("No walking route was found");
  }

  return data.routes;
}

export async function getWalkingRouteWithWaypoint(
  start: GeoPoint,
  end: GeoPoint,
  waypoint: GeoPoint,
): Promise<WalkingRoute | null> {
  const response = await fetch(
    `https://routing.openstreetmap.de/routed-foot/route/v1/driving/${start.lon},${start.lat};${waypoint.lon},${waypoint.lat};${end.lon},${end.lat}?overview=full&geometries=geojson&steps=false&continue_straight=false`,
  ).catch(() => null);

  if (!response?.ok) return null;

  const data = (await response.json()) as {
    code?: string;
    routes?: WalkingRoute[];
  };

  return data.code === "Ok" ? (data.routes?.[0] ?? null) : null;
}

export async function getWalkingRouteWithWaypoints(
  start: GeoPoint,
  end: GeoPoint,
  waypoints: GeoPoint[],
  signal?: AbortSignal,
): Promise<WalkingRoute | null> {
  const coordinateList = [
    `${start.lon},${start.lat}`,
    ...waypoints.map((waypoint) => `${waypoint.lon},${waypoint.lat}`),
    `${end.lon},${end.lat}`,
  ].join(";");

  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  if (signal?.aborted) abort();
  const timeout = setTimeout(abort, 20_000);
  try {
    const response = await fetch(
      `https://routing.openstreetmap.de/routed-foot/route/v1/driving/${coordinateList}?overview=full&geometries=geojson&steps=false&continue_straight=false`,
      { signal: controller.signal },
    );
    if (response.status === 429) {
      throw new Error(
        "Walking route provider is rate-limiting requests. Please try again later.",
      );
    }
    const data = (await response.json()) as {
      code?: string;
      routes?: WalkingRoute[];
    };
    if (data.code === "NoRoute" || data.code === "NoSegment") return null;
    if (!response.ok)
      throw new Error(
        `Walking route request failed (HTTP ${response.status}).`,
      );
    return data.code === "Ok" ? (data.routes?.[0] ?? null) : null;
  } catch (error) {
    if (signal?.aborted)
      throw new DOMException("Route search cancelled", "AbortError");
    if (controller.signal.aborted)
      throw new Error("Walking route search timed out. Please try again.");
    if (error instanceof TypeError)
      throw new Error(
        "Could not reach the walking route provider. Please check your connection and try again.",
      );
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}

function wait(milliseconds: number) {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

export async function getMapFeatures(bounds: MapBounds): Promise<MapFeatures> {
  const cached = readCache(bounds);
  if (cached) {
    console.groupCollapsed("[LightPath] Park polygon data");
    console.log("Source", "session cache");
    console.log("Bounds", bounds);
    console.log("Park count", cached.parks.length);
    console.log("Park polygons", cached.parks);
    console.groupEnd();
    return cached;
  }

  const { south, west, north, east } = bounds;
  const overpassQuery = `[out:json];(way["leisure"~"park|garden|playground|common|nature_reserve|dog_park|gardens|green"](${south},${west},${north},${east});relation["leisure"~"park|garden|gardens|green|common|nature_reserve"](${south},${west},${north},${east});way["landuse"~"recreation_ground|grass|village_green|forest|meadow"](${south},${west},${north},${east});relation["landuse"~"recreation_ground|grass|village_green|forest|meadow"](${south},${west},${north},${east});way["natural"~"wood|heath|scrub|grassland"](${south},${west},${north},${east});relation["natural"~"wood|heath|scrub|grassland"](${south},${west},${north},${east});way["boundary"~"protected_area|national_park"](${south},${west},${north},${east});relation["boundary"~"protected_area|national_park"](${south},${west},${north},${east});way["amenity"="grave_yard"](${south},${west},${north},${east});relation["amenity"="grave_yard"](${south},${west},${north},${east});way["name"~"park|garden|square|green|common|meadow|playing field|rec|recreation ground",i](${south},${west},${north},${east});relation["name"~"park|garden|square|green|common|meadow|playing field|rec|recreation ground",i](${south},${west},${north},${east});way["old_name"~"park|garden|square|green|common",i](${south},${west},${north},${east});relation["old_name"~"park|garden|square|green|common",i](${south},${west},${north},${east});way["alt_name"~"park|garden|square|green|common",i](${south},${west},${north},${east});relation["alt_name"~"park|garden|square|green|common",i](${south},${west},${north},${east});node["highway"="street_lamp"](${south},${west},${north},${east}););out tags geom;`;

  let overpassData: OverpassData | null = null;

  for (const endpoint of [
    "https://overpass.osm.ch/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass-api.de/api/interpreter",
  ]) {
    for (let attempt = 0; attempt < 2 && !overpassData; attempt++) {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 12_000);

      const candidate = await fetch(
        `${endpoint}?data=${encodeURIComponent(overpassQuery)}`,
        { signal: controller.signal },
      ).catch(() => null);

      window.clearTimeout(timeout);

      if (!candidate?.ok) {
        if (candidate?.status === 429 || candidate?.status === 503) {
          if (candidate.status === 429) throttle();
          await wait(750 * 2 ** attempt);
          continue;
        }
        break;
      }

      const responseText = await candidate.text();
      if (!responseText.trim().startsWith("{")) continue;

      try {
        const parsed = JSON.parse(responseText) as OverpassData;
        if (Array.isArray(parsed?.elements)) overpassData = parsed;
      } catch {
        // XML runtime errors and malformed responses are ignored in favor of another endpoint.
      }

      if (!overpassData) await wait(750);
    }
  }

  const elements = overpassData?.elements ?? [];
  let parks = Array.from(
    new Map(
      elements
        .flatMap((element): Coordinate[][] => {
          if (element.type === "way" && element.geometry) {
            return [element.geometry.map((point) => [point.lat, point.lon])];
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
                member.geometry!.map((point) => [point.lat, point.lon]),
              );
          }
          return [];
        })
        .filter(isClosedArea)
        .map((polygon) => {
          const key = polygon
            .filter((_, index) => index % 4 === 0)
            .map(([lat, lon]) => `${lat.toFixed(5)},${lon.toFixed(5)}`)
            .join("|");
          return [key, polygon] as const;
        }),
    ).values(),
  ).slice(0, 250);

  let parkSource = overpassData ? "Overpass" : "none";

  if (parks.length === 0) {
    parks = await getNominatimParkPolygons(bounds);
    if (parks.length > 0) parkSource = "Nominatim lookup";
  }

  console.groupCollapsed("[LightPath] Park polygon data");
  console.log("Source", parkSource);
  console.log("Bounds", bounds);
  console.log("Park count", parks.length);
  console.log("Park polygons", parks);
  console.table(
    parks.map((polygon, index) => ({
      park: index + 1,
      points: polygon.length,
      firstPoint: polygon[0] ?? null,
      lastPoint: polygon[polygon.length - 1] ?? null,
    })),
  );
  console.groupEnd();

  const lamps = elements
    .filter(
      (element) =>
        element.type === "node" &&
        element.lat !== undefined &&
        element.lon !== undefined,
    )
    .slice(0, 250)
    .map((element) => [element.lat!, element.lon!] as Coordinate);

  const features = { parks, lamps };
  writeCache(bounds, features);
  return features;
}

function geoJsonToPolygons(geojson: unknown): Coordinate[][] {
  if (!geojson || typeof geojson !== "object") return [];

  const geometry = geojson as {
    type?: string;
    coordinates?: unknown;
  };

  const ringToPolygon = (ring: unknown): Coordinate[] | null => {
    if (!Array.isArray(ring)) return null;
    const polygon = ring
      .filter(Array.isArray)
      .map((point) => [Number(point[1]), Number(point[0])] as Coordinate)
      .filter(([lat, lon]) => Number.isFinite(lat) && Number.isFinite(lon));
    return isClosedArea(polygon) ? polygon : null;
  };

  if (geometry.type === "Polygon" && Array.isArray(geometry.coordinates)) {
    const outer = ringToPolygon(geometry.coordinates[0]);
    return outer ? [outer] : [];
  }

  if (geometry.type === "MultiPolygon" && Array.isArray(geometry.coordinates)) {
    return geometry.coordinates
      .map((polygon) =>
        ringToPolygon(Array.isArray(polygon) ? polygon[0] : null),
      )
      .filter((polygon): polygon is Coordinate[] => polygon !== null);
  }

  return [];
}

async function getNominatimParkPolygons(
  bounds: MapBounds,
): Promise<Coordinate[][]> {
  const searchUrl = new URL("https://nominatim.openstreetmap.org/search");
  searchUrl.searchParams.set("format", "jsonv2");
  searchUrl.searchParams.set("limit", "50");
  searchUrl.searchParams.set("countrycodes", "gb");
  searchUrl.searchParams.set("bounded", "1");
  searchUrl.searchParams.set(
    "viewbox",
    `${bounds.west},${bounds.north},${bounds.east},${bounds.south}`,
  );
  searchUrl.searchParams.set("q", "park");

  const searchResponse = await fetch(searchUrl.toString()).catch(() => null);
  if (!searchResponse?.ok) return [];

  const searchResults = (await searchResponse.json()) as Array<{
    osm_type?: string;
    osm_id?: number;
  }>;

  const osmIds = Array.from(
    new Set(
      searchResults
        .filter(
          (result) =>
            result.osm_type === "way" || result.osm_type === "relation",
        )
        .map(
          (result) =>
            `${result.osm_type === "relation" ? "R" : "W"}${result.osm_id}`,
        )
        .filter((id) => !id.endsWith("undefined")),
    ),
  ).slice(0, 50);

  if (osmIds.length === 0) return [];

  const lookupUrl = new URL("https://nominatim.openstreetmap.org/lookup");
  lookupUrl.searchParams.set("format", "jsonv2");
  lookupUrl.searchParams.set("osm_ids", osmIds.join(","));
  lookupUrl.searchParams.set("polygon_geojson", "1");

  const lookupResponse = await fetch(lookupUrl.toString()).catch(() => null);
  if (!lookupResponse?.ok) return [];

  const lookupResults = (await lookupResponse.json()) as Array<{
    geojson?: unknown;
  }>;
  return lookupResults.flatMap((result) => geoJsonToPolygons(result.geojson));
}

type OverpassData = {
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
