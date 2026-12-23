create table members (
    id varchar(128) primary key,
    handle varchar(32) unique not null,
    password_hash text not null,
    recovery_hash text not null,
    revision integer not null default 1
);

create table pockets (
    owner varchar(128) not null,
    id uuid not null,
    name varchar(48) not null check (length(trim(name))>0 and lower(name)<>'unassigned'),
    archived boolean not null default false,
    primary key(owner,id)
);
create unique index active_pocket_name on pockets(owner,lower(name)) where not archived;

alter table journals add column pocket uuid;
alter table journals add constraint expense_pocket check (pocket is null or kind='Expense');
alter table journals add foreign key(owner,pocket) references pockets(owner,id);

-- NULL on one side represents the unassigned pool. Spending draws at most
-- the pocket balance. Any shortfall remains visible in the derived residual.
create table pocket_movements (
    owner varchar(128) not null,
    id uuid not null,
    source uuid, destination uuid,
    amount bigint not null check(amount between 1 and 99999999999999),
    journal uuid,
    posted_at timestamptz not null default clock_timestamp(),
    primary key(owner,id),
    foreign key(owner,source) references pockets(owner,id),
    foreign key(owner,destination) references pockets(owner,id),
    foreign key(owner,journal) references journals(owner,id),
    unique(owner,journal),
    check(source is distinct from destination),
    check(journal is null or destination is null)
);
create view pocket_balances as
select p.owner,p.id,p.name,coalesce(sum(legs.delta),0) balance
from pockets p left join (
    select owner,source id,-amount delta from pocket_movements
    union all select owner,destination,amount from pocket_movements
) legs on legs.owner=p.owner and legs.id=p.id
where not p.archived group by p.owner,p.id,p.name;
