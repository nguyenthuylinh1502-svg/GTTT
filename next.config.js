/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverActions: { allowedOrigins: ['localhost:3000'] },
    instrumentationHook: true, // lịch sao lưu tự động (instrumentation.ts)
    // Thư viện đọc file chạy thẳng bằng Node (không đóng gói) để tránh lỗi khi đọc PDF / .doc
    serverComponentsExternalPackages: ['pdf-parse', 'word-extractor', 'mammoth', 'xlsx'],
  },
}
module.exports = nextConfig
