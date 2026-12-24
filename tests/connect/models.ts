import { Money } from '../../src/money.js'

/** How a frozen model is read back into the shape of the API response. */
export interface Shape {
  /** API field to the key of the model, with the shape of a nested model (or list of models). */
  fields: Readonly<Record<string, string | readonly [string, Shape]>>
  /** Key of the response the fields are wrapped in. */
  wrap?: string
  /** Keys that are not API fields: helpers, checked as `derived` or in other tests. */
  helpers?: readonly string[]
}

const camel = (field: string): string =>
  field.replace(/_([a-z])/g, (_match, letter: string) => letter.toUpperCase())

/** API fields whose key is the same name in camelCase. */
const same = (...fields: string[]): Record<string, string> =>
  Object.fromEntries(fields.map((field) => [field, camel(field)]))

const OUTCOME = ['isSucceeded', 'isFailed', 'isFinal', 'isPending']
const ONBOARDING = same('id', 'ref', 'channel', 'status')
const MERCHANT = same('ref', 'channel', 'status')
const TOTALS = same('net', 'fee', 'gross')

const nextAction: Shape = { fields: same('type', 'status', 'url', 'embeddable', 'expires_at') }
const invitation: Shape = {
  fields: same('invitation_id', 'role', 'external_ref', 'hosted_url', 'status', 'expires_at'),
}
const onboarding: Shape = { fields: ONBOARDING }
const merchantBalance: Shape = { fields: same('transfer', 'paysafecard', 'total', 'currency') }
const balanceAmounts: Shape = {
  fields: same(
    'currency',
    'pending_minor',
    'available_minor',
    'delayed_minor',
    'reserved_minor',
    'refund_reserved_minor',
    'payout_reserved_minor',
    'is_simulated',
  ),
}
const settlement: Shape = {
  fields: {
    ...TOTALS,
    ...same('id', 'state', 'currency', 'created_at', 'exported_at', 'type'),
    declined: 'isDeclined',
  },
}
const merchant: Shape = { fields: MERCHANT }
const transaction: Shape = {
  fields: {
    ...same('payment_id', 'value', 'status', 'payment_method', 'created_at', 'paid_at'),
    refunded_amount: 'refundedAmountMinor',
  },
}
const missing: Shape = { fields: same('seller_missing_minor', 'operator_missing_minor') }

const page = (item: Shape): Shape => ({
  fields: { data: ['items', item], next_cursor: 'nextCursor' },
  helpers: ['hasMore'],
})

/** Shape of the result of every method of `ConnectClient` (of one item, when the method gives a list). */
export const SHAPES: Readonly<Record<string, Shape>> = {
  'consents.list': {
    fields: {
      ...same('locale', 'audience'),
      data: ['items', { fields: same('id', 'key', 'version', 'required', 'title', 'content_markdown') }],
    },
  },
  'onboarding.create': onboarding,
  'onboarding.get': {
    fields: { ...ONBOARDING, next_action: ['nextAction', nextAction], invited: ['invited', invitation] },
  },
  'onboarding.list': page(onboarding),
  'onboarding.iterate': onboarding,
  'onboarding.finalize': {
    fields: { ...ONBOARDING, next_action: ['nextAction', nextAction], missing: 'missing' },
    helpers: ['isComplete'],
  },
  'onboarding.updateCompany': onboarding,
  'onboarding.updateBankAccount': onboarding,
  'onboarding.updateIdentity': onboarding,
  'onboarding.updateRepresentation': {
    fields: { ...ONBOARDING, ...same('representation_mode', 'requires_invitation_or_poa') },
  },
  'onboarding.uploadDocument': { fields: { ...ONBOARDING, ...same('document_id') } },
  'onboarding.addBeneficiary': { fields: { ...ONBOARDING, ...same('beneficiary_uuid') } },
  'onboarding.removeBeneficiary': onboarding,
  'invitations.create': invitation,
  'invitations.list': invitation,
  'invitations.resend': invitation,
  'invitations.cancel': invitation,
  'activation.banks': {
    fields: same(
      'bank_id',
      'bank_name',
      'logo',
      'country',
      'supports_sender_account',
      'supports_sole_trader_on_retail',
      'supports_retail',
      'supports_company',
    ),
  },
  'activation.start': {
    wrap: 'data',
    fields: {
      ...same('redirect_url', 'status', 'amount', 'currency', 'promo_code'),
      simulated: 'isSimulated',
    },
  },
  'activation.status': {
    wrap: 'data',
    fields: {
      ...same('status', 'amount', 'base_amount', 'promo_code', 'currency', 'sender_account_match'),
      ...same('owner_result', 'bank_id', 'suggested_variant'),
      paid: 'isPaid',
      promo_applied: 'isPromoApplied',
      owner_confirmed: 'isOwnerConfirmed',
      activated: 'isActivated',
    },
  },
  'activation.verifyOwner': { wrap: 'data', fields: same('redirect_url') },
  'merchants.list': page(merchant),
  'merchants.iterate': merchant,
  'merchants.get': {
    fields: {
      ...MERCHANT,
      balance: ['balance', merchantBalance],
      balance_status: 'balanceStatus',
      connect_balance: [
        'connectBalance',
        {
          fields: {
            ...same('status', 'currency'),
            live: ['live', balanceAmounts],
            sandbox: ['sandbox', balanceAmounts],
          },
        },
      ],
    },
  },
  'merchants.transactions': page(transaction),
  'merchants.iterateTransactions': transaction,
  'merchants.settlements': page(settlement),
  'merchants.iterateSettlements': settlement,
  'merchants.settlement': {
    fields: {
      settlement: ['settlement', settlement],
      summary: ['summary', { fields: { ...TOTALS, ...same('count') } }],
      transactions: [
        'transactions',
        {
          fields: {
            ...TOTALS,
            ...same('payment_id', 'date', 'service_id', 'service_name', 'custom', 'ipksef'),
          },
        },
      ],
      meta: ['meta', { fields: same('page', 'per_page', 'total', 'total_pages'), helpers: ['hasMore'] }],
    },
  },
  'merchants.accountFrame': { fields: same('embed_url', 'expires_at') },
  'payments.register': {
    fields: { transactionId: 'transactionId', msg: 'message' },
    helpers: [
      ...['ipksef', 'redirectUrl', 'isPaid', 'isInternalProcessing', 'cardRecurringAlias', 'recurringAlias'],
      ...['recurringMethods', 'multibanco', 'paidTransaction', 'isIdempotentReplay'],
    ],
  },
  'refunds.create': {
    wrap: 'refund',
    fields: { ...same('id', 'status'), missing: ['missing', missing] },
    helpers: OUTCOME,
  },
  'refunds.preview': {
    wrap: 'preview',
    fields: {
      ...same('can_request', 'reason', 'funding_status', 'refund_id'),
      status: 'refundStatus',
      missing: ['missing', missing],
      plan: [
        'plan',
        {
          fields: {
            ...same('model', 'currency', 'refund_policy', 'refund_minor', 'fee_refund_net_minor'),
            ...same('fee_refund_vat_minor', 'fee_refund_gross_minor', 'fee_tax_code'),
            ...same('seller_fee_adjustment_minor', 'seller_funding_minor', 'operator_funding_minor'),
            ...same('cumulative_refunded_minor', 'cumulative_fee_refunded_minor'),
            ...same('cumulative_fee_vat_refunded_minor'),
            item_refunds: [
              'itemRefunds',
              {
                fields: same(
                  'item_ref',
                  'amount_minor',
                  'fee_refund_gross_minor',
                  'fee_refund_vat_minor',
                  'fee_refund_net_minor',
                  'cumulative_refunded_minor',
                  'cumulative_fee_refunded_minor',
                ),
              },
            ],
          },
        },
      ],
    },
  },
  'payouts.create': {
    fields: {
      ...same('status', 'message'),
      payout: ['payout', { fields: same('id', 'status', 'amount', 'currency', 'account') }],
      available: ['available', merchantBalance],
    },
    helpers: [...OUTCOME, 'isSimulated'],
  },
}

/** Fields of the typed object of a webhook event: its key in `WebhookEvent` and its API fields. */
export const EVENT_OBJECTS: Readonly<Record<string, readonly [string, Shape]>> = {
  refund: [
    'refund',
    { fields: same('id', 'payment', 'status', 'amount', 'currency', 'created', 'succeeded_at', 'failure') },
  ],
  merchant: ['merchant', { fields: same('id', 'status', 'channel') }],
  reverification: ['reverification', { fields: same('id', 'status') }],
  authorization: ['authorization', { fields: same('status', 'revoked_at') }],
  connect_seller_agreement: [
    'connectSellerAgreement',
    { fields: same('id', 'status', 'channel', 'accepted_at') },
  ],
  invitation: ['invitation', { fields: same('id', 'role', 'status') }],
  partner_payout: ['partnerPayout', { fields: same('id', 'amount', 'currency', 'status', 'paid_at') }],
}

/**
 * Reads a model through its typed keys into an object named like the API response. A key of the model that the shape
 * does not know throws, because it would never be compared with the vectors.
 */
export function toApi(value: unknown, shape: Shape, money: (amount: Money) => number): unknown {
  if (value === null) return null
  if (Array.isArray(value)) return value.map((item) => toApi(item, shape, money))
  if (typeof value !== 'object') throw new Error(`Not a model: ${String(value)}`)
  if (!Object.isFrozen(value)) throw new Error('The model is not frozen')

  const model = value as Record<string, unknown>
  const data: Record<string, unknown> = {}
  const known = new Set(['raw', ...(shape.helpers ?? [])])
  for (const [field, target] of Object.entries(shape.fields)) {
    const key = typeof target === 'string' ? target : target[0]
    if (!Object.hasOwn(model, key)) throw new Error(`The model has no "${key}"`)
    known.add(key)
    const item = model[key]
    if (typeof target !== 'string') data[field] = toApi(item, target[1], money)
    else data[field] = item instanceof Money ? money(item) : item
  }
  const unknown = Object.keys(model).filter((key) => !known.has(key))
  if (unknown.length > 0) throw new Error(`Keys without a mapping: ${unknown.join(', ')}`)
  return shape.wrap === undefined ? data : { [shape.wrap]: data }
}
