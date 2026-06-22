/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        tcs: {
          900: "#0F2440",   // deepest nav
          800: "#1B365D",   // primary TCS blue
          700: "#234876",
          600: "#004B87",   // secondary blue
          500: "#2E6BA8",
          300: "#7FA8D0",
        },
        ink: "#1A2330",
        grey: {
          50: "#F7F9FB",
          100: "#F4F6F8",
          200: "#E2E8F0",
          400: "#94A3B8",
          600: "#4A5568",
        },
        pos: "#0E8F6E",     // gains
        neg: "#C2453B",     // losses
        breach: "#D98A1F",  // limit breach amber
        seal: "#0E8F6E",
      },
      fontFamily: {
        display: ['"Space Grotesk"', "system-ui", "sans-serif"],
        sans: ['"Inter"', "system-ui", "sans-serif"],
        mono: ['"Roboto Mono"', "ui-monospace", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(15,36,64,0.06), 0 1px 3px rgba(15,36,64,0.04)",
        lift: "0 6px 24px rgba(15,36,64,0.10)",
      },
    },
  },
  plugins: [],
};
