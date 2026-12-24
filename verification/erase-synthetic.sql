-- Disposable fixtures only. The caller supplies the same external intent after restoration.
-- No delete endpoint or database routine is installed in Personal.
do $$
declare
 target constant text := 'synthetic-erasure-probe';
 rel text;
 remains boolean;
begin
 if current_user <> 'personaltest' or current_database() <> 'postgres'
    or not exists(select 1 from members where id='synthetic-control' and handle='fixture_control') then
    raise exception 'Disposable control fixture required';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(target,0));
 foreach rel in array array[
  'pending_transfers','statement_links','bank_events','statements',
  'idempotency_keys','expense_corrections','confirmations','repayments','debts',
  'pocket_movements','salary_splits','schedules','salary_rules','goals','budgets',
  'notification_settings','journals','pockets','accounts'
 ] loop
  execute format('delete from public.%I where owner=$1',rel) using target;
 end loop;
 delete from members where id=target;
 -- Include future owner-scoped tables. Fail closed if a new dependency survives.
 for rel in select t.table_name from information_schema.tables t join information_schema.columns c
   using(table_schema,table_name) where t.table_schema='public' and t.table_type='BASE TABLE'
    and c.column_name='owner'
 loop
  execute format('select exists(select 1 from public.%I where owner=$1)',rel) into remains using target;
  if remains then raise exception 'Uncleared %',rel; end if;
 end loop;
 if exists(select 1 from members where id=target) or
   (select count(*) from accounts where owner='synthetic-control')<>1 then
    raise exception 'Isolation check failed';
 end if;
end $$;
