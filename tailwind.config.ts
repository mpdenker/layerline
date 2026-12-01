import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-inter)", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "var(--font-inter)", "sans-serif"],
      },
      colors: {
        ink: "#e8eef6",
        muted: "#93a0b4",
        line: "rgba(255,255,255,0.09)",
        cyan: "#5eead4",
        violet: "#a5b4fc",
        amber: "#f5c16c",
      },
      boxShadow: {
        glow: "0 0 40px rgba(94, 234, 212, 0.15)",
      },
    },
  },
  plugins: [],
};

export default config;
