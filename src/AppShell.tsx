import { useState } from "react";
import "leaflet/dist/leaflet.css";
import { Sidebar } from "./components/Sidebar";
import { RouteMap } from "./components/RouteMap";
import { useRoutePlanner } from "./hooks/useRoutePlanner";
import { useTheme } from "./hooks/useTheme";

type SubmittedSearch = {
  from: string;
  to: string;
  routeMode: "roadFirst" | "evening";
  revision: number;
};

export function AppShell() {
  const { theme, toggleTheme } = useTheme();
  const [mobilePlannerOpen, setMobilePlannerOpen] = useState(true);
  const [from, setFrom] = useState("The Garden Cinema");
  const [to, setTo] = useState("Lincoln Inn Chapel");
  const [routeMode, setRouteMode] = useState<"roadFirst" | "evening">(
    "roadFirst",
  );
  const [submittedSearch, setSubmittedSearch] =
    useState<SubmittedSearch | null>(null);
  const hasUnsubmittedChanges = Boolean(
    submittedSearch &&
    (from.trim() !== submittedSearch.from ||
      to.trim() !== submittedSearch.to ||
      routeMode !== submittedSearch.routeMode),
  );
  const nightMode = submittedSearch?.routeMode === "evening";
  const roadFirstMode = submittedSearch?.routeMode !== "evening";
  const planner = useRoutePlanner(
    submittedSearch?.from ?? "",
    submittedSearch?.to ?? "",
    nightMode,
    roadFirstMode,
    submittedSearch?.revision ?? 0,
  );

  const handleSwap = () => {
    setFrom(to);
    setTo(from);
  };

  return (
    <main className="app-shell text-ink" data-planner-open={mobilePlannerOpen}>
      <div className="planner-slot">
        <Sidebar
          darkMode={theme === "dark"}
          onThemeToggle={toggleTheme}
          mobileExpanded={mobilePlannerOpen}
          onMobileToggle={() => setMobilePlannerOpen((open) => !open)}
          from={from}
          to={to}
          hasSearch={submittedSearch !== null}
          hasUnsubmittedChanges={hasUnsubmittedChanges}
          routes={planner.routes}
          loading={planner.loading}
          routeAvailable={planner.routeAvailable}
          routeError={planner.routeError}
          parkDataStatus={planner.parkDataStatus}
          onFromChange={setFrom}
          onToChange={setTo}
          onSwap={handleSwap}
          routeMode={routeMode}
          onRouteModeChange={setRouteMode}
          onSearch={() => {
            setSubmittedSearch((current) => ({
              from: from.trim(),
              to: to.trim(),
              routeMode,
              revision: (current?.revision ?? 0) + 1,
            }));
          }}
        />
      </div>

      <div className="map-slot">
        <RouteMap
          darkMode={theme === "dark"}
          routes={planner.routes}
          parks={planner.parks}
          lamps={planner.lamps}
          startPoint={planner.startPoint}
          endPoint={planner.endPoint}
          nightMode={nightMode}
          loading={planner.loading}
          routeAvailable={planner.routeAvailable}
        />
      </div>
    </main>
  );
}
