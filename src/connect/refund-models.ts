import { record, stringOrInt } from '../payment/models.js'
import { objectCurrency } from '../webhook/objects.js'
import { ConnectRefundStatus } from './enums.js'
import { type Data, bool, int, objectOrNull, objects } from './fields.js'

/**
 * Result of `ConnectClient.refunds.create()`. A failed refund is a result too, not an error: check `isFailed`. While
 * `isPending`, repeat the identical request with the same key to refresh the status, or wait for the refund.succeeded /
 * refund.failed event.
 */
export interface ConnectRefund {
  /** Equal to the refund ID in refund.* events. */
  readonly id: string
  /** The list is open. */
  readonly status: ConnectRefundStatus | (string & {})
  /** What is missing while the status is `pending_funding`. */
  readonly missing: ConnectRefundMissing | null
  readonly isSucceeded: boolean
  readonly isFailed: boolean
  readonly isFinal: boolean
  /** The outcome is not known yet - also for a status this SDK version does not know. */
  readonly isPending: boolean
  readonly raw: Record<string, unknown>
}

/** Money missing to execute a refund, in minor units (grosze). Zeros when nothing is missing. */
export interface ConnectRefundMissing {
  readonly sellerMissingMinor: number
  readonly operatorMissingMinor: number
  readonly raw: Record<string, unknown>
}

/** Result of `ConnectClient.refunds.preview()`. Nothing is ordered or reserved. */
export interface ConnectRefundPreview {
  readonly canRequest: boolean
  /** Why the refund cannot be ordered now, for example `REFUND_IN_PROGRESS`; the list is open. */
  readonly reason: string | null
  /** `sufficient`, or `pending_funding` when the refund would wait for money - see `missing`. */
  readonly fundingStatus: string | null
  readonly missing: ConnectRefundMissing | null
  /** Null when `canRequest` is false. */
  readonly plan: ConnectRefundPlan | null
  /** ID of the refund already in progress. */
  readonly refundId: string | null
  /** Status of the refund already in progress. */
  readonly refundStatus: ConnectRefundStatus | (string & {}) | null
  readonly raw: Record<string, unknown>
}

/** How a refund would be financed. Amounts in minor units (grosze). */
export interface ConnectRefundPlan {
  /** `marketplace` or `isv`. */
  readonly model: string
  readonly currency: string
  /** `retain`, `proportional` or `item_allocated`. */
  readonly refundPolicy: string
  /** Amount of this refund. */
  readonly refundMinor: number
  readonly feeRefundNetMinor: number
  readonly feeRefundVatMinor: number
  /** Part of the seller fee returned with this refund. */
  readonly feeRefundGrossMinor: number
  readonly feeTaxCode: string | null
  /** Zero or negative. */
  readonly sellerFeeAdjustmentMinor: number
  /** Part paid by the seller; with `operatorFundingMinor` it adds up to `refundMinor`. */
  readonly sellerFundingMinor: number
  /** Part paid by the partner. */
  readonly operatorFundingMinor: number
  /** Refunded so far, this refund included. */
  readonly cumulativeRefundedMinor: number
  readonly cumulativeFeeRefundedMinor: number
  readonly cumulativeFeeVatRefundedMinor: number
  /** Empty outside the `item_allocated` policy. */
  readonly itemRefunds: readonly ConnectRefundPlanItem[]
  readonly raw: Record<string, unknown>
}

/** Item of a refund plan (only with the `item_allocated` policy). Amounts in minor units (grosze). */
export interface ConnectRefundPlanItem {
  readonly itemRef: string
  readonly amountMinor: number
  readonly feeRefundGrossMinor: number
  readonly feeRefundVatMinor: number
  readonly feeRefundNetMinor: number
  readonly cumulativeRefundedMinor: number
  readonly cumulativeFeeRefundedMinor: number
  readonly raw: Record<string, unknown>
}

export function parseConnectRefund(response: Data): ConnectRefund {
  const data = record(response.refund) ?? {}
  const status = stringOrInt(data, 'status') ?? ''
  const isSucceeded = status === ConnectRefundStatus.SUCCEEDED
  const isFailed = status === ConnectRefundStatus.FAILED
  return Object.freeze({
    id: stringOrInt(data, 'id') ?? '',
    status,
    missing: objectOrNull(data, 'missing', parseMissing),
    isSucceeded,
    isFailed,
    isFinal: isSucceeded || isFailed,
    isPending: !isSucceeded && !isFailed,
    raw: response,
  })
}

export function parseConnectRefundPreview(response: Data): ConnectRefundPreview {
  const data = record(response.preview) ?? {}
  return Object.freeze({
    canRequest: bool(data, 'can_request'),
    reason: stringOrInt(data, 'reason'),
    fundingStatus: stringOrInt(data, 'funding_status'),
    missing: objectOrNull(data, 'missing', parseMissing),
    plan: objectOrNull(data, 'plan', parsePlan),
    refundId: stringOrInt(data, 'refund_id'),
    refundStatus: stringOrInt(data, 'status'),
    raw: response,
  })
}

function parseMissing(data: Data): ConnectRefundMissing {
  return Object.freeze({
    sellerMissingMinor: int(data, 'seller_missing_minor'),
    operatorMissingMinor: int(data, 'operator_missing_minor'),
    raw: data,
  })
}

function parsePlan(data: Data): ConnectRefundPlan {
  return Object.freeze({
    model: stringOrInt(data, 'model') ?? '',
    currency: objectCurrency(data),
    refundPolicy: stringOrInt(data, 'refund_policy') ?? '',
    refundMinor: int(data, 'refund_minor'),
    feeRefundNetMinor: int(data, 'fee_refund_net_minor'),
    feeRefundVatMinor: int(data, 'fee_refund_vat_minor'),
    feeRefundGrossMinor: int(data, 'fee_refund_gross_minor'),
    feeTaxCode: stringOrInt(data, 'fee_tax_code'),
    sellerFeeAdjustmentMinor: int(data, 'seller_fee_adjustment_minor'),
    sellerFundingMinor: int(data, 'seller_funding_minor'),
    operatorFundingMinor: int(data, 'operator_funding_minor'),
    cumulativeRefundedMinor: int(data, 'cumulative_refunded_minor'),
    cumulativeFeeRefundedMinor: int(data, 'cumulative_fee_refunded_minor'),
    cumulativeFeeVatRefundedMinor: int(data, 'cumulative_fee_vat_refunded_minor'),
    itemRefunds: objects(data, 'item_refunds', parsePlanItem),
    raw: data,
  })
}

function parsePlanItem(data: Data): ConnectRefundPlanItem {
  return Object.freeze({
    itemRef: stringOrInt(data, 'item_ref') ?? '',
    amountMinor: int(data, 'amount_minor'),
    feeRefundGrossMinor: int(data, 'fee_refund_gross_minor'),
    feeRefundVatMinor: int(data, 'fee_refund_vat_minor'),
    feeRefundNetMinor: int(data, 'fee_refund_net_minor'),
    cumulativeRefundedMinor: int(data, 'cumulative_refunded_minor'),
    cumulativeFeeRefundedMinor: int(data, 'cumulative_fee_refunded_minor'),
    raw: data,
  })
}
