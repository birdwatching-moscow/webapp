import { createLogger, composeSinks, defaultSink, type Logger } from '@/lib/logger'
import { alertSink } from '@/lib/alertSink'
import { createLogtailSink } from '@/lib/logtailSink'

let _sink: ReturnType<typeof composeSinks> | null = null

function getSink() {
  if (!_sink) {
    const logtail = createLogtailSink()
    _sink = logtail
      ? composeSinks(defaultSink, alertSink, logtail)
      : composeSinks(defaultSink, alertSink)
  }
  return _sink
}

export const createAppLogger = (scope: string): Logger =>
  createLogger(scope, { sink: getSink() })
