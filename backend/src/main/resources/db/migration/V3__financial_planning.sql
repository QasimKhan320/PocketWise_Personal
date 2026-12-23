-- A budget is a limit, a goal is a target. Neither creates an asset.
alter table journals add column category varchar(48) not null default 'Uncategorized',
    add column salary boolean not null default false check (not salary or kind='Income');
alter table journals drop constraint journals_check;
alter table journals add constraint valid_legs check (
    (kind in ('Income','Opening','Refund') and source is null and destination is not null)
 or (kind='Expense' and source is not null and destination is null)
 or (kind='Transfer' and source is not null and destination is not null and source<>destination));

create table budgets (
 owner varchar(128) not null, month date not null check(extract(day from month)=1),
 category varchar(48) not null, amount bigint not null check(amount>0),
 primary key(owner,month,category)
);
create table goals (
 owner varchar(128) not null, pocket uuid not null, target bigint not null check(target>0),
 deadline date, primary key(owner,pocket),
 foreign key(owner,pocket) references pockets(owner,id)
);
create table salary_rules (
 owner varchar(128) not null, pocket uuid not null, bps int not null check(bps between 1 and 10000),
 primary key(owner,pocket),foreign key(owner,pocket) references pockets(owner,id)
);
alter table pocket_movements add column salary_id uuid,
 add foreign key(owner,salary_id) references journals(owner,id),
 add unique(owner,salary_id,destination),
 add check(salary_id is null or (source is null and destination is not null and journal is null));

create table schedules (
 owner varchar(128) not null,id uuid not null,name varchar(80) not null,
 account uuid not null,pocket uuid,category varchar(48) not null,
 amount bigint not null check(amount>0), subscription boolean not null,
 frequency text not null check(frequency in ('Weekly','Monthly','Yearly')),
 due date not null,anchor int not null check(anchor between 1 and 31),
 status text not null check(status in ('Active','Paused','Ended')),
 revision integer not null default 0,
 primary key(owner,id),
 foreign key(owner,account) references accounts(owner,id),
 foreign key(owner,pocket) references pockets(owner,id)
);
create table confirmations (
 owner varchar(128) not null,schedule uuid not null,due date not null,journal uuid not null,
 primary key(owner,schedule,due), unique(owner,journal),
 foreign key(owner,schedule) references schedules(owner,id),
 foreign key(owner,journal) references journals(owner,id)
);
create table notification_settings (
 owner varchar(128) not null, key varchar(160) not null, primary key(owner,key)
);
