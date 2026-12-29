import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

function isMissingTableOrColumn(message?: string): boolean {
  if (!message) return false;
  return (
    message.includes('schema cache') ||
    message.includes('does not exist') ||
    message.includes('relation') ||
    message.includes('column')
  );
}

export async function GET() {
  try {
    const supabase = createAdminClient();
    if (!supabase) {
      return NextResponse.json({ error: 'Supabase admin client not initialized' }, { status: 500 });
    }

    const [accountsRes, expensesRes, journalsRes] = await Promise.all([
      supabase.from('ledger_accounts').select('*').eq('is_active', true).order('account_code'),
      supabase.from('store_expenses').select('*').eq('is_active', true).order('expense_date', { ascending: false }).limit(200),
      supabase
        .from('journal_entries')
        .select(`
          id, entry_date, reference_type, reference_id, description, total_amount, created_by, created_at,
          journal_entry_lines (
            id, entry_id, account_id, debit, credit,
            ledger_accounts ( account_code, account_name )
          )
        `)
        .order('entry_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(150),
    ]);

    const accounts = accountsRes.error ? [] : accountsRes.data || [];
    const expenses =
      expensesRes.error && isMissingTableOrColumn(expensesRes.error.message)
        ? []
        : expensesRes.data || [];

    const journals = (journalsRes.error ? [] : journalsRes.data || []).map((je: any) => ({
      id: je.id,
      entry_date: je.entry_date,
      reference_type: je.reference_type,
      reference_id: je.reference_id,
      description: je.description,
      total_amount: Number(je.total_amount || 0),
      is_reversed: Boolean(je.is_reversed),
      created_by: je.created_by,
      created_at: je.created_at,
      lines: (je.journal_entry_lines || []).map((l: any) => ({
        id: l.id,
        entry_id: l.entry_id,
        account_id: l.account_id,
        account_code: l.ledger_accounts?.account_code || '',
        account_name: l.ledger_accounts?.account_name || 'Account',
        debit: Number(l.debit || 0),
        credit: Number(l.credit || 0),
      })),
    }));

    return NextResponse.json({
      success: true,
      accounts,
      expenses,
      journals,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { type } = body;

    const supabase = createAdminClient();
    if (!supabase) {
      return NextResponse.json({ error: 'Supabase admin client not initialized' }, { status: 500 });
    }

    if (type === 'expense') {
      const {
        expense_date,
        category,
        account_code = '5090',
        vendor_name = null,
        description,
        amount,
        payment_method = 'cash',
        reference_no = null,
        user_id = null,
      } = body;

      const parsedAmount = Number(parseFloat(amount || 0).toFixed(2));
      if (!category || !description || parsedAmount <= 0) {
        return NextResponse.json({ error: 'Category, description, and positive amount are required' }, { status: 400 });
      }

      const { data: expense, error } = await supabase
        .from('store_expenses')
        .insert({
          expense_date: expense_date || new Date().toISOString().slice(0, 10),
          category,
          account_code,
          vendor_name,
          description: String(description).trim(),
          amount: parsedAmount,
          payment_method,
          reference_no,
          created_by: user_id,
          is_active: true,
        })
        .select()
        .single();

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      // Post double-entry journal entry for Store Expense
      try {
        const { data: accounts } = await supabase.from('ledger_accounts').select('id, account_code');
        const accMap = new Map<string, string>();
        (accounts || []).forEach((a: any) => accMap.set(a.account_code, a.id));

        const expAccId = accMap.get(account_code) || accMap.get('5020') || accMap.get('5001');
        const payAccId = accMap.get(payment_method === 'cash' ? '1001' : '1002') || accMap.get('1001');

        if (expAccId && payAccId) {
          const { data: je } = await supabase
            .from('journal_entries')
            .insert({
              entry_date: expense_date || new Date().toISOString().slice(0, 10),
              reference_type: 'expense',
              reference_id: expense.id,
              description: `${category}: ${String(description).trim()}`,
              total_amount: parsedAmount,
              created_by: user_id,
            })
            .select()
            .single();

          if (je?.id) {
            await supabase.from('journal_entry_lines').insert([
              { entry_id: je.id, account_id: expAccId, debit: parsedAmount, credit: 0 },
              { entry_id: je.id, account_id: payAccId, debit: 0, credit: parsedAmount },
            ]);
          }
        }
      } catch {
        // non-fatal
      }

      return NextResponse.json({ success: true, expense });
    }

    if (type === 'journal') {
      const { entry_date, description, lines = [], user_id = null } = body;
      const totalDebit = lines.reduce((s: number, l: any) => s + Number(l.debit || 0), 0);
      const totalCredit = lines.reduce((s: number, l: any) => s + Number(l.credit || 0), 0);

      if (!description || totalDebit <= 0 || Math.abs(totalDebit - totalCredit) > 0.01) {
        return NextResponse.json(
          { error: 'Description and balanced Debit = Credit lines (> 0) are required' },
          { status: 400 }
        );
      }

      const { data: accounts } = await supabase.from('ledger_accounts').select('id, account_code');
      const accMap = new Map<string, string>();
      (accounts || []).forEach((a: any) => accMap.set(a.account_code, a.id));

      const { data: je, error: jeErr } = await supabase
        .from('journal_entries')
        .insert({
          entry_date: entry_date || new Date().toISOString().slice(0, 10),
          reference_type: 'manual',
          description: String(description).trim(),
          total_amount: Number(totalDebit.toFixed(2)),
          created_by: user_id,
        })
        .select()
        .single();

      if (jeErr || !je) {
        return NextResponse.json({ error: jeErr?.message || 'Failed to insert journal entry' }, { status: 500 });
      }

      const lineRows = lines
        .map((l: any) => {
          const accountId = accMap.get(l.account_code);
          if (!accountId) return null;
          return {
            entry_id: je.id,
            account_id: accountId,
            debit: Number(Number(l.debit || 0).toFixed(2)),
            credit: Number(Number(l.credit || 0).toFixed(2)),
          };
        })
        .filter(Boolean);

      if (lineRows.length >= 2) {
        await supabase.from('journal_entry_lines').insert(lineRows);
      }

      return NextResponse.json({ success: true, entry: je });
    }

    return NextResponse.json({ error: 'Invalid accounting request type' }, { status: 400 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
