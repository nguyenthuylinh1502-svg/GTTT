import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Quản lý Hợp đồng & Biểu mẫu',
  description: 'Hợp đồng, phụ lục, dữ liệu Sale → Mẫu 08A & Biên bản nghiệm thu',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <head>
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
