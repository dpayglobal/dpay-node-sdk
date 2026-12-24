import type { RequestOptions } from '../config.js'
import { PANEL } from '../internal/base-urls.js'
import { operationKey, sellerRef } from '../internal/connect-input.js'
import { mapError } from '../internal/error-mapper.js'
import { unexpectedResponse } from '../internal/operation.js'
import type { HttpTransport } from '../internal/transport.js'
import { record } from '../payment/models.js'
import { PARTNER_API } from './partner-api.js'
import { type ConnectPayoutResult, parseConnectPayoutResult } from './payout-models.js'

/** Payouts of the balance of a seller. */
export class ConnectPayoutService {
  private readonly api: HttpTransport

  constructor(api: HttpTransport) {
    this.api = api
  }

  /**
   * Orders a payout of the whole available balance to the seller's account on file. The key has 1-100 characters:
   * letters, digits, `_`, `.`, `:`, `-`; it is unique across all your sellers.
   *
   * A failed payout is returned, not thrown - check `isFailed`. After a network error (`TransportError`) or a 5xx repeat
   * the call with the same key: when the seller's channel has Connect terms, the same payout is returned with its
   * current status. Other sellers have no such protection - the API ignores the key there, and a repeat after the first
   * payout has finished orders another one. A new attempt after a failed payout needs a new key. The SDK never repeats
   * a request on its own.
   */
  async create(ref: string, idempotencyKey: string, options?: RequestOptions): Promise<ConnectPayoutResult> {
    return this.api.execute(
      {
        method: 'POST',
        host: PANEL,
        path: `${PARTNER_API}/merchants/${sellerRef(ref)}/payouts`,
        headers: { 'Idempotency-Key': operationKey(idempotencyKey) },
        body: {},
        raiseForStatus: false,
        parse: (response) => {
          const data = record(response.decodeJson()) ?? {}
          // A failed payout (409) has an object under `payout`; an error has `false` there, or no such key
          const isFailedPayout = response.status === 409 && record(data.payout) !== null
          if (response.status >= 400 && !isFailedPayout) throw mapError(response)
          if (typeof data.status !== 'string')
            throw unexpectedResponse('Unexpected payout response', response)
          return parseConnectPayoutResult(data)
        },
      },
      options,
    )
  }
}
