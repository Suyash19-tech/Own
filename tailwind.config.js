/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['"Host Grotesk Variable"', 'system-ui', 'sans-serif'] },
    },
  },
  plugins: [],
}
