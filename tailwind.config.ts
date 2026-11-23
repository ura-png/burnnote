import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        astryx: {
          body: "var(--color-background-body)",
          surface: "var(--color-background-surface)",
          subtle: "var(--color-background-subtle)",
          muted: "var(--color-background-muted)",
          popover: "var(--color-background-popover)",
          code: "var(--color-background-code)",
          ink: "var(--color-text-primary)",
          secondary: "var(--color-text-secondary)",
          tertiary: "var(--color-text-tertiary)",
          accent: "var(--color-accent)",
          "on-accent": "var(--color-on-accent)",
          brand: "var(--color-brand)",
          border: "var(--color-border)",
          "border-strong": "var(--color-border-emphasized)",
          success: "var(--color-success)",
          error: "var(--color-error)",
          warning: "var(--color-warning)",
        },
      },
      fontFamily: {
        sans: [
          "var(--font-figtree)",
          "var(--font-inter)",
          "'Figtree'",
          "-apple-system",
          "BlinkMacSystemFont",
          "'Segoe UI'",
          "Roboto",
          "Helvetica",
          "Arial",
          "sans-serif",
        ],
        mono: [
          "var(--font-jetbrains-mono)",
          "ui-monospace",
          "'SF Mono'",
          "Monaco",
          "Consolas",
          "'Liberation Mono'",
          "monospace",
        ],
      },
      borderRadius: {
        inner: "var(--radius-inner)",
        element: "var(--radius-element)",
        container: "var(--radius-container)",
        page: "var(--radius-page)",
      },
    },
  },
  plugins: [],
};

export default config;
