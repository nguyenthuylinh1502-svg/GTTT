import type { Config } from 'tailwindcss'
// Màu theo giao diện đang chọn (khai báo trong app/globals.css, đổi bằng data-theme trên <html>)
const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`
const config: Config = {
  content: ['./pages/**/*.{ts,tsx}','./components/**/*.{ts,tsx}','./app/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['"Be Vietnam Pro"', '"Segoe UI"', 'Roboto', 'Arial', 'sans-serif'] },
      colors: {
        brand: { DEFAULT: v('brand'), hover: v('brand-hover'), dark: v('brand-dark'), accent: v('accent'), link: v('link'), soft: v('soft'), ink: v('ink') },
        th: { sun: v('th-sun'), sat: v('th-sat'), sum: v('th-sum') },
      },
    },
  },
  plugins: [],
}
export default config
