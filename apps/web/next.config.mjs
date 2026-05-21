/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@repo/shared', '@repo/trpc', '@repo/db'],
  serverExternalPackages: ['@prisma/client', 'bcryptjs'],
  async rewrites() {
    // 开发模式下，把 /api/trpc 与 /api/upload 代理到 Fastify
    // 生产环境由 nginx 做同样的分流（见 infra/nginx/nginx.conf）
    const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3001'
    return [
      { source: '/api/trpc/:path*', destination: `${apiUrl}/trpc/:path*` },
      { source: '/api/upload', destination: `${apiUrl}/upload` },
      { source: '/api/upload/guest', destination: `${apiUrl}/upload/guest` },
      {
        source: '/api/guest/task-audio/:taskId',
        destination: `${apiUrl}/guest/task-audio/:taskId`,
      },
      {
        source: '/api/speech/task-audio/:taskId',
        destination: `${apiUrl}/speech/task-audio/:taskId`,
      },
      { source: '/api/guest/mark-media', destination: `${apiUrl}/guest/mark-media` },
      { source: '/api/speech/mark-media', destination: `${apiUrl}/speech/mark-media` },
      { source: '/api/healthz', destination: `${apiUrl}/healthz` },
    ]
  },
}

export default nextConfig
