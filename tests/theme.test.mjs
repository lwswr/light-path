import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(
  new URL("../src/utils/theme.ts", import.meta.url),
  "utf8",
);
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2020,
  },
});
const theme = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`
);

function browserMock({ stored = null, prefersDark = false } = {}) {
  const attrs = {};
  const meta = {
    content: "",
    setAttribute(name, value) {
      if (name === "content") this.content = value;
    },
  };
  globalThis.window = {
    localStorage: {
      getItem: () => stored,
    },
    matchMedia: (query) => ({
      matches: query === theme.DARK_THEME_MEDIA_QUERY && prefersDark,
    }),
  };
  globalThis.document = {
    documentElement: {
      dataset: attrs,
      style: {},
    },
    querySelector: (query) =>
      query === 'meta[name="theme-color"]' ? meta : null,
  };
  return { attrs, meta, root: document.documentElement };
}

test("first visit follows system dark preference", () => {
  browserMock({ prefersDark: true });
  assert.equal(theme.getPreferredTheme(), "dark");
});

test("first visit follows system light preference", () => {
  browserMock({ prefersDark: false });
  assert.equal(theme.getPreferredTheme(), "light");
});

test("stored manual preference overrides system preference", () => {
  browserMock({ stored: "light", prefersDark: true });
  assert.equal(theme.getPreferredTheme(), "light");
  browserMock({ stored: "dark", prefersDark: false });
  assert.equal(theme.getPreferredTheme(), "dark");
});

test("invalid and inaccessible stored preferences use system fallback", () => {
  browserMock({ stored: "sepia", prefersDark: true });
  assert.equal(theme.getPreferredTheme(), "dark");
  globalThis.window.localStorage.getItem = () => {
    throw new Error("blocked");
  };
  assert.equal(theme.getStoredTheme(), null);
  assert.equal(theme.getPreferredTheme(), "dark");
});

test("theme application updates document attribute, native color scheme and browser chrome", () => {
  const { attrs, meta, root } = browserMock();
  theme.applyTheme("dark");
  assert.equal(attrs.theme, "dark");
  assert.equal(root.style.colorScheme, "dark");
  assert.equal(meta.content, "#0c1513");
  theme.applyTheme("light");
  assert.equal(attrs.theme, "light");
  assert.equal(root.style.colorScheme, "light");
  assert.equal(meta.content, "#f7f8f5");
});
