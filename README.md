# dpay Node.js SDK

Oficjalna biblioteka Node.js do integracji z API płatności [dpay.pl](https://dpay.pl).

## Wymagania

- Node.js 20 lub nowszy
- Zero zależności runtime
- Typy TypeScript dołączone do paczki - osobny pakiet `@types/*` nie jest potrzebny

## Instalacja

```bash
npm install @dpayglobal/dpay-node-sdk
```

Paczka jest budowana równolegle jako ESM i CJS, więc `import` i `require` działają
od razu, bez dodatkowej konfiguracji.

## Szybki start

```js
import { DPayClient, Money, TransactionType } from '@dpayglobal/dpay-node-sdk'

const dpay = new DPayClient({
  service: 'nazwa_serwisu',
  secretHash: 'twoj_secret_hash',
})

const payment = await dpay.payments.register({
  amount: Money.pln(1050),
  transactionType: TransactionType.TRANSFERS,
  urls: {
    success: 'https://twojsklep.pl/sukces',
    fail: 'https://twojsklep.pl/blad',
    ipn: 'https://twojsklep.pl/ipn',
  },
  description: 'Zamówienie #1234',
  custom: 'order-1234',
})

if (payment.redirectUrl !== null) {
  // przekieruj płatnika pod payment.redirectUrl
}
```

Adres `ipn` jest opcjonalny - bez niego IPN nie przychodzi, a wynik płatności dostajesz webhookiem.

## Waluta

Waluta płatności to waluta kwoty `Money`. Kwota w innej walucie niż PLN wysyła `currency_code` sama
(od 0.3.0), np. CZK dla banków czeskich, EUR dla MB WAY, Multibanco i banków słowackich. Serwis musi mieć
tę walutę włączoną (PLN, EUR, CZK, USD, RON).

```js
import { Currency, Money, TransactionType } from '@dpayglobal/dpay-node-sdk'

await dpay.payments.register({ amount: Money.of(49900, Currency.CZK), transactionType: TransactionType.TRANSFERS, urls })
```

`currencyCode` (także obok `phoneNumber`) przyjmuje tylko walutę kwoty - `Money.pln()` z kodem `EUR` rzuca
`DPayValueError`.

## MB WAY i kanały bezpośrednie

Kanał bezpośredni (`channel`) wymaga emaila, imienia i nazwiska płatnika (`payer`) oraz `acceptTos`; kanały
`tester`, `paypal`, `installment` i `paysafecard` są odrzucane. MB WAY wymaga dodatkowo kanału `373` i pełnego
`deviceInfo` z `browserJavaEnabled` - SDK sprawdza to przed wysłaniem (API odpowiedziałoby 422).

```js
import { Currency, Money, TransactionType } from '@dpayglobal/dpay-node-sdk'

const payment = await dpay.payments.register({
  amount: Money.of(1250, Currency.EUR),
  transactionType: TransactionType.MB_WAY_DIRECT,
  urls,
  phoneNumber: '+351912345678',
  currencyCode: Currency.EUR,
  channel: '373',
  payer: { email: 'cliente@example.pt', firstName: 'Joao', lastName: 'Silva' },
  acceptTos: true,
  deviceInfo: { ...deviceInfo, browserJavaEnabled: false },
})
```

Multibanco (kanał `390`, EUR) zwraca referencję do pokazania płatnikowi:

```js
const reference = payment.multibanco // entity, reference, amount (Money), expiresAt
```

Odpowiedź "Transaction paid" (płatność już opłacona) niesie transakcję w `payment.paidTransaction`
(`status`, `isPaid`, `value` w walucie kwoty).

## Płatności cykliczne

Rejestracja idzie razem z płatnością kodem BLIK klienta (kwota `0` - sama zgoda, więcej - opłata inicjalna).
Kolejne obciążenia wysyła Twój serwer, bez kodu.

```js
import { Money, RecurringModel, TransactionType } from '@dpayglobal/dpay-node-sdk'

const urls = { success: 'https://twojsklep.pl/sukces', fail: 'https://twojsklep.pl/blad' }

const registration = await dpay.payments.register({
  amount: Money.pln(0),
  transactionType: TransactionType.TRANSFERS,
  urls,
  blikCode: kodBlik,
  userAgent: req.headers['user-agent'],
  userIp: req.ip,
  recurringRegistration: {
    label: 'Abonament Premium',
    model: RecurringModel.O,
    termsUrl: 'https://twojsklep.pl/regulamin',
    alias: 'SUB-1234',
  },
})
registration.recurringAlias // 'SUB-1234'

const charge = await dpay.payments.register({
  amount: Money.pln(4999),
  transactionType: TransactionType.TRANSFERS,
  urls,
  recurringAlias: 'SUB-1234',
  description: 'Abonament Premium 10/2026',
})

const status = await dpay.recurring.status('SUB-1234') // status.status: ACTIVE, INACTIVE, UNREGISTERED, EXPIRED, DECLINED
const retry = await dpay.recurring.retry(charge.transactionId) // po odmowie, np. INSUFFICIENT_FUNDS
await dpay.recurring.cancel('SUB-1234', { reason: 'Rezygnacja klienta' })
```

Model `A` wymaga `frequency` (np. `1M`), `limitAmt`, `totLimitAmt` (w groszach), `initDate` i `expirationDate`;
model `O` nie przyjmuje częstotliwości ani limitów. SDK sprawdza to przed wysłaniem żądania.

Obciążenie wiąże alias z sumą kontrolną, a anulowanie ma własną sumę - SDK liczy obie.
Limity API: `status` do 60, `retry` i `cancel` do 30 zapytań na minutę (licznik wspólny z resztą API
płatności z tego adresu IP) - nie odpytuj statusu w pętli, wynik przychodzi webhookiem.
Odmowę ponowienia opisuje `error.fieldErrors.retry` (stałe `RetryRefusal`), a natychmiastowy sukces
`retry.isSuccess`. Zmiany statusu płatności cyklicznej przychodzą też jako IPN `alias_update` (patrz Obsługa IPN).
Etykieta `recurringRegistration.label` i `registerBlikAlias.label` ma do 35 znaków (limit BLIK).

## Webhooki

Zdarzenia (`payment.succeeded`, `refund.failed`, `recurring_payment.canceled` i inne) są podpisane
(Standard Webhooks). **Weryfikuj je na surowych bajtach body**, przed parsowaniem JSON:

```js
import express from 'express'
import { PaymentObjectStatus, SignatureVerificationError, WebhookVerifier } from '@dpayglobal/dpay-node-sdk'

app.post('/webhooks/dpay', express.raw({ type: 'application/json' }), (req, res) => {
  let event
  try {
    // sekret endpointu z panelu (whsec_...); w czasie rotacji tablica sekretów
    event = WebhookVerifier.constructEvent(req.body, req.headers, process.env.DPAY_WEBHOOK_SECRET)
  } catch (error) {
    if (error instanceof SignatureVerificationError) return res.status(400).end()
    throw error
  }

  const payment = event.payment // PaymentObject, null dla innych obiektów
  if (payment !== null && payment.status === PaymentObjectStatus.SUCCEEDED) {
    await oznaczZamowienieJakoOplacone(payment.merchantReference, payment.amount) // Money, grosze + waluta
  }
  if (payment?.failure?.isRetryable) {
    // np. DeclineCode.INSUFFICIENT_FUNDS - klient może zapłacić ponownie
  }
  res.status(200).end()
})
```

Obiekty: `event.payment`, `event.refund`, `event.recurringPayment`, `event.payout` (odmowa w `failure`: `code`
z `DeclineCode`, `category` z `FailureCategory`, `isRetryable`); surowy obiekt - `event.object`.

`constructEvent` przyjmuje body jako `Buffer` albo `string` i nagłówki jako obiekt Node (`req.headers`)
albo `Headers` (Next.js, Hono: `await request.text()` i `request.headers`). Deduplikuj zdarzenia po `event.id`.

Historię zdarzeń (np. po awarii endpointu) pobierzesz przez Events API:

```js
for await (const event of dpay.events.iterate({ types: ['payment.succeeded'] })) {
  // ...
}
```

Własny adres zdarzeń jednej płatności (podpisywany sekretem webhooków serwisu):

```js
import { WebhookTarget } from '@dpayglobal/dpay-node-sdk'

await dpay.payments.register({
  ...params,
  webhook: WebhookTarget.create('https://twojsklep.pl/webhooks', ['payment.succeeded', 'payment.failed']),
  reference: 'order-1234',
})
```

## Obsługa IPN

IPN przychodzi tylko wtedy, gdy podasz adres `ipn` w `urls` (IPN `alias_update` także na `aliasIpnUrl`).

dpay uznaje IPN za dostarczony wyłącznie, gdy body odpowiedzi to dokładnie `OK`.
Kod HTTP nie jest sprawdzany. Zawsze porównaj kwotę z własnym zamówieniem -
payload IPN nie niesie waluty, więc `event.amount` to surowy string dziesiętny.

**Podpis liczy się z surowych bajtów żądania.** `express.json()` konsumuje strumień,
więc trasa IPN musi być zamontowana przed nim:

```js
import express from 'express'
import { DPayClient, IPN_ACK, SignatureVerificationError } from '@dpayglobal/dpay-node-sdk'

const app = express()
const dpay = new DPayClient({ service: 'moj_sklep', secretHash: process.env.DPAY_SECRET_HASH })

app.post('/ipn', express.raw({ type: '*/*' }), async (req, res) => {
  let event
  try {
    event = await dpay.ipn.constructEventFromRequest(req.body)
  } catch (error) {
    if (error instanceof SignatureVerificationError) return res.status(400).send('Invalid signature')
    throw error
  }

  if (event.isTransfer) {
    await oznaczZamowienieJakoOplacone(event.id, event.amount)
  } else if (event.isAliasUpdate) {
    const alias = event.aliasUpdate // changeType, aliasType, aliasStatus, aliasKey, ...
  }

  res.send(IPN_ACK)
})

app.use(express.json())
```

IPN `alias_update` (zmiana aliasu BLIK OneClick lub płatności cyklicznej) przychodzi na `aliasIpnUrl`, a bez
niego na adres IPN. Ma inny podpis (`sha256(id . hash . type . version)`) - `constructEvent()` rozpoznaje go po
`type`, więc zawsze sprawdzaj typ (`isTransfer`) przed oznaczeniem zamówienia jako opłaconego: `event.id` to
wtedy płatność, która zarejestrowała alias, `event.amount` jest puste, a `email`, `custom` i `attempt` to
`null`/`0`. Podpis nie obejmuje pól aliasu (`event.aliasUpdate`) - przed reakcją na zmianę potwierdź stan przez
`dpay.recurring.status()` lub `dpay.blik.alias()`.

W Next.js (App Router) i Hono przekaż obiekt `Request` bezpośrednio:

```js
export async function POST(request) {
  const event = await dpay.ipn.constructEventFromRequest(request)
  return new Response(IPN_ACK)
}
```

## Zwroty

```js
import { Money, WebhookTarget } from '@dpayglobal/dpay-node-sdk'

await dpay.refunds.create({ transactionId: 'identyfikator-transakcji' })
await dpay.refunds.create({
  transactionId: 'identyfikator-transakcji',
  amount: Money.pln(500),
  reason: 'reklamacja',
})

// Odpowiedź oznacza przyjęcie zwrotu - wynik przychodzi zdarzeniem refund.succeeded / refund.failed
await dpay.refunds.create({
  transactionId: 'identyfikator-transakcji',
  amount: Money.pln(500),
  webhook: WebhookTarget.create('https://twojsklep.pl/webhooks/zwroty', ['refund.succeeded', 'refund.failed']),
})

// Własny identyfikator zwrotu (nagłówek DigitalPayments-PSP-Message-ID) - tytuł przelewu "dpay.pl zwrot RET-1234"
await dpay.refunds.create({ transactionId: 'identyfikator-transakcji', amount: Money.pln(500), messageId: 'RET-1234' })

const availability = await dpay.refunds.checkAvailability({ transactionId: 'identyfikator-transakcji' })
if (availability.isAvailable) {
  // ...
}
```

`checkAvailability()` rozstrzyga po treści odpowiedzi, nie po liście kodów: HTTP 200 i każda odpowiedź 4xx
z kluczem `refund` to wynik (nie wyjątek) - dziś odmowy biznesowe 400, 402, 404 (transakcja nie istnieje), 406,
409, 410, 411, 423 i biznesowe 401; przyczynę rozróżnia `httpStatus`. Wyjątek rzucają: błędna suma kontrolna
(401 "Unauthorized request"), każda odpowiedź bez klucza `refund` - tak API odpowiada na błędy walidacji (422)
i limit zapytań (429) - oraz każde 5xx, także z kluczem `refund`.

Identyfikator transakcji, powód i adres webhooka są wysyłane i podpisywane bez białych i niewidocznych znaków
na brzegach - API panelu przycina je przed sprawdzeniem sumy kontrolnej (patrz [Białe znaki](#białe-znaki-w-api-panelu)).

## Szczegóły transakcji i banki

```js
const transaction = await dpay.payments.details('identyfikator-transakcji')
transaction.isPaid
transaction.availableRefundAmount.toDecimal()
transaction.refunds
transaction.rate // prowizja, np. '1.49'
transaction.urls // success, fail, ipn

const banks = await dpay.banks.forService()
```

## Wypłaty

```js
import { PayoutState } from '@dpayglobal/dpay-node-sdk'

for await (const payout of dpay.payouts.iterate({ dateFrom: '2026-08-01', state: PayoutState.PROCESSED })) {
  const settlement = await dpay.payouts.detailsFull({ withdrawId: payout.id })
  for (const position of settlement.positions) {
    position.paymentId // transakcja z IPN; custom, net, fee, gross
  }
}
```

`list()` zwraca jedną stronę (`perPage` do 200), `detailsFull()` - sumy całego rozliczenia (`summaryNet`,
`summaryCount`) i stronę pozycji (`perPage` do 500). Kwoty są w walucie wypłaty (`currency`). Pozycje wypłaty 1:1
(`payout.positions`) wymagają polskiego IBAN z poprawną sumą kontrolną (`isValidPolishIban()`) i kwoty powyżej 0.
Filtry `dateFrom` i `dateTo` to łańcuchy, `state` - liczba całkowita, `type` - łańcuch; wartość innego typu,
nieznany filtr i pusta data rzucają `DPayValueError`. Flagi `isPaysafecard`, `isDirectSettlement` i `isDeclined`
są prawdziwe tylko dla liczby `1` z API.

### Białe znaki w API panelu

API panelu (`refunds`, `payments.details()`, `banks.forService()`, `payouts`) przycina każdy łańcuch żądania
przed sprawdzeniem sumy kontrolnej - spacje, tabulatory i znaki nowej linii, ale też spacje Unicode (np. U+00A0,
U+3000) i znaki niewidoczne (np. U+200B, U+FEFF, U+0000). SDK wysyła i podpisuje te wartości (także nazwę serwisu)
już przycięte, więc `' 2026-08-01\n'` trafia do API jako `'2026-08-01'`. Zbiór znaków jest inny niż
w `String.prototype.trim()`, dlatego SDK nie korzysta z niego. Identyfikator transakcji, nazwa serwisu i daty,
z których nic nie zostaje, rzucają `DPayValueError` (`transaction_id must not be empty`); powód zwrotu, z którego
nic nie zostaje, jest wysyłany jako pusty.

## Karty S2S

```js
import { CardData, CardEncryptor } from '@dpayglobal/dpay-node-sdk'

const publicKey = await dpay.cards.publicKey()
const encryptedCardData = new CardEncryptor().encrypt(
  new CardData({ pan: '4111111111111111', cvv: '123', expiry: '12/28' }),
  transactionId,
  publicKey,
)

// deviceInfo to fingerprint przeglądarki płatnika, patrz DeviceInfoParams
const result = await dpay.cards.payOtp(transactionId, { deviceInfo, encryptedCardData })
// odmowa przy HTTP 200 rzuca CardPaymentError: errorCode to komunikat API, cardError - kod odmowy wystawcy

if (result.requiresThreeDsForm) {
  // zwróć result.threeDsFormHtml jako odpowiedź HTML
}
if (result.hasDccOffer) {
  const offer = result.dccOffer
}

// Preautoryzacja: pobranie (także częściowe) i anulowanie reszty; SDK dopina service i sumę kontrolną
await dpay.cards.capture(transactionId, { amount: Money.pln(2999) })
await dpay.cards.cancel(transactionId)

// Apple Pay: sesja z APPLE_PAY_INIT do completeMerchantValidation(), potem płatność tokenem (email opcjonalny)
const init = await dpay.cards.applePay(transactionId, { deviceInfo })
init.applePayMerchantSession
await dpay.cards.applePay(transactionId, { deviceInfo, token, email: 'jan@example.com' })
```

Klucz publiczny jest rotowany - pobieraj go przed każdą próbą płatności.

## dpay Connect

`ConnectClient` jest dla platform (partnerów), które zakładają konta sprzedawcom i działają w ich imieniu. Ma własny
klucz API - bez nazwy serwisu, Secret Hash i sum kontrolnych - i nie zmienia nic w `DPayClient`.

```js
import { ConnectClient } from '@dpayglobal/dpay-node-sdk'

const connect = new ConnectClient({ apiKey: 'dp_test_...' })
```

Sprzedawcę wskazuje Twoja referencja (`ref`): litery, cyfry, `.`, `_` i `-`, najwyżej 128 znaków. O trybie (sandbox
czy produkcja) decyduje konto partnera, nie prefiks klucza.

### Onboarding sprzedawcy

```js
const consents = await connect.consents.list() // pokaż zgody sprzedawcy: items[].title, contentMarkdown

await connect.onboarding.create({
  partner_external_ref: 'seller-42',
  first_name: 'Jan',
  last_name: 'Przykładowy',
  email: 'jan@sprzedawca.example',
  phone: '500600700',
  consents: [1, 2], // id zaakceptowanych zgód
})
await connect.onboarding.updateCompany('seller-42', { has_nip: true, nip: '...' /* ... */ })

const { nextAction, missing } = await connect.onboarding.finalize('seller-42')
if (nextAction !== null && nextAction.url !== null) {
  // przekieruj sprzedawcę pod nextAction.url - dalszy krok na stronie dpay
}
```

Dane segmentów to obiekty z nazwami pól API; sprawdza je API (`InvalidRequestError.fieldErrors`), a każda
aktualizacja zastępuje cały segment. Pozostałe metody: `updateBankAccount()`, `updateIdentity()`,
`updateRepresentation()`, `uploadDocument()` (plik jako `Buffer` lub `Uint8Array`), `addBeneficiary()`,
`removeBeneficiary()`, a także `connect.invitations` (zaproszenia reprezentantów i beneficjentów)
i `connect.activation` (opłata aktywacyjna i sprawdzenie właściciela rachunku).

### Płatność w imieniu sprzedawcy

```js
import { Money, PaymentRejectedError, TransactionType } from '@dpayglobal/dpay-node-sdk'

try {
  const payment = await connect.payments.register(
    'seller-42',
    {
      amount: Money.pln(10000),
      transactionType: TransactionType.TRANSFERS,
      urls,
      description: 'Zamówienie #1234',
      connectFee: { amount: Money.pln(500) }, // opcjonalnie: Twoja opłata za tę płatność
    },
    'order-1234-1',
  )
  payment.redirectUrl
  payment.isIdempotentReplay // true - płatność z wcześniejszego żądania z tym kluczem
} catch (error) {
  if (!(error instanceof PaymentRejectedError)) throw error
  // odmowa jest zapisana pod tym kluczem - kolejna próba potrzebuje nowego, np. 'order-1234-2'
}
```

Connect obsługuje PLN i `transactionType` `transfers`. Zlecenie wypłaty, preautoryzację i płatności cykliczne SDK
odrzuca przed wysłaniem.

### Klucze idempotencji

Klucz jest wymagany w `payments.register()`, `refunds.create()` i `payouts.create()`, a SDK nigdy nie tworzy go
sam i nie ponawia żądań. Zapisz go przed wysłaniem:

- błąd sieci (`TransportError`) lub 5xx (`ApiServerError`) - powtórz z tym samym kluczem i tymi samymi danymi;
- `PAYMENT_IN_PROGRESS` lub `PAYMENT_PENDING_RECONCILIATION` (`errorCode`, HTTP 409) - wynik nie jest jeszcze
  znany, nie używaj nowego klucza;
- odmowa płatności, nieudany zwrot lub nieudana wypłata - nowa próba potrzebuje nowego klucza.

Wypłata bez obiektu wypłaty w odpowiedzi (`payout` równe `null`) nie jest chroniona kluczem: powtórka po
zakończeniu pierwszej zleca kolejną wypłatę dostępnego salda.

### Zwroty, wypłaty i dane sprzedawcy

```js
const refundParams = { transactionId, amount: Money.pln(2500), reason: 'Zwrot towaru' }
const preview = await connect.refunds.preview('seller-42', refundParams)
if (preview.canRequest) {
  const refund = await connect.refunds.create('seller-42', refundParams, 'refund-77')
  refund.isSucceeded // isFailed, isPending - wtedy powtórz z tym samym kluczem
}

const payout = await connect.payouts.create('seller-42', 'payout-seller-42-2026-12-01') // całe dostępne saldo
payout.isFailed

const { balance } = await connect.merchants.get('seller-42')
for await (const transaction of connect.merchants.iterateTransactions('seller-42')) {
  transaction.value // np. '100.00'; refundedAmountMinor - grosze
}
const { embedUrl } = await connect.merchants.accountFrame('seller-42') // panel sprzedawcy do osadzenia w iframe
```

Nieudany zwrot i nieudana wypłata to wynik, nie wyjątek - sprawdź `isFailed`. Zwroty płatności produkcyjnych API
odrzuca obecnie kodem `CONNECT_LIVE_REFUND_NOT_READY`.

### Webhooki partnera

`WebhookVerifier` działa tak samo jak dla sprzedawcy. Zdarzenia partnera (`WebhookEventType.PARTNER`) mają obiekty
`merchant`, `reverification`, `authorization`, `connectSellerAgreement`, `invitation` i `partnerPayout`, a sprzedawcę
wskazuje `merchantRef`. Endpoint partnera i adres podany w płatności (`webhook`) mają różne sekrety `whsec_...` -
weryfikuj każdy adres jego sekretem.

## Obsługa błędów

Wszystkie wyjątki SDK dziedziczą po `DPayError`.

```js
import {
  ApiError,
  DPayError,
  InvalidRequestError,
  RateLimitError,
  TransportError,
} from '@dpayglobal/dpay-node-sdk'

try {
  const payment = await dpay.payments.register(params)
} catch (error) {
  if (error instanceof InvalidRequestError) {
    error.fieldErrors
    error.transactionId // transakcja utworzona przed błędem, np. odrzucone pobranie z karty
    error.cardError // code, declineCode (ISO 8583), declineMessage
  } else if (error instanceof RateLimitError) {
    error.retryAfter // sekundy; reset - czas Unix odnowienia limitu
  } else if (error instanceof ApiError) {
    error.httpStatus
    error.errorCode // np. CHECKSUM_REQUIRED, WEBHOOK_URL_INVALID
    error.reason // np. https_required przy WEBHOOK_URL_INVALID
  } else if (error instanceof TransportError) {
    // błąd sieci - status płatności nieznany, użyj payments.details()
  } else {
    throw error
  }
}
```

Każdy błąd niesie też pole `type` (na przykład `'invalid_request_error'`) - stabilny
dyskryminator do użycia w `switch`, gdy `instanceof` zawodzi.

| Wyjątek | Kiedy |
|---|---|
| `AuthenticationError` | 401 - niepoprawny lub brakujący checksum |
| `InvalidRequestError` | 400, 422 (np. `fieldErrors.retry` przy ponowieniu płatności cyklicznej) |
| `AccessDeniedError` | 403 |
| `NotFoundError` | 404 |
| `RateLimitError` | 429 |
| `ApiServerError` | 5xx |
| `PaymentRejectedError` | rejestracja odrzucona przy HTTP 200 (`errorCode`, `errorDescription`) |
| `CardPaymentError` | płatność kartą odrzucona przy HTTP 200 (`cardError` z kodem odmowy) |
| `SignatureVerificationError` | niepoprawny podpis IPN lub webhooka, webhook spoza tolerancji czasu |
| `CardEncryptionError` | szyfrowanie danych karty nie powiodło się |
| `TransportError` | awaria sieci, timeout lub przerwanie przez `signal` |
| `DPayValueError` | niepoprawny argument - rzucany przed jakimkolwiek wywołaniem sieciowym |

## Konfiguracja

| Opcja | Typ | Opis |
|---|---|---|
| `service` | `string` | Nazwa Punktu Płatności z panel.dpay.pl (wymagane) |
| `secretHash` | `string` | Klucz Secret Hash (wymagane) |
| `timeout` | `number` | Timeout HTTP w milisekundach (domyślnie 30000) |
| `httpClient` | `HttpClient` | Własny transport (proxy, retry, testy) |
| `baseUrls` | `Record<string, string>` | Nadpisanie hostów API, klucze: `apiPayments`, `panel`, `gateway` |
| `onRequest` | `(context) => void` | Wywoływane przed każdym żądaniem - `checksum`, dane karty i klucz API partnera są już ukryte |
| `onResponse` | `(context) => void` | Wywoływane po każdej odpowiedzi, która dotarła do SDK |

`ConnectClient` przyjmuje `apiKey` (wymagane, `dp_live_...` lub `dp_test_...`) zamiast `service` i `secretHash`;
pozostałe opcje są takie same. Treści żądań i odpowiedzi Connect w `onRequest` i `onResponse` zawierają dane osobowe
sprzedawców i tajne adresy - nie zapisuj ich w logach w całości.

## Anulowanie i timeouty

Każda metoda serwisu przyjmuje opcjonalny, ostatni argument `{ signal?, timeout? }`.

```js
const controller = new AbortController()
setTimeout(() => controller.abort(), 5000)

await dpay.payments.details('identyfikator-transakcji', { signal: controller.signal })
```

Timeout jest w milisekundach i domyślnie wynosi 30000 (patrz konfiguracja). Wartość podana
per wywołanie nadpisuje go tylko dla tego jednego wywołania:

```js
await dpay.payments.details('identyfikator-transakcji', { timeout: 5000 })
```

`signal` i timeout są łączone - żądanie kończy się na to, co nastąpi pierwsze. Przerwanie
i przekroczenie czasu mapują się na `TransportError` z zachowanym `cause`.

## Testowanie integracji

```js
import { DPayClient, Money, TransactionType } from '@dpayglobal/dpay-node-sdk'
import { MockHttpClient } from '@dpayglobal/dpay-node-sdk/testing'
import assert from 'node:assert/strict'

const transport = new MockHttpClient()
transport.queueJson(200, { transactionId: 'tx-1', msg: 'https://secure.dpay.pl/pay/1' })

const dpay = new DPayClient({ service: 'test', secretHash: 'test', httpClient: transport })
const payment = await dpay.payments.register({
  amount: Money.pln(1050),
  transactionType: TransactionType.TRANSFERS,
  urls: {
    success: 'https://twojsklep.pl/sukces',
    fail: 'https://twojsklep.pl/blad',
    ipn: 'https://twojsklep.pl/ipn',
  },
})

assert.equal(transport.lastRequestBody.value, '10.50')
```

## Licencja

Apache-2.0
