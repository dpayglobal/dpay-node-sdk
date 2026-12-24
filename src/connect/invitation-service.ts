import type { RequestOptions } from '../config.js'
import { pathId, sellerRef } from '../internal/connect-input.js'
import type { HttpTransport } from '../internal/transport.js'
import type { InvitationRole } from './enums.js'
import { objects } from './fields.js'
import { type Invitation, parseInvitation } from './onboarding-models.js'
import { deleteOperation, getOperation, writeOperation } from './partner-api.js'

/** Data of `invitations.create()`, named by the API fields and sent exactly as given. */
export interface InvitationData {
  role?: InvitationRole | (string & {})
  first_name?: string
  last_name?: string
  email?: string
  /** 9 digits without a country prefix. */
  phone?: string
  /** Your own reference of the invitation; with it a repeated call does not invite again. */
  external_ref?: string | null
  /** `UploadedDocument.documentId` of the power of attorney. */
  power_of_attorney_document_id?: number | null
}

/** Invitations of the other representatives and beneficial owners of a company. */
export class InvitationService {
  private readonly api: HttpTransport

  constructor(api: HttpTransport) {
    this.api = api
  }

  /**
   * Invites a person by e-mail and SMS. With your own `external_ref` a repeated call returns the existing invitation
   * (also a canceled or expired one) and sends nothing; without it every call invites again.
   */
  async create(ref: string, data: InvitationData, options?: RequestOptions): Promise<Invitation> {
    return this.api.execute(writeOperation('POST', path(ref), data, parseInvitation), options)
  }

  /** All invitations of the onboarding, oldest first. */
  async list(ref: string, options?: RequestOptions): Promise<readonly Invitation[]> {
    const parse = (data: Record<string, unknown>) => objects(data, 'invitations', parseInvitation)
    return this.api.execute(getOperation(path(ref), parse), options)
  }

  /**
   * Sends the invitation again and extends it. At most once a minute: earlier the API answers with a `RateLimitError`
   * without `retryAfter`.
   */
  async resend(ref: string, id: number, options?: RequestOptions): Promise<Invitation> {
    return this.api.execute(
      writeOperation('POST', `${path(ref)}/${pathId(id)}/resend`, {}, parseInvitation),
      options,
    )
  }

  async cancel(ref: string, id: number, options?: RequestOptions): Promise<Invitation> {
    return this.api.execute(deleteOperation(`${path(ref)}/${pathId(id)}`, parseInvitation), options)
  }
}

function path(ref: string): string {
  return `/onboarding/${sellerRef(ref)}/invitations`
}
