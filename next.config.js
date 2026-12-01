/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: { serverActions: { allowedOrigins: ['localhost:3000'] } },
  // Allow large file processing in API routes
  api: { bodyParser: { sizeLimit: '20mb' } },
}
module.exports = nextConfig
