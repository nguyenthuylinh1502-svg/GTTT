import type { Config } from 'tailwindcss'
const config: Config = {
  content: ['./pages/**/*.{ts,tsx}','./components/**/*.{ts,tsx}','./app/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['"Be Vietnam Pro"', '"Segoe UI"', 'Roboto', 'Arial', 'sans-serif'] },
      colors: { navy: { 50: '#eef3fa', 100: '#d9e4f3', 600: '#1d4f86', 700: '#17406d', 800: '#12345a', 900: '#0d2340' } },
    },
  },
  plugins: [],
}
export default config
