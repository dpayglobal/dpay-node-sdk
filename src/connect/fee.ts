import { DPayValueError } from '../errors.js'
import { assertPln } from '../internal/connect-input.js'
import type { Money } from '../money.js'

/** Partner fee of one on-behalf payment (`connectFee` of the registration). Amounts in PLN. */
export interface ConnectFeeParams {
  /** Gross fee charged to the seller instead of the agreed rate, may be 0; without it the agreed rate applies. */
  amount?: Money
  /**
   * Splits the payment and the fee between items of the order. Needed when your terms refund the fee per item; the
   * paid amounts must add up to the payment and the fees to the gross fee.
   */
  allocation?: readonly ConnectFeeAllocation[]
}

/** One item of `ConnectFeeParams.allocation`. */
export interface ConnectFeeAllocation {
  /** Your reference of the item, unique in the payment. */
  itemRef: string
  paidAmount: Money
  feeGross: Money
}

/** Builds the `connect` object of a registration. Throws `DPayValueError` for an empty fee. */
export function serializeConnectFee(fee: ConnectFeeParams): Record<string, unknown> {
  const data: Record<string, unknown> = {}
  if (fee.amount !== undefined) data.fee_amount_minor = assertPln(fee.amount, 'Connect fee amount').minor
  if (fee.allocation !== undefined && fee.allocation.length > 0) {
    data.fee_allocation = fee.allocation.map((item) => ({
      item_ref: item.itemRef,
      paid_amount_minor: assertPln(item.paidAmount, 'Allocated amount').minor,
      fee_gross_minor: assertPln(item.feeGross, 'Allocated fee').minor,
    }))
  }
  if (Object.keys(data).length === 0) {
    throw new DPayValueError('Connect fee needs an amount or an allocation')
  }
  return data
}
