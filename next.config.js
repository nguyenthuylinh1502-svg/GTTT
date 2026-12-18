/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverActions: { allowedOrigins: ['localhost:3000'] },
    instrumentationHook: true, // lịch sao lưu tự động (instrumentation.ts)
    // Thư viện đọc file chạy thẳng bằng Node (không đóng gói) để tránh lỗi khi đọc PDF / .doc
    serverComponentsExternalPackages: ['pdf-parse', 'word-extractor', 'mammoth', 'xlsx'],
  },
  poweredByHeader: false,
  // Header bảo mật cho mọi trang: chống nhúng trang vào web lạ (clickjacking), chống đoán kiểu file, không lộ đường dẫn khi bấm link ra ngoài, bắt buộc HTTPS
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'same-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        // Luôn dùng HTTPS (web chỉ mở qua link https) · không cho trang lạ nhúng / gửi form · không cho máy tìm kiếm đưa web lên kết quả
        { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
        { key: 'Content-Security-Policy', value: "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'" },
        { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
      ],
    }, {
      // Dữ liệu (bảng công, hợp đồng, file tải về…) không được lưu đệm ở trình duyệt / máy chủ trung gian
      source: '/api/:path*',
      headers: [{ key: 'Cache-Control', value: 'no-store, max-age=0' }],
    }]
  },
}
module.exports = nextConfig
