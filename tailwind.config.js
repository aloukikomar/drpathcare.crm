import defaultTheme from "tailwindcss/defaultTheme";

// UI font: Geist (bundled via @fontsource-variable/geist), with system fallbacks.
const uiFont = ['"Geist Variable"', "Geist", ...defaultTheme.fontFamily.sans];

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
    "./App.tsx",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: uiFont,
        // legacy class name used in App.tsx (`font-inter`); now Geist too
        inter: uiFont,
      },
      colors: {
        primary: '#635bff',
        secondary: '#0ea5e9',
      },
    },
  },
  plugins: [],
}