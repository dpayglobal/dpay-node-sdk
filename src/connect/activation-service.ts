import type { RequestOptions } from '../config.js'
import { sellerRef } from '../internal/connect-input.js'
import type { HttpTransport } from '../internal/transport.js'
import type { AccountVariant, ActivationBankPurpose } from './enums.js'
import { objects } from './fields.js'
import {
  type ActivationBank,
  type ActivationPayment,
  type ActivationStatus,
  type OwnerVerification,
  parseActivationBank,
  parseActivationPayment,
  parseActivationStatus,
  parseOwnerVerification,
} from './onboarding-models.js'
import { getOperation, withQuery, writeOperation } from './partner-api.js'

export interface ActivationBanksParams {
  /** What the banks are for; the API defaults to the activation payment. */
  purpose?: ActivationBankPurpose
}

export interface ActivationStatusParams {
  /** Promo code to preview the price with; an unknown code is ignored. */
  promo?: string
}

/** Data of `activation.start()`, named by the API fields and sent exactly as given. */
export interface ActivationData {
  /** `ActivationBank.bankId`. */
  bank_id?: string
  account_variant?: AccountVariant | null
  promo_code?: string | null
}

/** Data of `activation.verifyOwner()`, named by the API fields and sent exactly as given. */
export interface OwnerVerificationData {
  /** `ActivationBank.bankId`. */
  bank_id?: string | null
  account_variant?: AccountVariant | null
}

/**
 * Activation payment of a new seller and the check of the account owner. When the API answers 503 (`ApiServerError`),
 * send the seller to `nextAction.url` of the onboarding instead.
 */
export class ActivationService {
  private readonly api: HttpTransport

  constructor(api: HttpTransport) {
    this.api = api
  }

  /** Banks for the activation payment, or for `verifyOwner()` with the purpose `account_ownership`. */
  async banks(
    ref: string,
    params: ActivationBanksParams = {},
    options?: RequestOptions,
  ): Promise<readonly ActivationBank[]> {
    const url = withQuery(`${path(ref)}/banks`, params, { purpose: 'purpose' })
    const parse = (data: Record<string, unknown>) => objects(data, 'data', parseActivationBank)
    return this.api.execute(getOperation(url, parse), options)
  }

  /**
   * Starts the activation payment. A repeated call resumes the open attempt (and then ignores another bank or promo
   * code), so it does not charge twice.
   */
  async start(ref: string, data: ActivationData, options?: RequestOptions): Promise<ActivationPayment> {
    return this.api.execute(writeOperation('POST', path(ref), data, parseActivationPayment), options)
  }

  async status(
    ref: string,
    params: ActivationStatusParams = {},
    options?: RequestOptions,
  ): Promise<ActivationStatus> {
    return this.api.execute(
      getOperation(withQuery(path(ref), params, { promo: 'promo' }), parseActivationStatus),
      options,
    )
  }

  /**
   * Starts a check of the account owner at the bank. Every call opens a new session. Without `data` the bank and the
   * variant of the activation payment are used.
   */
  async verifyOwner(
    ref: string,
    data: OwnerVerificationData = {},
    options?: RequestOptions,
  ): Promise<OwnerVerification> {
    return this.api.execute(
      writeOperation('POST', `${path(ref)}/verify-owner`, data, parseOwnerVerification),
      options,
    )
  }
}

function path(ref: string): string {
  return `/onboarding/${sellerRef(ref)}/activation`
}
