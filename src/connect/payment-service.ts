import type { RequestOptions } from '../config.js'
import { Currency } from '../currency.js'
import { API_PAYMENTS } from '../internal/base-urls.js'
import { registrationKey, sellerRef } from '../internal/connect-input.js'
import type { HttpTransport } from '../internal/transport.js'
import type { RegisteredPayment } from '../payment/models.js'
import { parseRegisterResponse } from '../payment/ops.js'
import { type RegisterPaymentParams, buildConnectRegisterBody } from '../payment/register-body.js'

/** Payments registered on behalf of a seller. */
export class ConnectPaymentService {
  private readonly api: HttpTransport

  constructor(api: HttpTransport) {
    this.api = api
  }

  /**
   * Registers a payment for the seller (`ref` is your reference of the seller). The parameters are the same as in
   * `DPayClient.payments.register()`, limited to PLN, the transaction type `transfers`, BLIK and online transfers;
   * `connectFee` sets your fee for this payment.
   *
   * The idempotency key (1-190 printable ASCII characters, per seller) decides whether the buyer is charged twice:
   * - after a network error (`TransportError`) or a 5xx (`ApiServerError`) repeat the call with the same key and the
   *   same data - an already registered payment is returned with `isIdempotentReplay`;
   * - an `ApiError` (HTTP 409) with the code `PAYMENT_IN_PROGRESS` or `PAYMENT_PENDING_RECONCILIATION` means that the
   *   outcome is not known yet - check the payment before you use another key;
   * - a declined payment (`PaymentRejectedError`) is replayed for the same key, so a new attempt needs a new key.
   *
   * The SDK never repeats a request on its own.
   */
  async register(
    ref: string,
    params: RegisterPaymentParams,
    idempotencyKey: string,
    options?: RequestOptions,
  ): Promise<RegisteredPayment> {
    return this.api.execute(
      {
        method: 'POST',
        host: API_PAYMENTS,
        path: '/api/v1_0/payments/register',
        headers: { 'On-Behalf-Of': sellerRef(ref), 'Idempotency-Key': registrationKey(idempotencyKey) },
        body: buildConnectRegisterBody(params),
        parse: (response) => {
          const isReplay = response.getHeader('Idempotent-Replay')?.toLowerCase() === 'true'
          return parseRegisterResponse(response, Currency.PLN, isReplay)
        },
      },
      options,
    )
  }
}
