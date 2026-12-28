import { createHash, timingSafeEqual } from 'node:crypto'
import { env } from '@/lib/env'

/** Custom `Shp_*` parameters, keyed with their prefix (`{ Shp_orderId: '…' }`). */
export type ShpParams = Readonly<Record<string, string>>

const SHP_PREFIX = 'Shp_'

/** Hex digest with the algorithm set in the cabinet (`ROBOKASSA_HASH_ALGORITHM`). */
const hash = (value: string): string =>
  createHash(env.ROBOKASSA_HASH_ALGORITHM).update(value, 'utf8').digest('hex')

/** `Shp_key=value` segments of every `Shp_*` key in `params`, sorted by key as the docs require. */
const shpSegments = (params: Readonly<Record<string, string | undefined>>): string[] =>
  Object.keys(params)
    .filter((key) => key.startsWith(SHP_PREFIX))
    .sort()
    .map((key) => `${key}=${params[key] ?? ''}`)

/**
 * Start-payment signature: `MerchantLogin:OutSum:InvId[:Receipt]:Password1[:Shp_k=v…]`.
 * `receipt` is the URL-encoded value, exactly as it is sent in the `Receipt` parameter.
 */
export function signStartPayment(input: {
  login: string
  outSum: string
  invId: string
  receipt?: string
  password1: string
  shp?: ShpParams
}): string {
  const receipt = input.receipt === undefined ? [] : [input.receipt]
  return hash([input.login, input.outSum, input.invId, ...receipt, input.password1, ...shpSegments(input.shp ?? {})].join(':'))
}

/** ResultURL signature: `OutSum:InvId:Password2[:Shp_k=v…]`. Used to verify callbacks and by the stub to build them. */
export function signResultParams(input: { outSum: string; invId: string; password2: string; shp?: ShpParams }): string {
  return hash([input.outSum, input.invId, input.password2, ...shpSegments(input.shp ?? {})].join(':'))
}

/**
 * True when a ResultURL callback is signed with `password2`. `OutSum` is hashed exactly as received
 * (6 decimals live, 2 in test), and every received `Shp_*` param enters the base, so adding or dropping
 * one breaks the signature. The hex comparison ignores case and never throws.
 */
export function verifyResultSignature(params: Readonly<Record<string, string>>, password2: string): boolean {
  const { OutSum: outSum, InvId: invId, SignatureValue: signature } = params
  if (outSum === undefined || invId === undefined || !signature) return false
  const expected = Buffer.from(signResultParams({ outSum, invId, password2, shp: params }), 'utf8')
  const received = Buffer.from(signature.toLowerCase(), 'utf8')
  return expected.length === received.length && timingSafeEqual(expected, received)
}

/** OpStateExt signature: `MerchantLogin:InvoiceID:Password2`. */
export const signOpState = (login: string, invId: string, password2: string): string =>
  hash(`${login}:${invId}:${password2}`)
