const path = require('path');
const xlsx = require('xlsx');

const DEFAULT_EXCEL_PATH = path.join(__dirname, '..', 'reference', 'STOCK REGISTER (1).xlsx');

const MONTH_PERIOD_MAP = {
  MARCH: { display: 'MARCH', label: 'March 2026', start: '2026-03-02', end: '2026-03-31' },
  APRIL: { display: 'APRIL', label: 'April 2026', start: '2026-04-01', end: '2026-04-30' },
  MAY: { display: 'MAY', label: 'May 2026', start: '2026-05-01', end: '2026-05-31' },
  JUNE: { display: 'JUNE', label: 'June 2026', start: '2026-06-01', end: '2026-06-30' },
  JULY: { display: 'JULY', label: 'July 2026', start: '2026-07-01', end: '2026-07-31' },
  AUGUEST: { display: 'AUGUST', label: 'August 2026', start: '2026-08-01', end: '2026-08-31' },
  AUGUST: { display: 'AUGUST', label: 'August 2026', start: '2026-08-01', end: '2026-08-31' },
  SEPTEMBER: { display: 'SEPTEMBER', label: 'September 2026', start: '2026-09-01', end: '2026-09-30' },
  'SEPTEMBER (AUG)': { display: 'SEPTEMBER (AUG)', label: 'September 2026 (Aug)', start: '2026-09-01', end: '2026-09-30' },
  OCTOBER: { display: 'OCTOBER', label: 'October 2026', start: '2026-10-01', end: '2026-10-31' },
  NOVEMBER: { display: 'NOVEMBER', label: 'November 2026', start: '2026-11-01', end: '2026-11-30' },
  DECEMBER: { display: 'DECEMBER', label: 'December 2026', start: '2026-12-01', end: '2026-12-14' },
};

const SHEET_LOCATIONS = {
  Sheet1: 'Sheet 1 - Injections Rack',
  Sheet2: 'Sheet 2 - IV Fluids & Consumables',
  Sheet3: 'Sheet 3 - Tablets & Capsules',
  Sheet4: 'Sheet 4 - Syrups & Oral Liquids',
  Sheet5: 'Sheet 5 - Ointments, Drops & Care',
  Sheet6: 'Sheet 6 - Lab Containers & Dispo',
};

/**
 * Parse quantity expressions such as numbers, "NIL", "NN", "10*3", or "2(30ML)".
 */
function parseQuantity(val) {
  if (val === null || val === undefined || val === '') return { qty: 0, packSize: null };
  if (typeof val === 'number') return { qty: isNaN(val) ? 0 : val, packSize: null };

  const raw = String(val).trim().toUpperCase();
  if (!raw || raw === 'NIL' || raw === 'NN' || raw === '-' || raw === 'NA' || raw === 'RETURN') {
    return { qty: 0, packSize: null };
  }

  // Strip notation e.g. "10*3" (10 per strip * 3 strips) or "15*20"
  const stripMatch = raw.match(/^(\d+(?:\.\d+)?)\s*\*\s*(\d+(?:\.\d+)?)$/);
  if (stripMatch) {
    const packSize = Number(stripMatch[1]);
    const strips = Number(stripMatch[2]);
    return { qty: packSize * strips, packSize };
  }

  // Bottle size notation e.g. "2(30ML)"
  const parenMatch = raw.match(/^(\d+(?:\.\d+)?)\s*\(([^)]+)\)$/);
  if (parenMatch) {
    return { qty: Number(parenMatch[1]), packSize: null };
  }

  const num = Number(raw.replace(/,/g, ''));
  return { qty: isNaN(num) ? 0 : num, packSize: null };
}

/**
 * Parse month names or Sheet 6 date range labels like "02-03-2026 TO 31/3/26" into start/end dates.
 */
function parseRowPeriod(label) {
  const raw = String(label || '').trim();
  const upper = raw.toUpperCase();
  if (MONTH_PERIOD_MAP[upper]) {
    const info = MONTH_PERIOD_MAP[upper];
    return {
      monthDisplay: info.display,
      periodLabel: info.label,
      startDate: info.start,
      endDate: info.end,
      inIso: `${info.start}T09:30:00.000Z`,
      outIso: `${info.end}T18:00:00.000Z`,
    };
  }
  const rangeMatch = upper.match(
    /(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})\s*TO\s*(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/
  );
  if (rangeMatch) {
    const sdd = rangeMatch[1].padStart(2, '0');
    const smm = rangeMatch[2].padStart(2, '0');
    const syy = rangeMatch[3].length === 2 ? `20${rangeMatch[3]}` : rangeMatch[3];
    const edd = rangeMatch[4].padStart(2, '0');
    const emm = rangeMatch[5].padStart(2, '0');
    const eyy = rangeMatch[6].length === 2 ? `20${rangeMatch[6]}` : rangeMatch[6];
    const startDate = `${syy}-${smm}-${sdd}`;
    const endDate = `${eyy}-${emm}-${edd}`;
    return {
      monthDisplay: raw,
      periodLabel: `${sdd}/${smm}/${syy} – ${edd}/${emm}/${eyy}`,
      startDate,
      endDate,
      inIso: `${startDate}T09:30:00.000Z`,
      outIso: `${endDate}T18:00:00.000Z`,
    };
  }
  return {
    monthDisplay: raw || '2026-12',
    periodLabel: raw || '2026-12',
    startDate: '2026-12-01',
    endDate: '2026-12-14',
    inIso: '2026-12-01T09:30:00.000Z',
    outIso: '2026-12-14T18:00:00.000Z',
  };
}

/**
 * Infer CRM category matching AddEditMedicineModal CATEGORIES.
 */
function inferCategory(name, sheetName) {
  const u = name.toUpperCase();
  if (sheetName === 'Sheet1') return 'Injection';
  if (sheetName === 'Sheet2') {
    if (u.startsWith('IVF NS') || u.startsWith('IVF DNS') || u.startsWith('IVF RL') || u.includes('DEXTROSE')) {
      return 'IV Infusion';
    }
    if (u.startsWith('INJ')) return 'Injection';
    if (u.startsWith('NEB ')) return 'Inhaler / Rotacap';
    return 'Other';
  }
  if (sheetName === 'Sheet3') {
    if (/^C[\.\s]/.test(u) || u.includes('CAPS')) return 'Capsule';
    if (u.includes('SACHET')) return 'Powder / Sachet';
    if (u.startsWith('RECTOL') || u === 'I G PAINT') return 'Other';
    return 'Tablet';
  }
  if (sheetName === 'Sheet4') {
    if (u.includes('POWDER') || u.includes('GLUCOSE')) return 'Powder / Sachet';
    if (u.includes('SUSP')) return 'Suspension';
    if (u.includes('DROPS')) return 'Eye / Ear Drops';
    if (u.includes('OIL') || u.includes('PARAFFIN') || u.includes('ORS JUICE')) return 'Other';
    return 'Syrup';
  }
  if (sheetName === 'Sheet5') {
    if (u.includes('DROPS') || u.startsWith('NASO') || u.startsWith('NASELIN') || u.startsWith('NASIVION')) {
      return 'Eye / Ear Drops';
    }
    if (u.includes('POWDER') || u.includes('SACHE')) return 'Powder / Sachet';
    if (u.includes('SOAP') || u.includes('SHAMPOO') || u.includes('MOUTH WASH') || u.includes('KIT') || u.includes('CLOVE OIL') || u.includes('BIOLINE') || u.includes('VERICOSE') || u.includes('ARACHITOL')) {
      return 'Other';
    }
    return 'Ointment / Gel';
  }
  return 'Other';
}

/**
 * Extract dosage strength from item name when present.
 */
function inferStrength(name) {
  const match = name.match(/\b(\d+(?:\.\d+)?\s*(?:MG|MCG|GM|G|ML|IU|%)(?:\s*\/\s*\d+(?:\.\d+)?\s*(?:ML|MG))?)\b/i);
  return match ? match[1].replace(/\s+/g, ' ').toUpperCase() : 'Standard';
}

/**
 * Infer clean unit pack size label and HSN code.
 */
function inferPackAndHsn(name, category, sheetName, stripSize) {
  let hsn = '30049099';
  if (category === 'Other' && (sheetName === 'Sheet2' || sheetName === 'Sheet6')) {
    hsn = name.toUpperCase().includes('CONTAINER') ? '39233090' : '90183100';
  } else if (category === 'IV Infusion') {
    hsn = '30049011';
  }

  let packSizeLabel = '1 Unit';
  if (stripSize && stripSize > 1) {
    packSizeLabel = category === 'Capsule' ? `${stripSize} Capsules/Strip (Unit: 1 Cap)` : `${stripSize} Tablets/Strip (Unit: 1 Tab)`;
  } else if (category === 'Injection') {
    packSizeLabel = '1 Vial / Ampoule';
  } else if (category === 'Syrup' || category === 'Suspension') {
    packSizeLabel = '1 Bottle';
  } else if (category === 'IV Infusion') {
    packSizeLabel = '1 IV Bottle';
  } else if (category === 'Ointment / Gel') {
    packSizeLabel = '1 Tube / Pack';
  } else if (category === 'Eye / Ear Drops') {
    packSizeLabel = '1 Dropper Bottle';
  } else if (category === 'Inhaler / Rotacap') {
    packSizeLabel = '1 Respule / Unit';
  } else if (category === 'Powder / Sachet') {
    packSizeLabel = '1 Sachet / Jar';
  } else if (category === 'Tablet') {
    packSizeLabel = '1 Tablet';
  } else if (category === 'Capsule') {
    packSizeLabel = '1 Capsule';
  }

  return { unit_pack_size: packSizeLabel, hsn_code: hsn };
}

/**
 * Deterministic UUID generator (bbbbbbbb-0000-4000-8000-000000000XXX) for stable upserts.
 */
function makeDeterministicId(prefixHex, index) {
  const tail = String(index).padStart(12, '0');
  return `${prefixHex}-0000-4000-8000-${tail}`;
}

/**
 * Infer per-unit strip divisor for Sheet3 items where AMOUNT and MRP are priced per strip.
 */
function inferRowDivisor(sheetName, monthRecQty, explicitPackSize, rawCost, rawMrp, billAmt, usedQty, sellAmt) {
  if (sheetName !== 'Sheet3') return 1;

  // Prefer exact strip count implied by BILL / rawCost (handles both "10*4" and "4*10" notations)
  if (monthRecQty > 0 && rawCost > 0 && billAmt > 0) {
    const impliedStrips = billAmt / rawCost;
    if (impliedStrips > 0) {
      const ratio = monthRecQty / impliedStrips;
      for (const candidate of [10, 15, 20, 30, 5, 14, 6, 2]) {
        if (Math.abs(ratio - candidate) <= 1.5 && monthRecQty >= candidate) {
          return candidate;
        }
      }
    }
  }

  if (explicitPackSize && explicitPackSize > 1) return explicitPackSize;

  // Check if MRP / (SELL / USED) is close to a standard strip count
  if (rawMrp > 0 && usedQty > 0 && sellAmt > 0) {
    const sellPerUnit = sellAmt / usedQty;
    if (sellPerUnit > 0) {
      const ratio = rawMrp / sellPerUnit;
      for (const candidate of [10, 15, 20, 30, 5, 14, 6, 2]) {
        if (Math.abs(ratio - candidate) <= 1.5) {
          return candidate;
        }
      }
    }
  }

  return 1;
}

/**
 * Parse all 6 sheets from STOCK REGISTER (1).xlsx into normalized items, batches, and movements.
 */
function parseStockRegister(excelPath = DEFAULT_EXCEL_PATH) {
  const wb = xlsx.readFile(excelPath);
  const items = [];
  let globalIndex = 0;

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    const rows = xlsx.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true });

    const headerRowIdx = rows.findIndex(r =>
      r.some(v => typeof v === 'string' && ['MONTH', 'DATE'].includes(v.trim().toUpperCase()))
    );
    if (headerRowIdx < 0) continue;

    const headerRow = rows[headerRowIdx];
    const startCols = [];
    for (let c = 0; c < headerRow.length; c++) {
      const h = String(headerRow[c] || '').trim().toUpperCase();
      if (h === 'MONTH' || h === 'DATE') startCols.push(c);
    }

    for (let i = 0; i < startCols.length; i++) {
      const sc = startCols[i];
      const nextSc = i + 1 < startCols.length ? startCols[i + 1] : headerRow.length + 1;

      const titleParts = [];
      for (let r = 0; r < headerRowIdx; r++) {
        for (let c = sc; c < nextSc; c++) {
          const val = String((rows[r] && rows[r][c]) || '').trim();
          if (val && val !== '+') titleParts.push(val);
        }
      }
      const name = titleParts.join(' ').replace(/\s+/g, ' ').trim();
      if (!name) continue; // Skips stray empty template columns (e.g., Sheet3 col 561)

      const colMap = [];
      for (let c = sc; c < nextSc; c++) {
        let h = String(headerRow[c] || '').trim().toUpperCase();
        if (h === 'BILLL') h = 'BILL';
        if (h === 'SEELL') h = 'SELL';
        if (h) colMap.push({ c, h });
      }

      const monthlyRecords = [];
      let totalRow = null;
      let isReturned = false;
      const isBottleTracked = name.toUpperCase().includes('THYROXINE');

      for (let r = headerRowIdx + 1; r < rows.length; r++) {
        const label = String((rows[r] && rows[r][sc]) || '').trim();
        if (!label) continue;

        let seenAmt = false;
        let seenBal = false;
        let recRaw = '';
        let recQty = 0;
        let recPackSize = null;
        let freeRaw = '';
        let freeQty = 0;
        let freePackSize = null;
        let usedRaw = '';
        let usedQty = 0;
        let unitCostRaw = 0;
        let mrpRaw = 0;
        let billRaw = '';
        let billAmt = 0;
        let sellRaw = '';
        let sellAmt = 0;
        let balanceRaw = '';
        let balanceNum = null;
        let closingValue = 0;
        let closingValueRaw = '';

        for (const { c, h } of colMap) {
          const v = rows[r][c];
          if (h === 'MONTH' || h === 'DATE') continue;
          if (String(v).trim().toUpperCase() === 'RETURN') isReturned = true;

          if (h === 'RECEIVED') {
            recRaw = String(v ?? '').trim();
            const parsed = parseQuantity(v);
            if (isBottleTracked && /^\d+\s*\*\s*\d+$/.test(recRaw)) {
              const [a, b] = recRaw.split('*').map(Number);
              recQty = Math.min(a, b);
              recPackSize = 1;
            } else {
              recQty = parsed.qty;
              recPackSize = parsed.packSize;
            }
          } else if (h === 'AMOUNT' && !seenAmt) {
            seenAmt = true;
            unitCostRaw = parseQuantity(v).qty;
          } else if (h === 'AMOUNT' && seenAmt) {
            closingValueRaw = String(v ?? '').trim();
            closingValue = parseQuantity(v).qty;
          } else if (h === 'MRP') {
            mrpRaw = parseQuantity(v).qty;
          } else if (h === 'FREE') {
            const fv = String(v ?? '').trim();
            if (fv) freeRaw = freeRaw ? `${freeRaw}+${fv}` : fv;
            const parsed = parseQuantity(v);
            freeQty += parsed.qty;
            if (parsed.packSize && !freePackSize) freePackSize = parsed.packSize;
          } else if (h === 'USED') {
            usedRaw = String(v ?? '').trim();
            usedQty += parseQuantity(v).qty;
          } else if (h === 'BILL') {
            billRaw = String(v ?? '').trim();
            billAmt = parseQuantity(v).qty;
          } else if (h === 'SELL') {
            sellRaw = String(v ?? '').trim();
            sellAmt = parseQuantity(v).qty;
          } else if (h === 'BALANCE' && !seenBal) {
            seenBal = true;
            balanceRaw = String(v ?? '').trim().toUpperCase();
            if (balanceRaw === 'NIL' || balanceRaw === 'RETURN') {
              balanceNum = 0;
            } else if (v !== '' && !isNaN(Number(v))) {
              balanceNum = Number(v);
            }
          }
        }

        if (label.toUpperCase() === 'TOTAL') {
          totalRow = {
            recRaw,
            recQty,
            freeRaw,
            freeQty,
            usedRaw,
            usedQty,
            billRaw,
            billAmt,
            sellRaw,
            sellAmt,
            balanceRaw,
            balanceNum,
            closingValueRaw,
            closingValue,
          };
          continue;
        }

        const explicitPack = isBottleTracked ? 1 : (recPackSize || freePackSize || null);
        const divisor = isBottleTracked ? 1 : inferRowDivisor(sheetName, recQty, explicitPack, unitCostRaw, mrpRaw, billAmt, usedQty, sellAmt);

        const periodInfo = parseRowPeriod(label);
        monthlyRecords.push({
          monthDisplay: periodInfo.monthDisplay,
          period: periodInfo.periodLabel,
          rawPeriod: label,
          startDate: periodInfo.startDate,
          endDate: periodInfo.endDate,
          inIso: periodInfo.inIso,
          outIso: periodInfo.outIso,
          receivedRaw: recRaw,
          received: recQty,
          freeRaw,
          free: freeQty,
          usedRaw,
          used: usedQty,
          packDivisor: divisor,
          rawUnitCost: unitCostRaw,
          rawMrp: mrpRaw,
          unitCost: divisor > 1 ? Number((unitCostRaw / divisor).toFixed(2)) : Number(unitCostRaw.toFixed(2)),
          unitMrp: divisor > 1 ? Number((mrpRaw / divisor).toFixed(2)) : Number(mrpRaw.toFixed(2)),
          billRaw,
          billAmount: billAmt,
          sellRaw,
          sellAmount: sellAmt,
          balanceRaw,
          balance: balanceNum,
          closingValueRaw,
          closingValue,
        });
      }

      globalIndex++;
      const medicineId = makeDeterministicId('bbbbbbbb', globalIndex);
      const batchId = makeDeterministicId('cccccccc', globalIndex);

      const sumRec = monthlyRecords.reduce((s, m) => s + m.received, 0);
      const sumFree = monthlyRecords.reduce((s, m) => s + m.free, 0);
      const sumUsed = monthlyRecords.reduce((s, m) => s + m.used, 0);
      const calcBal = Math.max(0, sumRec + sumFree - sumUsed);

      // Determine final closing stock balance
      let finalBalance = calcBal;
      if (isReturned) {
        finalBalance = 0;
      } else if (totalRow && totalRow.balanceNum !== null) {
        // Handle shifted TOTAL row (e.g., T.ECOSPRIN AV 75 MG where closing value was put in BALANCE and balance in SELL)
        if (
          totalRow.balanceNum > calcBal + 50 &&
          totalRow.closingValue === 0 &&
          Math.abs(totalRow.sellAmt - calcBal) <= 1
        ) {
          finalBalance = calcBal;
        } else {
          finalBalance = Math.max(0, Math.round(totalRow.balanceNum));
        }
      } else if (monthlyRecords.length > 0) {
        const lastWithBal = [...monthlyRecords].reverse().find(m => m.balance !== null);
        if (lastWithBal) finalBalance = Math.max(0, Math.round(lastWithBal.balance));
      }

      // Determine latest unit purchase price, unit MRP, and strip pack size
      // and backfill missing unitCost/unitMrp on usage-only months (e.g. December)
      let latestUnitCost = 0;
      let latestUnitMrp = 0;
      let latestStripSize = null;
      let latestSellUnit = 0;
      for (const m of monthlyRecords) {
        if (m.unitCost > 0) latestUnitCost = m.unitCost;
        else if (latestUnitCost > 0 && m.used > 0) m.unitCost = latestUnitCost;

        if (m.unitMrp > 0) latestUnitMrp = m.unitMrp;
        else if (latestUnitMrp > 0 && m.used > 0) m.unitMrp = latestUnitMrp;

        if (m.packDivisor > 1) latestStripSize = m.packDivisor;
        if (m.used > 0 && m.sellAmount > 0) {
          latestSellUnit = Number((m.sellAmount / m.used).toFixed(2));
        }
      }

      // Fallback MRP if missing
      const effectiveMrp = latestUnitMrp > 0
        ? latestUnitMrp
        : latestSellUnit > 0
          ? latestSellUnit
          : latestUnitCost > 0
            ? Number((latestUnitCost * 1.25).toFixed(2))
            : 0;

      const category = inferCategory(name, sheetName);
      const strength = inferStrength(name);
      const { unit_pack_size, hsn_code } = inferPackAndHsn(name, category, sheetName, latestStripSize);
      const finalPackSize = isBottleTracked ? '120 Tablets/Bottle' : unit_pack_size;
      const reorderLevel = sheetName === 'Sheet3' ? 50 : sheetName === 'Sheet6' ? 20 : 10;

      const batchNumber = `SR-${sheetName.replace('Sheet', 'S')}-${String(i + 1).padStart(3, '0')}`;

      // Build stock movements chronologically and date-wise register rows with weighted average BILL cost
      const movements = [];
      const registerEntries = [];
      let runningBal = 0;
      let moveSeq = 0;
      let poolQty = 0;
      let poolVal = 0;
      let lastEffectiveCost = latestUnitCost;

      for (const m of monthlyRecords) {
        const totalIn = m.received + m.free;
        const rowRunningBefore = runningBal;
        const inCost =
          m.billAmount > 0
            ? m.billAmount
            : totalIn > 0
              ? m.received * (m.unitCost || lastEffectiveCost)
              : 0;

        if (totalIn > 0) {
          poolQty += totalIn;
          poolVal += inCost;
          if (poolQty > 0 && poolVal > 0) {
            lastEffectiveCost = poolVal / poolQty;
          }
        } else if (m.billAmount > 0) {
          poolVal += m.billAmount;
          if (poolQty > 0) {
            lastEffectiveCost = poolVal / poolQty;
          }
        }

        const avgCost = poolQty > 0 && poolVal > 0
          ? poolVal / poolQty
          : (m.unitCost || lastEffectiveCost || 0);

        let rowCogs = 0;
        if (m.used > 0) {
          if (poolQty >= m.used && poolQty > 0) {
            rowCogs = m.used * avgCost;
            poolVal = Math.max(0, poolVal - rowCogs);
            poolQty -= m.used;
          } else if (poolQty > 0) {
            rowCogs = poolVal;
            poolVal = 0;
            poolQty = 0;
          } else {
            rowCogs = m.used * (lastEffectiveCost || m.unitCost || 0);
          }
        }

        if (totalIn > 0) {
          moveSeq++;
          runningBal += totalIn;
          movements.push({
            id: makeDeterministicId('dddddddd', globalIndex * 100 + moveSeq),
            medicine_id: medicineId,
            batch_id: batchId,
            movement_type: moveSeq === 1 ? 'initial' : 'purchase',
            quantity_change: totalIn,
            balance_after: runningBal,
            reason: `${m.period}: Received ${m.received}${m.free > 0 ? ` + ${m.free} Free` : ''} (${sheetName})`,
            created_at: m.inIso,
            medicine_name: name,
            batch_number: batchNumber,
            created_by_name: 'Stock Register Import',
          });
        }
        if (m.used > 0) {
          moveSeq++;
          runningBal = Math.max(0, runningBal - m.used);
          movements.push({
            id: makeDeterministicId('dddddddd', globalIndex * 100 + moveSeq),
            medicine_id: medicineId,
            batch_id: batchId,
            movement_type: 'sale',
            quantity_change: -m.used,
            balance_after: runningBal,
            reason: `${m.period}: Dispensed / Used ${m.used} units (${sheetName})`,
            created_at: m.outIso,
            medicine_name: name,
            batch_number: batchNumber,
            created_by_name: 'Stock Register Import',
          });
        }
        const computedRowBal = m.balance !== null ? m.balance : runningBal;
        const effectiveRowUnitCost =
          m.used > 0
            ? Number((rowCogs / m.used).toFixed(2))
            : totalIn > 0 && inCost > 0
              ? Number((inCost / totalIn).toFixed(2))
              : m.unitCost;

        registerEntries.push({
          medicine_id: medicineId,
          month: m.monthDisplay,
          period: m.period,
          start_date: m.startDate,
          end_date: m.endDate,
          opening_balance: rowRunningBefore,
          received_raw: m.receivedRaw,
          received: m.received,
          raw_amount: m.rawUnitCost,
          raw_mrp: m.rawMrp,
          free_raw: m.freeRaw,
          free: m.free,
          used_raw: m.usedRaw,
          used: m.used,
          unit_cost: effectiveRowUnitCost,
          cogs_amount: Number(rowCogs.toFixed(2)),
          mrp: m.unitMrp,
          bill_raw: m.billRaw,
          bill_amount: m.billAmount,
          sell_raw: m.sellRaw,
          sell_amount: m.sellAmount,
          balance_raw: m.balanceRaw,
          closing_balance: computedRowBal,
          closing_value_raw: m.closingValueRaw,
          closing_value: m.closingValue,
        });
      }

      const closingEffectivePurchasePrice =
        finalBalance > 0 && poolVal > 0
          ? Number((poolVal / finalBalance).toFixed(2))
          : Number((lastEffectiveCost || latestUnitCost).toFixed(2));

      // If final register balance differs from running sum (e.g. RETURN or opening balance), record adjustment
      if (isReturned && runningBal > 0) {
        moveSeq++;
        movements.push({
          id: makeDeterministicId('dddddddd', globalIndex * 100 + moveSeq),
          medicine_id: medicineId,
          batch_id: batchId,
          movement_type: 'return',
          quantity_change: -runningBal,
          balance_after: 0,
          reason: `Returned to supplier per Stock Register (${sheetName})`,
          created_at: '2026-05-31T18:00:00.000Z',
          medicine_name: name,
          batch_number: batchNumber,
          created_by_name: 'Stock Register Import',
        });
      } else if (!isReturned && finalBalance !== runningBal) {
        moveSeq++;
        const diff = finalBalance - runningBal;
        movements.push({
          id: makeDeterministicId('dddddddd', globalIndex * 100 + moveSeq),
          medicine_id: medicineId,
          batch_id: batchId,
          movement_type: moveSeq === 1 ? 'initial' : 'adjustment',
          quantity_change: diff,
          balance_after: finalBalance,
          reason: moveSeq === 1
            ? `Opening / Closing balance from Stock Register (${sheetName})`
            : `Stock Register reconciliation to physical balance (${finalBalance})`,
          created_at: '2026-12-14T12:00:00.000Z',
          medicine_name: name,
          batch_number: batchNumber,
          created_by_name: 'Stock Register Import',
        });
      }

      // Handle shifted TOTAL row (e.g., T.ECOSPRIN AV 75 MG)
      const isShiftedTotal =
        totalRow &&
        totalRow.balanceNum !== null &&
        totalRow.balanceNum > calcBal + 50 &&
        totalRow.closingValue === 0 &&
        Math.abs(totalRow.sellAmt - calcBal) <= 1;

      const totalSellSum = monthlyRecords.reduce((s, m) => s + m.sellAmount, 0);
      const totalBillSum = monthlyRecords.reduce((s, m) => s + m.billAmount, 0);
      const registerTotal = {
        medicine_id: medicineId,
        received: totalRow && totalRow.recQty ? totalRow.recQty : sumRec,
        free: totalRow && totalRow.freeQty ? totalRow.freeQty : sumFree,
        used: totalRow && totalRow.usedQty ? totalRow.usedQty : sumUsed,
        bill: totalRow && totalRow.billAmt ? totalRow.billAmt : Number(totalBillSum.toFixed(2)),
        sell:
          totalRow && !isShiftedTotal && totalRow.sellAmt
            ? totalRow.sellAmt
            : Number(totalSellSum.toFixed(2)),
        balance: finalBalance,
        balance_display: isReturned
          ? 'RETURN'
          : totalRow?.balanceRaw === 'NIL'
            ? 'NIL'
            : String(finalBalance),
        closing_amount: isShiftedTotal
          ? totalRow.balanceNum
          : totalRow
            ? totalRow.closingValue
            : 0,
      };

      items.push({
        index: globalIndex,
        sheet: sheetName,
        medicine: {
          id: medicineId,
          name,
          generic_name: name,
          manufacturer: 'Stock Register Item',
          category,
          strength,
          unit_pack_size: finalPackSize,
          hsn_code,
          tax_gst_percentage: sheetName === 'Sheet6' ? 0 : 12,
          mrp: effectiveMrp,
          default_supplier_id: null,
          reorder_level: reorderLevel,
          prescription_required: sheetName === 'Sheet1' || sheetName === 'Sheet3',
          is_active: true,
        },
        batch: {
          id: batchId,
          medicine_id: medicineId,
          batch_number: batchNumber,
          expiry_date: '2028-06-30',
          quantity: finalBalance,
          purchase_price: closingEffectivePurchasePrice,
          mrp: effectiveMrp,
          supplier_id: null,
          storage_location: SHEET_LOCATIONS[sheetName] || sheetName,
          is_active: true,
        },
        stats: {
          totalReceived: totalRow ? (totalRow.recQty || sumRec) : sumRec,
          totalFree: totalRow ? (totalRow.freeQty || sumFree) : sumFree,
          totalUsed: totalRow ? (totalRow.usedQty || sumUsed) : sumUsed,
          finalBalance,
          isReturned,
          latestUnitCost,
          latestUnitMrp: effectiveMrp,
          latestSellUnit,
          latestStripSize,
        },
        movements,
        registerEntries,
        registerTotal,
      });
    }
  }

  return items;
}

module.exports = { parseStockRegister };
