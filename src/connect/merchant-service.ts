import type { RequestOptions } from '../config.js'
import { pathId, sellerRef } from '../internal/connect-input.js'
import type { HttpTransport } from '../internal/transport.js'
import { type CursorPage, iteratePages, listOperation } from './cursor-page.js'
import {
  type AccountFrame,
  type Merchant,
  type MerchantDetails,
  type MerchantTransaction,
  type Settlement,
  type SettlementDetails,
  parseAccountFrame,
  parseMerchant,
  parseMerchantDetails,
  parseMerchantTransaction,
  parseSettlement,
  parseSettlementDetails,
} from './merchant-models.js'
import { type CursorParams, getOperation, withQuery } from './partner-api.js'

/** Page of the payments in `merchants.settlement()`. */
export interface SettlementParams {
  /** Page number, from 1. */
  page?: number
  /** Page size, up to 500 (the API defaults to 100). */
  perPage?: number
}

/**
 * Accounts of your sellers: balance, ledger, settlements. Needs the seller's authorization - without it the API answers
 * with `AccessDeniedError`.
 */
export class MerchantService {
  private readonly api: HttpTransport

  constructor(api: HttpTransport) {
    this.api = api
  }

  /** One page of sellers you onboarded, newest first. Sellers linked with an existing dpay account are not listed. */
  async list(params: CursorParams = {}, options?: RequestOptions): Promise<CursorPage<Merchant>> {
    return this.api.execute(listOperation('/merchants', params, parseMerchant), options)
  }

  /**
   * Iterates over all sellers page by page, newest first.
   *
   * ```js
   * for await (const merchant of connect.merchants.iterate()) { ... }
   * ```
   */
  iterate(params: CursorParams = {}, options?: RequestOptions): AsyncGenerator<Merchant, void> {
    return iteratePages(params, (page) => this.list(page, options))
  }

  async get(ref: string, options?: RequestOptions): Promise<MerchantDetails> {
    return this.api.execute(getOperation(path(ref), parseMerchantDetails), options)
  }

  /**
   * One page of the seller's ledger, newest first: payments and, for sellers you onboarded, also refunds, captures and
   * balance charges (see `MerchantTransaction`).
   */
  async transactions(
    ref: string,
    params: CursorParams = {},
    options?: RequestOptions,
  ): Promise<CursorPage<MerchantTransaction>> {
    return this.api.execute(
      listOperation(`${path(ref)}/transactions`, params, parseMerchantTransaction),
      options,
    )
  }

  /** Iterates over the whole ledger of the seller page by page, newest first. */
  iterateTransactions(
    ref: string,
    params: CursorParams = {},
    options?: RequestOptions,
  ): AsyncGenerator<MerchantTransaction, void> {
    return iteratePages(params, (page) => this.transactions(ref, page, options))
  }

  /**
   * One page of settlements, newest first. For a linked seller `settlements()`, `settlement()` and `accountFrame()`
   * throw an `ApiError` (HTTP 409) with the `errorCode` `CONNECT_ACCOUNTING_NOT_READY`.
   */
  async settlements(
    ref: string,
    params: CursorParams = {},
    options?: RequestOptions,
  ): Promise<CursorPage<Settlement>> {
    return this.api.execute(listOperation(`${path(ref)}/settlements`, params, parseSettlement), options)
  }

  /** Iterates over all settlements of the seller page by page, newest first. */
  iterateSettlements(
    ref: string,
    params: CursorParams = {},
    options?: RequestOptions,
  ): AsyncGenerator<Settlement, void> {
    return iteratePages(params, (page) => this.settlements(ref, page, options))
  }

  /** One settlement with a page of its payments. Unlike the lists it is paged by number. */
  async settlement(
    ref: string,
    id: number,
    params: SettlementParams = {},
    options?: RequestOptions,
  ): Promise<SettlementDetails> {
    const names = { page: 'page', perPage: 'per_page' }
    const url = withQuery(`${path(ref)}/settlements/${pathId(id)}`, params, names)
    return this.api.execute(getOperation(url, parseSettlementDetails), options)
  }

  /** Mints a new address of the embedded account view; call it each time you render the page. */
  async accountFrame(ref: string, options?: RequestOptions): Promise<AccountFrame> {
    return this.api.execute(getOperation(`${path(ref)}/account-frame`, parseAccountFrame), options)
  }
}

function path(ref: string): string {
  return `/merchants/${sellerRef(ref)}`
}
