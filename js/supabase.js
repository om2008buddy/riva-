import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});

export function isSchemaMissingError(err) {
  const msg = String(err?.message || err?.details || '');
  const code = String(err?.code || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === 'PGRST202' ||
    msg.includes('Could not find the table') ||
    msg.includes('Could not find the function') ||
    msg.includes('does not exist')
  );
}

export async function fetchLandingStats() {
  const [dealersRes, stockRes, billsRes] = await Promise.all([
    supabase.from('dealers').select('business_id'),
    supabase.from('stock_items').select('business_id'),
    supabase.from('bills').select('business_id, pending_amount'),
  ]);

  if (dealersRes.error || stockRes.error || billsRes.error) {
    return null;
  }

  const init = () => ({ dealers: 0, stock: 0, pendingAmount: 0, pendingBills: 0 });
  const summary = { riva_fashion: init(), shreenath_fancy_les: init() };

  for (const d of dealersRes.data || []) {
    if (summary[d.business_id]) summary[d.business_id].dealers += 1;
  }
  for (const s of stockRes.data || []) {
    if (summary[s.business_id]) summary[s.business_id].stock += 1;
  }
  for (const b of billsRes.data || []) {
    const target = summary[b.business_id];
    if (!target) continue;
    const pending = Number(b.pending_amount || 0);
    if (pending > 0) {
      target.pendingBills += 1;
      target.pendingAmount += pending;
    }
  }
  return summary;
}

export async function fetchBusinessData(businessId) {
  const [dealersRes, stockRes, movementsRes, billsRes, batchesRes, itemsRes, paymentsRes] =
    await Promise.all([
      supabase
        .from('dealers')
        .select('*')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false }),
      supabase
        .from('stock_items')
        .select('*')
        .eq('business_id', businessId)
        .order('item_name', { ascending: true }),
      supabase
        .from('stock_movements')
        .select('*')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
        .limit(80),
      supabase
        .from('bills')
        .select('*')
        .eq('business_id', businessId)
        .order('bill_date', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase
        .from('bill_batches')
        .select('*')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false }),
      supabase
        .from('bill_items')
        .select('*')
        .eq('business_id', businessId),
      supabase
        .from('bill_payments')
        .select('*')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false }),
    ]);

  const firstError =
    dealersRes.error ||
    stockRes.error ||
    movementsRes.error ||
    billsRes.error ||
    batchesRes.error ||
    itemsRes.error ||
    paymentsRes.error;

  if (firstError) {
    throw firstError;
  }

  return {
    dealers: dealersRes.data || [],
    stock: stockRes.data || [],
    movements: movementsRes.data || [],
    bills: billsRes.data || [],
    batches: batchesRes.data || [],
    billItems: itemsRes.data || [],
    payments: paymentsRes.data || [],
  };
}

export async function upsertDealer(businessId, payload, dealerId = null) {
  const record = {
    business_id: businessId,
    dealer_name: payload.dealer_name.trim(),
    firm_name: payload.firm_name.trim(),
    gst_number: payload.gst_number.trim().toUpperCase(),
    phone: payload.phone.trim(),
    address: payload.address.trim(),
  };

  if (dealerId) {
    const { data, error } = await supabase
      .from('dealers')
      .update(record)
      .eq('id', dealerId)
      .eq('business_id', businessId)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const { data, error } = await supabase
    .from('dealers')
    .insert(record)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteDealer(businessId, dealerId) {
  const { error } = await supabase
    .from('dealers')
    .delete()
    .eq('id', dealerId)
    .eq('business_id', businessId);
  if (error) throw error;
}

export async function adjustStockManual(businessId, payload) {
  const { data, error } = await supabase.rpc('adjust_stock_manual', {
    p_business_id: businessId,
    p_item_name: payload.item_name,
    p_unit: payload.unit || 'pcs',
    p_qty_delta: Number(payload.qty_delta || 0),
    p_buy_price: Number(payload.buy_price || 0),
    p_sell_price: Number(payload.sell_price || 0),
    p_note: payload.note || 'Manual stock entry',
  });
  if (error) throw error;
  return data;
}

export async function createSplitBill(businessId, payload) {
  const { data, error } = await supabase.rpc('create_split_bill', {
    p_business_id: businessId,
    p_flow_type: payload.flow_type,
    p_dealer_id: payload.dealer_id || null,
    p_party_name: payload.party_name || '',
    p_party_firm: payload.party_firm || '',
    p_party_gst: payload.party_gst || '',
    p_party_phone: payload.party_phone || '',
    p_party_address: payload.party_address || '',
    p_bill_date: payload.bill_date,
    p_items: payload.items,
    p_kachu_amount: Number(payload.kachu_amount || 0),
    p_gst_amount: Number(payload.gst_amount || 0),
    p_kachu_paid: Number(payload.kachu_paid || 0),
    p_gst_paid: Number(payload.gst_paid || 0),
    p_payment_mode: payload.payment_mode || 'Cash',
    p_notes: payload.notes || '',
  });
  if (error) throw error;
  return data;
}

export async function recordBillPayment(payload) {
  const { data, error } = await supabase.rpc('record_bill_payment', {
    p_bill_id: payload.bill_id,
    p_amount: Number(payload.amount),
    p_payment_date: payload.payment_date,
    p_payment_mode: payload.payment_mode || 'Cash',
    p_note: payload.note || '',
  });
  if (error) throw error;
  return data;
}
