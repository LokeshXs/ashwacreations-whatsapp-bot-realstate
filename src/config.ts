export type ChannelConfig =
  | { name: 'telegram'; botToken: string }
  | { name: 'whatsapp'; accessToken: string; appSecret: string; verifyToken: string; port: number }

export type AiConfig = { provider: 'openai' | 'anthropic'; model: string; apiKey: string }

/** The Bot replies this long after the Client's last message, but at most this long after the first unanswered one. */
export type ReplyTimes = { afterSeconds: number; atMostAfterSeconds: number }

export type Config = { databaseUrl: string; channel: ChannelConfig; ai: AiConfig; replyTimes: ReplyTimes }

export function loadConfig(env: Record<string, string | undefined>): Config {
  const required = (name: string) => {
    const value = env[name]
    if (!value) throw new Error(`Missing setting ${name}, see .env.example`)
    return value
  }

  const channel = (): ChannelConfig => {
    const name = required('CHANNEL')
    if (name === 'telegram') return { name, botToken: required('TELEGRAM_BOT_TOKEN') }
    if (name === 'whatsapp') {
      return {
        name,
        accessToken: required('WHATSAPP_ACCESS_TOKEN'),
        appSecret: required('WHATSAPP_APP_SECRET'),
        verifyToken: required('WHATSAPP_VERIFY_TOKEN'),
        port: Number(env.PORT || 3000),
      }
    }
    throw new Error(`CHANNEL must be telegram or whatsapp, not "${name}"`)
  }

  const ai = (): AiConfig => {
    const provider = env.AI_PROVIDER || 'openai'
    if (provider !== 'openai' && provider !== 'anthropic') {
      throw new Error(`AI_PROVIDER must be openai or anthropic, not "${provider}"`)
    }
    const model = provider === 'openai' ? env.AI_MODEL || 'gpt-6-luna' : required('AI_MODEL')
    return { provider, model, apiKey: required('AI_API_KEY') }
  }

  const seconds = (name: string, fallback: number) => {
    const value = Number(env[name] || fallback)
    if (!Number.isFinite(value) || value < 0) throw new Error(`${name} must be a number of seconds, not "${env[name]}"`)
    return value
  }

  return {
    databaseUrl: required('DATABASE_URL'),
    channel: channel(),
    ai: ai(),
    replyTimes: {
      afterSeconds: seconds('REPLY_AFTER_SECONDS', 5),
      atMostAfterSeconds: seconds('REPLY_AT_MOST_AFTER_SECONDS', 15),
    },
  }
}
