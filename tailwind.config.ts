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
        background: "#090A0F",
        surface: "#0D0E15",
        "surface-card": "#0D0E15",
        "surface-border": "rgba(255, 255, 255, 0.1)",
        astrix: {
          bg: "#090A0F",
          surface: "#0D0E15",
          green: "#00FF87",
          cyan: "#00F0FF",
          burn: "#FF2E54",
        },
        linear: {
          brand: "#00F0FF",
          "brand-hover": "#00FF87",
          purple: "#8b5cf6",
          emerald: "#00FF87",
          amber: "#f59e0b",
          rose: "#FF2E54",
          zinc: "#71717a",
        },
        cyber: {
          neon: "#00FF87",
          amber: "#f59e0b",
          cyan: "#00F0FF",
          emerald: "#00FF87",
          rose: "#FF2E54",
          burn: "#FF2E54",
          purple: "#8b5cf6",
        },
      },
      fontFamily: {
        sans: [
          "'Inter'",
          "-apple-system",
          "BlinkMacSystemFont",
          "'Segoe UI'",
          "Roboto",
          "sans-serif",
        ],
        mono: [
          "'JetBrains Mono'",
          "'Fira Code'",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          "monospace",
        ],
      },
      animation: {
        "pulse-slow": "pulse 4s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        "radar-scan": "scan 3s linear infinite",
        "burn-glow": "burnGlow 2s ease-in-out infinite alternate",
        "glitch": "glitch 1s linear infinite",
      },
      keyframes: {
        scan: {
          "0%": { transform: "translateY(-100%)" },
          "100%": { transform: "translateY(100%)" },
        },
        burnGlow: {
          "0%": { boxShadow: "0 0 15px rgba(255, 85, 0, 0.3), inset 0 0 15px rgba(255, 85, 0, 0.1)" },
          "100%": { boxShadow: "0 0 35px rgba(255, 85, 0, 0.7), inset 0 0 25px rgba(255, 85, 0, 0.25)" },
        },
      },
      backgroundImage: {
        "cyber-grid": "linear-gradient(to right, rgba(255, 255, 255, 0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 255, 255, 0.03) 1px, transparent 1px)",
        "cyber-dots": "radial-gradient(rgba(255, 255, 255, 0.1) 1px, transparent 1px)",
      },
    },
  },
  plugins: [],
};
export default config;
