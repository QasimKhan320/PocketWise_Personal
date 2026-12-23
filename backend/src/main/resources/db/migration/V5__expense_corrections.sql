-- Corrections append two journals. Both the original and reversal remain in postings.
alter table journals drop constraint valid_legs;
alter table journals add constraint valid_legs check (
    (kind in ('Income','Opening','Refund','Borrowed','Collected','ExpenseReversal')
        and source is null and destination is not null)
 or (kind in ('Expense','Lent','Repaid') and source is not null and destination is null)
 or (kind='Transfer' and source is not null and destination is not null and source<>destination));

create or replace view postings as
 select owner,id,source account,
        case when kind='ExpenseReversal' then 'Expense' when source is null then kind end system_account,
        -amount paisas from journals
 union all
 select owner,id,destination,case when destination is null then kind end,amount from journals;

create table expense_corrections (
    owner varchar(128) not null,
    original uuid not null,
    reversal uuid not null,
    replacement uuid not null,
    restoration uuid,
    recorded_at timestamptz not null default clock_timestamp(),
    primary key(owner, original),
    unique(owner, reversal),
    unique(owner, replacement),
    unique(owner, restoration),
    check(original <> reversal and replacement <> reversal and replacement <> original),
    foreign key(owner, original) references journals(owner, id),
    foreign key(owner, reversal) references journals(owner, id),
    foreign key(owner, replacement) references journals(owner, id),
    foreign key(owner, restoration) references pocket_movements(owner, id)
);

-- Reports, matching and budgets see only the latest version of each expense.
create view active_journals as
 select j.* from journals j
 where j.kind <> 'ExpenseReversal'
   and not exists (select 1 from expense_corrections c where c.owner=j.owner and c.original=j.id);

create table idempotency_keys (
    owner varchar(128) not null,
    operation varchar(48) not null,
    request_key uuid not null,
    request_hash bytea not null check(octet_length(request_hash)=32),
    result_id uuid not null,
    primary key(owner, operation, request_key),
    foreign key(owner, result_id) references journals(owner, id)
);
