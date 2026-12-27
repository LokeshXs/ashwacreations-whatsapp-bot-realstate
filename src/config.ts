export type ChannelConfig =
  | { name: 'telegram'; botToken: string }
  | { name: 'whatsapp'; accessToken: string; appSecret: string; verifyToken: string; port: number }

export type Config = { databaseUrl: string; channel: ChannelConfig }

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

  return { databaseUrl: required('DATABASE_URL'), channel: channel() }
}
