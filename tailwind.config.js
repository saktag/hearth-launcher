/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{html,js}"],
  theme: {
    extend: {
      colors: {
        ink: "#110d0b",
        // Hearth's own accent: firelight, from glowing coal to bright flame.
        ember: {
          50: "#fff8ed", 100: "#ffeed4", 200: "#ffd9a8", 300: "#ffbd70", 400: "#ff9a3d",
          500: "#f97a1a", 600: "#e05d0e", 700: "#b9440f", 800: "#933614", 900: "#772f14", 950: "#401507"
        },
        stone: { 700: "#3a332e", 800: "#2a2420", 900: "#1d1916" }
      },
    }
  },
  plugins: []
};
