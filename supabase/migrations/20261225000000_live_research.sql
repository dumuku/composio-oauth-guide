-- Live research: generated guides, a record of each run, and the daily budget.
-- Curated guides are files in the repository and need none of this.
-- Only the server may use these tables, with the secret key.

create table public.generated_guides (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  aliases text[] not null default '{}',
  domains text[] not null check (cardinality(domains) > 0),
  guide jsonb not null check (
    guide -> 'metadata' ->> 'origin' = 'generated'
    and guide -> 'app' ->> 'id' = id
  ),
  created_at timestamptz not null default now()
);

create table public.research_runs (
  id uuid primary key default gen_random_uuid(),
  -- Paid evaluation runs are listed too, because they share the budget. The
  -- limits for visitors and the reuse of answers ignore them.
  purpose text not null default 'website'
    check (purpose in ('website', 'evaluation')),
  -- The normalized name or domain, never a full address.
  query text not null check (char_length(query) between 1 and 200),
  -- A one-way hash with a secret. Removed after two days.
  visitor text,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  result jsonb,
  -- Codes and rule names only. No answers and no page content.
  problems text[] not null default '{}',
  requests integer not null default 0,
  searches integer not null default 0,
  page_reads integer not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  elapsed_ms integer
);

create index research_runs_query on public.research_runs (query, started_at desc);
create index research_runs_started on public.research_runs (started_at desc);

create table public.research_spending (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.research_runs (id),
  day date not null default (now() at time zone 'utc')::date,
  reserved_usd numeric(12, 6) not null check (reserved_usd > 0),
  -- Empty until the real cost is known. Until then, the reservation counts.
  settled_usd numeric(12, 6) check (settled_usd >= 0),
  -- A request that cost more than it reserved stops all paid research, until
  -- the owner has looked at it and fills this in.
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index research_spending_day on public.research_spending (day);
create index research_spending_run on public.research_spending (run_id);
create index research_spending_exceeded on public.research_spending (id)
where settled_usd > reserved_usd and reviewed_at is null;

alter table public.generated_guides enable row level security;
alter table public.research_runs enable row level security;
alter table public.research_spending enable row level security;

-- Starts a run, unless the same one is active or was answered recently, or a
-- limit is reached. The lock makes the check and the insert one operation.
create function public.start_research_run(
  p_query text,
  p_visitor text,
  p_per_visitor integer,
  p_at_once integer,
  p_stale_seconds integer,
  p_reuse_days integer
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_active timestamptz := now() - make_interval(secs => p_stale_seconds);
  v_result jsonb;
  v_id uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(727100001);

  update public.research_runs set visitor = null
  where visitor is not null and started_at < now() - interval '2 days';

  if exists (
    select 1 from public.research_runs
    where purpose = 'website'
      and query = p_query and finished_at is null and started_at > v_active
  ) then
    return jsonb_build_object('status', 'running');
  end if;

  select result into v_result from public.research_runs
  where purpose = 'website'
    and query = p_query
    and started_at > now() - make_interval(days => p_reuse_days)
    and result ->> 'kind' in ('choose', 'unsupported', 'unclear')
  order by started_at desc
  limit 1;
  if v_result is not null then
    return jsonb_build_object('status', 'known', 'result', v_result);
  end if;

  if (
    select count(*) from public.research_runs
    where visitor = p_visitor and started_at > now() - interval '1 day'
  ) >= p_per_visitor or (
    select count(*) from public.research_runs
    where purpose = 'website' and finished_at is null and started_at > v_active
  ) >= p_at_once then
    return jsonb_build_object('status', 'too-many');
  end if;

  insert into public.research_runs (query, visitor)
  values (p_query, p_visitor)
  returning id into v_id;
  return jsonb_build_object('status', 'started', 'runId', v_id);
end;
$$;

create function public.get_research_spending() returns numeric
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(coalesce(settled_usd, reserved_usd)), 0)
  from public.research_spending
  where day = (now() at time zone 'utc')::date;
$$;

-- Reserves an amount within the limit of the day and of the run, or says which
-- one is in the way. The lock makes the checks and the insert one operation, so
-- two requests can never both take the last of the budget. The website and the
-- evaluation both use this function.
create function public.reserve_research_budget(
  p_run_id uuid,
  p_amount numeric,
  p_daily_limit numeric,
  p_run_limit numeric
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_run_spending numeric;
  v_id uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(727100002);

  if exists (
    select 1 from public.research_spending
    where settled_usd > reserved_usd and reviewed_at is null
  ) then
    return jsonb_build_object('status', 'blocked');
  end if;

  select coalesce(sum(coalesce(settled_usd, reserved_usd)), 0)
  into v_run_spending
  from public.research_spending
  where run_id = p_run_id;
  -- A missing limit must refuse as well, so this asks for a clear yes.
  if (v_run_spending + p_amount <= p_run_limit) is not true then
    return jsonb_build_object('status', 'run-limit');
  end if;
  if (public.get_research_spending() + p_amount <= p_daily_limit) is not true then
    return jsonb_build_object('status', 'daily-limit');
  end if;

  insert into public.research_spending (run_id, reserved_usd)
  values (p_run_id, p_amount)
  returning id into v_id;
  return jsonb_build_object('status', 'reserved', 'id', v_id);
end;
$$;

-- Replaces a reservation with the real cost, once. Zero gives it all back. An
-- unknown reservation is an error, so that a lost cost never goes unnoticed.
create function public.settle_research_budget(p_id uuid, p_cost numeric)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(727100002);
  update public.research_spending set settled_usd = p_cost
  where id = p_id and settled_usd is null;
  if not found and not exists (
    select 1 from public.research_spending where id = p_id
  ) then
    raise exception 'Unknown reservation';
  end if;
end;
$$;

revoke all on
  public.generated_guides, public.research_runs, public.research_spending
from anon, authenticated;
grant select, insert, update on
  public.generated_guides, public.research_runs, public.research_spending
to service_role;

revoke execute on function
  public.start_research_run(text, text, integer, integer, integer, integer),
  public.get_research_spending(),
  public.reserve_research_budget(uuid, numeric, numeric, numeric),
  public.settle_research_budget(uuid, numeric)
from public, anon, authenticated;
grant execute on function
  public.start_research_run(text, text, integer, integer, integer, integer),
  public.get_research_spending(),
  public.reserve_research_budget(uuid, numeric, numeric, numeric),
  public.settle_research_budget(uuid, numeric)
to service_role;
