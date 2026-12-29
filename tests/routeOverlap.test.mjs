import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

// Run the real TypeScript helper without introducing a test-runner dependency.
const source = await readFile(
  new URL("../src/utils/routeOverlap.ts", import.meta.url),
  "utf8",
);
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2020,
  },
});
const { routeSelfOverlapScore } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`
);
const metresPerDegree = (Math.PI * 6_371_000) / 180;
const lonScale = metresPerDegree * Math.cos((51.5 * Math.PI) / 180);
const route = (points) =>
  points.map(([x, y]) => [-0.07 + x / lonScale, 51.5 + y / metresPerDegree]);
const score = (points) => routeSelfOverlapScore(route(points));
const approximately = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 0.001, `${actual} != ${expected}`);

test("empty, single point and straight walks have no repeated ground", () => {
  for (const points of [
    [],
    [[0, 0]],
    [
      [0, 0],
      [100, 0],
    ],
    [
      [0, 0],
      [50, 0],
      [100, 0],
    ],
  ]) {
    assert.equal(score(points), 0);
  }
});

test("immediate U-turn is detected, even with only three vertices", () => {
  approximately(
    score([
      [0, 0],
      [100, 0],
      [0, 0],
    ]),
    0.5,
  );
});

test("partial U-turn measures repeated metres rather than vertex count", () => {
  approximately(
    score([
      [0, 0],
      [100, 0],
      [60, 0],
    ]),
    40 / 140,
  );
});

test("different subdivision of the return walk gives the same result", () => {
  approximately(
    score([
      [0, 0],
      [100, 0],
      [80, 0],
      [30, 0],
      [0, 0],
    ]),
    0.5,
  );
});

test("a crossing is not repeated ground", () => {
  assert.equal(
    score([
      [0, 0],
      [100, 100],
      [0, 100],
      [100, 0],
    ]),
    0,
  );
});

test("returning to a junction by a different road is not overlap", () => {
  assert.equal(
    score([
      [0, 0],
      [100, 0],
      [100, 100],
      [0, 100],
      [0, 0],
    ]),
    0,
  );
});

test("nearby parallel paths several metres apart are distinct", () => {
  assert.equal(
    score([
      [0, 0],
      [100, 0],
      [100, 4],
      [0, 4],
    ]),
    0,
  );
});

test("sub-metre coordinate rounding on the return path is tolerated", () => {
  assert.ok(
    score([
      [0, 0],
      [100, 0],
      [100, 0.3],
      [0, 0.3],
    ]) > 0.49,
  );
});

test("same-direction repeated walking is detected", () => {
  assert.ok(
    score([
      [0, 0],
      [100, 0],
      [100, 100],
      [0, 100],
      [0, 0],
      [100, 0],
    ]) > 0.19,
  );
});

test("third traversal counts each repeated metre once per traversal", () => {
  approximately(
    score([
      [0, 0],
      [100, 0],
      [0, 0],
      [100, 0],
    ]),
    2 / 3,
  );
});

test("duplicate vertices do not hide a U-turn", () => {
  approximately(
    score([
      [0, 0],
      [100, 0],
      [100, 0],
      [0, 0],
    ]),
    0.5,
  );
});

test("snapping artefacts under five repeated metres are ignored", () => {
  assert.equal(
    score([
      [0, 0],
      [100, 0],
      [98, 0],
      [98, 100],
    ]),
    0,
  );
});

test("curved out-and-back routes are detected", () => {
  assert.ok(
    score([
      [0, 0],
      [30, 20],
      [60, 25],
      [100, 0],
      [60, 25],
      [30, 20],
      [0, 0],
    ]) > 0.49,
  );
});
