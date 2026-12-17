/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverActions: { allowedOrigins: ['localhost:3000'] },
    instrumentationHook: true, // lịch sao lưu tự động (instrumentation.ts)
    // Thư viện đọc file chạy thẳng bằng Node (không đóng gói) để tránh lỗi khi đọc PDF / .doc
    serverComponentsExternalPackages: ['pdf-parse', 'word-extractor', 'mammoth', 'xlsx'],
  },
  poweredByHeader: false,
  // Header bảo mật cho mọi trang: chống nhúng trang vào web lạ (clickjacking), chống đoán kiểu file, không lộ đường dẫn khi bấm link ra ngoài
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'same-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      ],
    }]
  },
}
module.exports = nextConfig
