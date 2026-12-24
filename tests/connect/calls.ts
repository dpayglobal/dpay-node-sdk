import {
  type ConnectClient,
  type ConnectFeeParams,
  type ConnectRefundParams,
  type DocumentUploadParams,
  Money,
  type RegisterPaymentParams,
  WebhookTarget,
} from '../../src/index.js'

type Data = Record<string, unknown>

/** Values of a vector, each read once. What nobody read is an error: the case would test less than it says. */
class Args {
  private readonly left: Set<string>

  constructor(
    private readonly data: Data,
    private readonly name: string,
  ) {
    this.left = new Set(Object.keys(data))
  }

  has(key: string): boolean {
    return Object.hasOwn(this.data, key)
  }

  // biome-ignore lint/suspicious/noExplicitAny: values of the JSON file go straight to typed parameters
  take(key: string): any {
    this.left.delete(key)
    return this.data[key]
  }

  /** Optional parameters of a method: only the arguments of the case. */
  // biome-ignore lint/suspicious/noExplicitAny: values of the JSON file go straight to typed parameters
  params(names: Readonly<Record<string, string>>): any {
    const present = Object.entries(names).filter(([field]) => this.has(field))
    return Object.fromEntries(present.map(([field, key]) => [key, this.take(field)]))
  }

  assertAllRead(): void {
    if (this.left.size > 0) throw new Error(`Unknown args of ${this.name}: ${[...this.left].join(', ')}`)
  }
}

const CURSOR = { per_page: 'perPage', cursor: 'cursor' }

type Call = (client: ConnectClient, args: Args) => unknown

const CALLS: Readonly<Record<string, Call>> = {
  'consents.list': (c, a) => c.consents.list(a.params({ channel: 'channel' })),
  'onboarding.create': (c, a) => c.onboarding.create(a.take('data')),
  'onboarding.get': (c, a) => c.onboarding.get(a.take('ref')),
  'onboarding.list': (c, a) => c.onboarding.list(a.params(CURSOR)),
  'onboarding.iterate': (c, a) => c.onboarding.iterate(a.params(CURSOR)),
  'onboarding.finalize': (c, a) => c.onboarding.finalize(a.take('ref')),
  'onboarding.updateCompany': (c, a) => c.onboarding.updateCompany(a.take('ref'), a.take('data')),
  'onboarding.updateBankAccount': (c, a) => c.onboarding.updateBankAccount(a.take('ref'), a.take('data')),
  'onboarding.updateIdentity': (c, a) => c.onboarding.updateIdentity(a.take('ref'), a.take('data')),
  'onboarding.updateRepresentation': (c, a) =>
    c.onboarding.updateRepresentation(a.take('ref'), a.take('is_representative')),
  'onboarding.uploadDocument': (c, a) =>
    c.onboarding.uploadDocument(a.take('ref'), documentParams(a.take('document'))),
  'onboarding.addBeneficiary': (c, a) => c.onboarding.addBeneficiary(a.take('ref'), a.take('data')),
  'onboarding.removeBeneficiary': (c, a) => c.onboarding.removeBeneficiary(a.take('ref'), a.take('uuid')),
  'invitations.create': (c, a) => c.invitations.create(a.take('ref'), a.take('data')),
  'invitations.list': (c, a) => c.invitations.list(a.take('ref')),
  'invitations.resend': (c, a) => c.invitations.resend(a.take('ref'), a.take('id')),
  'invitations.cancel': (c, a) => c.invitations.cancel(a.take('ref'), a.take('id')),
  'activation.banks': (c, a) => c.activation.banks(a.take('ref'), a.params({ purpose: 'purpose' })),
  'activation.start': (c, a) => c.activation.start(a.take('ref'), a.take('data')),
  'activation.status': (c, a) => c.activation.status(a.take('ref'), a.params({ promo: 'promo' })),
  'activation.verifyOwner': (c, a) =>
    a.has('data')
      ? c.activation.verifyOwner(a.take('ref'), a.take('data'))
      : c.activation.verifyOwner(a.take('ref')),
  'merchants.list': (c, a) => c.merchants.list(a.params(CURSOR)),
  'merchants.iterate': (c, a) => c.merchants.iterate(a.params(CURSOR)),
  'merchants.get': (c, a) => c.merchants.get(a.take('ref')),
  'merchants.transactions': (c, a) => c.merchants.transactions(a.take('ref'), a.params(CURSOR)),
  'merchants.iterateTransactions': (c, a) => c.merchants.iterateTransactions(a.take('ref'), a.params(CURSOR)),
  'merchants.settlements': (c, a) => c.merchants.settlements(a.take('ref'), a.params(CURSOR)),
  'merchants.iterateSettlements': (c, a) => c.merchants.iterateSettlements(a.take('ref'), a.params(CURSOR)),
  'merchants.settlement': (c, a) =>
    c.merchants.settlement(a.take('ref'), a.take('id'), a.params({ page: 'page', per_page: 'perPage' })),
  'merchants.accountFrame': (c, a) => c.merchants.accountFrame(a.take('ref')),
  'payments.register': (c, a) =>
    c.payments.register(a.take('ref'), paymentParams(a.take('request')), a.take('idempotency_key')),
  'refunds.create': (c, a) =>
    c.refunds.create(a.take('ref'), refundParams(a.take('request')), a.take('idempotency_key')),
  'refunds.preview': (c, a) => c.refunds.preview(a.take('ref'), refundParams(a.take('request'))),
  'payouts.create': (c, a) => c.payouts.create(a.take('ref'), a.take('idempotency_key')),
}

export const METHODS: readonly string[] = Object.keys(CALLS)

/** Executes the `call` of a case. Iterators are read to the end. */
export async function run(client: ConnectClient, name: string, data: Data): Promise<unknown> {
  const call = CALLS[name]
  if (call === undefined) throw new Error(`Unknown method ${name}`)
  const args = new Args(data, name)
  const pending = call(client, args)
  args.assertAllRead()
  const result = await pending
  if (typeof result !== 'object' || result === null || !(Symbol.asyncIterator in result)) return result
  const items: unknown[] = []
  for await (const item of result as AsyncIterable<unknown>) items.push(item)
  return items
}

function documentParams(data: Data): DocumentUploadParams {
  const args = new Args(data, 'document')
  const file = {
    filename: args.take('filename'),
    content: Buffer.from(args.take('content_base64'), 'base64'),
  }
  const params = args.has('document_id')
    ? { ...file, documentId: args.take('document_id') }
    : { ...file, documentType: args.take('document_type'), subject: args.take('subject') }
  args.assertAllRead()
  return params
}

function refundParams(data: Data): ConnectRefundParams {
  const args = new Args(data, 'refund')
  const params: ConnectRefundParams = { transactionId: args.take('transaction_id') }
  const currency = args.take('currency') ?? 'PLN'
  if (args.has('value_minor')) params.amount = Money.of(args.take('value_minor'), currency)
  if (args.has('reason')) params.reason = args.take('reason')
  if (args.has('item_refunds')) {
    params.itemRefunds = args
      .take('item_refunds')
      .map((item: { item_ref: string; amount_minor: number }) => ({
        itemRef: item.item_ref,
        amount: Money.pln(item.amount_minor),
      }))
  }
  args.assertAllRead()
  return params
}

function paymentParams(data: Data): RegisterPaymentParams {
  const args = new Args(data, 'payment')
  const params: RegisterPaymentParams = {
    amount: Money.of(args.take('value_minor'), args.take('currency') ?? 'PLN'),
    transactionType: args.take('transactionType'),
    urls: { success: args.take('url_success'), fail: args.take('url_fail') },
    ...args.params({
      description: 'description',
      reference: 'reference',
      creditcard: 'creditCard',
      blik_code: 'blikCode',
      user_agent: 'userAgent',
      user_ip: 'userIp',
      authorize_only: 'authorizeOnly',
      recurring_alias: 'recurringAlias',
      card_recurring_alias: 'cardRecurringAlias',
      card_recurring_operation: 'cardRecurringOperation',
      register_card_recurring: 'registerCardRecurring',
    }),
  }
  if (args.has('url_ipn')) params.urls.ipn = args.take('url_ipn')
  if (args.has('recurring_registration')) {
    const { terms_url: termsUrl, ...registration } = args.take('recurring_registration')
    params.recurringRegistration = { ...registration, termsUrl }
  }
  if (args.has('webhook')) {
    const { url, events } = args.take('webhook')
    params.webhook = WebhookTarget.create(url, events)
  }
  if (args.has('payout')) {
    params.payout = {
      positions: args
        .take('payout')
        .positions.map((position: { iban: string; title: string; amount_minor: number }) => ({
          iban: position.iban,
          title: position.title,
          amount: Money.pln(position.amount_minor),
        })),
    }
  }
  if (args.has('connect')) params.connectFee = feeParams(args.take('connect'))
  args.assertAllRead()
  return params
}

function feeParams(data: Data): ConnectFeeParams {
  const args = new Args(data, 'connect')
  const fee: ConnectFeeParams = {}
  if (args.has('fee_amount_minor')) fee.amount = Money.pln(args.take('fee_amount_minor'))
  if (args.has('fee_allocation')) {
    fee.allocation = args
      .take('fee_allocation')
      .map((item: { item_ref: string; paid_amount_minor: number; fee_gross_minor: number }) => ({
        itemRef: item.item_ref,
        paidAmount: Money.pln(item.paid_amount_minor),
        feeGross: Money.pln(item.fee_gross_minor),
      }))
  }
  args.assertAllRead()
  return fee
}
