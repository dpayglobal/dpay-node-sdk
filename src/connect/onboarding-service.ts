import type { RequestOptions } from '../config.js'
import { assertNewRef, dataObject, pathSegment, sellerRef } from '../internal/connect-input.js'
import type { HttpTransport } from '../internal/transport.js'
import { type CursorPage, iteratePages, listOperation } from './cursor-page.js'
import {
  type AddedBeneficiary,
  type Onboarding,
  type OnboardingDetails,
  type OnboardingFinalization,
  type OnboardingRepresentation,
  type UploadedDocument,
  parseAddedBeneficiary,
  parseOnboarding,
  parseOnboardingDetails,
  parseOnboardingFinalization,
  parseOnboardingRepresentation,
  parseUploadedDocument,
} from './onboarding-models.js'
import {
  type BankAccountData,
  type BeneficiaryData,
  type CompanyData,
  type DocumentUploadParams,
  type IdentityData,
  type NewOnboardingData,
  serializeDocument,
} from './onboarding-params.js'
import { type CursorParams, deleteOperation, getOperation, writeOperation } from './partner-api.js'

/**
 * Onboarding of a seller: create a draft, fill in the data segments, then finalize and send the seller to
 * `nextAction.url`.
 *
 * Segment data are objects named by the API fields and sent exactly as given. The API validates them and answers with
 * `InvalidRequestError` (`fieldErrors`). Every update replaces the whole segment, so send all its fields each time.
 */
export class OnboardingService {
  private readonly api: HttpTransport

  constructor(api: HttpTransport) {
    this.api = api
  }

  /**
   * Creates a draft. Repeating the same call after a network error ends with a validation error on `email`, because the
   * address is already taken - check with `get()` first and create again only after `NotFoundError`.
   */
  async create(data: NewOnboardingData, options?: RequestOptions): Promise<Onboarding> {
    assertNewRef(dataObject(data).partner_external_ref)
    return this.api.execute(writeOperation('POST', '/onboarding', data, parseOnboarding), options)
  }

  async get(ref: string, options?: RequestOptions): Promise<OnboardingDetails> {
    return this.api.execute(getOperation(path(ref), parseOnboardingDetails), options)
  }

  /** One page of onboardings, newest first. */
  async list(params: CursorParams = {}, options?: RequestOptions): Promise<CursorPage<Onboarding>> {
    return this.api.execute(listOperation('/onboarding', params, parseOnboarding), options)
  }

  /**
   * Iterates over all onboardings page by page, newest first.
   *
   * ```js
   * for await (const onboarding of connect.onboarding.iterate()) { ... }
   * ```
   */
  iterate(params: CursorParams = {}, options?: RequestOptions): AsyncGenerator<Onboarding, void> {
    return iteratePages(params, (page) => this.list(page, options))
  }

  /** Checks what is missing and returns the next step. It changes nothing and can be repeated in every state. */
  async finalize(ref: string, options?: RequestOptions): Promise<OnboardingFinalization> {
    return this.api.execute(
      writeOperation('POST', `${path(ref)}/finalize`, {}, parseOnboardingFinalization),
      options,
    )
  }

  /** Company data. With `has_nip: false` the seller becomes a natural person and company data are cleared. */
  async updateCompany(ref: string, data: CompanyData, options?: RequestOptions): Promise<Onboarding> {
    return this.api.execute(writeOperation('PATCH', `${path(ref)}/company`, data, parseOnboarding), options)
  }

  /** Payout account and business profile. Set the company segment first. */
  async updateBankAccount(ref: string, data: BankAccountData, options?: RequestOptions): Promise<Onboarding> {
    return this.api.execute(
      writeOperation('PATCH', `${path(ref)}/bank-account`, data, parseOnboarding),
      options,
    )
  }

  /** Identity of a natural person or a sole trader (not of a company representative). */
  async updateIdentity(ref: string, data: IdentityData, options?: RequestOptions): Promise<Onboarding> {
    return this.api.execute(writeOperation('PATCH', `${path(ref)}/identity`, data, parseOnboarding), options)
  }

  /** Whether the person who fills in the onboarding may represent the company. Companies only. */
  async updateRepresentation(
    ref: string,
    isRepresentative: boolean,
    options?: RequestOptions,
  ): Promise<OnboardingRepresentation> {
    const data = { is_representative: isRepresentative }
    return this.api.execute(
      writeOperation('PATCH', `${path(ref)}/representation`, data, parseOnboardingRepresentation),
      options,
    )
  }

  /** Stores a document. Every call stores another file - do not repeat it blindly. */
  async uploadDocument(
    ref: string,
    document: DocumentUploadParams,
    options?: RequestOptions,
  ): Promise<UploadedDocument> {
    const data = serializeDocument(document)
    return this.api.execute(
      writeOperation('POST', `${path(ref)}/documents`, data, parseUploadedDocument),
      options,
    )
  }

  /**
   * Adds a beneficial owner of a company. The same PESEL replaces the entry, so the call can be repeated. Store
   * `beneficiaryUuid` of the result.
   */
  async addBeneficiary(
    ref: string,
    data: BeneficiaryData,
    options?: RequestOptions,
  ): Promise<AddedBeneficiary> {
    return this.api.execute(
      writeOperation('POST', `${path(ref)}/beneficiaries`, data, parseAddedBeneficiary),
      options,
    )
  }

  /** `uuid` is `AddedBeneficiary.beneficiaryUuid`. */
  async removeBeneficiary(ref: string, uuid: string, options?: RequestOptions): Promise<Onboarding> {
    return this.api.execute(
      deleteOperation(`${path(ref)}/beneficiaries/${pathSegment(uuid, 'uuid')}`, parseOnboarding),
      options,
    )
  }
}

function path(ref: string): string {
  return `/onboarding/${sellerRef(ref)}`
}
