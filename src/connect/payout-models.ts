import { stringOrInt } from '../payment/models.js'
import { objectCurrency } from '../webhook/objects.js'
import { ConnectPayoutStatus } from './enums.js'
import { type Data, bool, decimalString, objectOrNull } from './fields.js'
import { type MerchantBalance, parseMerchantBalance } from './merchant-models.js'

/**
 * Result of `ConnectClient.payouts.create()`. The API has two answers, depending on the terms of the seller's channel:
 * - with a payout object: `payout` is set, and a failed payout is a result too, not an error - check `isFailed`;
 * - without it: `status` is `queued` or `in_progress`, with `message` and (when queued) `available`.
 */
export interface ConnectPayoutResult {
  /**
   * `success`, `pending`, `error`, `queued` or `in_progress`; the list is open. A payout object has its own status in
   * `payout.status`.
   */
  readonly status: string
  readonly payout: ConnectPayout | null
  /** Balance ordered for payout; only in the answer without a payout object. */
  readonly available: MerchantBalance | null
  readonly message: string | null
  /** Sandbox answer without a payout object: no transfer is made. */
  readonly isSimulated: boolean
  readonly isSucceeded: boolean
  readonly isFailed: boolean
  readonly isFinal: boolean
  /** Accepted, the outcome is not known yet - also for a status this SDK version does not know. */
  readonly isPending: boolean
  readonly raw: Record<string, unknown>
}

/** Payout ordered with an idempotency key. */
export interface ConnectPayout {
  readonly id: string
  /** The list is open. */
  readonly status: ConnectPayoutStatus | (string & {})
  /** Decimal string in major units, for example `90.00`. */
  readonly amount: string
  readonly currency: string
  /** Masked account number of the seller. */
  readonly account: string | null
  readonly raw: Record<string, unknown>
}

export function parseConnectPayoutResult(data: Data): ConnectPayoutResult {
  const payout = objectOrNull(data, 'payout', parseConnectPayout)
  const isSucceeded = payout?.status === ConnectPayoutStatus.SUCCEEDED
  const isFailed = payout?.status === ConnectPayoutStatus.FAILED
  return Object.freeze({
    status: stringOrInt(data, 'status') ?? '',
    payout,
    available: objectOrNull(data, 'available', parseMerchantBalance),
    message: stringOrInt(data, 'message'),
    isSimulated: bool(data, 'simulated'),
    isSucceeded,
    isFailed,
    isFinal: isSucceeded || isFailed,
    isPending: !isSucceeded && !isFailed,
    raw: data,
  })
}

function parseConnectPayout(data: Data): ConnectPayout {
  return Object.freeze({
    id: stringOrInt(data, 'id') ?? '',
    status: stringOrInt(data, 'status') ?? '',
    amount: decimalString(data, 'amount'),
    currency: objectCurrency(data),
    account: stringOrInt(data, 'account'),
    raw: data,
  })
}
