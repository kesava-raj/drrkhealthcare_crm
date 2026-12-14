import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const medicineId = searchParams.get('medicine_id');

    const supabase = createAdminClient();
    if (!supabase) {
      return NextResponse.json({ error: 'Supabase admin client not initialized' }, { status: 500 });
    }

    const fetchAllMovements = async (includeExtendedCols: boolean) => {
      const cols = includeExtendedCols
        ? `id, medicine_id, batch_id, movement_type, quantity_change, balance_after, reason, reference_id, created_by, created_at, free_quantity, unit_cost, mrp, bill_amount, sell_amount, medicines ( name ), batches ( batch_number ), profiles ( full_name )`
        : `id, medicine_id, batch_id, movement_type, quantity_change, balance_after, reason, reference_id, created_by, created_at, medicines ( name ), batches ( batch_number ), profiles ( full_name )`;

      if (medicineId) {
        return supabase
          .from('stock_movements')
          .select(cols)
          .eq('medicine_id', medicineId)
          .order('created_at', { ascending: false });
      }

      const allRows: any[] = [];
      const pageSize = 1000;
      for (let from = 0; from < 5000; from += pageSize) {
        const res = await supabase
          .from('stock_movements')
          .select(cols)
          .order('created_at', { ascending: false })
          .range(from, from + pageSize - 1);
        if (res.error) return res;
        if (res.data) allRows.push(...res.data);
        if (!res.data || res.data.length < pageSize) break;
      }
      return { data: allRows, error: null };
    };

    let { data, error } = await fetchAllMovements(true);
    if (error && (error.message.includes('schema cache') || error.message.includes('does not exist'))) {
      const retry = await fetchAllMovements(false);
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Format the joined fields
    const formatted = (data || []).map((row: any) => ({
      id: row.id,
      medicine_id: row.medicine_id,
      batch_id: row.batch_id,
      movement_type: row.movement_type,
      quantity_change: row.quantity_change,
      balance_after: row.balance_after,
      reason: row.reason,
      reference_id: row.reference_id,
      created_by: row.created_by,
      created_at: row.created_at,
      free_quantity: row.free_quantity ?? undefined,
      unit_cost: row.unit_cost !== null && row.unit_cost !== undefined ? Number(row.unit_cost) : undefined,
      mrp: row.mrp !== null && row.mrp !== undefined ? Number(row.mrp) : undefined,
      bill_amount: row.bill_amount !== null && row.bill_amount !== undefined ? Number(row.bill_amount) : undefined,
      sell_amount: row.sell_amount !== null && row.sell_amount !== undefined ? Number(row.sell_amount) : undefined,
      medicine_name: row.medicines?.name || 'Unknown Medicine',
      batch_number: row.batches?.batch_number || 'General Batch',
      created_by_name: row.profiles?.full_name || 'Pharmacy Staff',
    }));

    // If medicine_id was specified, compute totals
    let totalIn = 0;
    let totalOut = 0;
    formatted.forEach((m) => {
      if (m.quantity_change > 0) {
        totalIn += m.quantity_change;
      } else {
        totalOut += Math.abs(m.quantity_change);
      }
    });

    return NextResponse.json({
      success: true,
      movements: formatted,
      summary: {
        total_in: totalIn,
        total_out: totalOut,
        net_balance: totalIn - totalOut,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      medicine_id,
      batch_id,
      movement_type,
      quantity_change,
      movement_date,
      reason,
      created_by,
      user_name,
      free_quantity,
      unit_cost,
      mrp,
      bill_amount,
      sell_amount,
    } = body;

    if (!medicine_id || !quantity_change || !movement_type) {
      return NextResponse.json(
        { error: 'Missing required fields: medicine_id, movement_type, quantity_change' },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();
    if (!supabase) {
      return NextResponse.json({ error: 'Supabase admin client not initialized' }, { status: 500 });
    }

    // 1. Fetch current batch or medicine stock to compute new balance
    let currentQty = 0;
    let targetBatchId: string | null = batch_id || null;
    if (targetBatchId) {
      const { data: batch } = await supabase
        .from('batches')
        .select('id, quantity')
        .eq('id', targetBatchId)
        .single();
      currentQty = batch?.quantity || 0;
    } else {
      // Find default or first active batch for medicine
      const { data: batches } = await supabase
        .from('batches')
        .select('id, quantity')
        .eq('medicine_id', medicine_id)
        .eq('is_active', true)
        .order('expiry_date', { ascending: true })
        .limit(1);

      if (batches && batches.length > 0) {
        targetBatchId = batches[0].id;
        currentQty = batches[0].quantity;
      }
    }

    const newBalance = Math.max(0, currentQty + quantity_change);

    // 2. Update batch quantity (and cost/MRP if provided)
    if (targetBatchId) {
      const batchUpdate: Record<string, unknown> = {
        quantity: newBalance,
        updated_at: new Date().toISOString(),
      };
      if (unit_cost && unit_cost > 0) batchUpdate.purchase_price = unit_cost;
      if (mrp && mrp > 0) batchUpdate.mrp = mrp;

      await supabase
        .from('batches')
        .update(batchUpdate)
        .eq('id', targetBatchId);
    }

    // 3. Insert stock movement record
    const createdAt = movement_date
      ? new Date(`${movement_date}T12:00:00.000Z`).toISOString()
      : new Date().toISOString();

    const basePayload = {
      medicine_id,
      batch_id: targetBatchId,
      movement_type,
      quantity_change,
      balance_after: newBalance,
      reason: reason || 'Manual stock adjustment',
      created_by: created_by || null,
      created_at: createdAt,
    };

    let { data: movement, error: moveError } = await supabase
      .from('stock_movements')
      .insert({
        ...basePayload,
        free_quantity: free_quantity ?? null,
        unit_cost: unit_cost ?? null,
        mrp: mrp ?? null,
        bill_amount: bill_amount ?? null,
        sell_amount: sell_amount ?? null,
      })
      .select()
      .single();

    if (moveError && (moveError.message.includes('schema cache') || moveError.message.includes('does not exist'))) {
      const retry = await supabase
        .from('stock_movements')
        .insert(basePayload)
        .select()
        .single();
      movement = retry.data;
      moveError = retry.error;
    }

    if (moveError) {
      return NextResponse.json({ error: moveError.message }, { status: 500 });
    }

    // 4. Record in audit log
    await supabase.from('audit_log').insert({
      table_name: 'stock_movements',
      record_id: movement.id,
      action: quantity_change >= 0 ? 'INSERT' : 'UPDATE',
      new_data: {
        movement_type,
        quantity_change,
        balance_after: newBalance,
        reason,
      },
      changed_by: created_by || null,
      changed_by_name: user_name || 'Staff Member',
      changed_at: new Date().toISOString(),
    });

    return NextResponse.json({
      success: true,
      movement,
      new_balance: newBalance,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
