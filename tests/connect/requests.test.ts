import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  ConnectClient,
  type ConnectFeeParams,
  Currency,
  DPayClient,
  DPayValueError,
  type DocumentUploadParams,
  Money,
  type RegisterPaymentParams,
} from '../../src/index.js'
import { buildConnectRegisterBody, buildRegisterBody } from '../../src/payment/register-body.js'
import { MockHttpClient } from '../../src/testing.js'

const KEY = 'dp_test_ExampleKey00000000000000000000000001'

const payment = (extra: Partial<RegisterPaymentParams> = {}): RegisterPaymentParams => ({
  amount: Money.pln(10000),
  transactionType: 'transfers',
  urls: { success: 'https://platform.example/ok', fail: 'https://platform.example/fail' },
  ...extra,
})

function connect(body: unknown = {}, status = 200): { client: ConnectClient; http: MockHttpClient } {
  const http = new MockHttpClient()
  http.queueJson(status, body)
  return { client: new ConnectClient({ apiKey: KEY, httpClient: http }), http }
}

describe('on-behalf registration', () => {
  it('sends the fee, without the service and the checksum', () => {
    const body = buildConnectRegisterBody(
      payment({
        connectFee: {
          amount: Money.pln(500),
          allocation: [
            { itemRef: 'item-1', paidAmount: Money.pln(6000), feeGross: Money.pln(300) },
            { itemRef: 'item-2', paidAmount: Money.pln(4000), feeGross: Money.pln(200) },
          ],
        },
      }),
    )
    expect(body).toEqual({
      value: '100.00',
      transactionType: 'transfers',
      url_success: 'https://platform.example/ok',
      url_fail: 'https://platform.example/fail',
      connect: {
        fee_amount_minor: 500,
        fee_allocation: [
          { item_ref: 'item-1', paid_amount_minor: 6000, fee_gross_minor: 300 },
          { item_ref: 'item-2', paid_amount_minor: 4000, fee_gross_minor: 200 },
        ],
      },
    })
  })

  it('sends a zero fee and rejects an empty one', () => {
    expect(buildConnectRegisterBody(payment({ connectFee: { amount: Money.pln(0) } })).connect).toEqual({
      fee_amount_minor: 0,
    })
    for (const connectFee of [{}, { allocation: [] }]) {
      expect(() => buildConnectRegisterBody(payment({ connectFee }))).toThrow(DPayValueError)
    }
  })

  it('leaves the body of the merchant client as it was', () => {
    const params = payment({ description: 'Order 1', reference: 'ORDER-1' })
    expect(buildRegisterBody('MyShop', params)).toEqual({
      service: 'MyShop',
      ...buildConnectRegisterBody(params),
    })
  })

  it('is refused by the merchant client when it carries a fee', async () => {
    const http = new MockHttpClient()
    const dpay = new DPayClient({ service: 'MyShop', secretHash: 'secret123', httpClient: http })
    await expect(dpay.payments.register(payment({ connectFee: { amount: Money.pln(500) } }))).rejects.toThrow(
      'only with ConnectClient',
    )
    expect(http.requests).toHaveLength(0)
  })
})

describe('Connect amounts', () => {
  const eur = Money.of(100, Currency.EUR)
  const pln = Money.pln(100)
  const fee = (connectFee: ConnectFeeParams) => (client: ConnectClient) =>
    client.payments.register('seller-1', payment({ connectFee }), 'key-1')

  it.each([
    ['fee', fee({ amount: eur })],
    ['allocated amount', fee({ allocation: [{ itemRef: 'a', paidAmount: eur, feeGross: pln }] })],
    ['allocated fee', fee({ allocation: [{ itemRef: 'a', paidAmount: pln, feeGross: eur }] })],
    ['refund', (c: ConnectClient) => c.refunds.create('seller-1', { transactionId: 't', amount: eur }, 'k')],
    [
      'item refund',
      (c: ConnectClient) =>
        c.refunds.preview('seller-1', { transactionId: 't', itemRefunds: [{ itemRef: 'a', amount: eur }] }),
    ],
  ])('must be in PLN: %s', async (_name, call) => {
    const { client, http } = connect()
    await expect(call(client)).rejects.toThrow('must be in PLN')
    expect(http.requests).toHaveLength(0)
  })
})

describe('Connect arguments', () => {
  it.each(['seller-1\n', '..', '.', '', 'a/b', 'a b', 5, null])('rejects the reference %j', async (ref) => {
    const { client, http } = connect()
    await expect(client.merchants.get(ref as string)).rejects.toThrow(DPayValueError)
    await expect(client.onboarding.create({ partner_external_ref: ref as string })).rejects.toThrow(
      DPayValueError,
    )
    expect(http.requests).toHaveLength(0)
  })

  it.each([0, -1, 1.5, Number.NaN, '7', 2 ** 53])('rejects the ID %j', async (id) => {
    const { client, http } = connect()
    await expect(client.invitations.cancel('seller-1', id as number)).rejects.toThrow(DPayValueError)
    expect(http.requests).toHaveLength(0)
  })

  it('trims only what the API trims in a registration key', async () => {
    const { client, http } = connect({ msg: 'https://pay.example/1', status: true, transactionId: 't' })
    await client.payments.register('seller-1', payment(), ' order 1 ')
    expect(http.lastRequest.headers['Idempotency-Key']).toBe('order 1')
    for (const key of ['\u00a0order-1', 'ż', ' ', undefined, 'a\nb']) {
      await expect(client.payments.register('seller-1', payment(), key as string)).rejects.toThrow(
        'Idempotency key',
      )
    }
  })

  it('does not trim a refund or a payout key', async () => {
    const { client } = connect()
    for (const key of ['key-1\n', ' key-1', 'a'.repeat(101), '', undefined]) {
      await expect(client.payouts.create('seller-1', key as string)).rejects.toThrow('Idempotency key')
    }
  })

  it('rejects unknown query parameters', async () => {
    const { client } = connect()
    const params = { per_page: 5 } as object
    await expect(client.merchants.list(params)).rejects.toThrow('Unknown parameter "per_page"')
  })

  it('rejects segment data that are not an object', async () => {
    const { client } = connect()
    for (const data of [null, undefined, [], 'x']) {
      await expect(client.onboarding.updateCompany('seller-1', data as object)).rejects.toThrow(
        'data must be an object',
      )
    }
  })
})

describe('Connect bodies', () => {
  it('sends null and leaves out undefined in segment data', async () => {
    const { client, http } = connect()
    const data = { apartment_number: null, voivodeship: undefined } as object
    await client.onboarding.updateCompany('seller-1', data)
    expect(http.lastRequest.body).toBe('{"apartment_number":null}')
  })

  it('serializes a refund', async () => {
    const { client, http } = connect({ preview: { can_request: true } })
    await client.refunds.preview('seller-1', {
      transactionId: 'tx',
      amount: Money.pln(2550),
      reason: 'Zwrot towaru',
      itemRefunds: [{ itemRef: 'item-1', amount: Money.pln(2550) }],
    })
    expect(http.lastRequestBody).toEqual({
      transaction_id: 'tx',
      value: '25.50',
      reason: 'Zwrot towaru',
      item_refunds: [{ item_ref: 'item-1', amount_minor: 2550 }],
    })
  })

  it('encodes the content of a document', async () => {
    const file = Buffer.from('xx%PDF\0xx')
    const { client, http } = connect({ document_id: 3 })
    await client.onboarding.uploadDocument('seller-1', {
      documentType: 'krs',
      subject: 'company',
      filename: 'krs.pdf',
      // A view of a larger buffer - only its own bytes may be sent
      content: new Uint8Array(file.buffer, file.byteOffset + 2, 5),
    })
    expect(http.lastRequestBody).toEqual({
      document_type: 'krs',
      subject: 'company',
      filename: 'krs.pdf',
      content_base64: 'JVBERgA=',
    })
  })

  it('rejects document content that is not bytes', async () => {
    const { client } = connect()
    const document = { documentId: 7, filename: 'a.pdf', content: 'JVBERg==' }
    await expect(
      client.onboarding.uploadDocument('seller-1', document as unknown as DocumentUploadParams),
    ).rejects.toThrow('raw bytes')
  })
})

describe('Connect over HTTP', () => {
  const received: Array<{
    method: string | undefined
    headers: NodeJS.Dict<string | string[]>
    body: string
  }> = []
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(chunk as Buffer)
    received.push({
      method: request.method,
      headers: request.headers,
      body: Buffer.concat(chunks).toString('utf8'),
    })
    response.setHeader('Content-Type', 'application/json')
    response.end('{"id":1,"ref":"seller-1","status":"in_progress"}')
  })
  let client: ConnectClient

  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address() as AddressInfo
    client = new ConnectClient({ apiKey: KEY, baseUrls: { panel: `http://127.0.0.1:${port}` } })
  })

  afterAll(() => {
    server.close()
  })

  it('sends PATCH with a body and DELETE without one through the default client', async () => {
    await client.onboarding.updateCompany('seller-1', { city: 'Łódź' })
    expect((await client.onboarding.removeBeneficiary('seller-1', 'uuid-1')).ref).toBe('seller-1')

    expect(received.map(({ method, body }) => [method, body])).toEqual([
      ['PATCH', '{"city":"Łódź"}'],
      ['DELETE', ''],
    ])
    for (const { headers } of received) expect(headers.authorization).toBe(`Bearer ${KEY}`)
    expect(received[1]?.headers).not.toHaveProperty('content-type')
  })
})
