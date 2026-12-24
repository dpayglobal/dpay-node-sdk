/** Known values of the onboarding status. The list is open - treat an unknown value as "in progress". */
export const OnboardingStatus = {
  /** Draft created, contact not verified. */
  STARTED: 'started',
  IN_PROGRESS: 'in_progress',
  /** Agreement ready, nobody signed yet. */
  AWAITING_SIGNATURE: 'awaiting_signature',
  PARTIALLY_SIGNED: 'partially_signed',
  /** All signatures collected. */
  AGREEMENT_SIGNED: 'agreement_signed',
  /** Waiting for the activation payment. */
  PENDING_TRANSFER: 'pending_transfer',
  /** Account active. */
  COMPLETED: 'completed',
  UNDER_REVIEW: 'under_review',
  /** Blocked, or the relationship has ended (also after `completed`). */
  BLOCKED: 'blocked',
} as const

export type OnboardingStatus = (typeof OnboardingStatus)[keyof typeof OnboardingStatus]

/** What the seller has to do next (`NextAction.type`). The list is open. */
export const NextActionType = {
  CONTINUE_ONBOARDING: 'continue_onboarding',
  SIGN_CONNECT_SELLER_AGREEMENT: 'sign_connect_seller_agreement',
  AWAIT_CONNECT_ACTIVATION: 'await_connect_activation',
} as const

export type NextActionType = (typeof NextActionType)[keyof typeof NextActionType]

/** Role of an invited person. */
export const InvitationRole = {
  REPRESENTATIVE: 'representative',
  BENEFICIAL_OWNER: 'beneficial_owner',
} as const

export type InvitationRole = (typeof InvitationRole)[keyof typeof InvitationRole]

/** Status of an invitation. The list is open. */
export const InvitationStatus = {
  PENDING: 'pending',
  CONTACT_VERIFIED: 'contact_verified',
  IDENTITY_IN_PROGRESS: 'identity_in_progress',
  IDENTITY_VERIFIED: 'identity_verified',
  COMPLETED: 'completed',
  EXPIRED: 'expired',
  CANCELLED: 'cancelled',
} as const

export type InvitationStatus = (typeof InvitationStatus)[keyof typeof InvitationStatus]

/** Type of a file sent with `onboarding.uploadDocument()`. */
export const OnboardingDocumentType = {
  POWER_OF_ATTORNEY: 'power_of_attorney',
  ID_CARD: 'id_card',
  PASSPORT: 'passport',
  BENEFICIAL_OWNER_DOC: 'beneficial_owner_doc',
  KRS: 'krs',
  CEIDG: 'ceidg',
  OTHER: 'other',
} as const

export type OnboardingDocumentType = (typeof OnboardingDocumentType)[keyof typeof OnboardingDocumentType]

/** What the banks of `activation.banks()` are for. */
export const ActivationBankPurpose = {
  ACTIVATION_PAYMENT: 'activation_payment',
  ACCOUNT_OWNERSHIP: 'account_ownership',
} as const

export type ActivationBankPurpose = (typeof ActivationBankPurpose)[keyof typeof ActivationBankPurpose]

/** Kind of the bank login: for a person or for a company. */
export const AccountVariant = { RETAIL: 'retail', COMPANY: 'company' } as const

export type AccountVariant = (typeof AccountVariant)[keyof typeof AccountVariant]

/** `MerchantTransaction.status`. */
export const MerchantTransactionStatus = {
  /** Expired or canceled. */
  CANCELED: -1,
  CREATED: 0,
  PAID: 1,
  PROCESSING: 2,
  CAPTURED: 3,
} as const

export type MerchantTransactionStatus =
  (typeof MerchantTransactionStatus)[keyof typeof MerchantTransactionStatus]

/** `ConnectRefund.status`. The list is open - an unknown value means that the refund is still pending. */
export const ConnectRefundStatus = {
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
  /** Waits for money - see `ConnectRefund.missing`. */
  PENDING_FUNDING: 'pending_funding',
  SUBMITTED: 'submitted',
  PENDING_RECONCILIATION: 'pending_reconciliation',
  RESERVED: 'reserved',
} as const

export type ConnectRefundStatus = (typeof ConnectRefundStatus)[keyof typeof ConnectRefundStatus]

/** `ConnectPayout.status`. The list is open - an unknown value means that the payout is still pending. */
export const ConnectPayoutStatus = {
  SUCCEEDED: 'succeeded',
  SUBMITTED: 'submitted',
  PENDING_RECONCILIATION: 'pending_reconciliation',
  FAILED: 'failed',
} as const

export type ConnectPayoutStatus = (typeof ConnectPayoutStatus)[keyof typeof ConnectPayoutStatus]
