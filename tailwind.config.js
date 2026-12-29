/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        ...Object.fromEntries(
          [
            "canvas",
            "panel",
            "surface",
            "elevated",
            "selected",
            "line",
            "line-strong",
            "ink",
            "ink-soft",
            "muted",
            "subtle",
            "accent",
            "accent-ink",
            "accent-soft",
            "accent-line",
            "success-bg",
            "success-line",
            "success-ink",
            "warning-bg",
            "warning-line",
            "warning-ink",
            "warning-dot",
            "danger-bg",
            "danger-line",
            "danger-ink",
          ].map((name) => [name, `rgb(var(--theme-${name}) / <alpha-value>)`]),
        ),
        forest: "#2d9d78",
        mist: "#f7f8f5",
      },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
        serif: ["Georgia", "Times New Roman", "serif"],
      },
    },
  },
  plugins: [],
};
