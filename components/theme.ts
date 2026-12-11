// Các bộ giao diện — màu cụ thể khai báo trong app/globals.css ([data-theme=...])
export const THEMES = [
  { key: 'navy', label: 'Xanh navy', swatch: ['#0d2340', '#17507a'] },
  { key: 'ngoc', label: 'Xanh ngọc y tế', swatch: ['#083d3b', '#0f766e'] },
  { key: 'sang', label: 'Sáng tối giản', swatch: ['#ffffff', '#2563eb'] },
  { key: 'tim', label: 'Tím hiện đại', swatch: ['#1e1b4b', '#6d28d9'] },
  { key: 'than', label: 'Than & cam', swatch: ['#111827', '#ea580c'] },
] as const
export type ThemeKey = (typeof THEMES)[number]['key']
export const THEME_STORAGE = 'ui-theme'
/** Kiểu mặc định cho máy chưa chọn gì */
export const DEFAULT_THEME: ThemeKey = 'sang'

/** Chạy trong <head> trước khi vẽ trang để không bị nháy màu cũ */
export const THEME_BOOT = `try{var t=localStorage.getItem('${THEME_STORAGE}');if(t&&/^[a-z]+$/.test(t))document.documentElement.setAttribute('data-theme',t)}catch(e){}`

export function applyTheme(k: string) {
  document.documentElement.setAttribute('data-theme', k)
  try { localStorage.setItem(THEME_STORAGE, k) } catch {}
}
