import axios from 'axios'
import { createAppLogger } from '@/lib/appLogger'
import { ROBOKASSA_OPSTATE_TIMEOUT_MS, ROBOKASSA_OPSTATE_URL } from '@/lib/constants'
import { getRobokassaCredentials } from './credentials'
import { signOpState } from './signature'

const log = createAppLogger('robokassa:opstate')

const HTTP_OK_MIN = 200
const HTTP_OK_MAX = 299

// Result.Code values (docs.robokassa.ru/ru/xml-interfaces) [verify on real data]
const RESULT_OK = 0
const RESULT_INVOICE_NOT_FOUND = 3

// State.Code values [assumed, see the spec's "Manual verification"]
const STATE_SUCCEEDED = 100
const STATE_CANCELED = 10
const PENDING_STATES: ReadonlySet<number> = new Set([5, 50, 80]) // initiated, money received, suspended

const opStateHttp = axios.create({
  timeout: ROBOKASSA_OPSTATE_TIMEOUT_MS,
  validateStatus: () => true,
})

export interface OpStateXml {
  resultCode: number
  stateCode?: number
  outSum?: string
  opKey?: string
}

export type OpStateStatus = 'succeeded' | 'canceled' | 'pending'

export type OpStateResult =
  | { status: 'not-found' }
  | { status: OpStateStatus; stateCode: number; outSum?: string; opKey?: string }

/** Inner text of the first `<tag>…</tag>` in `xml` (tags without attributes, as OpStateExt sends them). */
const element = (xml: string | undefined, tag: string): string | undefined => {
  if (xml === undefined) return undefined
  const open = `<${tag}>`
  const start = xml.indexOf(open)
  if (start === -1) return undefined
  const end = xml.indexOf(`</${tag}>`, start + open.length)
  return end === -1 ? undefined : xml.slice(start + open.length, end)
}

/** Inner text of a leaf `<tag>` (no child elements), trimmed. */
const leaf = (xml: string | undefined, tag: string): string | undefined => {
  const text = element(xml, tag)
  return text === undefined || text.includes('<') ? undefined : text.trim()
}

const toCode = (text: string | undefined): number | undefined =>
  text !== undefined && /^\d+$/.test(text) ? Number(text) : undefined

/**
 * Reads an OpStateExt response. `<Code>` occurs in Result, State and Info/PaymentMethod, so each value is
 * read inside its own section. Throws when the body is not an OpStateExt response.
 */
export function parseOpStateXml(xml: string): OpStateXml {
  const resultCode = toCode(leaf(element(xml, 'Result'), 'Code'))
  if (!xml.includes('<OperationStateResponse') || resultCode === undefined) {
    throw new Error('Robokassa OpStateExt returned an unexpected body')
  }
  const info = element(xml, 'Info')
  const stateCode = toCode(leaf(element(xml, 'State'), 'Code'))
  const outSum = leaf(info, 'OutSum')
  const opKey = leaf(info, 'OpKey')
  return {
    resultCode,
    ...(stateCode !== undefined && { stateCode }),
    ...(outSum && { outSum }),
    ...(opKey && { opKey }),
  }
}

function toStatus(invId: string, stateCode: number): OpStateStatus {
  if (stateCode === STATE_SUCCEEDED) return 'succeeded'
  if (stateCode === STATE_CANCELED) return 'canceled'
  if (!PENDING_STATES.has(stateCode)) log.warn('robokassa unknown operation state', { invId, stateCode })
  return 'pending'
}

/**
 * Asks Robokassa for the state of one invoice. Works only for live payments (not test ones).
 * HTTP errors throw with `status` (429 lets the reconciliation job stop its run).
 */
export async function getOpState(paymentInvId: bigint): Promise<OpStateResult> {
  const { login, password2 } = getRobokassaCredentials()
  const invId = paymentInvId.toString()
  const response = await opStateHttp.get<string>(ROBOKASSA_OPSTATE_URL, {
    params: { MerchantLogin: login, InvoiceID: invId, Signature: signOpState(login, invId, password2) },
    responseType: 'text',
  })
  if (response.status < HTTP_OK_MIN || response.status > HTTP_OK_MAX) {
    throw Object.assign(new Error(`Robokassa OpStateExt failed with status ${response.status}`), { status: response.status })
  }

  const parsed = parseOpStateXml(String(response.data))
  if (parsed.resultCode === RESULT_INVOICE_NOT_FOUND) return { status: 'not-found' }
  if (parsed.resultCode !== RESULT_OK) {
    throw new Error(`Robokassa OpStateExt result code ${parsed.resultCode}`)
  }
  if (parsed.stateCode === undefined) {
    throw new Error('Robokassa OpStateExt response has no state')
  }
  return {
    status: toStatus(invId, parsed.stateCode),
    stateCode: parsed.stateCode,
    ...(parsed.outSum !== undefined && { outSum: parsed.outSum }),
    ...(parsed.opKey !== undefined && { opKey: parsed.opKey }),
  }
}
