alter table journals drop constraint valid_legs;
alter table journals add constraint valid_legs check (
    (kind in ('Income','Opening','Refund','Borrowed','Collected') and source is null and destination is not null)
 or (kind in ('Expense','Lent','Repaid') and source is not null and destination is null)
 or (kind='Transfer' and source is not null and destination is not null and source<>destination));

create table debts (
 owner varchar(128) not null, id uuid not null, alias varchar(60) not null, due date,
 primary key(owner,id), foreign key(owner,id) references journals(owner,id)
);
create table repayments (
 owner varchar(128) not null, id uuid not null, debt uuid not null,
 primary key(owner,id), foreign key(owner,id) references journals(owner,id),
 foreign key(owner,debt) references debts(owner,id)
);
create index repayment_debt on repayments(owner,debt);

create view debt_summary as
 select d.owner,d.id,d.alias,d.due,j.day,j.kind,j.amount,
 j.amount-coalesce((select sum(t.amount) from repayments r join journals t using(owner,id)
                    where r.owner=d.owner and r.debt=d.id),0) outstanding
 from debts d join journals j using(owner,id);

create table statements (
 owner varchar(128) not null,account uuid not null,day date not null,
 closing numeric(24,0) not null, reviewed boolean not null default true,
 primary key(owner,account,day), foreign key(owner,account) references accounts(owner,id)
);
create function reopen_statement() returns trigger language plpgsql as $$
begin
 update statements set reviewed=false where owner=new.owner
   and account in (new.source,new.destination) and day>=new.day and reviewed;
 return new;
end $$;
create trigger review_new_posting after insert on journals for each row execute function reopen_statement();

create table statement_links (
 owner varchar(128) not null, account uuid not null, row_id uuid not null, journal uuid not null,
 primary key(owner,account,row_id),
 foreign key(owner,account) references accounts(owner,id),
 foreign key(owner,journal) references journals(owner,id)
);
