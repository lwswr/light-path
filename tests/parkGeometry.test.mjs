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

const geometryUrl = await moduleUrl("../src/utils/parkGeometry.ts");
const overlapUrl = await moduleUrl("../src/utils/routeOverlap.ts");
const utilsUrl = await moduleUrl("../src/utils/routeUtils.ts", {
  "./parkGeometry": geometryUrl,
  "./routeOverlap": overlapUrl,
});
const { pointInPolygon, routeEntersPolygonInterior } = await import(
  geometryUrl
);
const {
  routeParkCrossings,
  findParkSidePairs,
  findParkDetourCandidates,
  scoreRouteCandidate,
} = await import(utilsUrl);

// Asymmetric London coordinates catch accidental latitude/longitude swaps.
const latitude = 51.5;
const longitude = -0.07;
const scale = (Math.PI * 6_371_000) / 180;
const lonScale = scale * Math.cos((latitude * Math.PI) / 180);
const geo = ([x, y]) => [longitude + x / lonScale, latitude + y / scale];
const route = (points) => points.map(geo); // OSRM [longitude, latitude]
const polygon = (points) => points.map((point) => geo(point).toReversed()); // Leaflet [latitude, longitude]
const squarePoints = [
  [0, 0],
  [100, 0],
  [100, 100],
  [0, 100],
  [0, 0],
];
const square = polygon(squarePoints);
const enters = (points, park = square) =>
  routeEntersPolygonInterior(route(points), park);

test("routes along any park edge are allowed in either direction", () => {
  for (let index = 1; index < squarePoints.length; index++) {
    const edge = [squarePoints[index - 1], squarePoints[index]];
    assert.equal(enters(edge), false);
    assert.equal(enters(edge.toReversed()), false);
  }
});

test("following multiple perimeter edges is allowed", () => {
  assert.equal(
    enters([
      [20, 0],
      [100, 0],
      [100, 100],
      [40, 100],
    ]),
    false,
  );
});

test("following an edge including extensions outside the park is allowed", () => {
  assert.equal(
    enters([
      [-20, 0],
      [120, 0],
    ]),
    false,
  );
});

test("touching a corner without entering the park is allowed", () => {
  assert.equal(
    enters([
      [-20, 20],
      [20, -20],
    ]),
    false,
  );
  assert.equal(
    enters([
      [-20, 0],
      [0, 0],
      [0, -20],
    ]),
    false,
  );
});

test("ending or starting on a boundary from outside is allowed", () => {
  assert.equal(
    enters([
      [-20, 50],
      [0, 50],
    ]),
    false,
  );
  assert.equal(
    enters([
      [0, 50],
      [-20, 50],
    ]),
    false,
  );
});

test("outside parallel routes are allowed even very close to the boundary", () => {
  assert.equal(
    enters([
      [-20, -0.01],
      [120, -0.01],
    ]),
    false,
  );
});

test("a segment crossing the park with both vertices outside is rejected", () => {
  assert.equal(
    enters([
      [-20, 50],
      [120, 50],
    ]),
    true,
  );
});

test("diagonal crossing through two boundary corners is rejected", () => {
  assert.equal(
    enters([
      [-20, -20],
      [120, 120],
    ]),
    true,
  );
});

test("a walk between opposite boundary edges is rejected", () => {
  assert.equal(
    enters([
      [0, 50],
      [100, 50],
    ]),
    true,
  );
});

test("an interior endpoint or route wholly inside the park is rejected", () => {
  assert.equal(
    enters([
      [-20, 50],
      [50, 50],
    ]),
    true,
  );
  assert.equal(
    enters([
      [50, 50],
      [120, 50],
    ]),
    true,
  );
  assert.equal(
    enters([
      [20, 20],
      [80, 80],
    ]),
    true,
  );
});

test("following the perimeter and then cutting through is rejected", () => {
  assert.equal(
    enters([
      [-20, 0],
      [0, 0],
      [100, 0],
      [0, 100],
    ]),
    true,
  );
});

test("shallow interior passages are not excused as alongside the park", () => {
  assert.equal(
    enters([
      [-20, 0.01],
      [120, 0.01],
    ]),
    true,
  );
});

test("single route point uses strict interior semantics", () => {
  assert.equal(enters([[50, 50]]), true);
  assert.equal(enters([[0, 50]]), false);
  assert.equal(enters([[-20, 50]]), false);
});

test("point-in-polygon consistently excludes every edge and corner", () => {
  for (const point of [
    ...squarePoints,
    [50, 0],
    [0, 50],
    [100, 50],
    [50, 100],
  ]) {
    const [lon, lat] = geo(point);
    assert.equal(pointInPolygon(lat, lon, square), false);
  }
  const [lon, lat] = geo([50, 50]);
  assert.equal(pointInPolygon(lat, lon, square), true);
});

test("open/closed rings, reversed winding and duplicate vertices work", () => {
  const variants = [
    square,
    square.slice(0, -1),
    square.toReversed(),
    [square[0], ...square],
  ];
  for (const park of variants) {
    assert.equal(
      enters(
        [
          [-20, 50],
          [120, 50],
        ],
        park,
      ),
      true,
    );
    assert.equal(
      enters(
        [
          [-20, 0],
          [120, 0],
        ],
        park,
      ),
      false,
    );
  }
});

test("concave parks are checked between every boundary contact", () => {
  const park = polygon([
    [0, 0],
    [100, 0],
    [100, 100],
    [70, 100],
    [70, 30],
    [30, 30],
    [30, 100],
    [0, 100],
  ]);
  // Midpoint is outside, but both arms of the U are crossed.
  assert.equal(
    enters(
      [
        [-20, 50],
        [120, 50],
      ],
      park,
    ),
    true,
  );
  assert.equal(
    enters(
      [
        [40, 40],
        [60, 60],
      ],
      park,
    ),
    false,
  );
  assert.equal(
    enters(
      [
        [-20, 100],
        [120, 100],
      ],
      park,
    ),
    false,
  );
});

test("a sparse long segment cannot skip a narrow park", () => {
  const park = polygon([
    [50, 0],
    [50.01, 0],
    [50.01, 100],
    [50, 100],
  ]);
  assert.equal(
    enters(
      [
        [-1000, 50],
        [1000, 50],
      ],
      park,
    ),
    true,
  );
});

test("slanted perimeter edges are allowed, but interior diagonals are not", () => {
  const park = polygon([
    [50, 0],
    [100, 50],
    [50, 100],
    [0, 50],
    [50, 0],
  ]);
  assert.equal(
    enters(
      [
        [50, 0],
        [75, 25],
        [100, 50],
      ],
      park,
    ),
    false,
  );
  assert.equal(
    enters(
      [
        [50, -20],
        [50, 120],
      ],
      park,
    ),
    true,
  );
});

test("degenerate inputs and zero-length route segments do not break checks", () => {
  assert.equal(enters([]), false);
  assert.equal(
    enters([
      [-20, 50],
      [-20, 50],
      [120, 50],
    ]),
    true,
  );
  assert.equal(
    routeEntersPolygonInterior(
      route([
        [0, 0],
        [100, 0],
      ]),
      [],
    ),
    false,
  );
});

test("crossing count, score and detour generators use interior-only semantics", () => {
  const perimeter = route([
    [-20, 0],
    [120, 0],
  ]);
  const crossing = route([
    [-20, 50],
    [120, 50],
  ]);
  assert.equal(routeParkCrossings(perimeter, [square]), 0);
  assert.equal(routeParkCrossings(crossing, [square]), 1);
  assert.deepEqual(findParkDetourCandidates(perimeter, [square]), []);
  assert.deepEqual(
    findParkSidePairs(perimeter, [square], [51.5, -0.07], [51.5, -0.06]),
    [],
  );
  assert.ok(findParkDetourCandidates(crossing, [square]).length > 0);
  const makeRoute = (coordinates) => ({
    distance: 140,
    duration: 100,
    geometry: { coordinates },
  });
  const start = geo([-20, 0]).toReversed();
  const end = geo([120, 0]).toReversed();
  const options = { parkPenalty: 1000 };
  assert.equal(
    scoreRouteCandidate(makeRoute(perimeter), start, end, [square], options),
    scoreRouteCandidate(makeRoute(perimeter), start, end, [], options),
  );
  assert.equal(
    scoreRouteCandidate(makeRoute(crossing), start, end, [square], options) -
      scoreRouteCandidate(makeRoute(crossing), start, end, [], options),
    1000,
  );
});
