const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const { parseStockRegister } = require('./parse_stock_register');

// Load environment variables from .env.local
const envPath = path.join(__dirname, '..', '.env.local');
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf8');
  envContent.split('\n').forEach((line) => {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('#')) {
      const [key, ...values] = trimmed.split('=');
      if (key && values.length > 0) {
        process.env[key.trim()] = values.join('=').trim();
      }
    }
  });
}

function sqlStr(val) {
  if (val === null || val === undefined) return 'NULL';
  return `'${String(val).replace(/'/g, "''")}'`;
}

function buildSqlSeed(items) {
  const lines = [];
  lines.push('-- ==============================================================================');
  lines.push('-- DRRK HEALTHCARE PHARMACY - STOCK REGISTER (1).xlsx FULL IMPORT SEED');
  lines.push(`-- Generated on: ${new Date().toISOString()}`);
  lines.push(`-- Total Items: ${items.length}`);
  lines.push('-- ==============================================================================');
  lines.push('');
  lines.push('-- 0. ENSURE REGISTER METADATA COLUMNS & REMOVE LEGACY DEMO SEED ROWS (aaaaaaaa-*)');
  lines.push('ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS free_quantity INTEGER;');
  lines.push('ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS unit_cost NUMERIC(12, 2);');
  lines.push('ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS mrp NUMERIC(12, 2);');
  lines.push('ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS bill_amount NUMERIC(12, 2);');
  lines.push('ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS sell_amount NUMERIC(12, 2);');
  lines.push("DELETE FROM public.stock_movements WHERE medicine_id::text LIKE 'aaaaaaaa-%' OR (created_at < '2026-12-01T00:00:00Z' AND id::text NOT LIKE 'dddddddd-%');");
  lines.push("DELETE FROM public.batches WHERE medicine_id::text LIKE 'aaaaaaaa-%' OR (created_at < '2026-12-01T00:00:00Z' AND medicine_id::text NOT LIKE 'bbbbbbbb-%');");
  lines.push("DELETE FROM public.medicines WHERE id::text LIKE 'aaaaaaaa-%' OR (created_at < '2026-12-01T00:00:00Z' AND id::text NOT LIKE 'bbbbbbbb-%');");
  lines.push("DELETE FROM public.sales WHERE created_at < '2026-12-01T00:00:00Z';");
  lines.push('');
  lines.push('-- 1. MEDICINES');
  lines.push('INSERT INTO public.medicines (id, name, generic_name, manufacturer, category, strength, unit_pack_size, hsn_code, tax_gst_percentage, mrp, default_supplier_id, reorder_level, prescription_required, is_active)');
  lines.push('VALUES');

  items.forEach((it, idx) => {
    const m = it.medicine;
    const comma = idx < items.length - 1 ? ',' : '';
    lines.push(
      `  (${sqlStr(m.id)}, ${sqlStr(m.name)}, ${sqlStr(m.generic_name)}, ${sqlStr(m.manufacturer)}, ${sqlStr(m.category)}, ${sqlStr(m.strength)}, ${sqlStr(m.unit_pack_size)}, ${sqlStr(m.hsn_code)}, ${m.tax_gst_percentage}, ${m.mrp}, NULL, ${m.reorder_level}, ${m.prescription_required}, TRUE)${comma}`
    );
  });

  lines.push('ON CONFLICT (id) DO UPDATE SET');
  lines.push('  name = EXCLUDED.name,');
  lines.push('  generic_name = EXCLUDED.generic_name,');
  lines.push('  category = EXCLUDED.category,');
  lines.push('  strength = EXCLUDED.strength,');
  lines.push('  unit_pack_size = EXCLUDED.unit_pack_size,');
  lines.push('  hsn_code = EXCLUDED.hsn_code,');
  lines.push('  tax_gst_percentage = EXCLUDED.tax_gst_percentage,');
  lines.push('  mrp = EXCLUDED.mrp,');
  lines.push('  reorder_level = EXCLUDED.reorder_level,');
  lines.push('  prescription_required = EXCLUDED.prescription_required,');
  lines.push('  is_active = TRUE;');
  lines.push('');

  lines.push('-- 2. BATCHES');
  lines.push('INSERT INTO public.batches (id, medicine_id, batch_number, expiry_date, quantity, purchase_price, mrp, supplier_id, storage_location, is_active)');
  lines.push('VALUES');

  items.forEach((it, idx) => {
    const b = it.batch;
    const comma = idx < items.length - 1 ? ',' : '';
    lines.push(
      `  (${sqlStr(b.id)}, ${sqlStr(b.medicine_id)}, ${sqlStr(b.batch_number)}, ${sqlStr(b.expiry_date)}, ${b.quantity}, ${b.purchase_price}, ${b.mrp}, NULL, ${sqlStr(b.storage_location)}, TRUE)${comma}`
    );
  });

  lines.push('ON CONFLICT (medicine_id, batch_number) DO UPDATE SET');
  lines.push('  expiry_date = EXCLUDED.expiry_date,');
  lines.push('  quantity = EXCLUDED.quantity,');
  lines.push('  purchase_price = EXCLUDED.purchase_price,');
  lines.push('  mrp = EXCLUDED.mrp,');
  lines.push('  storage_location = EXCLUDED.storage_location,');
  lines.push('  is_active = TRUE;');
  lines.push('');

  const allMovements = items.flatMap((it) => it.movements);
  if (allMovements.length > 0) {
    lines.push('-- 3. STOCK MOVEMENTS');
    lines.push('INSERT INTO public.stock_movements (id, medicine_id, batch_id, movement_type, quantity_change, balance_after, reason, free_quantity, unit_cost, mrp, bill_amount, sell_amount, created_at)');
    lines.push('VALUES');
    allMovements.forEach((mv, idx) => {
      const comma = idx < allMovements.length - 1 ? ',' : '';
      const numSql = (v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? 'NULL' : Number(v));
      const intVal = (v) => Math.round(Number(v) || 0);
      lines.push(
        `  (${sqlStr(mv.id)}, ${sqlStr(mv.medicine_id)}, ${sqlStr(mv.batch_id)}, ${sqlStr(mv.movement_type)}, ${intVal(mv.quantity_change)}, ${intVal(mv.balance_after)}, ${sqlStr(mv.reason)}, ${mv.free_quantity === null || mv.free_quantity === undefined ? 'NULL' : intVal(mv.free_quantity)}, ${numSql(mv.unit_cost)}, ${numSql(mv.mrp)}, ${numSql(mv.bill_amount)}, ${numSql(mv.sell_amount)}, ${sqlStr(mv.created_at)})${comma}`
      );
    });
    lines.push('ON CONFLICT (id) DO NOTHING;');
  }

  lines.push('');
  lines.push('-- 4. ENSURE SUPABASE REALTIME PUBLICATION');
  lines.push('DO $$');
  lines.push('BEGIN');
  lines.push("  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN");
  lines.push('    BEGIN');
  lines.push('      ALTER PUBLICATION supabase_realtime ADD TABLE public.medicines, public.batches, public.stock_movements, public.sales;');
  lines.push('    EXCEPTION WHEN duplicate_object THEN');
  lines.push('      NULL;');
  lines.push('    END;');
  lines.push('  END IF;');
  lines.push('END $$;');

  return lines.join('\n');
}

function generateLocalArtifacts(items) {
  const nowIso = new Date().toISOString();
  const medicines = items.map((it) => ({
    ...it.medicine,
    created_at: nowIso,
    updated_at: nowIso,
  }));
  const batches = items.map((it) => ({
    ...it.batch,
    created_at: nowIso,
    updated_at: nowIso,
  }));
  const stockMovements = items
    .flatMap((it) => it.movements)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const registerEntries = items.flatMap((it) => it.registerEntries || []);
  const registerTotals = items.map((it) => it.registerTotal).filter(Boolean);

  const jsonOutPath = path.join(__dirname, '..', 'src', 'lib', 'stockRegisterData.json');
  fs.writeFileSync(
    jsonOutPath,
    JSON.stringify({ medicines, batches, stockMovements, registerEntries, registerTotals }, null, 2),
    'utf8'
  );
  console.log(`Generated JSON seed: src/lib/stockRegisterData.json (${medicines.length} medicines, ${batches.length} batches, ${stockMovements.length} movements, ${registerEntries.length} register rows, ${registerTotals.length} totals)`);

  const sqlOutPath = path.join(__dirname, '..', 'supabase', 'seed_stock_register.sql');
  fs.writeFileSync(sqlOutPath, buildSqlSeed(items), 'utf8');
  console.log(`Generated SQL seed : supabase/seed_stock_register.sql`);
}

async function upsertInChunks(supabase, table, rows, onConflict, chunkSize = 50) {
  let processed = 0;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { error } = await supabase
      .from(table)
      .upsert(chunk, onConflict ? { onConflict } : undefined);
    if (error) {
      throw new Error(`Upsert into ${table} failed at chunk ${i}: ${error.message}`);
    }
    processed += chunk.length;
  }
  return processed;
}

async function run() {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has('--dry-run');
  const seedOnly = args.has('--seed-only');

  console.log('====================================================');
  console.log('DRRK HEALTHCARE CRM - STOCK REGISTER (1).xlsx IMPORT');
  console.log('====================================================');

  const items = parseStockRegister();
  const totalUnits = items.reduce((s, it) => s + it.batch.quantity, 0);
  const totalMovements = items.reduce((s, it) => s + it.movements.length, 0);

  console.log(`Parsed ${items.length} unique items across 6 sheets.`);
  console.log(`Total current stock units : ${totalUnits}`);
  console.log(`Total monthly movements   : ${totalMovements}`);

  if (dryRun) {
    console.log('\n[Dry Run] Skipping file generation and Supabase upload.');
    return;
  }

  generateLocalArtifacts(items);

  if (seedOnly) {
    console.log('\n[Seed Only] Local JSON and SQL seeds generated. Skipping Supabase upload.');
    return;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !serviceKey) {
    console.error('\nERROR: Supabase URL or Service Key missing in .env.local. Skipping remote upload.');
    process.exitCode = 1;
    return;
  }

  console.log(`\nConnecting to Supabase: ${supabaseUrl}`);
  const supabase = createClient(supabaseUrl, serviceKey);

  try {
    // Remove or deactivate any legacy Nov 2026 demo seed rows (aaaaaaaa-* and pre-Dec 2026 test rows)
    const { data: legacyMeds } = await supabase
      .from('medicines')
      .select('id')
      .lt('created_at', '2026-12-01T00:00:00Z');
    const legacyIds = (legacyMeds || [])
      .map((m) => m.id)
      .filter((id) => !id.startsWith('bbbbbbbb-'));
    if (legacyIds.length > 0) {
      await supabase.from('stock_movements').delete().in('medicine_id', legacyIds);
      const { error: delBatchErr } = await supabase.from('batches').delete().in('medicine_id', legacyIds);
      if (delBatchErr) {
        await supabase.from('batches').update({ is_active: false, quantity: 0 }).in('medicine_id', legacyIds);
      }
      const { error: delMedErr } = await supabase.from('medicines').delete().in('id', legacyIds);
      if (delMedErr) {
        await supabase.from('medicines').update({ is_active: false }).in('id', legacyIds);
      }
    }

    const medRows = items.map((it) => it.medicine);
    const batchRows = items.map((it) => ({
      ...it.batch,
      quantity: Math.round(Number(it.batch.quantity) || 0),
    }));
    const movementRowsFull = items.flatMap((it) =>
      it.movements.map(({ id, medicine_id, batch_id, movement_type, quantity_change, balance_after, reason, free_quantity, unit_cost, mrp, bill_amount, sell_amount, created_at }) => ({
        id,
        medicine_id,
        batch_id,
        movement_type,
        quantity_change: Math.round(Number(quantity_change) || 0),
        balance_after: Math.round(Number(balance_after) || 0),
        reason,
        free_quantity: free_quantity === null || free_quantity === undefined ? null : Math.round(Number(free_quantity) || 0),
        unit_cost: unit_cost ?? null,
        mrp: mrp ?? null,
        bill_amount: bill_amount ?? null,
        sell_amount: sell_amount ?? null,
        created_at,
      }))
    );
    const movementRowsBase = items.flatMap((it) =>
      it.movements.map(({ id, medicine_id, batch_id, movement_type, quantity_change, balance_after, reason, created_at }) => ({
        id,
        medicine_id,
        batch_id,
        movement_type,
        quantity_change: Math.round(Number(quantity_change) || 0),
        balance_after: Math.round(Number(balance_after) || 0),
        reason,
        created_at,
      }))
    );

    const medCount = await upsertInChunks(supabase, 'medicines', medRows, 'id', 50);
    console.log(`✓ Upserted ${medCount} medicines`);

    const batchCount = await upsertInChunks(supabase, 'batches', batchRows, 'medicine_id,batch_number', 50);
    console.log(`✓ Upserted ${batchCount} batches`);

    try {
      const movCount = await upsertInChunks(supabase, 'stock_movements', movementRowsFull, 'id', 100);
      console.log(`✓ Upserted ${movCount} stock movements (with register columns)`);
    } catch (movErr) {
      if (movErr.message && (movErr.message.includes('schema cache') || movErr.message.includes('does not exist'))) {
        console.warn('! Register metadata columns not yet added to stock_movements; uploading base movement columns...');
        const movCount = await upsertInChunks(supabase, 'stock_movements', movementRowsBase, 'id', 100);
        console.log(`✓ Upserted ${movCount} stock movements (base columns)`);
        console.warn('  Run supabase/seed_stock_register.sql (section 0 & 4) in Supabase SQL Editor to enable full register columns + Realtime.');
      } else {
        throw movErr;
      }
    }
    console.log('\nSupabase import completed successfully!');
  } catch (err) {
    console.error('\nSupabase upload failed:', err.message);
    console.error('Check NEXT_PUBLIC_SUPABASE_URL and network connectivity in .env.local.');
    console.error('Note: src/lib/stockRegisterData.json and supabase/seed_stock_register.sql were generated successfully.');
    process.exitCode = 1;
  }
}

run();
