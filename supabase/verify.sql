-- Checks a project after the migration. One SELECT that changes nothing and
-- shows no records. Every row should say "ok".

with
expected_tables (name) as (
  values ('generated_guides'), ('research_runs'), ('research_spending')
),
expected_functions (signature, result) as (
  values
    ('start_research_run(text,text,integer,integer,integer,integer)', 'jsonb'),
    ('get_research_spending()', 'numeric'),
    ('reserve_research_budget(uuid,numeric,numeric,numeric)', 'jsonb'),
    ('settle_research_budget(uuid,numeric)', 'void')
),
expected_columns (name, columns) as (
  values
    ('generated_guides', 'id,name,aliases,domains,guide,created_at'),
    ('research_runs', 'id,purpose,query,visitor,started_at,finished_at,result,problems,requests,searches,page_reads,cost_usd,elapsed_ms'),
    ('research_spending', 'id,run_id,day,reserved_usd,settled_usd,reviewed_at,created_at')
),
tables as (
  select name, to_regclass('public.' || name) as id from expected_tables
),
functions as (
  select signature, result, to_regprocedure('public.' || signature) as id
  from expected_functions
),
checks (item, is_ok) as (
  select 'table ' || name, id is not null from tables
  union all
  select 'columns of ' || e.name, e.columns = (
    select string_agg(a.attname, ',' order by a.attnum)
    from pg_attribute a
    where a.attrelid = to_regclass('public.' || e.name)
      and a.attnum > 0 and not a.attisdropped
  )
  from expected_columns e
  union all
  select 'row level security on ' || name, (
    select relrowsecurity from pg_class where oid = id
  )
  from tables
  union all
  select 'no policies on ' || name, not exists (
    select 1 from pg_policy where polrelid = id
  )
  from tables
  union all
  select role || ' has no access to ' || name, not has_table_privilege(
    role, id, 'select,insert,update,delete,truncate,references,trigger'
  )
  from tables, unnest(array['anon', 'authenticated']) as role
  union all
  select 'service_role can use ' || name,
    has_table_privilege('service_role', id, 'select')
    and has_table_privilege('service_role', id, 'insert')
    and has_table_privilege('service_role', id, 'update')
  from tables
  union all
  select 'function ' || signature, (
    select prorettype = result::regtype and not prosecdef
      and proconfig = array['search_path=""']
    from pg_proc where oid = id
  )
  from functions
  union all
  select role || ' cannot call ' || signature,
    not has_function_privilege(role, id, 'execute')
  from functions, unnest(array['anon', 'authenticated']) as role
  union all
  select 'service_role can call ' || signature,
    has_function_privilege('service_role', id, 'execute')
  from functions
  union all
  select 'service_role can use the schema public',
    has_schema_privilege('service_role', 'public', 'usage')
)
-- Anything that is missing answers with null, which counts as a problem.
select item, case when is_ok then 'ok' else 'PROBLEM' end as result
from checks
order by is_ok is true, item;
