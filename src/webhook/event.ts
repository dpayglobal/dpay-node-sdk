import { record, strictString } from '../payment/models.js'
import type { WebhookEventType } from './event-type.js'
import {
  type AuthorizationObject,
  type ConnectSellerAgreementObject,
  type InvitationObject,
  type MerchantObject,
  type PartnerPayoutObject,
  type PaymentObject,
  type PayoutObject,
  type RecurringPaymentObject,
  type RefundObject,
  type ReverificationObject,
  parseAuthorizationObject,
  parseConnectSellerAgreementObject,
  parseInvitationObject,
  parseMerchantObject,
  parsePartnerPayoutObject,
  parsePaymentObject,
  parsePayoutObject,
  parseRecurringPaymentObject,
  parseRefundObject,
  parseReverificationObject,
} from './objects.js'

/**
 * Webhook event envelope: `{id, type, api_version, created, livemode, service, [merchant_ref], data: {object}}`.
 * `data.object` is available as a plain object (`object`) and as a typed model of its kind: `payment`, `refund`,
 * `recurringPayment`, `payout` - amounts in minor units. Events sent only to a dpay Connect partner have `merchant`,
 * `reverification`, `authorization`, `connectSellerAgreement`, `invitation` and `partnerPayout`.
 */
export interface WebhookEvent {
  /** `evt_...`, the same on every delivery attempt - deduplicate on it. */
  readonly id: string
  readonly type: WebhookEventType | (string & {})
  readonly apiVersion: string | null
  /** Event time in UTC (`YYYY-MM-DDTHH:MM:SSZ`) - not the delivery time, do not use it against replays. */
  readonly created: string | null
  /** False only when the payload says exactly `false`. */
  readonly livemode: boolean
  /** Service name, `null` for account events (payouts), partner events and test events. */
  readonly service: string | null
  /**
   * Your reference of the seller (the `ref` of `ConnectClient` methods), present only in events sent to a dpay
   * Connect partner; null for the partner's own payouts and test events.
   */
  readonly merchantRef: string | null
  /** `data.object`, or an empty object when it is missing. */
  readonly object: Record<string, unknown>
  /**
   * `payment`, `refund`, `recurring_payment`, `payout`, `webhook_endpoint`, and for a dpay Connect partner also
   * `merchant`, `reverification`, `authorization`, `connect_seller_agreement`, `invitation`, `partner_payout`.
   */
  readonly objectType: string | null
  /** The `payment` object of payment.* events; null for other objects. */
  readonly payment: PaymentObject | null
  /** The `refund` object of refund.* events; null for other objects. */
  readonly refund: RefundObject | null
  /** The `recurring_payment` object of recurring_payment.* events; null for other objects. */
  readonly recurringPayment: RecurringPaymentObject | null
  /** The `payout` object of payout.* events; null for other objects. */
  readonly payout: PayoutObject | null
  /** The `merchant` object of merchant.updated events; null for other objects. */
  readonly merchant: MerchantObject | null
  /** The `reverification` object of reverification.submitted events; null for other objects. */
  readonly reverification: ReverificationObject | null
  /** The `authorization` object of authorization.revoked events; null for other objects. */
  readonly authorization: AuthorizationObject | null
  /** The `connect_seller_agreement` object of connect.seller_agreement.accepted events; null for other objects. */
  readonly connectSellerAgreement: ConnectSellerAgreementObject | null
  /** The `invitation` object of invitation.* events; null for other objects. */
  readonly invitation: InvitationObject | null
  /** The `partner_payout` object of partner_payout.* events; null for other objects. */
  readonly partnerPayout: PartnerPayoutObject | null
  readonly raw: Record<string, unknown>
}

/** One page of the Events API, newest events first. */
export interface EventPage {
  /** Re-encoded by the API - do not verify webhook signatures on them. */
  readonly data: readonly WebhookEvent[]
  readonly hasMore: boolean
  /** Pass it as `startingAfter` to read the next page. */
  readonly nextStartingAfter: string | null
  readonly raw: Record<string, unknown>
}

/** Builds a frozen `WebhookEvent` from a decoded event envelope. */
export function parseWebhookEvent(data: Record<string, unknown>): WebhookEvent {
  const object = record(record(data.data)?.object) ?? {}
  const objectType = strictString(object, 'object')
  return Object.freeze({
    id: strictString(data, 'id') ?? '',
    type: strictString(data, 'type') ?? '',
    apiVersion: strictString(data, 'api_version'),
    created: strictString(data, 'created'),
    livemode: data.livemode !== false,
    service: strictString(data, 'service'),
    merchantRef: strictString(data, 'merchant_ref'),
    object,
    objectType,
    payment: objectType === 'payment' ? parsePaymentObject(object) : null,
    refund: objectType === 'refund' ? parseRefundObject(object) : null,
    recurringPayment: objectType === 'recurring_payment' ? parseRecurringPaymentObject(object) : null,
    payout: objectType === 'payout' ? parsePayoutObject(object) : null,
    merchant: objectType === 'merchant' ? parseMerchantObject(object) : null,
    reverification: objectType === 'reverification' ? parseReverificationObject(object) : null,
    authorization: objectType === 'authorization' ? parseAuthorizationObject(object) : null,
    connectSellerAgreement:
      objectType === 'connect_seller_agreement' ? parseConnectSellerAgreementObject(object) : null,
    invitation: objectType === 'invitation' ? parseInvitationObject(object) : null,
    partnerPayout: objectType === 'partner_payout' ? parsePartnerPayoutObject(object) : null,
    raw: data,
  })
}

/** Builds a frozen `EventPage` from the raw JSON body of `POST /api/v1_0/events`. */
export function parseEventPage(response: Record<string, unknown>): EventPage {
  const items = Array.isArray(response.data) ? response.data : []
  return Object.freeze({
    data: Object.freeze(
      items.filter((item): item is Record<string, unknown> => record(item) !== null).map(parseWebhookEvent),
    ),
    hasMore: response.has_more === true,
    nextStartingAfter: strictString(response, 'next_starting_after'),
    raw: response,
  })
}
