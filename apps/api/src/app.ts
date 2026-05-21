import cookie from '@fastify/cookie'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import multipart from '@fastify/multipart'
import { HEALTH_PATH, TRPC_PATH, UPLOAD_CONSTRAINTS } from '@repo/shared'
import { fastifyTRPCPlugin } from '@trpc/server/adapters/fastify'
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify'
import { env } from './config/env'
import authPlugin from './plugins/auth'
import { guestMarkMediaRoutes } from './routes/guest-mark-media'
import { guestTaskAudioRoutes } from './routes/guest-task-audio'
import { guestUploadRoutes } from './routes/guest-upload'
import { ownedMarkMediaRoutes } from './routes/owned-mark-media'
import { ownedTaskAudioRoutes } from './routes/owned-task-audio'
import { uploadRoutes } from './routes/upload'
import { createContext } from './trpc/context'
import { appRouter } from './trpc/root'

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      env.NODE_ENV === 'development'
        ? {
            level: 'info',
            transport: {
              target: 'pino-pretty',
              options: { translateTime: 'HH:MM:ss', colorize: true },
            },
          }
        : { level: 'info' },
    trustProxy: true,
    bodyLimit: UPLOAD_CONSTRAINTS.maxSizeBytes + 1024 * 1024,
  })

  await app.register(helmet, { contentSecurityPolicy: false })
  await app.register(cors, {
    origin: [env.AUTH_URL],
    credentials: true,
  })
  await app.register(cookie)
  await app.register(multipart, {
    limits: { fileSize: UPLOAD_CONSTRAINTS.maxSizeBytes },
  })
  await app.register(authPlugin)
  await app.register(uploadRoutes)
  await app.register(guestUploadRoutes)
  await app.register(guestTaskAudioRoutes)
  await app.register(ownedTaskAudioRoutes)
  await app.register(guestMarkMediaRoutes)
  await app.register(ownedMarkMediaRoutes)
  app.get(HEALTH_PATH, async () => ({ ok: true, service: 'api' as const }))
  await app.register(fastifyTRPCPlugin, {
    prefix: TRPC_PATH,
    trpcOptions: {
      router: appRouter,
      createContext,
      onError(opts: { error: unknown; path?: string }) {
        const { error, path } = opts
        app.log.error({ err: error, path }, 'trpc error')
      },
    },
  })

  app.setErrorHandler((err: FastifyError | Error, _request, reply) => {
    app.log.error({ err }, 'unhandled fastify error')
    const statusCode =
      'statusCode' in err && typeof err.statusCode === 'number' ? err.statusCode : 500
    const code = 'code' in err && typeof err.code === 'string' ? err.code : 'INTERNAL_SERVER_ERROR'
    reply.status(statusCode).send({
      code,
      message: err.message ?? 'Internal Server Error',
    })
  })

  return app
}
