import { DPayValueError } from '../errors.js'
import type { OnboardingDocumentType } from './enums.js'

/*
 * Data of the onboarding endpoints, named by the API fields and sent exactly as given: an absent key is not sent, null
 * is sent as null. The API validates them and answers with `InvalidRequestError` (`fieldErrors`).
 */

/** Data of `onboarding.create()`. */
export interface NewOnboardingData {
  /** Your own reference of the seller: at most 128 letters, digits, `.`, `_`, `-`. */
  partner_external_ref: string
  first_name?: string
  last_name?: string
  email?: string
  /** 9 digits without a country prefix. */
  phone?: string
  /** Channel key; needed only when you have several channels. */
  channel?: string | null
  /** IDs of the accepted consents (`Consent.id`). */
  consents?: readonly number[]
}

/** Main address of a segment. */
export interface AddressData {
  street?: string
  street_number?: string
  apartment_number?: string | null
  postal_code?: string
  city?: string
  voivodeship?: string | null
  country_code?: string
}

/** Data of `onboarding.updateCompany()`. */
export interface CompanyData extends AddressData {
  /** False makes the seller a natural person and clears the company data. */
  has_nip?: boolean
  nip?: string
  company_name?: string
  registration_type?: number
  company_has_other_correspondence_address?: boolean | null
  company_correspondence_street?: string
  company_correspondence_street_number?: string
  company_correspondence_apartment_number?: string | null
  company_correspondence_postal_code?: string
  company_correspondence_city?: string
  company_correspondence_voivodeship?: string | null
  company_correspondence_country_code?: string
}

/** Data of `onboarding.updateBankAccount()`: the payout account and the business profile. */
export interface BankAccountData {
  account_number?: string
  no_website?: boolean | null
  url_address?: string | null
  /** In whole PLN. */
  turnover?: number
  /** In whole PLN. */
  avg_transaction_value?: number
  monthly_transactions?: number
  relationship_purpose?: boolean
  shop_industry_id?: number
  shop_industry_description?: string | null
  no_activity_code?: boolean | null
  main_activity_code?: string | null
  main_activity_description?: string | null
}

/** Fields shared by `IdentityData` and `BeneficiaryData`. */
export interface PersonData extends AddressData {
  pesel?: string
  document_issuing_country?: string
  document_serial?: string
  country_of_birth?: string
  citizenships?: readonly string[]
  has_other_registered_address?: boolean
  registered_street?: string
  registered_street_number?: string
  registered_apartment_number?: string | null
  registered_postal_code?: string
  registered_city?: string
  registered_voivodeship?: string | null
  registered_country_code?: string
  has_other_correspondence_address?: boolean
  correspondence_street?: string
  correspondence_street_number?: string
  correspondence_apartment_number?: string | null
  correspondence_postal_code?: string
  correspondence_city?: string
  correspondence_voivodeship?: string | null
  correspondence_country_code?: string
}

/** Data of `onboarding.updateIdentity()`. */
export interface IdentityData extends PersonData {
  /** 1 national ID card, 2 residence card, 3 passport (4 in `BeneficiaryData`). */
  document_type?: number
  document_issuer?: string
  /** `Y-m-d`; in `BeneficiaryData` the field is `document_expiration`. */
  document_expiration_date?: string
}

/** Data of `onboarding.addBeneficiary()`. */
export interface BeneficiaryData extends PersonData {
  first_name?: string
  last_name?: string
  pep?: boolean
  /** 1 national ID card, 4 passport (3 in `IdentityData`). */
  document_type?: number
  /** `Y-m-d`; in `IdentityData` the field is `document_expiration_date`. */
  document_expiration?: string
  wealth_sources?: readonly string[]
  wealth_sources_other?: string | null
  bo_basis?: string | null
  bo_ownership_percent?: number | null
  bo_control_path?: string | null
  control_rights?: readonly string[] | null
  control_rights_note?: string | null
}

/** Document for `onboarding.uploadDocument()`: PDF, PNG, JPG or TIFF, up to 5 MB. */
export type DocumentUploadParams = GeneralDocumentParams | RegulatedDocumentParams

interface DocumentFile {
  /** With the extension - it decides the file type. */
  filename: string
  /** Raw bytes of the file (`Buffer`, `Uint8Array`), not base64. */
  content: Uint8Array
}

export interface GeneralDocumentParams extends DocumentFile {
  documentType: OnboardingDocumentType | (string & {})
  /** Whom or what the document concerns, up to 64 characters. */
  subject: string
  documentId?: never
}

/** A document required for a regulated activity. */
export interface RegulatedDocumentParams extends DocumentFile {
  /** ID of the required document, received from dpay (not `UploadedDocument.documentId`). */
  documentId: number
  documentType?: never
  subject?: never
}

export function serializeDocument(document: DocumentUploadParams): Record<string, unknown> {
  const { filename, content } = document
  if (!(content instanceof Uint8Array)) {
    throw new DPayValueError('content must be the raw bytes of the file (Buffer or Uint8Array)')
  }
  const classification =
    document.documentId === undefined
      ? { document_type: document.documentType, subject: document.subject }
      : { document_id: document.documentId }
  const bytes = Buffer.from(content.buffer, content.byteOffset, content.byteLength)
  return { ...classification, filename, content_base64: bytes.toString('base64') }
}
