import type { RequestOptions } from '../config.js'
import type { HttpTransport } from '../internal/transport.js'
import { type ConsentList, parseConsentList } from './onboarding-models.js'
import { getOperation, withQuery } from './partner-api.js'

export interface ListConsentsParams {
  /** Your channel key; needed only when your channels have different consents. */
  channel?: string
}

/** Consents a new seller has to accept. */
export class ConsentService {
  private readonly api: HttpTransport

  constructor(api: HttpTransport) {
    this.api = api
  }

  /** Current consents for new sellers. Show them, then pass the accepted IDs in `consents` of `onboarding.create()`. */
  async list(params: ListConsentsParams = {}, options?: RequestOptions): Promise<ConsentList> {
    const path = withQuery('/consents', params, { channel: 'channel' })
    return this.api.execute(getOperation(path, parseConsentList), options)
  }
}
