import type { Money } from '../money.js'
import { record, stringOrInt } from '../payment/models.js'
import { type PageMeta, parsePageMeta } from '../payout/models.js'
import { objectCurrency } from '../webhook/objects.js'
import type { OnboardingStatus } from './enums.js'
import {
  type Data,
  bool,
  decimalMoney,
  decimalString,
  int,
  intOrNull,
  objectOrNull,
  objects,
} from './fields.js'

/** Seller on a page of `merchants.list()`. */
export interface Merchant {
  /** Null for a seller without your reference - such a seller cannot be used in other operations. */
  readonly ref: string | null
  /** Channel key. */
  readonly channel: string | null
  /** The list is open. */
  readonly status: OnboardingStatus | (string & {})
  readonly raw: Record<string, unknown>
}

/** Result of `merchants.get()`. */
export interface MerchantDetails extends Merchant {
  /** Null for a seller who already had a dpay account and was linked to you - see `connectBalance`. */
  readonly balance: MerchantBalance | null
  /** `connect_accounting_not_ready` when `balance` is null for a linked seller. */
  readonly balanceStatus: string | null
  /** Null when the channel has no Connect commercial terms. */
  readonly connectBalance: ConnectBalance | null
}

/** Balance of a seller. Amounts may be zero or negative. */
export interface MerchantBalance {
  readonly transfer: Money
  readonly paysafecard: Money
  readonly total: Money
  readonly currency: string
  readonly raw: Record<string, unknown>
}

/** Balance from on-behalf payments of a seller, separately for live and sandbox. */
export interface ConnectBalance {
  readonly status: string
  readonly currency: string
  readonly live: ConnectBalanceAmounts | null
  readonly sandbox: ConnectBalanceAmounts | null
  readonly raw: Record<string, unknown>
}

/** Amounts of the Connect ledger in minor units (grosze). */
export interface ConnectBalanceAmounts {
  readonly currency: string
  readonly pendingMinor: number
  readonly availableMinor: number
  readonly delayedMinor: number
  readonly reservedMinor: number
  readonly refundReservedMinor: number
  readonly payoutReservedMinor: number
  readonly isSimulated: boolean
  readonly raw: Record<string, unknown>
}

/**
 * Ledger row of a seller. For a seller you onboarded the list also holds refunds, captures and balance charges: their
 * `paymentId` has a prefix (for example `ZWROT-`, `CAPTURE-`, `CHARGE-`) and the value can be negative, so summing the
 * values gives net movements, not sales. A refund of a Connect payment adds no row, it only raises `refundedAmountMinor`.
 */
export interface MerchantTransaction {
  /** UUID of a payment, or a prefixed ID of another row. */
  readonly paymentId: string
  /** Decimal string in major units, for example `149.00`; can be negative. The API does not report the currency. */
  readonly value: string
  /** `MerchantTransactionStatus`. */
  readonly status: number
  /** Free text; `0` when no method was chosen. */
  readonly paymentMethod: string
  /** Refunded amount in minor units (grosze), unlike `value`. */
  readonly refundedAmountMinor: number
  /** `Y-m-d H:i:s`, Polish time. */
  readonly createdAt: string | null
  /** `Y-m-d H:i:s`, Polish time. */
  readonly paidAt: string | null
  readonly raw: Record<string, unknown>
}

/** Settlement of a seller. Amounts are decimal strings in major units, for example `120.00`. */
export interface Settlement {
  readonly id: number
  /** 0 waiting, 1 processed, -1 failure (`PayoutState`). */
  readonly state: number
  readonly net: string
  readonly fee: string
  readonly gross: string
  readonly currency: string
  /** `Y-m-d H:i:s`, Polish time. */
  readonly createdAt: string | null
  /** When the transfer was sent to the bank; null until then. */
  readonly exportedAt: string | null
  /** `standard`, `direct` or `paysafecard`; only in `merchants.settlement()`, null on the list. */
  readonly type: string | null
  /** Only in `merchants.settlement()`; null on the list. */
  readonly isDeclined: boolean | null
  readonly raw: Record<string, unknown>
}

/** Result of `merchants.settlement()`: header, totals and one page of payments. */
export interface SettlementDetails {
  readonly settlement: Settlement
  readonly summary: SettlementSummary
  /** Empty on a page past the end. */
  readonly transactions: readonly SettlementTransaction[]
  /** The next page exists when `meta.hasMore`. */
  readonly meta: PageMeta
  readonly raw: Record<string, unknown>
}

/** Totals of the whole settlement, not of the returned page. Amounts are decimal strings in major units. */
export interface SettlementSummary {
  readonly net: string
  readonly fee: string
  readonly gross: string
  readonly count: number
  readonly raw: Record<string, unknown>
}

/** Payment in a settlement. Amounts are decimal strings in major units. */
export interface SettlementTransaction {
  readonly paymentId: string | null
  /** `Y-m-d H:i:s`, Polish time. */
  readonly date: string | null
  readonly net: string
  readonly fee: string
  readonly gross: string
  readonly serviceId: number | null
  readonly serviceName: string | null
  readonly custom: string | null
  readonly ipksef: string | null
  readonly raw: Record<string, unknown>
}

/** Address of the seller account view to embed in an iframe on your registered domain. */
export interface AccountFrame {
  /** Contains a secret token and works for a short time. Every call returns a new one - do not store or log it. */
  readonly embedUrl: string
  /** ISO 8601. */
  readonly expiresAt: string
  readonly raw: Record<string, unknown>
}

export function parseMerchant(data: Data): Merchant {
  return Object.freeze(merchantFields(data))
}

export function parseMerchantDetails(data: Data): MerchantDetails {
  return Object.freeze({
    ...merchantFields(data),
    balance: objectOrNull(data, 'balance', parseMerchantBalance),
    balanceStatus: stringOrInt(data, 'balance_status'),
    connectBalance: objectOrNull(data, 'connect_balance', parseConnectBalance),
  })
}

function merchantFields(data: Data): Merchant {
  return {
    ref: stringOrInt(data, 'ref'),
    channel: stringOrInt(data, 'channel'),
    status: stringOrInt(data, 'status') ?? '',
    raw: data,
  }
}

export function parseMerchantBalance(data: Data): MerchantBalance {
  return Object.freeze({
    transfer: decimalMoney(data, 'transfer'),
    paysafecard: decimalMoney(data, 'paysafecard'),
    total: decimalMoney(data, 'total'),
    currency: objectCurrency(data),
    raw: data,
  })
}

function parseConnectBalance(data: Data): ConnectBalance {
  return Object.freeze({
    status: stringOrInt(data, 'status') ?? '',
    currency: objectCurrency(data),
    live: objectOrNull(data, 'live', parseConnectBalanceAmounts),
    sandbox: objectOrNull(data, 'sandbox', parseConnectBalanceAmounts),
    raw: data,
  })
}

function parseConnectBalanceAmounts(data: Data): ConnectBalanceAmounts {
  return Object.freeze({
    currency: objectCurrency(data),
    pendingMinor: int(data, 'pending_minor'),
    availableMinor: int(data, 'available_minor'),
    delayedMinor: int(data, 'delayed_minor'),
    reservedMinor: int(data, 'reserved_minor'),
    refundReservedMinor: int(data, 'refund_reserved_minor'),
    payoutReservedMinor: int(data, 'payout_reserved_minor'),
    isSimulated: bool(data, 'is_simulated'),
    raw: data,
  })
}

export function parseMerchantTransaction(data: Data): MerchantTransaction {
  return Object.freeze({
    paymentId: stringOrInt(data, 'payment_id') ?? '',
    value: decimalString(data, 'value'),
    status: int(data, 'status'),
    paymentMethod: stringOrInt(data, 'payment_method') ?? '',
    refundedAmountMinor: int(data, 'refunded_amount'),
    createdAt: stringOrInt(data, 'created_at'),
    paidAt: stringOrInt(data, 'paid_at'),
    raw: data,
  })
}

export function parseSettlement(data: Data): Settlement {
  const declined = intOrNull(data, 'declined')
  return Object.freeze({
    id: int(data, 'id'),
    state: int(data, 'state'),
    net: decimalString(data, 'net'),
    fee: decimalString(data, 'fee'),
    gross: decimalString(data, 'gross'),
    currency: objectCurrency(data),
    createdAt: stringOrInt(data, 'created_at'),
    exportedAt: stringOrInt(data, 'exported_at'),
    type: stringOrInt(data, 'type'),
    isDeclined: declined === null ? null : declined === 1,
    raw: data,
  })
}

export function parseSettlementDetails(data: Data): SettlementDetails {
  return Object.freeze({
    settlement: parseSettlement(record(data.settlement) ?? {}),
    summary: parseSettlementSummary(record(data.summary) ?? {}),
    transactions: objects(data, 'transactions', parseSettlementTransaction),
    meta: parsePageMeta(record(data.meta) ?? {}),
    raw: data,
  })
}

function parseSettlementSummary(data: Data): SettlementSummary {
  return Object.freeze({
    net: decimalString(data, 'net'),
    fee: decimalString(data, 'fee'),
    gross: decimalString(data, 'gross'),
    count: int(data, 'count'),
    raw: data,
  })
}

function parseSettlementTransaction(data: Data): SettlementTransaction {
  return Object.freeze({
    paymentId: stringOrInt(data, 'payment_id'),
    date: stringOrInt(data, 'date'),
    net: decimalString(data, 'net'),
    fee: decimalString(data, 'fee'),
    gross: decimalString(data, 'gross'),
    serviceId: intOrNull(data, 'service_id'),
    serviceName: stringOrInt(data, 'service_name'),
    custom: stringOrInt(data, 'custom'),
    ipksef: stringOrInt(data, 'ipksef'),
    raw: data,
  })
}

export function parseAccountFrame(data: Data): AccountFrame {
  return Object.freeze({
    embedUrl: stringOrInt(data, 'embed_url') ?? '',
    expiresAt: stringOrInt(data, 'expires_at') ?? '',
    raw: data,
  })
}
