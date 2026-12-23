create table accounts (
 id uuid primary key, owner varchar(128) not null, name varchar(60) not null,
 kind varchar(10) not null check(kind in ('Bank','Wallet','Cash')),
 currency char(3) not null default 'PKR' check(currency='PKR'),
 unique(owner,id), unique(owner,name)
);
-- Each journal is an immutable two-leg transfer. Null identifies the
-- corresponding system account (equity, income or expense) by kind.
create table journals (
 owner varchar(128) not null, id uuid not null, primary key(owner,id),
 day date not null, kind text not null, description varchar(100) not null,
 amount bigint not null check(amount between 1 and 99999999999999),
 source uuid, destination uuid,
 foreign key(owner,source) references accounts(owner,id),
 foreign key(owner,destination) references accounts(owner,id),
 check ((kind in ('Income','Opening') and source is null and destination is not null)
     or (kind='Expense' and source is not null and destination is null)
     or (kind='Transfer' and source is not null and destination is not null and source<>destination))
);
create index journals_owner_day on journals(owner,day desc);
create view postings as
 select owner,id,source account,case when source is null then kind end system_account,-amount paisas from journals
 union all
 select owner,id,destination,case when destination is null then kind end,amount from journals;
