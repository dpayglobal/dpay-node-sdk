import { FetchHttpClient } from '../http/fetch-client.js'
import { HttpTransport } from '../internal/transport.js'
import { SDK_VERSION } from '../version.js'
import { ActivationService } from './activation-service.js'
import { type ConnectClientOptions, connectConfig } from './config.js'
import { ConsentService } from './consent-service.js'
import { InvitationService } from './invitation-service.js'
import { MerchantService } from './merchant-service.js'
import { OnboardingService } from './onboarding-service.js'
import { ConnectPaymentService } from './payment-service.js'
import { ConnectPayoutService } from './payout-service.js'
import { ConnectRefundService } from './refund-service.js'

/**
 * Client of dpay Connect: a platform (partner) onboards sellers and operates on their behalf with its own API key.
 * It is separate from `DPayClient`, because a partner has no service name and no Secret Hash.
 *
 * Every seller is addressed by your own reference (`ref`: letters, digits, `.`, `_`, `-`). Keep references unique
 * across all your channels. The mode (sandbox or live) follows the partner account, not the key prefix.
 */
export class ConnectClient {
  /** Version of this SDK. */
  readonly VERSION = SDK_VERSION
  /** Consents a new seller has to accept. */
  readonly consents: ConsentService
  /** Create sellers and fill in their data. */
  readonly onboarding: OnboardingService
  /** Invite the other representatives and beneficial owners of a company. */
  readonly invitations: InvitationService
  /** Activation payment of a new seller and the check of the account owner. */
  readonly activation: ActivationService
  /** Balances, transactions, settlements and the embedded account view of sellers. */
  readonly merchants: MerchantService
  /** Register payments on behalf of a seller. */
  readonly payments: ConnectPaymentService
  /** Refund payments registered on behalf of a seller. */
  readonly refunds: ConnectRefundService
  /** Pay out the balance of a seller. */
  readonly payouts: ConnectPayoutService

  /** Validates `options` eagerly - before any network call. Defaults to `FetchHttpClient`, like `DPayClient`. */
  constructor(options: ConnectClientOptions) {
    const { apiKey, transport } = connectConfig(options)
    const api = new HttpTransport(transport, transport.httpClient ?? new FetchHttpClient(), apiKey)

    this.consents = new ConsentService(api)
    this.onboarding = new OnboardingService(api)
    this.invitations = new InvitationService(api)
    this.activation = new ActivationService(api)
    this.merchants = new MerchantService(api)
    this.payments = new ConnectPaymentService(api)
    this.refunds = new ConnectRefundService(api)
    this.payouts = new ConnectPayoutService(api)
  }
}
