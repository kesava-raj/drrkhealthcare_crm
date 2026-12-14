'use client';

import React from 'react';
import { RegisterLedgerEntry, RegisterMedicineTotal } from '@/types/database';

interface ExcelRegisterTableProps {
  entries: RegisterLedgerEntry[];
  total: RegisterMedicineTotal | null;
  isFiltered?: boolean;
  currencySymbol?: string;
}

export default function ExcelRegisterTable({
  entries,
  total,
  isFiltered = false,
  currencySymbol = '₹',
}: ExcelRegisterTableProps) {
  const filteredTotals = entries.reduce(
    (acc, r) => {
      acc.received += r.received || 0;
      acc.free += r.free || 0;
      acc.used += r.used || 0;
      acc.bill += r.bill_amount || 0;
      acc.sell += r.sell_amount || 0;
      acc.closingAmount = r.closing_value || acc.closingAmount;
      acc.balance = r.closing_balance;
      return acc;
    },
    { received: 0, free: 0, used: 0, bill: 0, sell: 0, balance: 0, closingAmount: 0 }
  );

  const footerRec = !isFiltered && total ? total.received : filteredTotals.received;
  const footerFree = !isFiltered && total ? total.free : filteredTotals.free;
  const footerUsed = !isFiltered && total ? total.used : filteredTotals.used;
  const footerSell = !isFiltered && total ? total.sell : filteredTotals.sell;
  const footerBalance =
    !isFiltered && total ? total.balance_display : String(filteredTotals.balance);
  const footerClosingAmt =
    !isFiltered && total ? total.closing_amount : filteredTotals.closingAmount;

  return (
    <div className="border border-gray-200 rounded-xl overflow-x-auto bg-white">
      <table className="w-full text-xs text-left">
        <thead className="bg-[#EFF2F1] text-[11px] font-extrabold text-[#132A24] uppercase tracking-wider border-b border-gray-200">
          <tr>
            <th className="px-3 py-2.5 whitespace-nowrap">MONTH</th>
            <th className="px-2.5 py-2.5 text-right whitespace-nowrap">RECEIVED</th>
            <th className="px-2.5 py-2.5 text-right whitespace-nowrap">AMOUNT</th>
            <th className="px-2.5 py-2.5 text-right whitespace-nowrap">MRP</th>
            <th className="px-2.5 py-2.5 text-right whitespace-nowrap">FREE</th>
            <th className="px-2.5 py-2.5 text-right whitespace-nowrap">USED</th>
            <th className="px-2.5 py-2.5 text-right whitespace-nowrap">BILL</th>
            <th className="px-2.5 py-2.5 text-right whitespace-nowrap">SELL</th>
            <th className="px-2.5 py-2.5 text-right whitespace-nowrap">BALANCE</th>
            <th className="px-3 py-2.5 text-right whitespace-nowrap">AMOUNT</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {entries.map((row, idx) => {
            const recText =
              row.received_raw !== undefined && row.received_raw !== ''
                ? row.received_raw
                : row.received > 0
                ? String(row.received)
                : '';
            const isNil = recText.toUpperCase() === 'NIL';
            const rateText =
              row.raw_amount && row.raw_amount > 0
                ? String(row.raw_amount)
                : row.unit_cost > 0
                ? String(row.unit_cost)
                : '';
            const mrpText =
              row.raw_mrp && row.raw_mrp > 0
                ? String(row.raw_mrp)
                : row.mrp > 0
                ? String(row.mrp)
                : '';
            const freeText =
              row.free_raw !== undefined && row.free_raw !== ''
                ? row.free_raw
                : row.free > 0
                ? String(row.free)
                : '';
            const usedText =
              row.used_raw !== undefined && row.used_raw !== ''
                ? row.used_raw
                : row.used > 0
                ? String(row.used)
                : '';
            const billText =
              row.bill_raw !== undefined && row.bill_raw !== ''
                ? row.bill_raw
                : row.bill_amount > 0
                ? String(row.bill_amount)
                : '';
            const sellText =
              row.sell_raw !== undefined && row.sell_raw !== ''
                ? row.sell_raw
                : row.sell_amount > 0
                ? String(row.sell_amount)
                : '';
            const balText =
              row.balance_raw !== undefined && row.balance_raw !== ''
                ? row.balance_raw
                : '';
            const closeAmtText =
              row.closing_value_raw !== undefined && row.closing_value_raw !== ''
                ? row.closing_value_raw
                : row.closing_value > 0
                ? String(row.closing_value)
                : '';

            return (
              <tr key={`${row.start_date}-${idx}`} className="hover:bg-[#F5F7F6]/70">
                <td className="px-3 py-2 whitespace-nowrap">
                  <div className="font-bold text-[#132A24]">{row.month || row.period}</div>
                  <div className="text-[10px] font-mono text-gray-400">
                    {row.start_date} → {row.end_date}
                  </div>
                </td>
                <td
                  className={`px-2.5 py-2 text-right font-mono whitespace-nowrap ${
                    isNil
                      ? 'text-gray-400'
                      : recText
                      ? 'font-bold text-emerald-700'
                      : 'text-gray-300'
                  }`}
                >
                  {recText}
                </td>
                <td className="px-2.5 py-2 text-right font-mono text-gray-700 whitespace-nowrap">
                  {rateText}
                </td>
                <td className="px-2.5 py-2 text-right font-mono text-gray-700 whitespace-nowrap">
                  {mrpText}
                </td>
                <td className="px-2.5 py-2 text-right font-mono text-teal-700 whitespace-nowrap">
                  {freeText}
                </td>
                <td className="px-2.5 py-2 text-right font-mono font-semibold text-rose-600 whitespace-nowrap">
                  {usedText}
                </td>
                <td className="px-2.5 py-2 text-right font-mono text-gray-600 whitespace-nowrap">
                  {billText}
                </td>
                <td className="px-2.5 py-2 text-right font-mono font-semibold text-[#132A24] whitespace-nowrap">
                  {sellText}
                </td>
                <td className="px-2.5 py-2 text-right font-mono font-semibold text-gray-800 whitespace-nowrap">
                  {balText}
                </td>
                <td className="px-3 py-2 text-right font-mono text-gray-800 whitespace-nowrap">
                  {closeAmtText}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="bg-[#132A24] text-white font-bold">
          <tr>
            <td className="px-3 py-2.5 uppercase text-[11px] text-[#D9F378]">TOTAL</td>
            <td className="px-2.5 py-2.5 text-right font-mono text-[#D9F378]">
              {footerRec || ''}
            </td>
            <td className="px-2.5 py-2.5 text-right font-mono" />
            <td className="px-2.5 py-2.5 text-right font-mono" />
            <td className="px-2.5 py-2.5 text-right font-mono text-[#D9F378]">
              {footerFree > 0 ? footerFree : ''}
            </td>
            <td className="px-2.5 py-2.5 text-right font-mono">
              {footerUsed > 0 ? footerUsed : ''}
            </td>
            <td className="px-2.5 py-2.5 text-right font-mono">
              {isFiltered && filteredTotals.bill > 0 ? filteredTotals.bill.toFixed(2) : ''}
            </td>
            <td className="px-2.5 py-2.5 text-right font-mono">
              {footerSell > 0 ? footerSell : ''}
            </td>
            <td className="px-2.5 py-2.5 text-right font-mono text-[#D9F378]">
              {footerBalance}
            </td>
            <td className="px-3 py-2.5 text-right font-mono text-[#D9F378]">
              {footerClosingAmt > 0 ? `${currencySymbol}${footerClosingAmt}` : ''}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
