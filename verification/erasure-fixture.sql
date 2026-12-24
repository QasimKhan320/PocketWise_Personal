do $$
declare
 o constant text := 'synthetic-erasure-probe';
 a uuid:=gen_random_uuid();
 j uuid:=gen_random_uuid();
 p uuid:=gen_random_uuid();
begin
 if current_user <> 'personaltest' or current_database() <> 'postgres' then
    raise exception 'Disposable fixture required';
 end if;
 insert into members(id,handle,password_hash,recovery_hash) values
 ('synthetic-control','fixture_control','disabled','disabled'),(o,'fixture_erase','disabled','disabled');
 insert into accounts(id,owner,name,kind) values
 (gen_random_uuid(),'synthetic-control','Control','Cash'),(a,o,'Probe','Cash');
 insert into journals(owner,id,day,kind,amount,description,destination,salary)
  values(o,j,'2025-01-01','Income',10000,'Probe',a,true);
 insert into pockets(owner,id,name) values(o,p,'Probe');
 insert into salary_splits values(o,j,p,5000);
 insert into pocket_movements(owner,id,destination,amount,salary_id) values(o,gen_random_uuid(),p,5000,j);
 insert into bank_events(owner,account,journal) values(o,a,j);
 insert into statement_links values(o,a,gen_random_uuid(),j);
 insert into statements values(o,a,'2025-01-01',10000,true);
 insert into idempotency_keys values(o,'probe',gen_random_uuid(),sha256('probe'::bytea),j);
 insert into notification_settings values(o,'fixture');
end $$;
