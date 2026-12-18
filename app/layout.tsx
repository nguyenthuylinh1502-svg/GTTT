import type { Metadata } from 'next'
import './globals.css'
import { DEFAULT_THEME, THEME_BOOT } from '@/components/theme'

export const metadata: Metadata = {
  title: 'Văn phòng số · Hợp đồng – Hồ sơ – Chấm công',
  description: 'Hợp đồng, phụ lục, dữ liệu Sale → Mẫu 08A & Biên bản nghiệm thu',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" data-theme={DEFAULT_THEME} suppressHydrationWarning>
      <head>
        {/* Giao diện đã chọn (lưu trong trình duyệt) */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
        {/* Font Be Vietnam Pro (trình duyệt tự tải từ Google Fonts; không có mạng thì dùng font hệ thống) */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
      </head>
      <body>{children}</body>
    </html>
  )
}
