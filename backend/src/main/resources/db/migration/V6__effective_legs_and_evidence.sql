alter table accounts add column archived boolean not null default false;
alter table journals add column destination_day date;
alter table journals drop constraint valid_legs;
alter table journals add constraint valid_legs check (
    (kind in ('Income','Opening','Refund','Borrowed','Collected','ExpenseReversal')
        and source is null and destination is not null)
 or (kind in ('Expense','Lent','Repaid','IncomeReversal','RefundReversal')
        and source is not null and destination is null)
 or (kind in ('Transfer','TransferReversal') and source is not null and destination is not null and source<>destination));
alter table journals add constraint transfer_dates check (destination_day is null
    or (kind='Transfer' and destination_day>=day)
    or (kind='TransferReversal' and destination_day<=day));

create or replace view postings as
 select owner,id,source account,
        case when source is null then replace(kind,'Reversal','') end system_account,
        -amount paisas, day effective_day from journals
 union all
 select owner,id,destination,case when destination is null then replace(kind,'Reversal','') end,
        amount,coalesce(destination_day,day) from journals;

-- Keep the V5 correction links (and the original table name) through upgrades.
create or replace view active_journals as
 select j.* from journals j where j.kind not like '%Reversal'
 and not exists(select 1 from expense_corrections c where c.owner=j.owner and c.original=j.id);

create or replace function reopen_statement() returns trigger language plpgsql as $$
begin
 if exists(select 1 from accounts where owner=new.owner and id in (new.source,new.destination) and archived) then
   raise exception 'Archived account' using errcode='23514';
 end if;
 update statements set reviewed=false where owner=new.owner and reviewed and
   ((account=new.source and day>=new.day)
    or (account=new.destination and day>=coalesce(new.destination_day,new.day)));
 return new;
end $$;

-- Freeze the rules used at posting, including amounts rounded down to zero.
create table salary_splits (
 owner varchar(128) not null, journal uuid not null, pocket uuid not null,
 bps integer check(bps between 1 and 10000),
 primary key(owner,journal,pocket),
 foreign key(owner,journal) references journals(owner,id),
 foreign key(owner,pocket) references pockets(owner,id)
);
insert into salary_splits(owner,journal,pocket)
 select owner,salary_id,destination from pocket_movements where salary_id is not null;
alter table pocket_movements add column undo_salary uuid,
 add foreign key(owner,undo_salary) references journals(owner,id),
 add unique(owner,undo_salary,source);
alter table idempotency_keys alter column result_id drop not null;

-- Many file observations may identify the same event on one account leg.
create table bank_events (
 owner varchar(128) not null, account uuid not null, journal uuid not null,
 id uuid not null default gen_random_uuid(),
 primary key(owner,account,journal), unique(owner,id),
 foreign key(owner,account) references accounts(owner,id),
 foreign key(owner,journal) references journals(owner,id)
);
insert into bank_events(owner,account,journal)
 select distinct owner,account,journal from statement_links;
alter table statement_links add foreign key(owner,account,journal)
 references bank_events(owner,account,journal);
create index observation_leg on statement_links(owner,account,journal);
create table pending_transfers (
 owner varchar(128) not null, account uuid not null, row_id uuid not null,
 day date not null, debit boolean not null, amount bigint not null check(amount>0),
 description varchar(100) not null, primary key(owner,account,row_id),
 foreign key(owner,account) references accounts(owner,id)
);
