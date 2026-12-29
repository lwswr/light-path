import { useRef } from "react";
import type { ParkDataStatus, RouteCollection } from "../types/routes";

type SidebarProps = {
  darkMode: boolean;
  onThemeToggle: () => void;
  mobileExpanded: boolean;
  onMobileToggle: () => void;
  from: string;
  to: string;
  hasSearch: boolean;
  hasUnsubmittedChanges: boolean;
  routeMode: "roadFirst" | "evening";
  routes: RouteCollection;
  loading: boolean;
  routeAvailable: boolean;
  routeError: string;
  parkDataStatus: ParkDataStatus;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  onSwap: () => void;
  onRouteModeChange: (value: "roadFirst" | "evening") => void;
  onSearch: () => void;
};

export function Sidebar(props: SidebarProps) {
  const {
    darkMode,
    onThemeToggle,
    mobileExpanded,
    onMobileToggle,
    from,
    to,
    hasSearch,
    hasUnsubmittedChanges,
    routeMode,
    routes,
    loading,
    routeAvailable,
    routeError,
    onFromChange,
    onToChange,
    onSwap,
    onRouteModeChange,
    onSearch,
  } = props;

  const roadFirstMode = routeMode === "roadFirst";
  const nightMode = routeMode === "evening";
  const route = routes.fastest;
  const destinationInput = useRef<HTMLInputElement>(null);

  return (
    <aside
      className="planner-panel"
      data-expanded={mobileExpanded}
      aria-label="Walking route planner"
    >
      <header className="planner-header flex items-center justify-between gap-3 font-serif text-[22px] font-bold tracking-[-0.4px]">
        <div className="planner-brand flex min-w-0 items-center gap-2.5">
          <div
            className="grid h-9 w-9 place-items-center rounded-full bg-accent-soft"
            aria-hidden="true"
          >
            <svg
              className="h-[21px] w-[21px] fill-none stroke-accent-ink stroke-[1.8] [&_circle]:fill-accent-ink [&_circle]:stroke-none"
              viewBox="0 0 24 24"
            >
              <path d="M12 21s7-6.1 7-12A7 7 0 0 0 5 9c0 5.9 7 12 7 12Z" />
              <circle cx="12" cy="9" r="2.3" />
            </svg>
          </div>
          <span>LightPath</span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onThemeToggle}
            aria-label={
              darkMode ? "Switch to light theme" : "Switch to dark theme"
            }
            aria-pressed={darkMode}
            title={darkMode ? "Switch to light mode" : "Switch to dark mode"}
            className="theme-toggle flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full border border-line bg-surface px-3 font-sans text-[12px] font-semibold tracking-normal text-ink-soft transition-colors hover:border-accent-line hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-panel"
          >
            <svg
              className="h-4 w-4 fill-none stroke-current stroke-[1.7]"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              {darkMode ? (
                <>
                  <circle cx="12" cy="12" r="4" />
                  <path
                    d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
                    strokeLinecap="round"
                  />
                </>
              ) : (
                <path d="M20 15.1A8.5 8.5 0 0 1 8.9 4a8.5 8.5 0 1 0 11.1 11.1Z" />
              )}
            </svg>
            <span className="theme-toggle-label">
              {darkMode ? "Dark" : "Light"}
            </span>
          </button>
          <button
            type="button"
            className="mobile-panel-toggle h-11 items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-3 font-sans text-[12px] font-semibold tracking-normal text-ink-soft hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-panel"
            onClick={onMobileToggle}
            aria-expanded={mobileExpanded}
            aria-controls="route-planner-content"
            aria-label={mobileExpanded ? "Show more map" : "Open route planner"}
          >
            <span>{mobileExpanded ? "Map" : "Plan"}</span>
            <svg
              className={`h-4 w-4 fill-none stroke-current stroke-[1.8] ${mobileExpanded ? "" : "rotate-180"}`}
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                d="m6 9 6 6 6-6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      </header>

      <div id="route-planner-content" className="planner-content">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!loading && from.trim() && to.trim()) {
              event.currentTarget
                .querySelector<HTMLInputElement>("input:focus")
                ?.blur();
              onSearch();
            }
          }}
        >
          <section className="planner-form-section border-b border-line pb-5">
            <div className="location-fields">
              <label className="location-field grid min-h-[52px] grid-cols-[46px_minmax(0,1fr)] items-center rounded-xl border border-line bg-surface px-3 focus-within:border-accent-line focus-within:shadow-[0_0_0_3px_rgba(45,157,120,0.08)]">
                <span className="text-[12px] font-bold uppercase tracking-[0.06em] text-subtle">
                  From
                </span>
                <input
                  className="min-w-0 w-full border-0 bg-transparent text-[16px] font-semibold text-ink outline-none min-[761px]:text-[14px]"
                  required
                  name="from"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="next"
                  placeholder="Start address or place"
                  aria-label="Starting location"
                  value={from}
                  onChange={(event) => onFromChange(event.target.value)}
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter" &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault();
                      destinationInput.current?.focus();
                    }
                  }}
                />
              </label>

              <button
                type="button"
                className="swap-locations grid h-11 w-11 place-items-center rounded-full border border-line bg-panel text-muted shadow-[0_3px_10px_rgba(31,54,47,0.08)] hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-panel"
                onClick={onSwap}
                aria-label="Swap start and destination"
              >
                <svg
                  className="h-[17px] w-[17px] fill-none stroke-current stroke-[1.7]"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    d="M8 7h9l-3-3m3 3-3 3M16 17H7l3 3m-3-3 3-3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>

              <label className="location-field grid min-h-[52px] grid-cols-[46px_minmax(0,1fr)] items-center rounded-xl border border-line bg-surface px-3 focus-within:border-accent-line focus-within:shadow-[0_0_0_3px_rgba(45,157,120,0.08)]">
                <span className="text-[12px] font-bold uppercase tracking-[0.06em] text-subtle">
                  To
                </span>
                <input
                  ref={destinationInput}
                  className="min-w-0 w-full border-0 bg-transparent text-[16px] font-semibold text-ink outline-none min-[761px]:text-[14px]"
                  required
                  name="to"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="search"
                  placeholder="Destination address or place"
                  aria-label="Destination"
                  value={to}
                  onChange={(event) => onToChange(event.target.value)}
                />
              </label>
            </div>

            <fieldset className="route-modes mt-3 min-w-0 rounded-xl border border-line bg-panel p-2">
              <legend className="px-1 text-[12px] font-bold uppercase tracking-[0.06em] text-subtle">
                Route mode
              </legend>

              <div className="route-mode-options grid gap-2">
                <label
                  className={`route-mode-card grid min-h-[68px] min-w-0 cursor-pointer grid-cols-[36px_minmax(0,1fr)_22px] items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 focus-within:ring-offset-panel ${roadFirstMode ? "border-line-strong bg-selected" : "border-line bg-panel"}`}
                >
                  <input
                    className="peer sr-only"
                    type="radio"
                    name="route-mode"
                    value="roadFirst"
                    checked={roadFirstMode}
                    onChange={() => onRouteModeChange("roadFirst")}
                  />
                  <span
                    className="route-mode-icon grid h-9 w-9 place-items-center rounded-[9px] bg-accent-soft"
                    aria-hidden="true"
                  >
                    <svg
                      className="h-[18px] w-[18px] fill-none stroke-ink-soft stroke-[1.6]"
                      viewBox="0 0 24 24"
                    >
                      <path d="M4 19h16M7 19V8l5-4 5 4v11" />
                    </svg>
                  </span>
                  <span className="min-w-0">
                    <strong className="block text-[13px] leading-snug">
                      Main roads & paths
                    </strong>
                    <small className="route-mode-description mt-0.5 block text-[12px] text-muted">
                      Simple first-draft route
                    </small>
                  </span>
                  <span
                    className={`route-mode-indicator grid h-[22px] w-[22px] place-items-center rounded-full border transition ${roadFirstMode ? "border-accent bg-accent" : "border-line-strong bg-panel"}`}
                    aria-hidden="true"
                  >
                    {roadFirstMode && (
                      <span className="h-2.5 w-2.5 rounded-full bg-panel" />
                    )}
                  </span>
                </label>

                <label
                  className={`route-mode-card grid min-h-[68px] min-w-0 cursor-pointer grid-cols-[36px_minmax(0,1fr)_22px] items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 focus-within:ring-offset-panel ${nightMode ? "border-line-strong bg-selected" : "border-line bg-panel"}`}
                >
                  <input
                    className="peer sr-only"
                    type="radio"
                    name="route-mode"
                    value="evening"
                    checked={nightMode}
                    onChange={() => onRouteModeChange("evening")}
                  />
                  <span
                    className="route-mode-icon grid h-9 w-9 place-items-center rounded-[9px] bg-accent-soft"
                    aria-hidden="true"
                  >
                    <svg
                      className="h-[18px] w-[18px] fill-none stroke-ink-soft stroke-[1.6]"
                      viewBox="0 0 24 24"
                    >
                      <path d="M20 15.1A8.5 8.5 0 0 1 8.9 4a8.5 8.5 0 1 0 11.1 11.1Z" />
                    </svg>
                  </span>
                  <span className="min-w-0">
                    <strong className="block text-[13px] leading-snug">
                      Evening route
                    </strong>
                    <small className="route-mode-description mt-0.5 block text-[12px] text-muted">
                      Prefer lit paths and avoid parks
                    </small>
                  </span>
                  <span
                    className={`route-mode-indicator grid h-[22px] w-[22px] place-items-center rounded-full border transition ${nightMode ? "border-accent bg-accent" : "border-line-strong bg-panel"}`}
                    aria-hidden="true"
                  >
                    {nightMode && (
                      <span className="h-2.5 w-2.5 rounded-full bg-panel" />
                    )}
                  </span>
                </label>
              </div>
            </fieldset>

            <button
              type="submit"
              disabled={loading || !from.trim() || !to.trim()}
              className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-3 text-[14px] font-bold text-[#0c2118] shadow-[0_5px_14px_rgba(45,157,120,0.2)] transition-colors hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-panel disabled:cursor-not-allowed disabled:opacity-65"
              aria-busy={loading}
            >
              <svg
                className={`h-4 w-4 fill-none stroke-current stroke-[2] ${loading ? "animate-spin" : ""}`}
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                {loading ? (
                  <path d="M12 3a9 9 0 1 0 9 9" strokeLinecap="round" />
                ) : (
                  <>
                    <circle cx="10.8" cy="10.8" r="6.3" />
                    <path d="m16 16 4.5 4.5" strokeLinecap="round" />
                  </>
                )}
              </svg>
              {loading ? "Searching…" : "Search route"}
            </button>
          </section>
        </form>

        <section
          className="route-results min-w-0 flex-1 pt-5"
          aria-label="Route results"
        >
          <div className="mb-3">
            <h2 className="m-0 font-serif text-[17px]">Your route</h2>
            <p
              className={`mt-1 break-words text-[12px] leading-relaxed ${routeError && !loading && !hasUnsubmittedChanges ? "rounded-lg border border-danger-line bg-danger-bg p-3 text-danger-ink" : "text-subtle"}`}
              role={
                routeError && !loading && !hasUnsubmittedChanges
                  ? "alert"
                  : "status"
              }
              aria-atomic="true"
            >
              {loading
                ? "Finding routes…"
                : hasUnsubmittedChanges
                  ? "Changes not searched"
                  : routeError
                    ? routeError
                    : hasSearch && routeAvailable
                      ? "1 route"
                      : "Search to plan"}
            </p>
          </div>

          {hasSearch && !hasUnsubmittedChanges && routeAvailable && (
            <div className="mb-2 grid min-h-[108px] w-full grid-cols-[26px_minmax(0,1fr)] rounded-[13px] border-2 border-accent-line bg-selected px-[11px] py-[13px] text-left shadow-[0_6px_18px_rgba(45,157,120,0.08)]">
              <span className="mt-0.5 grid h-[18px] w-[18px] place-items-center rounded-full border-[1.5px] border-accent">
                <span className="h-2.5 w-2.5 rounded-full bg-accent" />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <strong className="break-words text-[14px]">
                    {route.name}
                  </strong>
                  {route.extra && (
                    <em className="text-[12px] not-italic text-muted">
                      {route.extra}
                    </em>
                  )}
                </span>
                <span className="mt-[5px] flex flex-wrap items-center gap-[7px] text-[13px] text-muted">
                  <b className="text-[16px] text-ink">{route.time}</b>
                  <span>·</span>
                  <span>{route.distance}</span>
                </span>
                <span className="mt-[9px] flex w-fit items-center gap-1 text-[11px] font-bold text-accent-ink">
                  <svg
                    className="h-[13px] w-[13px] fill-none stroke-current stroke-[2.5]"
                    viewBox="0 0 24 24"
                  >
                    <path
                      d="m5 12 4 4L19 6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  {route.level}
                </span>
              </span>
            </div>
          )}
        </section>

        {nightMode && (
          <div className="mt-4 grid shrink-0 grid-cols-[24px_minmax(0,1fr)] gap-2 rounded-[10px] bg-surface p-3 text-muted">
            <svg
              className="mt-0.5 h-[17px] w-[17px] fill-none stroke-subtle stroke-[1.7]"
              viewBox="0 0 24 24"
            >
              <path
                d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0-14v5m0 3v.01"
                strokeLinecap="round"
              />
            </svg>
            <p className="m-0 text-[11px] leading-[1.45]">
              <strong className="text-ink-soft">Live OSM data</strong>
              <br />
              Alternatives are not yet safety-ranked. Always stay alert.
              <br />
              Evening routes are heavily penalized for mapped park crossings.
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}
