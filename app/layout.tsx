import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Quản lý Hợp đồng & Biểu mẫu',
  description: 'Hợp đồng, phụ lục, dữ liệu Sale → Mẫu 08A & Biên bản nghiệm thu',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  )
}
