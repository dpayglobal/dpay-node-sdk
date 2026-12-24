import type { Config } from '../config.js'
import type { HttpClient } from '../http/types.js'
import { ChecksumCalculator } from './checksum.js'
import { HttpTransport } from './transport.js'

/** Requests of the merchant client: the transport plus the service name and the checksum they are signed with. */
export class ApiRequestor extends HttpTransport {
  readonly service: string
  readonly checksum: ChecksumCalculator

  constructor(config: Config, httpClient: HttpClient) {
    super(config, httpClient)
    this.service = config.service
    this.checksum = new ChecksumCalculator(config.secretHash)
  }
}
