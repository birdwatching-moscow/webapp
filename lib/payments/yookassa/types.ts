export type YooKassaPaymentStatus = 'pending' | 'waiting_for_capture' | 'succeeded' | 'canceled'

export type ProviderPaymentStatus = Exclude<YooKassaPaymentStatus, 'waiting_for_capture'>

export type YooKassaNotificationEvent = 'payment.succeeded' | 'payment.canceled'

export interface YooKassaPaymentResponse {
  id: string
  status: YooKassaPaymentStatus
  amount?: { value: string; currency: string }
  metadata?: Record<string, string>
  confirmation?: {
    confirmation_url?: string
    confirmation_token?: string
  }
}

export interface ReceiptItemInput {
  description: string
  quantity: number
  unitPriceKopecks: number
  vatCode: string
}

export interface ReceiptInput {
  customerEmail: string
  items: ReceiptItemInput[]
}

export interface PaymentInput {
  idempotenceKey: string
  amount: { value: string; currency: 'RUB' }
  capture: true
  confirmation: { type: 'redirect'; return_url: string } | { type: 'embedded' }
  description: string
  metadata: { orderId: string }
  receipt?: ReceiptInput
}

export interface PaymentResult {
  id: string
  status: YooKassaPaymentStatus
  /** Provider amount; undefined when ЮKassa sent none (or the stub). */
  amountKopecks?: number
  /** `metadata.orderId` set at checkout; undefined when ЮKassa sent none (or the stub). */
  orderId?: string
  confirmationToken?: string
  confirmationUrl?: string
}

export interface YooKassaClient {
  createPayment(input: PaymentInput): Promise<PaymentResult>
  getPayment(paymentId: string): Promise<PaymentResult>
}
