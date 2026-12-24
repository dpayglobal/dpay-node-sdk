import {
  COMMON_OPTIONS,
  type CommonClientOptions,
  type TransportConfig,
  ownOptions,
  transportConfig,
} from '../config.js'
import { ApiKey } from '../internal/api-key.js'

const KNOWN_OPTIONS = ['apiKey', ...COMMON_OPTIONS]

/**
 * Options accepted by `new ConnectClient(...)`. `onRequest` gets `Authorization` redacted, but the bodies and
 * responses of Connect calls carry personal data of sellers and secret links - do not log them as they are.
 */
export interface ConnectClientOptions extends CommonClientOptions {
  /** Partner API key (`dp_live_...` or `dp_test_...`). Never expose it to a browser. */
  apiKey: string
}

export function connectConfig(options: ConnectClientOptions): { apiKey: ApiKey; transport: TransportConfig } {
  const snapshot = ownOptions(options, KNOWN_OPTIONS)
  return {
    apiKey: new ApiKey(Object.hasOwn(snapshot, 'apiKey') ? snapshot.apiKey : undefined),
    transport: transportConfig(snapshot),
  }
}
