/** The object passed to `Robokassa.StartPayment` in the browser (docs.robokassa.ru/ru/iframe). */
export interface StartPaymentParams {
  MerchantLogin: string
  /** Rubles with 2 decimals, e.g. `1500.00`. */
  OutSum: string
  /** `Order.paymentInvId` as a string (a BigInt never goes through JSON). */
  InvId: string
  Description: string
  Culture: 'ru'
  Encoding: 'utf-8'
  /** Present only in test mode. */
  IsTest?: '1'
  /** URL-encoded receipt JSON; present only when receipts are enabled. */
  Receipt?: string
  Email?: string
  /** Moscow time, `YYYY-MM-DDThh:mm`. */
  ExpirationDate: string
  /** Order UUID, echoed back in every callback. */
  Shp_orderId: string
  SignatureValue: string
}
