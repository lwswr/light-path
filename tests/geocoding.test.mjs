import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(
  new URL("../src/api/osmApi.ts", import.meta.url),
  "utf8",
);
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2020,
  },
});
const moduleUrl = `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`;
let version = 0;
const freshApi = () => import(`${moduleUrl}#${++version}`);
const result = () =>
  new Response(
    JSON.stringify([
      {
        lat: "51.516",
        lon: "-0.07",
        display_name: "Example, London",
        importance: 0.5,
      },
    ]),
    { status: 200 },
  );

for (const [input, expectedQuery] of [
  ["  Piccadilly  Gardens, Manchester  ", "Piccadilly Gardens, Manchester"],
  ["Belfast City Hall", "Belfast City Hall"],
  ["CF10 3NP", "CF10 3NP"],
  ["King's Cross, London", "King's Cross, London"],
]) {
  test(`UK-only geocoding preserves the query “${expectedQuery}” without adding a city`, async (t) => {
    const { geocodeLocation } = await freshApi();
    const fetch = t.mock.method(globalThis, "fetch", async () => result());

    await geocodeLocation(input);

    assert.equal(fetch.mock.callCount(), 1);
    const url = new URL(fetch.mock.calls[0].arguments[0]);
    assert.equal(url.searchParams.get("q"), expectedQuery);
    assert.equal(url.searchParams.get("countrycodes"), "gb");
  });
}

test("duplicate searches share the request and later mode changes use cached results", async (t) => {
  const { geocodeLocation } = await freshApi();
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    return result();
  });
  const points = await Promise.all([
    geocodeLocation("  Example  "),
    geocodeLocation("example"),
  ]);
  assert.deepEqual(points, [
    { lat: 51.516, lon: -0.07 },
    { lat: 51.516, lon: -0.07 },
  ]);
  assert.deepEqual(await geocodeLocation("EXAMPLE"), points[0]);
  assert.equal(calls, 1);
});

test("different lookups are serialized rather than fetched in parallel", async (t) => {
  const { geocodeLocation } = await freshApi();
  let releaseFirst;
  let calls = 0;
  const starts = [];
  t.mock.method(globalThis, "fetch", () => {
    starts.push(Date.now());
    calls++;
    if (calls === 1)
      return new Promise((resolve) => {
        releaseFirst = () => resolve(result());
      });
    return Promise.resolve(result());
  });
  const first = geocodeLocation("From");
  const second = geocodeLocation("To");
  await Promise.resolve();
  assert.equal(calls, 1);
  releaseFirst();
  await Promise.all([first, second]);
  assert.equal(calls, 2);
  assert.ok(starts[1] - starts[0] >= 1000);
});

test("network errors become actionable search messages and do not poison the cache", async (t) => {
  const { geocodeLocation } = await freshApi();
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    if (++calls === 1) throw new TypeError("Failed to fetch");
    return result();
  });
  await assert.rejects(
    geocodeLocation("Example"),
    /Could not reach the location search provider/,
  );
  assert.deepEqual(await geocodeLocation("Example"), {
    lat: 51.516,
    lon: -0.07,
  });
  assert.equal(calls, 2);
});

test("HTTP 429 prevents subsequent queued requests from hammering the provider", async (t) => {
  const { geocodeLocation } = await freshApi();
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    return new Response(null, { status: 429 });
  });
  const outcomes = await Promise.allSettled([
    geocodeLocation("From"),
    geocodeLocation("To"),
  ]);
  for (const outcome of outcomes) {
    assert.equal(outcome.status, "rejected");
    assert.match(outcome.reason.message, /rate-limited/);
  }
  assert.equal(calls, 1);
});

test("a stalled fetch times out with an explanation instead of loading indefinitely", async (t) => {
  const { geocodeLocation } = await freshApi();
  const realSetTimeout = globalThis.setTimeout;
  t.mock.method(globalThis, "setTimeout", (callback, milliseconds, ...args) =>
    realSetTimeout(
      callback,
      milliseconds === 12_000 ? 0 : milliseconds,
      ...args,
    ),
  );
  t.mock.method(
    globalThis,
    "fetch",
    async (_url, { signal }) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener(
          "abort",
          () => reject(new DOMException("Aborted", "AbortError")),
          { once: true },
        );
      }),
  );
  await assert.rejects(geocodeLocation("Example"), /Location search timed out/);
});

test("empty queries never reach the provider", async (t) => {
  const { geocodeLocation } = await freshApi();
  const fetch = t.mock.method(globalThis, "fetch", async () => result());
  await assert.rejects(geocodeLocation("   "), /Enter a location/);
  assert.equal(fetch.mock.callCount(), 0);
});

test("provider denial gives an HTTP-specific error rather than a generic failure", async (t) => {
  const { geocodeLocation } = await freshApi();
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 403 }),
  );
  await assert.rejects(
    geocodeLocation("Example"),
    /denied access \(HTTP 403\)/,
  );
});
