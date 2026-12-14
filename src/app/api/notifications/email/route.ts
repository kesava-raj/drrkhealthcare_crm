import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      toEmail,
      pharmacyName = 'DRRK Healthcare Pharmacy',
      currencySymbol = '₹',
    } = body;

    if (!toEmail || typeof toEmail !== 'string' || !toEmail.includes('@')) {
      return NextResponse.json(
        { error: 'Please enter a valid recipient email address.' },
        { status: 400 }
      );
    }

    // Gather live snapshot directly from Supabase so summary is 100% real data
    let totalMedicines = 0;
    let totalUnits = 0;
    let mrpValuation = 0;
    let lowStockNames: string[] = [];
    let expiringNames: string[] = [];

    const supabase = createAdminClient();
    if (supabase) {
      const [{ data: meds }, { data: batches }] = await Promise.all([
        supabase.from('medicines').select('id, name, reorder_level, mrp').eq('is_active', true),
        supabase
          .from('batches')
          .select('medicine_id, quantity, mrp, expiry_date')
          .eq('is_active', true),
      ]);

      const today = new Date();
      const soonCutoff = new Date();
      soonCutoff.setDate(today.getDate() + 90);

      const qtyByMed = new Map<string, number>();
      const expSet = new Set<string>();

      (batches || []).forEach((b: any) => {
        qtyByMed.set(b.medicine_id, (qtyByMed.get(b.medicine_id) || 0) + (b.quantity || 0));
        totalUnits += b.quantity || 0;
        if (b.expiry_date && (b.quantity || 0) > 0) {
          const exp = new Date(b.expiry_date);
          if (exp <= soonCutoff) expSet.add(b.medicine_id);
        }
      });

      totalMedicines = (meds || []).length;
      (meds || []).forEach((m: any) => {
        const qty = qtyByMed.get(m.id) || 0;
        mrpValuation += qty * (m.mrp || 0);
        if (qty <= (m.reorder_level ?? 20)) {
          lowStockNames.push(`${m.name} (${qty})`);
        }
        if (expSet.has(m.id)) {
          expiringNames.push(m.name);
        }
      });
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const subject = `[${pharmacyName}] Daily Stock Register Summary (${todayStr})`;
    const textBody = [
      `${pharmacyName} — Daily Stock Register Summary (${todayStr})`,
      ``,
      `• Active Medicines: ${totalMedicines}`,
      `• Total Units on Shelf: ${totalUnits.toLocaleString('en-IN')}`,
      `• Stock Valuation (MRP): ${currencySymbol}${Math.round(mrpValuation).toLocaleString('en-IN')}`,
      `• Low Stock Alerts: ${lowStockNames.length} item(s)`,
      lowStockNames.length > 0 ? `  Top Low Stock: ${lowStockNames.slice(0, 8).join(', ')}` : '',
      `• Expiring within 90 Days: ${expiringNames.length} item(s)`,
      expiringNames.length > 0 ? `  Items: ${expiringNames.slice(0, 8).join(', ')}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const resendKey = process.env.RESEND_API_KEY;
    const fromAddress = process.env.EMAIL_FROM || 'DRRK Care CRM <onboarding@resend.dev>';

    if (resendKey) {
      const resendRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [toEmail.trim()],
          subject,
          text: textBody,
        }),
      });

      const resendJson = await resendRes.json();
      if (!resendRes.ok) {
        return NextResponse.json(
          { error: resendJson?.message || 'Resend email delivery failed' },
          { status: 502 }
        );
      }

      return NextResponse.json({
        success: true,
        delivered: true,
        provider: 'resend',
        id: resendJson.id,
        subject,
        summaryText: textBody,
      });
    }

    const mailtoUrl = `mailto:${encodeURIComponent(toEmail.trim())}?subject=${encodeURIComponent(
      subject
    )}&body=${encodeURIComponent(textBody)}`;

    return NextResponse.json({
      success: true,
      delivered: false,
      provider: 'mailto_fallback',
      mailtoUrl,
      subject,
      summaryText: textBody,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to prepare notification email';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
