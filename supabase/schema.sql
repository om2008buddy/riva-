-- ============================================================================
-- Riva Fashion & Shreenath Fancy Les — Billing & Inventory Supabase Schema
-- Run this entire script once in your Supabase Dashboard -> SQL Editor.
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Dealers (scoped per business)
create table if not exists public.dealers (
  id uuid primary key default gen_random_uuid(),
  business_id text not null check (business_id in ('riva_fashion', 'shreenath_fancy_les')),
  dealer_name text not null,
  firm_name text not null,
  gst_number text not null default '',
  phone text not null,
  address text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_dealers_business on public.dealers (business_id, created_at desc);

-- 2. Stock Items (scoped per business, unique case-insensitively by item_name)
create table if not exists public.stock_items (
  id uuid primary key default gen_random_uuid(),
  business_id text not null check (business_id in ('riva_fashion', 'shreenath_fancy_les')),
  item_name text not null,
  item_key text generated always as (lower(trim(item_name))) stored,
  unit text not null default 'pcs',
  quantity numeric(12, 2) not null default 0 check (quantity >= 0),
  last_buy_price numeric(12, 2) not null default 0,
  default_sell_price numeric(12, 2) not null default 0,
  updated_at timestamptz not null default now(),
  unique (business_id, item_key)
);

create index if not exists idx_stock_business on public.stock_items (business_id, item_name);

-- 3. Stock Movements Audit Log
create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  business_id text not null check (business_id in ('riva_fashion', 'shreenath_fancy_les')),
  stock_item_id uuid not null references public.stock_items(id) on delete cascade,
  item_name text not null,
  change_qty numeric(12, 2) not null,
  unit_price numeric(12, 2) not null default 0,
  source_type text not null check (source_type in ('manual', 'buying', 'selling')),
  reference_id uuid,
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_stock_movements_business on public.stock_movements (business_id, created_at desc);

-- 4. Bill Batches (links split Kachu + GST bills back to a single purchase/sale & items)
create table if not exists public.bill_batches (
  id uuid primary key default gen_random_uuid(),
  business_id text not null check (business_id in ('riva_fashion', 'shreenath_fancy_les')),
  flow_type text not null check (flow_type in ('buying', 'selling')),
  dealer_id uuid references public.dealers(id) on delete set null,
  party_name text not null default 'Walk-in Customer',
  party_firm text not null default '',
  party_gst text not null default '',
  party_phone text not null default '',
  party_address text not null default '',
  bill_date date not null default current_date,
  total_amount numeric(12, 2) not null check (total_amount > 0),
  kachu_amount numeric(12, 2) not null default 0 check (kachu_amount >= 0),
  gst_amount numeric(12, 2) not null default 0 check (gst_amount >= 0),
  notes text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_bill_batches_business on public.bill_batches (business_id, flow_type, created_at desc);

-- 5. Line Items per Bill Batch
create table if not exists public.bill_items (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.bill_batches(id) on delete cascade,
  business_id text not null check (business_id in ('riva_fashion', 'shreenath_fancy_les')),
  item_name text not null,
  quantity numeric(12, 2) not null check (quantity > 0),
  price_per_piece numeric(12, 2) not null check (price_per_piece >= 0),
  line_total numeric(12, 2) not null check (line_total >= 0)
);

create index if not exists idx_bill_items_batch on public.bill_items (batch_id);

-- 6. Sequential Bill Number Tracker
create table if not exists public.bill_sequences (
  seq_key text primary key,
  last_seq integer not null default 0
);

-- 7. Individual Bills (separate Kachu and GST bills shown in lists & dashboard)
create table if not exists public.bills (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.bill_batches(id) on delete cascade,
  business_id text not null check (business_id in ('riva_fashion', 'shreenath_fancy_les')),
  flow_type text not null check (flow_type in ('buying', 'selling')),
  bill_type text not null check (bill_type in ('kachu', 'gst')),
  bill_no text not null,
  bill_date date not null default current_date,
  dealer_id uuid references public.dealers(id) on delete set null,
  party_name text not null default 'Walk-in Customer',
  party_firm text not null default '',
  party_gst text not null default '',
  party_phone text not null default '',
  party_address text not null default '',
  amount numeric(12, 2) not null check (amount > 0),
  paid_amount numeric(12, 2) not null default 0 check (paid_amount >= 0),
  pending_amount numeric(12, 2) not null check (pending_amount >= 0),
  status text not null check (status in ('paid', 'partial', 'pending')),
  created_at timestamptz not null default now(),
  unique (business_id, bill_no)
);

create index if not exists idx_bills_lookup on public.bills (business_id, flow_type, bill_type, bill_date desc, created_at desc);
create index if not exists idx_bills_pending on public.bills (business_id, pending_amount) where pending_amount > 0;

-- 8. Bill Payment Ledger
create table if not exists public.bill_payments (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.bills(id) on delete cascade,
  business_id text not null check (business_id in ('riva_fashion', 'shreenath_fancy_les')),
  amount numeric(12, 2) not null check (amount > 0),
  payment_date date not null default current_date,
  payment_mode text not null default 'Cash',
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_bill_payments_bill on public.bill_payments (bill_id, created_at desc);

-- ============================================================================
-- Helper Function: Generate Next Bill Number
-- ============================================================================
create or replace function public.next_bill_number(
  p_business_id text,
  p_flow_type text,
  p_bill_type text
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz_prefix text;
  v_flow_prefix text;
  v_type_prefix text;
  v_seq_key text;
  v_next_seq integer;
begin
  v_biz_prefix := case when p_business_id = 'riva_fashion' then 'RF' else 'SF' end;
  v_flow_prefix := case when p_flow_type = 'buying' then 'B' else 'S' end;
  v_type_prefix := case when p_bill_type = 'kachu' then 'K' else 'G' end;
  v_seq_key := v_biz_prefix || '-' || v_flow_prefix || v_type_prefix;

  insert into public.bill_sequences (seq_key, last_seq)
  values (v_seq_key, 1)
  on conflict (seq_key)
  do update set last_seq = public.bill_sequences.last_seq + 1
  returning last_seq into v_next_seq;

  return v_seq_key || '-' || lpad(v_next_seq::text, 4, '0');
end;
$$;

-- ============================================================================
-- RPC 1: Manual Stock Add / Adjustment
-- ============================================================================
create or replace function public.adjust_stock_manual(
  p_business_id text,
  p_item_name text,
  p_unit text default 'pcs',
  p_qty_delta numeric default 0,
  p_buy_price numeric default 0,
  p_sell_price numeric default 0,
  p_note text default 'Manual stock entry'
) returns public.stock_items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item_name text := trim(p_item_name);
  v_item_key text := lower(trim(p_item_name));
  v_stock public.stock_items;
  v_new_qty numeric(12, 2);
begin
  if v_item_name = '' then
    raise exception 'Item name is required.';
  end if;

  select * into v_stock
  from public.stock_items
  where business_id = p_business_id and item_key = v_item_key
  for update;

  if found then
    v_new_qty := v_stock.quantity + coalesce(p_qty_delta, 0);
    if v_new_qty < 0 then
      raise exception 'Stock cannot go below 0 for item "%". Current qty: %', v_stock.item_name, v_stock.quantity;
    end if;

    update public.stock_items
    set
      item_name = v_item_name,
      unit = coalesce(nullif(trim(p_unit), ''), unit),
      quantity = v_new_qty,
      last_buy_price = case when coalesce(p_buy_price, 0) > 0 then p_buy_price else last_buy_price end,
      default_sell_price = case when coalesce(p_sell_price, 0) > 0 then p_sell_price else default_sell_price end,
      updated_at = now()
    where id = v_stock.id
    returning * into v_stock;
  else
    if coalesce(p_qty_delta, 0) < 0 then
      raise exception 'Cannot create new stock item "%" with negative quantity.', v_item_name;
    end if;

    insert into public.stock_items (
      business_id, item_name, unit, quantity, last_buy_price, default_sell_price
    ) values (
      p_business_id,
      v_item_name,
      coalesce(nullif(trim(p_unit), ''), 'pcs'),
      coalesce(p_qty_delta, 0),
      coalesce(p_buy_price, 0),
      coalesce(p_sell_price, 0)
    )
    returning * into v_stock;
  end if;

  if coalesce(p_qty_delta, 0) <> 0 then
    insert into public.stock_movements (
      business_id, stock_item_id, item_name, change_qty, unit_price, source_type, note
    ) values (
      p_business_id,
      v_stock.id,
      v_stock.item_name,
      p_qty_delta,
      case when coalesce(p_buy_price, 0) > 0 then p_buy_price else v_stock.last_buy_price end,
      'manual',
      coalesce(nullif(trim(p_note), ''), 'Manual stock adjustment')
    );
  end if;

  return v_stock;
end;
$$;

-- ============================================================================
-- RPC 2: Create Buying or Selling Split Bill (Kachu + GST) + Sync Stock
-- p_items JSONB array: [{ "item_name": "...", "quantity": 10, "price_per_piece": 250 }]
-- ============================================================================
create or replace function public.create_split_bill(
  p_business_id text,
  p_flow_type text,
  p_dealer_id uuid default null,
  p_party_name text default '',
  p_party_firm text default '',
  p_party_gst text default '',
  p_party_phone text default '',
  p_party_address text default '',
  p_bill_date date default current_date,
  p_items jsonb default '[]'::jsonb,
  p_kachu_amount numeric default 0,
  p_gst_amount numeric default 0,
  p_kachu_paid numeric default 0,
  p_gst_paid numeric default 0,
  p_payment_mode text default 'Cash',
  p_notes text default ''
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dealer public.dealers;
  v_party_name text := trim(coalesce(p_party_name, ''));
  v_party_firm text := trim(coalesce(p_party_firm, ''));
  v_party_gst text := trim(coalesce(p_party_gst, ''));
  v_party_phone text := trim(coalesce(p_party_phone, ''));
  v_party_address text := trim(coalesce(p_party_address, ''));

  v_item jsonb;
  v_item_name text;
  v_item_key text;
  v_qty numeric(12, 2);
  v_price numeric(12, 2);
  v_line_total numeric(12, 2);
  v_total_amount numeric(12, 2) := 0;

  v_kachu numeric(12, 2) := round(coalesce(p_kachu_amount, 0), 2);
  v_gst numeric(12, 2) := round(coalesce(p_gst_amount, 0), 2);
  v_kachu_paid numeric(12, 2) := round(coalesce(p_kachu_paid, 0), 2);
  v_gst_paid numeric(12, 2) := round(coalesce(p_gst_paid, 0), 2);

  v_batch_id uuid;
  v_stock public.stock_items;
  v_bill_id uuid;
  v_bill_no text;
  v_pending numeric(12, 2);
  v_status text;
  v_created_bills jsonb := '[]'::jsonb;
begin
  if p_flow_type not in ('buying', 'selling') then
    raise exception 'Invalid flow_type: %', p_flow_type;
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'At least one item is required.';
  end if;

  -- Load dealer if provided; require dealer on buying bills
  if p_dealer_id is not null then
    select * into v_dealer
    from public.dealers
    where id = p_dealer_id and business_id = p_business_id;

    if not found then
      raise exception 'Selected dealer was not found for this business.';
    end if;

    v_party_name := v_dealer.dealer_name;
    v_party_firm := v_dealer.firm_name;
    v_party_gst := v_dealer.gst_number;
    v_party_phone := v_dealer.phone;
    v_party_address := v_dealer.address;
  elsif p_flow_type = 'buying' then
    raise exception 'Dealer is required for a Buying bill.';
  else
    if v_party_name = '' then
      v_party_name := 'Walk-in Customer';
    end if;
  end if;

  -- Calculate total amount from line items
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_item_name := trim(coalesce(v_item->>'item_name', ''));
    v_qty := round(coalesce((v_item->>'quantity')::numeric, 0), 2);
    v_price := round(coalesce((v_item->>'price_per_piece')::numeric, 0), 2);

    if v_item_name = '' then
      raise exception 'Every line item must have an item name.';
    end if;
    if v_qty <= 0 then
      raise exception 'Quantity for "%" must be greater than 0.', v_item_name;
    end if;
    if v_price < 0 then
      raise exception 'Price for "%" cannot be negative.', v_item_name;
    end if;

    v_line_total := round(v_qty * v_price, 2);
    v_total_amount := v_total_amount + v_line_total;
  end loop;

  if v_total_amount <= 0 then
    raise exception 'Grand total must be greater than 0.';
  end if;

  if v_kachu < 0 or v_gst < 0 then
    raise exception 'Kachu and GST amounts cannot be negative.';
  end if;

  if abs((v_kachu + v_gst) - v_total_amount) > 0.05 then
    raise exception 'Kachu (%) + GST (%) must equal Total Amount (%).', v_kachu, v_gst, v_total_amount;
  end if;

  -- Adjust exact rounding drift if within 0.05
  if (v_kachu + v_gst) <> v_total_amount then
    if v_gst > 0 then
      v_gst := v_total_amount - v_kachu;
    else
      v_kachu := v_total_amount - v_gst;
    end if;
  end if;

  if v_kachu_paid < 0 or v_kachu_paid > v_kachu then
    raise exception 'Paid Kachu amount (%) must be between 0 and Kachu bill amount (%).', v_kachu_paid, v_kachu;
  end if;

  if v_gst_paid < 0 or v_gst_paid > v_gst then
    raise exception 'Paid GST amount (%) must be between 0 and GST bill amount (%).', v_gst_paid, v_gst;
  end if;

  -- Insert bill batch
  insert into public.bill_batches (
    business_id, flow_type, dealer_id, party_name, party_firm, party_gst,
    party_phone, party_address, bill_date, total_amount, kachu_amount, gst_amount, notes
  ) values (
    p_business_id, p_flow_type, p_dealer_id, v_party_name, v_party_firm, v_party_gst,
    v_party_phone, v_party_address, coalesce(p_bill_date, current_date),
    v_total_amount, v_kachu, v_gst, trim(coalesce(p_notes, ''))
  )
  returning id into v_batch_id;

  -- Insert bill items & update stock ONCE per batch
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_item_name := trim(v_item->>'item_name');
    v_item_key := lower(v_item_name);
    v_qty := round((v_item->>'quantity')::numeric, 2);
    v_price := round((v_item->>'price_per_piece')::numeric, 2);
    v_line_total := round(v_qty * v_price, 2);

    insert into public.bill_items (
      batch_id, business_id, item_name, quantity, price_per_piece, line_total
    ) values (
      v_batch_id, p_business_id, v_item_name, v_qty, v_price, v_line_total
    );

    select * into v_stock
    from public.stock_items
    where business_id = p_business_id and item_key = v_item_key
    for update;

    if p_flow_type = 'buying' then
      if found then
        update public.stock_items
        set
          quantity = quantity + v_qty,
          last_buy_price = v_price,
          updated_at = now()
        where id = v_stock.id
        returning * into v_stock;
      else
        insert into public.stock_items (
          business_id, item_name, unit, quantity, last_buy_price, default_sell_price
        ) values (
          p_business_id, v_item_name, 'pcs', v_qty, v_price, 0
        )
        returning * into v_stock;
      end if;

      insert into public.stock_movements (
        business_id, stock_item_id, item_name, change_qty, unit_price, source_type, reference_id, note
      ) values (
        p_business_id, v_stock.id, v_stock.item_name, v_qty, v_price, 'buying', v_batch_id,
        'Added from Buying Bill (' || v_party_name || ')'
      );
    else
      -- Selling deducts from stock
      if not found then
        raise exception 'Item "%" is not in Stock. Add stock manually or create a Buying Bill first.', v_item_name;
      end if;
      if v_stock.quantity < v_qty then
        raise exception 'Insufficient stock for "%". Available: %, Requested: %.', v_stock.item_name, v_stock.quantity, v_qty;
      end if;

      update public.stock_items
      set
        quantity = quantity - v_qty,
        default_sell_price = case when v_price > 0 then v_price else default_sell_price end,
        updated_at = now()
      where id = v_stock.id
      returning * into v_stock;

      insert into public.stock_movements (
        business_id, stock_item_id, item_name, change_qty, unit_price, source_type, reference_id, note
      ) values (
        p_business_id, v_stock.id, v_stock.item_name, -v_qty, v_price, 'selling', v_batch_id,
        'Deducted from Selling Bill (' || v_party_name || ')'
      );
    end if;
  end loop;

  -- Create Kachu Bill if kachu_amount > 0
  if v_kachu > 0 then
    v_bill_no := public.next_bill_number(p_business_id, p_flow_type, 'kachu');
    v_pending := round(v_kachu - v_kachu_paid, 2);
    v_status := case
      when v_pending = 0 then 'paid'
      when v_kachu_paid > 0 then 'partial'
      else 'pending'
    end;

    insert into public.bills (
      batch_id, business_id, flow_type, bill_type, bill_no, bill_date,
      dealer_id, party_name, party_firm, party_gst, party_phone, party_address,
      amount, paid_amount, pending_amount, status
    ) values (
      v_batch_id, p_business_id, p_flow_type, 'kachu', v_bill_no, coalesce(p_bill_date, current_date),
      p_dealer_id, v_party_name, v_party_firm, v_party_gst, v_party_phone, v_party_address,
      v_kachu, v_kachu_paid, v_pending, v_status
    )
    returning id into v_bill_id;

    if v_kachu_paid > 0 then
      insert into public.bill_payments (bill_id, business_id, amount, payment_date, payment_mode, note)
      values (v_bill_id, p_business_id, v_kachu_paid, coalesce(p_bill_date, current_date), coalesce(nullif(trim(p_payment_mode), ''), 'Cash'), 'Initial payment at bill creation');
    end if;

    v_created_bills := v_created_bills || jsonb_build_object(
      'id', v_bill_id, 'bill_no', v_bill_no, 'bill_type', 'kachu',
      'amount', v_kachu, 'paid_amount', v_kachu_paid, 'pending_amount', v_pending, 'status', v_status
    );
  end if;

  -- Create GST Bill if gst_amount > 0
  if v_gst > 0 then
    v_bill_no := public.next_bill_number(p_business_id, p_flow_type, 'gst');
    v_pending := round(v_gst - v_gst_paid, 2);
    v_status := case
      when v_pending = 0 then 'paid'
      when v_gst_paid > 0 then 'partial'
      else 'pending'
    end;

    insert into public.bills (
      batch_id, business_id, flow_type, bill_type, bill_no, bill_date,
      dealer_id, party_name, party_firm, party_gst, party_phone, party_address,
      amount, paid_amount, pending_amount, status
    ) values (
      v_batch_id, p_business_id, p_flow_type, 'gst', v_bill_no, coalesce(p_bill_date, current_date),
      p_dealer_id, v_party_name, v_party_firm, v_party_gst, v_party_phone, v_party_address,
      v_gst, v_gst_paid, v_pending, v_status
    )
    returning id into v_bill_id;

    if v_gst_paid > 0 then
      insert into public.bill_payments (bill_id, business_id, amount, payment_date, payment_mode, note)
      values (v_bill_id, p_business_id, v_gst_paid, coalesce(p_bill_date, current_date), coalesce(nullif(trim(p_payment_mode), ''), 'Cash'), 'Initial payment at bill creation');
    end if;

    v_created_bills := v_created_bills || jsonb_build_object(
      'id', v_bill_id, 'bill_no', v_bill_no, 'bill_type', 'gst',
      'amount', v_gst, 'paid_amount', v_gst_paid, 'pending_amount', v_pending, 'status', v_status
    );
  end if;

  return jsonb_build_object(
    'batch_id', v_batch_id,
    'total_amount', v_total_amount,
    'bills', v_created_bills
  );
end;
$$;

-- ============================================================================
-- RPC 3: Record Partial or Full Payment on a Bill
-- ============================================================================
create or replace function public.record_bill_payment(
  p_bill_id uuid,
  p_amount numeric,
  p_payment_date date default current_date,
  p_payment_mode text default 'Cash',
  p_note text default ''
) returns public.bills
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bill public.bills;
  v_pay numeric(12, 2) := round(coalesce(p_amount, 0), 2);
  v_new_paid numeric(12, 2);
  v_new_pending numeric(12, 2);
  v_new_status text;
begin
  if v_pay <= 0 then
    raise exception 'Payment amount must be greater than 0.';
  end if;

  select * into v_bill
  from public.bills
  where id = p_bill_id
  for update;

  if not found then
    raise exception 'Bill not found.';
  end if;

  if v_pay > v_bill.pending_amount then
    raise exception 'Payment (%) cannot exceed pending amount (%).', v_pay, v_bill.pending_amount;
  end if;

  v_new_paid := round(v_bill.paid_amount + v_pay, 2);
  v_new_pending := round(v_bill.amount - v_new_paid, 2);
  v_new_status := case
    when v_new_pending = 0 then 'paid'
    when v_new_paid > 0 then 'partial'
    else 'pending'
  end;

  insert into public.bill_payments (
    bill_id, business_id, amount, payment_date, payment_mode, note
  ) values (
    v_bill.id, v_bill.business_id, v_pay, coalesce(p_payment_date, current_date),
    coalesce(nullif(trim(p_payment_mode), ''), 'Cash'), trim(coalesce(p_note, ''))
  );

  update public.bills
  set
    paid_amount = v_new_paid,
    pending_amount = v_new_pending,
    status = v_new_status
  where id = v_bill.id
  returning * into v_bill;

  return v_bill;
end;
$$;

-- ============================================================================
-- Permissions & Row Level Security (allows browser anon key access)
-- ============================================================================
grant usage on schema public to anon, authenticated;
grant all on all tables in schema public to anon, authenticated;
grant all on all sequences in schema public to anon, authenticated;
grant execute on all functions in schema public to anon, authenticated;

alter table public.dealers enable row level security;
alter table public.stock_items enable row level security;
alter table public.stock_movements enable row level security;
alter table public.bill_batches enable row level security;
alter table public.bill_items enable row level security;
alter table public.bill_sequences enable row level security;
alter table public.bills enable row level security;
alter table public.bill_payments enable row level security;

drop policy if exists "allow_all_dealers" on public.dealers;
create policy "allow_all_dealers" on public.dealers for all to anon, authenticated using (true) with check (true);

drop policy if exists "allow_all_stock_items" on public.stock_items;
create policy "allow_all_stock_items" on public.stock_items for all to anon, authenticated using (true) with check (true);

drop policy if exists "allow_all_stock_movements" on public.stock_movements;
create policy "allow_all_stock_movements" on public.stock_movements for all to anon, authenticated using (true) with check (true);

drop policy if exists "allow_all_bill_batches" on public.bill_batches;
create policy "allow_all_bill_batches" on public.bill_batches for all to anon, authenticated using (true) with check (true);

drop policy if exists "allow_all_bill_items" on public.bill_items;
create policy "allow_all_bill_items" on public.bill_items for all to anon, authenticated using (true) with check (true);

drop policy if exists "allow_all_bill_sequences" on public.bill_sequences;
create policy "allow_all_bill_sequences" on public.bill_sequences for all to anon, authenticated using (true) with check (true);

drop policy if exists "allow_all_bills" on public.bills;
create policy "allow_all_bills" on public.bills for all to anon, authenticated using (true) with check (true);

drop policy if exists "allow_all_bill_payments" on public.bill_payments;
create policy "allow_all_bill_payments" on public.bill_payments for all to anon, authenticated using (true) with check (true);
