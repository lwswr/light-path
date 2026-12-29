import { useEffect } from "react";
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
import type { Coordinate, RouteCollection } from "../types/routes";

function FitRoute({
  points,
  start,
  end,
}: {
  points?: Coordinate[];
  start?: Coordinate | null;
  end?: Coordinate | null;
}) {
  const map = useMap();

  useEffect(() => {
    const fitRoute = () => {
      const bounds =
        points && points.length > 1
          ? latLngBounds(points)
          : start && end
            ? latLngBounds([start, end])
            : null;
      if (!bounds) return;

      const size = map.getSize();
      map.fitBounds(bounds, {
        padding: [Math.min(50, size.x / 8), Math.min(50, size.y / 4)],
        maxZoom: 16,
        animate: false,
      });
    };

    fitRoute();

    // Leaflet also needs a resize notification when only the planner changes size.
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        map.invalidateSize({ pan: false });
        fitRoute();
      });
    });
    observer.observe(map.getContainer());

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [map, points, start, end]);

  return null;
}

function RouteEndpointMarker({
  point,
  label,
  color,
}: {
  point: Coordinate;
  label: string;
  color: string;
}) {
  return (
    <CircleMarker
      center={point}
      radius={10}
      pathOptions={{
        color: "#fff",
        fillColor: color,
        fillOpacity: 1,
        weight: 4,
      }}
    >
      <Tooltip
        permanent
        direction="top"
        opacity={1}
        className="route-point-tooltip"
      >
        {label}
      </Tooltip>
    </CircleMarker>
  );
}

type RouteMapProps = {
  darkMode: boolean;
  routes: RouteCollection;
  parks: Coordinate[][];
  lamps: Coordinate[];
  nightMode: boolean;
  loading: boolean;
  routeAvailable: boolean;
  startPoint: Coordinate | null;
  endPoint: Coordinate | null;
};

export function RouteMap(props: RouteMapProps) {
  const {
    darkMode,
    routes,
    parks,
    lamps,
    nightMode,
    loading,
    routeAvailable,
    startPoint,
    endPoint,
  } = props;

  const visibleRoutePoints = routes.fastest.points;
  const visibleRouteColor = darkMode ? "#78e6b5" : routes.fastest.color;
  const canShowRoute = routeAvailable;

  return (
    <section
      className="relative h-full w-full min-w-0 overflow-hidden"
      aria-label="Route map"
      aria-busy={loading}
    >
      {loading && (
        <div className="pointer-events-none absolute inset-0 z-[800] flex items-center justify-center bg-canvas/30 backdrop-blur-[1px]">
          <div className="mx-3 flex max-w-sm items-center gap-3 rounded-2xl border border-line bg-panel/95 px-4 py-3 shadow-[0_10px_30px_rgba(31,54,47,0.14)]">
            <div
              aria-hidden="true"
              className="h-8 w-8 shrink-0 animate-spin rounded-full border-[3px] border-warning-dot border-t-transparent"
            />
            <div className="flex flex-col leading-tight">
              <span className="text-[13px] font-bold text-ink">
                Loading map route
              </span>
              <span className="text-[12px] text-muted">
                Please wait while we calculate the route
              </span>
            </div>
          </div>
        </div>
      )}

      <aside
        aria-label="Map key"
        className="map-key absolute bottom-8 right-4 z-[500] min-w-[180px] rounded-xl border border-line bg-panel/95 p-3 text-[11px] text-ink-soft shadow-[0_8px_24px_rgba(20,35,30,0.18)] backdrop-blur-sm"
      >
        <h2 className="mb-2 text-[10px] font-black uppercase tracking-[0.1em] text-ink">
          Map key
        </h2>
        <div className="grid gap-2">
          <div className="-mx-1 mb-1 flex items-center gap-2.5 rounded-lg border border-warning-line bg-warning-bg px-2 py-2.5 text-warning-ink">
            <span
              aria-hidden="true"
              className="park-area-swatch grid h-8 w-8 shrink-0 place-items-center rounded-lg"
            >
              <svg
                className="h-5 w-5 fill-none stroke-current stroke-[1.8]"
                viewBox="0 0 24 24"
              >
                <path
                  d="m12 3-5 7h3l-5 7h6v4m2 0v-4h6l-5-7h3l-5-7Z"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span>
              <strong className="block text-[12px]">
                Parks & green spaces
              </strong>
              <span className="mt-0.5 block text-[10px]">
                {nightMode
                  ? "Evening routes try to avoid these"
                  : "Highlighted in amber on the map"}
              </span>
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="h-0 w-5 border-t-[3px]"
              style={{ borderColor: visibleRouteColor }}
            />
            <span>Walking route</span>
          </div>
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="h-3 w-3 rounded-full border-2 border-white shadow-sm"
              style={{ backgroundColor: darkMode ? "#53c99c" : "#1d4d44" }}
            />
            <span>Start</span>
            <span
              aria-hidden="true"
              className="ml-2 h-3 w-3 rounded-full border-2 border-white shadow-sm"
              style={{ backgroundColor: darkMode ? "#f38f80" : "#d75a49" }}
            />
            <span>Finish</span>
          </div>
          {nightMode && (
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-full border border-amber-700 bg-amber-300"
              />
              <span>Mapped street lamp</span>
            </div>
          )}
        </div>
      </aside>

      <MapContainer
        className="h-full w-full"
        center={[51.5206, -0.1088]}
        zoom={15}
        scrollWheelZoom
      >
        <TileLayer
          key={darkMode ? "dark-tiles" : "light-tiles"}
          className={darkMode ? "dark-map-tiles" : undefined}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {parks.map((park, index) => (
          <Polygon
            key={index}
            positions={park}
            pathOptions={{
              className: "park-area",
              color: darkMode ? "#ffd166" : "#b45309",
              fillColor: darkMode ? "#f59e0b" : "#fbbf24",
              fillOpacity: darkMode ? 0.36 : 0.42,
              weight: 3.5,
              opacity: 1,
            }}
          >
            <Tooltip sticky opacity={1} className="park-area-tooltip">
              <strong className="block">Park / green space</strong>
              <span className="block text-[10px] font-normal">
                {nightMode
                  ? "Evening routes try to avoid crossing this area."
                  : "Mapped green space — check access and opening times."}
              </span>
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

        {canShowRoute && (
          <>
            <Polyline
              positions={visibleRoutePoints}
              interactive={false}
              pathOptions={{
                color: darkMode ? "#12251d" : "#ffffff",
                opacity: 0.95,
                weight: 11,
              }}
            />
            <Polyline
              positions={visibleRoutePoints}
              pathOptions={{
                color: visibleRouteColor,
                opacity: 1,
                weight: 7,
              }}
            />

            {startPoint && (
              <RouteEndpointMarker
                point={startPoint}
                label="Start"
                color={darkMode ? "#53c99c" : "#1d4d44"}
              />
            )}
            {endPoint && (
              <RouteEndpointMarker
                point={endPoint}
                label="Finish"
                color={darkMode ? "#f38f80" : "#d75a49"}
              />
            )}
          </>
        )}

        {!canShowRoute && (
          <>
            {startPoint && (
              <RouteEndpointMarker
                point={startPoint}
                label="Start"
                color={darkMode ? "#53c99c" : "#1d4d44"}
              />
            )}
            {endPoint && (
              <RouteEndpointMarker
                point={endPoint}
                label="Finish"
                color={darkMode ? "#f38f80" : "#d75a49"}
              />
            )}
          </>
        )}

        {canShowRoute && visibleRoutePoints?.length > 0 ? (
          <FitRoute
            points={visibleRoutePoints}
            start={startPoint}
            end={endPoint}
          />
        ) : (
          <FitRoute start={startPoint} end={endPoint} />
        )}
      </MapContainer>
    </section>
  );
}
