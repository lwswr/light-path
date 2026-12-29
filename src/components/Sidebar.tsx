import type { ParkDataStatus, RouteCollection } from "../types/routes";

type SidebarProps = {
  darkMode: boolean;
  onThemeToggle: () => void;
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

  return (
    <aside className="relative z-10 flex h-full flex-col overflow-y-auto border-r border-line bg-panel px-[22px] py-6 shadow-[8px_0_28px_rgba(31,54,47,0.07)]">
      <header className="mb-[22px] flex min-h-10 items-center justify-between gap-3 font-serif text-[22px] font-bold tracking-[-0.4px]">
        <div className="flex items-center gap-2.5">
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
        <button
          type="button"
          onClick={onThemeToggle}
          aria-label={
            darkMode ? "Switch to light theme" : "Switch to dark theme"
          }
          aria-pressed={darkMode}
          title={darkMode ? "Switch to light mode" : "Switch to dark mode"}
          className="flex h-9 shrink-0 items-center gap-2 rounded-full border border-line bg-surface px-3 font-sans text-[12px] font-semibold tracking-normal text-ink-soft transition-colors hover:border-accent-line hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-panel"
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
          {darkMode ? "Dark" : "Light"}
        </button>
      </header>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!loading && from.trim() && to.trim()) onSearch();
        }}
      >
        <section className="border-b border-line pb-5">
          <div className="relative grid gap-2">
            <label className="grid h-[52px] grid-cols-[52px_1fr] items-center rounded-xl border border-line bg-surface px-3 focus-within:border-accent-line focus-within:shadow-[0_0_0_3px_rgba(45,157,120,0.08)]">
              <span className="text-[12px] font-bold uppercase tracking-[0.06em] text-subtle">
                From
              </span>
              <input
                className="w-full border-0 bg-transparent text-[14px] font-semibold text-ink outline-none"
                required
                autoComplete="off"
                aria-label="Starting location"
                value={from}
                onChange={(event) => onFromChange(event.target.value)}
              />
            </label>

            <button
              type="button"
              className="absolute right-2.5 top-[31px] z-[2] grid h-[34px] w-[34px] place-items-center rounded-full border border-line bg-panel text-muted shadow-[0_3px_10px_rgba(31,54,47,0.08)]"
              onClick={onSwap}
              aria-label="Swap start and destination"
            >
              <svg
                className="h-[17px] w-[17px] fill-none stroke-current stroke-[1.7]"
                viewBox="0 0 24 24"
              >
                <path
                  d="M8 7h9l-3-3m3 3-3 3M16 17H7l3 3m-3-3 3-3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>

            <label className="grid h-[52px] grid-cols-[52px_1fr] items-center rounded-xl border border-line bg-surface px-3 focus-within:border-accent-line focus-within:shadow-[0_0_0_3px_rgba(45,157,120,0.08)]">
              <span className="text-[12px] font-bold uppercase tracking-[0.06em] text-subtle">
                To
              </span>
              <input
                className="w-full border-0 bg-transparent text-[14px] font-semibold text-ink outline-none"
                required
                autoComplete="off"
                aria-label="Destination"
                value={to}
                onChange={(event) => onToChange(event.target.value)}
              />
            </label>
          </div>

          <fieldset className="mt-3 rounded-xl border border-line bg-panel p-2">
            <legend className="px-1 text-[12px] font-bold uppercase tracking-[0.06em] text-subtle">
              Route mode
            </legend>

            <div className="grid gap-2">
              <label
                className={`grid h-[62px] cursor-pointer grid-cols-[38px_1fr_42px] items-center gap-2.5 rounded-xl border px-3 text-left transition focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 focus-within:ring-offset-panel ${roadFirstMode ? "border-line-strong bg-selected" : "border-line bg-panel"}`}
              >
                <input
                  className="peer sr-only"
                  type="radio"
                  name="route-mode"
                  value="roadFirst"
                  checked={roadFirstMode}
                  onChange={() => onRouteModeChange("roadFirst")}
                />
                <span className="grid h-9 w-9 place-items-center rounded-[9px] bg-accent-soft">
                  <svg
                    className="h-[18px] w-[18px] fill-none stroke-ink-soft stroke-[1.6]"
                    viewBox="0 0 24 24"
                  >
                    <path d="M4 19h16M7 19V8l5-4 5 4v11" />
                  </svg>
                </span>
                <span>
                  <strong className="mb-0.5 block text-[13px]">
                    Main roads & paths
                  </strong>
                  <small className="block text-[12px] text-muted">
                    Simple first-draft route
                  </small>
                </span>
                <span
                  className={`grid h-[22px] w-[22px] place-items-center rounded-full border transition ${roadFirstMode ? "border-accent bg-accent" : "border-line-strong bg-panel"}`}
                >
                  {roadFirstMode && (
                    <span className="h-2.5 w-2.5 rounded-full bg-panel" />
                  )}
                </span>
              </label>

              <label
                className={`grid h-[62px] cursor-pointer grid-cols-[38px_1fr_42px] items-center gap-2.5 rounded-xl border px-3 text-left transition focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 focus-within:ring-offset-panel ${nightMode ? "border-line-strong bg-selected" : "border-line bg-panel"}`}
              >
                <input
                  className="peer sr-only"
                  type="radio"
                  name="route-mode"
                  value="evening"
                  checked={nightMode}
                  onChange={() => onRouteModeChange("evening")}
                />
                <span className="grid h-9 w-9 place-items-center rounded-[9px] bg-accent-soft">
                  <svg
                    className="h-[18px] w-[18px] fill-none stroke-ink-soft stroke-[1.6]"
                    viewBox="0 0 24 24"
                  >
                    <path d="M20 15.1A8.5 8.5 0 0 1 8.9 4a8.5 8.5 0 1 0 11.1 11.1Z" />
                  </svg>
                </span>
                <span>
                  <strong className="mb-0.5 block text-[13px]">
                    Evening route
                  </strong>
                  <small className="block text-[12px] text-muted">
                    Prefer lit paths and avoid parks
                  </small>
                </span>
                <span
                  className={`grid h-[22px] w-[22px] place-items-center rounded-full border transition ${nightMode ? "border-accent bg-accent" : "border-line-strong bg-panel"}`}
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
            className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-[13px] font-bold text-[#0c2118] shadow-[0_5px_14px_rgba(45,157,120,0.2)] transition-colors hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-panel disabled:cursor-wait disabled:opacity-65"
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

      <section className="flex-1 pt-5">
        <div className="mb-2.5 flex items-baseline justify-between">
          <h2 className="m-0 font-serif text-[17px]">Choose a route</h2>
          <span className="text-[12px] text-subtle">
            {loading
              ? "Finding routes…"
              : hasUnsubmittedChanges
                ? "Changes not searched"
                : routeError
                  ? routeError
                  : hasSearch && routeAvailable
                    ? "1 route"
                    : "Search to plan"}
          </span>
        </div>

        {hasSearch && !hasUnsubmittedChanges && routeAvailable && (
          <div className="mb-2 grid min-h-[118px] w-full grid-cols-[26px_1fr] rounded-[13px] border-2 border-accent-line bg-selected px-[11px] py-[13px] text-left shadow-[0_6px_18px_rgba(45,157,120,0.08)]">
            <span className="mt-0.5 grid h-[18px] w-[18px] place-items-center rounded-full border-[1.5px] border-accent">
              <span className="h-2.5 w-2.5 rounded-full bg-accent" />
            </span>
            <span className="flex flex-col">
              <span className="flex items-center justify-between">
                <strong className="text-[14px]">{route.name}</strong>
                {route.extra && (
                  <em className="text-[12px] not-italic text-muted">
                    {route.extra}
                  </em>
                )}
              </span>
              <span className="mt-[5px] flex items-center gap-[7px] text-[13px] text-muted">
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
        <div className="mt-auto grid grid-cols-[24px_1fr] gap-2 rounded-[10px] bg-surface p-3 text-muted">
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
    </aside>
  );
}
