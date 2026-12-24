import type { Money } from '../money.js'
import { record, stringOrInt } from '../payment/models.js'
import { objectCurrency } from '../webhook/objects.js'
import type {
  AccountVariant,
  InvitationRole,
  InvitationStatus,
  NextActionType,
  OnboardingStatus,
} from './enums.js'
import { type Data, bool, decimalMoney, int, objectOrNull, objects } from './fields.js'

/** One consent text shown to a new seller. */
export interface Consent {
  /** ID to pass in `consents` of `onboarding.create()`. It changes with every new version of the text. */
  readonly id: number
  /** Stable name, for example `terms`, `privacy`. */
  readonly key: string
  readonly version: string
  readonly required: boolean
  readonly title: string
  readonly contentMarkdown: string
  readonly raw: Record<string, unknown>
}

/** Consents for new sellers, required ones first. */
export interface ConsentList {
  readonly items: readonly Consent[]
  readonly locale: string | null
  /** `business` or `creators`. */
  readonly audience: string | null
  readonly raw: Record<string, unknown>
}

/** What the seller has to do next. */
export interface NextAction {
  readonly type: NextActionType | (string & {})
  /** Onboarding status, or a status of its own for the types other than `continue_onboarding`. */
  readonly status: string
  /** Address to open for the seller; a secret link, do not log it. Null when there is nothing to open. */
  readonly url: string | null
  /** Whether the address may be opened in an iframe on your registered domain. */
  readonly embeddable: boolean
  /** ISO 8601, null when the address does not expire or there is none. */
  readonly expiresAt: string | null
  readonly raw: Record<string, unknown>
}

/** Onboarding of a seller - the fields every onboarding operation returns. */
export interface Onboarding {
  /** dpay account ID. */
  readonly id: number
  /** Your own reference of the seller. */
  readonly ref: string
  /** Channel key. */
  readonly channel: string
  /** The list is open. */
  readonly status: OnboardingStatus | (string & {})
  readonly raw: Record<string, unknown>
}

/** Result of `onboarding.get()`. */
export interface OnboardingDetails extends Onboarding {
  readonly nextAction: NextAction | null
  /** People invited to this onboarding, oldest first. */
  readonly invited: readonly Invitation[]
}

/** Result of `onboarding.finalize()`: what is missing and the next step. */
export interface OnboardingFinalization extends Onboarding {
  readonly nextAction: NextAction | null
  /** Codes of missing data, for example `bank.account_missing`, `documents.required`. The list of codes is open. */
  readonly missing: readonly string[]
  /** The API reports that nothing is missing. */
  readonly isComplete: boolean
}

/** Result of `onboarding.updateRepresentation()`. */
export interface OnboardingRepresentation extends Onboarding {
  /** `solo`, `co_representative` or `proxy`. */
  readonly representationMode: string
  /** Whether other representatives must be invited or a power of attorney uploaded. */
  readonly requiresInvitationOrPoa: boolean
}

/** Result of `onboarding.uploadDocument()`. */
export interface UploadedDocument extends Onboarding {
  /**
   * ID of the stored file, for example for `power_of_attorney_document_id` of an invitation. It is not the ID of a
   * document required for a regulated activity.
   */
  readonly documentId: number
}

/** Result of `onboarding.addBeneficiary()`. */
export interface AddedBeneficiary extends Onboarding {
  /** Store it - the API does not list beneficiaries, and `removeBeneficiary()` needs it. */
  readonly beneficiaryUuid: string
}

/** Invitation of a representative or a beneficial owner of a company. */
export interface Invitation {
  readonly invitationId: number
  readonly role: InvitationRole | (string & {})
  readonly externalRef: string | null
  /** Personal link of the invited person. It contains a secret token - do not log it. */
  readonly hostedUrl: string
  /** The list is open. */
  readonly status: InvitationStatus | (string & {})
  /** ISO 8601. */
  readonly expiresAt: string
  readonly raw: Record<string, unknown>
}

/** Bank available for the activation payment or for the check of the account owner. */
export interface ActivationBank {
  /** `bank_id` of `activation.start()` or `activation.verifyOwner()`. */
  readonly bankId: string
  readonly bankName: string
  readonly logo: string | null
  readonly country: string | null
  readonly supportsSenderAccount: boolean
  readonly supportsSoleTraderOnRetail: boolean
  readonly supportsRetail: boolean
  readonly supportsCompany: boolean
  readonly raw: Record<string, unknown>
}

/** Result of `activation.start()`. */
export interface ActivationPayment {
  /** Address of the bank to open for the seller; null in the sandbox. */
  readonly redirectUrl: string | null
  /** `initiated`, `pending`, in the sandbox `simulated`; the list is open. */
  readonly status: string
  readonly amount: Money
  readonly currency: string
  readonly promoCode: string | null
  /** True in the sandbox: no payment is made and the test account becomes active at once. */
  readonly isSimulated: boolean
  readonly raw: Record<string, unknown>
}

/** Result of `activation.status()`. */
export interface ActivationStatus {
  /** `initiated`, `pending`, `done`; null when there is no current attempt (also after a rejected or canceled one). */
  readonly status: string | null
  readonly isPaid: boolean
  /** Price after the discount. */
  readonly amount: Money
  /** Price without the discount. */
  readonly baseAmount: Money
  readonly promoCode: string | null
  readonly isPromoApplied: boolean
  readonly currency: string
  /** Whether the payment came from the declared account; null when not known. */
  readonly senderAccountMatch: boolean | null
  /** `pending`, `match`, `manual`, `reject`, `failed` or null; the list is open. */
  readonly ownerResult: string | null
  readonly isOwnerConfirmed: boolean
  readonly isActivated: boolean
  readonly bankId: string | null
  readonly suggestedVariant: AccountVariant | (string & {}) | null
  readonly raw: Record<string, unknown>
}

/** Result of `activation.verifyOwner()`. */
export interface OwnerVerification {
  /** Address of the bank to open for the seller. */
  readonly redirectUrl: string | null
  readonly raw: Record<string, unknown>
}

export function parseConsentList(data: Data): ConsentList {
  return Object.freeze({
    items: objects(data, 'data', parseConsent),
    locale: stringOrInt(data, 'locale'),
    audience: stringOrInt(data, 'audience'),
    raw: data,
  })
}

function parseConsent(data: Data): Consent {
  return Object.freeze({
    id: int(data, 'id'),
    key: stringOrInt(data, 'key') ?? '',
    version: stringOrInt(data, 'version') ?? '',
    required: bool(data, 'required'),
    title: stringOrInt(data, 'title') ?? '',
    contentMarkdown: stringOrInt(data, 'content_markdown') ?? '',
    raw: data,
  })
}

export function parseOnboarding(data: Data): Onboarding {
  return Object.freeze(onboardingFields(data))
}

export function parseOnboardingDetails(data: Data): OnboardingDetails {
  return Object.freeze({
    ...onboardingFields(data),
    nextAction: objectOrNull(data, 'next_action', parseNextAction),
    invited: objects(data, 'invited', parseInvitation),
  })
}

export function parseOnboardingFinalization(data: Data): OnboardingFinalization {
  const missing: unknown[] | null = Array.isArray(data.missing) ? data.missing : null
  return Object.freeze({
    ...onboardingFields(data),
    nextAction: objectOrNull(data, 'next_action', parseNextAction),
    missing: Object.freeze((missing ?? []).filter((code): code is string => typeof code === 'string')),
    isComplete: missing?.length === 0,
  })
}

export function parseOnboardingRepresentation(data: Data): OnboardingRepresentation {
  return Object.freeze({
    ...onboardingFields(data),
    representationMode: stringOrInt(data, 'representation_mode') ?? '',
    requiresInvitationOrPoa: bool(data, 'requires_invitation_or_poa'),
  })
}

export function parseUploadedDocument(data: Data): UploadedDocument {
  return Object.freeze({ ...onboardingFields(data), documentId: int(data, 'document_id') })
}

export function parseAddedBeneficiary(data: Data): AddedBeneficiary {
  return Object.freeze({
    ...onboardingFields(data),
    beneficiaryUuid: stringOrInt(data, 'beneficiary_uuid') ?? '',
  })
}

function onboardingFields(data: Data): Onboarding {
  return {
    id: int(data, 'id'),
    ref: stringOrInt(data, 'ref') ?? '',
    channel: stringOrInt(data, 'channel') ?? '',
    status: stringOrInt(data, 'status') ?? '',
    raw: data,
  }
}

function parseNextAction(data: Data): NextAction {
  return Object.freeze({
    type: stringOrInt(data, 'type') ?? '',
    status: stringOrInt(data, 'status') ?? '',
    url: stringOrInt(data, 'url'),
    embeddable: bool(data, 'embeddable'),
    expiresAt: stringOrInt(data, 'expires_at'),
    raw: data,
  })
}

export function parseInvitation(data: Data): Invitation {
  return Object.freeze({
    invitationId: int(data, 'invitation_id'),
    role: stringOrInt(data, 'role') ?? '',
    externalRef: stringOrInt(data, 'external_ref'),
    hostedUrl: stringOrInt(data, 'hosted_url') ?? '',
    status: stringOrInt(data, 'status') ?? '',
    expiresAt: stringOrInt(data, 'expires_at') ?? '',
    raw: data,
  })
}

export function parseActivationBank(data: Data): ActivationBank {
  return Object.freeze({
    bankId: stringOrInt(data, 'bank_id') ?? '',
    bankName: stringOrInt(data, 'bank_name') ?? '',
    logo: stringOrInt(data, 'logo'),
    country: stringOrInt(data, 'country'),
    supportsSenderAccount: bool(data, 'supports_sender_account'),
    supportsSoleTraderOnRetail: bool(data, 'supports_sole_trader_on_retail'),
    supportsRetail: bool(data, 'supports_retail'),
    supportsCompany: bool(data, 'supports_company'),
    raw: data,
  })
}

export function parseActivationPayment(response: Data): ActivationPayment {
  const data = record(response.data) ?? {}
  return Object.freeze({
    redirectUrl: stringOrInt(data, 'redirect_url'),
    status: stringOrInt(data, 'status') ?? '',
    amount: decimalMoney(data, 'amount'),
    currency: objectCurrency(data),
    promoCode: stringOrInt(data, 'promo_code'),
    isSimulated: bool(data, 'simulated'),
    raw: response,
  })
}

export function parseActivationStatus(response: Data): ActivationStatus {
  const data = record(response.data) ?? {}
  const match = data.sender_account_match
  return Object.freeze({
    status: stringOrInt(data, 'status'),
    isPaid: bool(data, 'paid'),
    amount: decimalMoney(data, 'amount'),
    baseAmount: decimalMoney(data, 'base_amount'),
    promoCode: stringOrInt(data, 'promo_code'),
    isPromoApplied: bool(data, 'promo_applied'),
    currency: objectCurrency(data),
    senderAccountMatch: typeof match === 'boolean' ? match : null,
    ownerResult: stringOrInt(data, 'owner_result'),
    isOwnerConfirmed: bool(data, 'owner_confirmed'),
    isActivated: bool(data, 'activated'),
    bankId: stringOrInt(data, 'bank_id'),
    suggestedVariant: stringOrInt(data, 'suggested_variant'),
    raw: response,
  })
}

export function parseOwnerVerification(response: Data): OwnerVerification {
  return Object.freeze({
    redirectUrl: stringOrInt(record(response.data) ?? {}, 'redirect_url'),
    raw: response,
  })
}
