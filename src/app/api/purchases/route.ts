import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

function isMissingColumnError(message?: string): boolean {
  if (!message) return false;
  return message.includes('schema cache') || message.includes('does not exist') || message.includes('column');
}

export async function GET() {
  try {
    const supabase = createAdminClient();
    if (!supabase) {
      return NextResponse.json({ error: 'Supabase admin client not initialized' }, { status: 500 });
    }

    const extendedQuery = () =>
      supabase
        .from('purchases')
        .select(`
          id,
          invoice_number,
          supplier_id,
          invoice_date,
          due_date,
          total_amount,
          tax_amount,
          paid_amount,
          payment_status,
          payment_method,
          notes,
          created_by,
          is_active,
          created_at,
          suppliers ( name ),
          purchase_items (
            id, purchase_id, medicine_id, batch_number, expiry_date,
            quantity, free_quantity, unit_cost, mrp, tax_percentage, total_amount,
            medicines ( name )
          )
        `)
        .eq('is_active', true)
        .order('invoice_date', { ascending: false })
        .limit(200);

    const baseQuery = () =>
      supabase
        .from('purchases')
        .select(`
          id, invoice_number, supplier_id, invoice_date, total_amount, tax_amount,
          payment_status, notes, created_by, is_active, created_at,
          suppliers ( name ),
          purchase_items (
            id, purchase_id, medicine_id, batch_number, expiry_date,
            quantity, unit_cost, mrp, tax_percentage, total_amount,
            medicines ( name )
          )
        `)
        .eq('is_active', true)
        .order('invoice_date', { ascending: false })
        .limit(200);

    let { data, error } = await extendedQuery();
    if (error && isMissingColumnError(error.message)) {
      const retry = await baseQuery();
      data = retry.data as any;
      error = retry.error;
    }

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const purchases = (data || []).map((row: any) => {
      const total = Number(row.total_amount || 0);
      const status = row.payment_status || 'pending';
      const paid =
        row.paid_amount !== undefined && row.paid_amount !== null
          ? Number(row.paid_amount)
          : status === 'paid'
          ? total
          : 0;
      return {
        id: row.id,
        invoice_number: row.invoice_number,
        supplier_id: row.supplier_id,
        supplier_name: row.suppliers?.name || 'Distributor',
        invoice_date: row.invoice_date,
        due_date: row.due_date || null,
        total_amount: total,
        tax_amount: Number(row.tax_amount || 0),
        paid_amount: paid,
        payment_status: status,
        payment_method: row.payment_method || (paid >= total ? 'bank' : 'credit'),
        notes: row.notes || null,
        created_by: row.created_by || null,
        is_active: row.is_active ?? true,
        created_at: row.created_at,
        items: (row.purchase_items || []).map((it: any) => ({
          id: it.id,
          purchase_id: it.purchase_id,
          medicine_id: it.medicine_id,
          medicine_name: it.medicines?.name || 'Medicine',
          batch_number: it.batch_number,
          expiry_date: it.expiry_date,
          quantity: it.quantity,
          free_quantity: it.free_quantity || 0,
          unit_cost: Number(it.unit_cost || 0),
          mrp: Number(it.mrp || 0),
          tax_percentage: Number(it.tax_percentage || 0),
          total_amount: Number(it.total_amount || 0),
        })),
      };
    });

    return NextResponse.json({ success: true, purchases });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      invoice_number,
      supplier_id,
      supplier_name,
      invoice_date,
      due_date,
      total_amount,
      tax_amount = 0,
      paid_amount = 0,
      payment_method = 'credit',
      notes = null,
      items = [],
      created_by = null,
    } = body;

    if (!invoice_number || !supplier_id || !total_amount) {
      return NextResponse.json(
        { error: 'Invoice number, supplier, and total amount are required' },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();
    if (!supabase) {
      return NextResponse.json({ error: 'Supabase admin client not initialized' }, { status: 500 });
    }

    const parsedTotal = Number(parseFloat(total_amount).toFixed(2));
    const parsedTax = Number(parseFloat(tax_amount || 0).toFixed(2));
    const parsedPaid = Math.min(parsedTotal, Math.max(0, Number(parseFloat(paid_amount || 0).toFixed(2))));
    const status = parsedPaid >= parsedTotal ? 'paid' : parsedPaid > 0 ? 'partial' : 'pending';

    const basePayload = {
      invoice_number: String(invoice_number).trim(),
      supplier_id,
      invoice_date: invoice_date || new Date().toISOString().slice(0, 10),
      total_amount: parsedTotal,
      tax_amount: parsedTax,
      payment_status: status,
      notes,
      created_by,
      is_active: true,
    };

    let { data: purchaseRow, error } = await supabase
      .from('purchases')
      .insert({
        ...basePayload,
        paid_amount: parsedPaid,
        due_date: due_date || null,
        payment_method,
      })
      .select()
      .single();

    if (error && isMissingColumnError(error.message)) {
      const retry = await supabase.from('purchases').insert(basePayload).select().single();
      purchaseRow = retry.data;
      error = retry.error;
    }

    if (error || !purchaseRow) {
      return NextResponse.json({ error: error?.message || 'Failed to save purchase bill' }, { status: 500 });
    }

    if (Array.isArray(items) && items.length > 0) {
      const validItems = items
        .filter((it: any) => it.medicine_id && Number(it.quantity) > 0)
        .map((it: any) => ({
          purchase_id: purchaseRow.id,
          medicine_id: it.medicine_id,
          batch_number: it.batch_number || 'SR-BATCH',
          expiry_date: it.expiry_date || new Date(Date.now() + 365 * 86400 * 1000 * 2).toISOString().slice(0, 10),
          quantity: Number(it.quantity),
          unit_cost: Number(it.unit_cost || 0),
          mrp: Number(it.mrp || 0),
          tax_percentage: Number(it.tax_percentage || 0),
          total_amount: Number(it.total_amount || 0),
        }));
      if (validItems.length > 0) {
        await supabase.from('purchase_items').insert(validItems);
      }
    }

    // Auto double-entry posting for Purchase Bill (Dr Inventory 1010, Cr AP 2001 / Cash or Bank)
    try {
      const { data: accounts } = await supabase.from('ledger_accounts').select('id, account_code');
      const accMap = new Map<string, string>();
      (accounts || []).forEach((a: any) => accMap.set(a.account_code, a.id));

      const invAccId = accMap.get('1010');
      const apAccId = accMap.get('2001');
      const cashOrBankId = accMap.get(payment_method === 'cash' ? '1001' : '1002') || accMap.get('1002');

      if (invAccId && apAccId) {
        const { data: je } = await supabase
          .from('journal_entries')
          .insert({
            entry_date: basePayload.invoice_date,
            reference_type: 'purchase',
            reference_id: purchaseRow.id,
            description: `Purchase Bill #${basePayload.invoice_number} - ${supplier_name || 'Supplier'}`,
            total_amount: parsedTotal,
            created_by,
          })
          .select()
          .single();

        if (je?.id) {
          const lines: any[] = [{ entry_id: je.id, account_id: invAccId, debit: parsedTotal, credit: 0 }];
          const unpaid = Number((parsedTotal - parsedPaid).toFixed(2));
          if (parsedPaid > 0 && cashOrBankId) {
            lines.push({ entry_id: je.id, account_id: cashOrBankId, debit: 0, credit: parsedPaid });
          }
          if (unpaid > 0) {
            lines.push({ entry_id: je.id, account_id: apAccId, debit: 0, credit: unpaid });
          }
          await supabase.from('journal_entry_lines').insert(lines);
        }
      }
    } catch {
      // non-fatal journal posting
    }

    return NextResponse.json({
      success: true,
      purchase: {
        ...purchaseRow,
        supplier_name: supplier_name || 'Distributor',
        paid_amount: parsedPaid,
        total_amount: parsedTotal,
        tax_amount: parsedTax,
        payment_status: status,
        payment_method,
        items,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const { purchase_id, amount, payment_method = 'bank', user_id = null } = body;

    if (!purchase_id || !amount || Number(amount) <= 0) {
      return NextResponse.json({ error: 'Purchase bill ID and positive payment amount are required' }, { status: 400 });
    }

    const supabase = createAdminClient();
    if (!supabase) {
      return NextResponse.json({ error: 'Supabase admin client not initialized' }, { status: 500 });
    }

    const { data: bill, error: findErr } = await supabase
      .from('purchases')
      .select('id, invoice_number, total_amount, paid_amount, payment_status')
      .eq('id', purchase_id)
      .single();

    if (findErr && isMissingColumnError(findErr.message)) {
      const retry = await supabase
        .from('purchases')
        .select('id, invoice_number, total_amount, payment_status')
        .eq('id', purchase_id)
        .single();
      if (retry.error || !retry.data) {
        return NextResponse.json({ error: retry.error?.message || 'Bill not found' }, { status: 404 });
      }
      await supabase.from('purchases').update({ payment_status: 'paid' }).eq('id', purchase_id);
      return NextResponse.json({ success: true });
    }

    if (findErr || !bill) {
      return NextResponse.json({ error: findErr?.message || 'Purchase bill not found' }, { status: 404 });
    }

    const currentPaid = Number((bill as any).paid_amount || 0);
    const total = Number(bill.total_amount || 0);
    const nextPaid = Math.min(total, Number((currentPaid + Number(amount)).toFixed(2)));
    const nextStatus = nextPaid >= total ? 'paid' : nextPaid > 0 ? 'partial' : 'pending';

    const { error: updErr } = await supabase
      .from('purchases')
      .update({
        paid_amount: nextPaid,
        payment_status: nextStatus,
        payment_method,
        updated_at: new Date().toISOString(),
      })
      .eq('id', purchase_id);

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }

    // Post payment journal entry (Dr AP 2001, Cr Cash/Bank)
    try {
      const { data: accounts } = await supabase.from('ledger_accounts').select('id, account_code');
      const accMap = new Map<string, string>();
      (accounts || []).forEach((a: any) => accMap.set(a.account_code, a.id));
      const apAccId = accMap.get('2001');
      const payAccId = accMap.get(payment_method === 'cash' ? '1001' : '1002') || accMap.get('1002');
      if (apAccId && payAccId) {
        const payAmt = Number(Number(amount).toFixed(2));
        const { data: je } = await supabase
          .from('journal_entries')
          .insert({
            entry_date: new Date().toISOString().slice(0, 10),
            reference_type: 'payment',
            reference_id: purchase_id,
            description: `Dealer Payment against Bill #${bill.invoice_number} (${payment_method.toUpperCase()})`,
            total_amount: payAmt,
            created_by: user_id,
          })
          .select()
          .single();
        if (je?.id) {
          await supabase.from('journal_entry_lines').insert([
            { entry_id: je.id, account_id: apAccId, debit: payAmt, credit: 0 },
            { entry_id: je.id, account_id: payAccId, debit: 0, credit: payAmt },
          ]);
        }
      }
    } catch {
      // non-fatal
    }

    return NextResponse.json({ success: true, paid_amount: nextPaid, payment_status: nextStatus });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
