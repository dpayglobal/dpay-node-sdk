import type { RequestOptions } from '../config.js'
import { PANEL } from '../internal/base-urls.js'
import { assertPln, operationKey, sellerRef } from '../internal/connect-input.js'
import { mapError } from '../internal/error-mapper.js'
import { decodeRecordOrFail, unexpectedResponse } from '../internal/operation.js'
import type { HttpTransport } from '../internal/transport.js'
import type { Money } from '../money.js'
import { record } from '../payment/models.js'
import {
  type ConnectRefund,
  type ConnectRefundPreview,
  parseConnectRefund,
  parseConnectRefundPreview,
} from './refund-models.js'

/** Refund of an on-behalf payment, for `refunds.create()` and `refunds.preview()`. Amounts in PLN. */
export interface ConnectRefundParams {
  /** `RegisteredPayment.transactionId`. */
  transactionId: string
  /** Without it everything not refunded yet is refunded. */
  amount?: Money
  /** Up to 255 characters. */
  reason?: string
  /** Splits the refund between items; needed when your terms refund the fee per item. */
  itemRefunds?: readonly ConnectItemRefund[]
}

/** One item of `ConnectRefundParams.itemRefunds`. */
export interface ConnectItemRefund {
  /** The `itemRef` given in `connectFee.allocation` of the registration. */
  itemRef: string
  amount: Money
}

/**
 * Refunds of payments registered on behalf of a seller. As of this version the API executes them only in the sandbox;
 * for a live payment it answers with `InvalidRequestError` and the code `CONNECT_LIVE_REFUND_NOT_READY`.
 */
export class ConnectRefundService {
  private readonly api: HttpTransport

  constructor(api: HttpTransport) {
    this.api = api
  }

  /**
   * Orders a refund, or returns the current state of the one ordered with this key. The key has 1-100 characters
   * (letters, digits, `_`, `.`, `:`, `-`) and must be unique across all your sellers.
   *
   * A failed refund is returned, not thrown - check `isFailed`. While it is pending, after a network error
   * (`TransportError`) and after a 5xx repeat the call with the same key and the same parameters. A changed amount or
   * reason under the same key is a conflict (`REFUND_IDEMPOTENCY_CONFLICT`), and leaving the amount out is not the same
   * as giving the full amount. The SDK never repeats a request on its own.
   */
  async create(
    ref: string,
    params: ConnectRefundParams,
    idempotencyKey: string,
    options?: RequestOptions,
  ): Promise<ConnectRefund> {
    return this.api.execute(
      {
        method: 'POST',
        host: PANEL,
        path: '/api/v1/pbl/refund',
        headers: { 'On-Behalf-Of': sellerRef(ref), 'Idempotency-Key': operationKey(idempotencyKey) },
        body: refundBody(params),
        raiseForStatus: false,
        parse: (response) => {
          const data = record(response.decodeJson())
          // The outcome of a refund, also a failed one (409), has an object under `refund`; an error has `false` there
          if (data !== null && record(data.refund) !== null) {
            if (response.status < 300 || response.status === 409) return parseConnectRefund(data)
          }
          if (response.status >= 400) throw mapError(response)
          throw unexpectedResponse('Unexpected refund response', response)
        },
      },
      options,
    )
  }

  /** Shows how the refund would be financed, without ordering it. */
  async preview(
    ref: string,
    params: ConnectRefundParams,
    options?: RequestOptions,
  ): Promise<ConnectRefundPreview> {
    return this.api.execute(
      {
        method: 'POST',
        host: PANEL,
        path: '/api/v1/pbl/check-refund-availability',
        headers: { 'On-Behalf-Of': sellerRef(ref) },
        body: refundBody(params),
        parse: (response) => {
          const data = decodeRecordOrFail(response)
          if (record(data.preview) === null) {
            throw unexpectedResponse('Unexpected refund preview response', response)
          }
          return parseConnectRefundPreview(data)
        },
      },
      options,
    )
  }
}

function refundBody(params: ConnectRefundParams): Record<string, unknown> {
  const body: Record<string, unknown> = { transaction_id: params.transactionId }
  if (params.amount !== undefined) body.value = assertPln(params.amount, 'Refund amount').toDecimal()
  if (params.reason !== undefined) body.reason = params.reason
  if (params.itemRefunds !== undefined && params.itemRefunds.length > 0) {
    body.item_refunds = params.itemRefunds.map((item) => ({
      item_ref: item.itemRef,
      amount_minor: assertPln(item.amount, 'Item refund amount').minor,
    }))
  }
  return body
}
