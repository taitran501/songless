import { Redis } from "@upstash/redis"

export function getRedisClient() {
  const hasUpstashCredentials = Boolean(
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
  )
  const url = hasUpstashCredentials
    ? process.env.UPSTASH_REDIS_REST_URL
    : process.env.KV_REST_API_URL
  const token = hasUpstashCredentials
    ? process.env.UPSTASH_REDIS_REST_TOKEN
    : process.env.KV_REST_API_TOKEN
  if (!url || !token) return null
  return new Redis({ url, token })
}
