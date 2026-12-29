import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

async function moduleUrl(path, dependencies = {}) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  let { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2020,
    },
  });
  for (const [specifier, url] of Object.entries(dependencies)) {
    outputText = outputText.replaceAll(
      JSON.stringify(specifier),
      JSON.stringify(url),
    );
  }
  return `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`;
}
const parkUrl = await moduleUrl("../src/utils/parkGeometry.ts");
const overlapUrl = await moduleUrl("../src/utils/routeOverlap.ts");
const utilsUrl = await moduleUrl("../src/utils/routeUtils.ts", {
  "./parkGeometry": parkUrl,
  "./routeOverlap": overlapUrl,
});
const searchUrl = await moduleUrl("../src/utils/routeSearch.ts", {
  "./routeUtils": utilsUrl,
});
const { createDetourWaypointSets, findFirstValidDetour } = await import(
  searchUrl
);
const { routeSelfOverlapScore, routeParkCrossings, pointInPolygon } =
  await import(utilsUrl);
const scale = (Math.PI * 6_371_000) / 180;
const lonScale = scale * Math.cos((51.5 * Math.PI) / 180);
const geo = ([x, y]) => [-0.07 + x / lonScale, 51.5 + y / scale];
const coordinate = (point) => geo(point).toReversed();
const makeRoute = (points, duration = 100) => ({
  distance: 200,
  duration,
  geometry: { coordinates: points.map(geo) },
});
const repeating = makeRoute([
  [0, 0],
  [100, 0],
  [0, 0],
  [100, 100],
]);
const clean = makeRoute([
  [0, 0],
  [100, 0],
  [100, 100],
]);
const park = [
  [40, -10],
  [60, -10],
  [60, 10],
  [40, 10],
].map(coordinate);
const noRetracing = (route) =>
  routeSelfOverlapScore(route.geometry.coordinates) === 0;
const waypointSets = [[[51.5, -0.071]], [[51.501, -0.071]], [[51.502, -0.071]]];
const defaults = () => ({
  waypointSets,
  signal: new AbortController().signal,
  isAcceptable: noRetracing,
  onRoute: () => {},
  betweenRequests: async () => {},
});

test("continues after retracing and stops immediately at the first valid route", async () => {
  let calls = 0;
  const saved = [];
  const result = await findFirstValidDetour({
    ...defaults(),
    requestRoute: async () => [repeating, clean][calls++],
    onRoute: (route) => saved.push(route),
  });
  assert.equal(result, clean);
  assert.equal(calls, 2);
  assert.deepEqual(saved, [repeating, clean]);
});

test("a very long non-retracing route is accepted without a duration cap", async () => {
  const long = { ...clean, duration: 100_000 };
  const result = await findFirstValidDetour({
    ...defaults(),
    requestRoute: async () => long,
  });
  assert.equal(result, long);
});

test("impossible waypoint routes are skipped and the next candidate is tried", async () => {
  let calls = 0;
  const saved = [];
  const result = await findFirstValidDetour({
    ...defaults(),
    requestRoute: async () => (calls++ === 0 ? null : clean),
    onRoute: (route) => saved.push(route),
  });
  assert.equal(result, clean);
  assert.equal(calls, 2);
  assert.deepEqual(saved, [clean]);
});

test("evening search still rejects park interiors before accepting a bypass", async () => {
  const crossing = makeRoute([
    [0, 0],
    [100, 0],
  ]);
  const bypass = makeRoute(
    [
      [0, 0],
      [0, 30],
      [100, 30],
      [100, 0],
    ],
    50_000,
  );
  let calls = 0;
  const result = await findFirstValidDetour({
    ...defaults(),
    requestRoute: async () => [crossing, repeating, bypass][calls++],
    isAcceptable: (route) =>
      noRetracing(route) &&
      routeParkCrossings(route.geometry.coordinates, [park]) === 0,
  });
  assert.equal(result, bypass);
  assert.equal(calls, 3);
});

test("identical waypoint sets are never fetched twice", async () => {
  let calls = 0;
  await findFirstValidDetour({
    ...defaults(),
    waypointSets: [waypointSets[0], waypointSets[0], waypointSets[1]],
    requestRoute: async () => (++calls === 1 ? repeating : clean),
  });
  assert.equal(calls, 2);
});

test("exhausted candidates return no route rather than an infinite retry loop", async () => {
  let calls = 0;
  const result = await findFirstValidDetour({
    ...defaults(),
    requestRoute: async () => {
      calls++;
      return repeating;
    },
  });
  assert.equal(result, null);
  assert.equal(calls, waypointSets.length);
});

test("already cancelled searches perform no requests", async () => {
  const controller = new AbortController();
  controller.abort();
  let calls = 0;
  await assert.rejects(
    findFirstValidDetour({
      ...defaults(),
      signal: controller.signal,
      requestRoute: async () => {
        calls++;
        return clean;
      },
    }),
    { name: "AbortError" },
  );
  assert.equal(calls, 0);
});

test("cancellation during a request prevents stale route publication", async () => {
  const controller = new AbortController();
  let published = false;
  await assert.rejects(
    findFirstValidDetour({
      ...defaults(),
      signal: controller.signal,
      requestRoute: async () => {
        controller.abort();
        return clean;
      },
      onRoute: () => {
        published = true;
      },
    }),
    { name: "AbortError" },
  );
  assert.equal(published, false);
});

test("network/provider failure stops the search instead of multiplying failing requests", async () => {
  let calls = 0;
  await assert.rejects(
    findFirstValidDetour({
      ...defaults(),
      requestRoute: async () => {
        calls++;
        throw new Error("Provider unavailable");
      },
    }),
    /Provider unavailable/,
  );
  assert.equal(calls, 1);
});

test("requests are paced only between attempts, not after success", async () => {
  let calls = 0;
  let pauses = 0;
  await findFirstValidDetour({
    ...defaults(),
    requestRoute: async () => (++calls === 1 ? repeating : clean),
    betweenRequests: async () => {
      pauses++;
    },
  });
  assert.equal(pauses, 1);
});

test("normal mode gets detour candidates even without parks", () => {
  const sets = createDetourWaypointSets(
    repeating.geometry.coordinates,
    [],
    coordinate([0, 0]),
    coordinate([100, 100]),
  );
  assert.ok(sets.length > 0);
  assert.equal(
    new Set(sets.map((set) => JSON.stringify(set))).size,
    sets.length,
  );
  for (const set of sets)
    for (const [lat, lon] of set) {
      assert.ok(lat > 51 && lat < 52);
      assert.ok(lon > -1 && lon < 1);
    }
});

test("generated waypoint sets never force a stop inside a known park", () => {
  const sets = createDetourWaypointSets(
    clean.geometry.coordinates,
    [park],
    coordinate([0, 0]),
    coordinate([100, 100]),
  );
  assert.ok(sets.length > 0);
  assert.equal(
    sets.flat().some(([lat, lon]) => pointInPolygon(lat, lon, park)),
    false,
  );
});
