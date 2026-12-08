import { type LogSink, type LogRecord } from '@/lib/logger'

export const createLogtailSink = (): LogSink | null => {
  const token = process.env.LOGTAIL_TOKEN
  if (!token) return null

  const environment = process.env.APP_ENV ?? process.env.NODE_ENV ?? 'development'

  return (record: LogRecord, _line: string) => {
    const { time, level, scope, msg, ...rest } = record
    const payload = { dt: time, level, message: msg, scope, environment, ...rest }

    fetch('https://in.logs.betterstack.com', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => {})
  }
}
