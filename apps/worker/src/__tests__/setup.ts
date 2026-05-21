process.env.NODE_ENV = 'test'
process.env.DATABASE_URL ??= 'postgresql://app:app@localhost:5432/speech_test?schema=public'
process.env.REDIS_URL ??= 'redis://localhost:6379/1'
process.env.ASR_PROVIDER ??= 'mock'
