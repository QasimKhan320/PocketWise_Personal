package app.pocketwise;

import java.util.*;
import java.time.LocalDate;
import org.junit.jupiter.api.*;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.web.csrf.DefaultCsrfToken;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.postgresql.PostgreSQLContainer;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
class LedgerTest {
    static PostgreSQLContainer database;
    @DynamicPropertySource
    static void setup(DynamicPropertyRegistry p) {
        
        if (System.getenv("PW_EPHEMERAL_URL")!=null) {
            p.add("spring.datasource.url",()->System.getenv("PW_EPHEMERAL_URL"));
        } else {
            database=new PostgreSQLContainer("postgres:16");
            database.start();
            p.add("spring.datasource.url",database::getJdbcUrl);
            p.add("spring.datasource.username",database::getUsername);
            p.add("spring.datasource.password",database::getPassword);
        }
    }

    @Autowired Ledger ledger;
    @Autowired JdbcTemplate sql;
    @Autowired Accounts accounts;
    LocalDate day=LocalDate.of(2025,1,1);
    UUID account(String owner,String name) {
        ledger.create(()->owner,new Ledger.NewAccount(name,"Bank",0L,day));
        return accounts.findByOwnerOrderByName(owner).stream().filter(a->a.name().equals(name)).findFirst().orElseThrow().id();
    }
    Ledger.Entry item(String kind,long value,UUID from,UUID to){
        return new Ledger.Entry(UUID.randomUUID(),day,kind,kind,value,from,to,null,null,false);
    }
    @Test void accountNamesAreOrderedAndUniqueWithinEachOwner() {
        String owner = UUID.randomUUID().toString();
        String other = UUID.randomUUID().toString();
        UUID wallet = account(owner, "Zulu");
        UUID bank = account(owner, "Alpha");
        UUID otherBank = account(other, "Alpha");

        assertThrows(DataIntegrityViolationException.class, () ->
            ledger.create(() -> owner, new Ledger.NewAccount(" Alpha ", "Bank", 500L, day)));
        assertEquals(List.of(bank, wallet), accounts.findByOwnerOrderByName(owner)
            .stream().map(Account::id).toList());
        assertEquals(List.of(otherBank), accounts.findByOwnerOrderByName(other)
            .stream().map(Account::id).toList());
        assertEquals(0, sql.queryForObject("select count(*) from journals where owner=?", Integer.class, owner));
    }

    @Test void openingJournalAndAccountCommitOrRollBackTogether() {
        String owner = UUID.randomUUID().toString();
        // Bypass HTTP validation to force the journal CHECK to fail after account insertion.
        var invalid = new Ledger.NewAccount("Wallet", "Wallet", 100_000_000_000_000L, day);
        assertThrows(DataIntegrityViolationException.class, () -> ledger.create(() -> owner, invalid));
        assertTrue(accounts.findByOwnerOrderByName(owner).isEmpty());

        ledger.create(() -> owner, new Ledger.NewAccount("Wallet", "Wallet", 12550L, day));
        var created = accounts.findByOwnerOrderByName(owner).getFirst();
        assertEquals(12550L, sql.queryForObject("""
            select amount from journals where owner=? and destination=? and kind='Opening'
            """, Long.class, owner, created.id()));
    }

    @Test void balancedAndIdempotent(){
        String owner=UUID.randomUUID().toString();
        UUID a=account(owner,"A"), b=account(owner,"B");
        var batch=new Ledger.Batch(List.of(item("Income",10000000,null,a),item("Expense",150000,a,null),item("Transfer",500000,a,b)));
        ledger.post(()->owner,batch);
        ledger.post(()->owner,batch);
        assertEquals(9350000L,sql.queryForObject("select sum(paisas) from postings where account=?",Long.class,a));
        assertEquals(500000L,sql.queryForObject("select sum(paisas) from postings where account=?",Long.class,b));
        assertEquals(0L,sql.queryForObject("select sum(paisas) from postings where owner=?",Long.class,owner));
    }
    @Test void foreignAccountRollsBackEntireBatch(){
        String owner=UUID.randomUUID().toString();
        UUID a=account(owner,"A"), b=account(owner+"x","B");
        var batch=new Ledger.Batch(List.of(item("Income",100,null,a),item("Transfer",10,a,b)));
        assertThrows(DataIntegrityViolationException.class,()->ledger.post(()->owner,batch));
        assertEquals(0,sql.queryForObject("select count(*) from journals where owner=?",Integer.class,owner));
        var data=ledger.read(()->owner,new DefaultCsrfToken("x","x","x"));
        assertEquals(1,((List<?>)data.get("accounts")).size());
    }
    @Autowired Pockets pockets;

    @Test void pooledAcrossAccountsWithShortfallAndRetry(){
        String owner=UUID.randomUUID().toString();
        java.security.Principal user=()->owner;
        UUID a=account(owner,"A"),b=account(owner,"B");
        ledger.post(user,new Ledger.Batch(List.of(item("Income",10000,null,a),item("Transfer",3000,a,b))));
        pockets.create(user,new Pockets.Label("Food"));
        var pocket=pockets.summary(owner).items().getFirst().id();
        var assign=new Pockets.Move(UUID.randomUUID(),null,pocket,2000L);
        pockets.move(user,assign);
        pockets.move(user,assign);
        assertEquals("8000",pockets.summary(owner).unassigned());
        var expense=new Ledger.Entry(UUID.randomUUID(),day,"Expense","Groceries",2500L,b,null,pocket,null,false);
        var batch=new Ledger.Batch(List.of(expense));
        ledger.post(user,batch);
        ledger.post(user,batch);
        assertEquals("7500",pockets.summary(owner).unassigned());
        assertEquals("0",pockets.summary(owner).items().getFirst().balance());
        pockets.archive(user,pocket);
        assertTrue(pockets.summary(owner).items().isEmpty());
    }

    @Test void competingAllocationsCannotSpendSameFunds() throws Exception {
        String owner=UUID.randomUUID().toString();
        java.security.Principal user=()->owner;
        UUID a=account(owner,"A");
        ledger.post(user,new Ledger.Batch(List.of(item("Income",10000,null,a))));
        pockets.create(user,new Pockets.Label("Rent"));
        pockets.create(user,new Pockets.Label("Travel"));
        var items=pockets.summary(owner).items();
        UUID rent=items.getFirst().id(), travel=items.getLast().id();
        var start=new java.util.concurrent.CyclicBarrier(2);
        java.util.concurrent.Callable<Integer> attempt=()->{
            start.await(10,java.util.concurrent.TimeUnit.SECONDS);
            try{
                pockets.move(user,new Pockets.Move(UUID.randomUUID(),null,rent,7000L));
                return 1;
            } catch(org.springframework.web.server.ResponseStatusException e){
                assertEquals(422,e.getStatusCode().value());
                return 0;
            }
        };
        try(var executor=java.util.concurrent.Executors.newFixedThreadPool(2)){
            var x=executor.submit(attempt);
            var y=executor.submit(attempt);
            assertEquals(1,x.get()+y.get());
        }
        assertThrows(org.springframework.web.server.ResponseStatusException.class,
            ()->pockets.archive(user,rent));
        assertThrows(org.springframework.web.server.ResponseStatusException.class,
            ()->pockets.move(()->owner+"x",new Pockets.Move(UUID.randomUUID(),rent,null,100L)));
        pockets.move(user,new Pockets.Move(UUID.randomUUID(),rent,travel,500L));
        assertEquals("3000",pockets.summary(owner).unassigned());
        pockets.move(user,new Pockets.Move(UUID.randomUUID(),travel,null,500L));
        assertEquals("3500",pockets.summary(owner).unassigned());
    }
    @Autowired Planning planning;
    @Autowired Schedules schedules;

    @Test void salaryIsAtomicAndRoundedDown(){
        String owner=UUID.randomUUID().toString();
        java.security.Principal user=()->owner;
        UUID a=account(owner,"Main");
        pockets.create(user,new Pockets.Label("A"));
        pockets.create(user,new Pockets.Label("B"));
        var items=pockets.summary(owner).items();
        UUID p=items.getFirst().id(),q=items.getLast().id();
        planning.rules(user,new Planning.Rules(List.of(new Planning.Rule(p,3333),new Planning.Rule(q,6667))));
        assertThrows(org.springframework.web.server.ResponseStatusException.class,
            ()->planning.rules(user,new Planning.Rules(List.of(new Planning.Rule(p,5001),new Planning.Rule(q,5000)))));
        var salary=new Ledger.Entry(UUID.randomUUID(),day,"Income","Pay",101L,null,a,null,null,true);
        var batch=new Ledger.Batch(List.of(salary,item("Income",100,null,a)));
        ledger.post(user,batch);
        ledger.post(user,batch);
        var result=pockets.summary(owner);
        assertEquals("33",result.items().getFirst().balance());
        assertEquals("67",result.items().getLast().balance());
        assertEquals("101",result.unassigned());
        planning.goal(user,new Planning.Goal(p,200L,null));
        planning.budget(user,new Planning.Budget(day,"Home",500L));
        assertEquals(result,pockets.summary(owner));
        assertThrows(org.springframework.web.server.ResponseStatusException.class,
            ()->planning.goal(()->owner+"x",new Planning.Goal(p,20,null)));
    }

    @Test void confirmationsAdvanceOnceAndMatchExistingExpenses(){
        String owner=UUID.randomUUID().toString();
        java.security.Principal user=()->owner;
        UUID a=account(owner,"Wallet"),id=UUID.randomUUID();
        LocalDate jan=day.withDayOfMonth(31);
        schedules.save(user,new Schedules.Schedule(id,"Streaming",1000L,a,null,"Media","Monthly",jan,true,"Active",null));
        var pay=new Schedules.Payment(jan,jan,0,null);
        schedules.confirm(user,id,pay);
        schedules.confirm(user,id,pay); // replay of a lost confirmation response
        LocalDate feb=LocalDate.of(2025,2,28);
        var paid=item("Expense",1000,a,null);
        ledger.post(user,new Ledger.Batch(List.of(paid)));
        schedules.confirm(user,id,new Schedules.Payment(feb,feb,1,paid.id()));
        assertEquals(LocalDate.of(2025,3,31),sql.queryForObject("select due from schedules where owner=?",LocalDate.class,owner));
        assertEquals(2,sql.queryForObject("select count(*) from journals where owner=?",Integer.class,owner));
        assertEquals(2,sql.queryForObject("select count(*) from confirmations where owner=?",Integer.class,owner));
        assertEquals("-2000",pockets.summary(owner).unassigned());
        assertThrows(DataIntegrityViolationException.class,()->schedules.confirm(user,id,
            new Schedules.Payment(LocalDate.of(2025,3,31),feb,2,paid.id())));
    }

    @Test void pausedBillsAndCrossOwnerMatchingAreBlocked(){
        String owner=UUID.randomUUID().toString();
        java.security.Principal user=()->owner;
        UUID a=account(owner,"Cash"),id=UUID.randomUUID();
        var s=new Schedules.Schedule(id,"Gym",1000L,a,null,"Health","Monthly",day,true,"Paused",null);
        schedules.save(user,s);
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->schedules.confirm(user,id,
            new Schedules.Payment(day,day,0,null)));
        schedules.save(user,new Schedules.Schedule(id,"Gym",1000L,a,null,"Health","Monthly",day,true,"Active",0));
        var other=item("Expense",1000,account(owner+"x","Cash"),null);
        ledger.post(()->owner+"x",new Ledger.Batch(List.of(other)));
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->schedules.confirm(user,id,
            new Schedules.Payment(day,day,1,other.id())));
        assertEquals("0",pockets.summary(owner).unassigned());
    }
    @Autowired Settlement settlement;

    @Test void debtsKeepPrincipalOutOfEarningsAndGuardPartialPayments(){
        String owner=UUID.randomUUID().toString();
        java.security.Principal user=()->owner;
        UUID a=account(owner,"Cash"),id=UUID.randomUUID();
        settlement.loan(user,new Settlement.Loan(new Settlement.Cash(id,a,day,10000),"Sam","Borrowed",day.plusDays(4)));
        var payment=new Settlement.Cash(UUID.randomUUID(),a,day,3000);
        settlement.repay(user,id,payment);
        settlement.repay(user,id,payment);
        assertThrows(org.springframework.web.server.ResponseStatusException.class,
            ()->settlement.repay(user,id,new Settlement.Cash(UUID.randomUUID(),a,day,7001)));
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->settlement.repay(()->owner+"x",id,payment));
        assertEquals("7000",pockets.summary(owner).unassigned());
        assertEquals(7000L,sql.queryForObject("select outstanding from debt_summary where owner=?",Long.class,owner));
        settlement.repay(user,id,new Settlement.Cash(UUID.randomUUID(),a,day,7000));
        assertEquals("0",pockets.summary(owner).unassigned());
        assertEquals(0,sql.queryForObject("select count(*) from journals where owner=? and kind in ('Expense','Income')",Integer.class,owner));
    }

    @Test void matchTransferReconcileThenReopen(){
        String owner=UUID.randomUUID().toString();
        java.security.Principal user=()->owner;
        UUID a=account(owner,"Bank"),b=account(owner,"Wallet");
        var transfer=item("Transfer",500,a,b);
        settlement.reconcileRows(user,new Settlement.Import(a,List.of(transfer),List.of()));
        var link=new Settlement.Link(UUID.randomUUID(),transfer.id(),day,500,false);
        settlement.reconcileRows(user,new Settlement.Import(b,List.of(),List.of(link)));
        assertEquals(1,sql.queryForObject("select count(*) from journals where owner=?",Integer.class,owner));
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->settlement.close(user,
            new Settlement.Closing(b,day,java.math.BigInteger.ZERO)));
        settlement.close(user,new Settlement.Closing(b,day,java.math.BigInteger.valueOf(500)));
        ledger.post(user,new Ledger.Batch(List.of(item("Expense",10,b,null))));
        assertFalse(sql.queryForObject("select reviewed from statements where owner=?",Boolean.class,owner));
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->settlement.reconcileRows(
            ()->owner+"x",new Settlement.Import(b,List.of(),List.of(link))));
    }

    @Autowired ExpenseCorrections corrections;

    @Test void partiallyCoveredCorrectionSurvivesConcurrentRetries() throws Exception {
        String owner = UUID.randomUUID().toString();
        java.security.Principal user = () -> owner;
        UUID account = account(owner, "Cash");
        pockets.create(user, new Pockets.Label("Food"));
        UUID food = pockets.summary(owner).items().getFirst().id();
        ledger.post(user, new Ledger.Batch(List.of(item("Income", 10000, null, account))));
        pockets.move(user, new Pockets.Move(UUID.randomUUID(), null, food, 1200L));
        var original = new Ledger.Entry(UUID.randomUUID(), day, "Expense", "Food", 5000L,
            account, null, food, "Dining", false);
        ledger.post(user, new Ledger.Batch(List.of(original)));
        settlement.close(user, new Settlement.Closing(account, day, java.math.BigInteger.valueOf(5000)));
        pockets.move(user, new Pockets.Move(UUID.randomUUID(), null, food, 300L));

        UUID key = UUID.randomUUID();
        var change = new ExpenseCorrections.Change(900L, " Lunch ", "Dining");
        ExpenseCorrections.Result result;
        try (var executor = java.util.concurrent.Executors.newFixedThreadPool(2)) {
            var start = new java.util.concurrent.CyclicBarrier(2);
            java.util.concurrent.Callable<ExpenseCorrections.Result> submit = () -> {
                start.await(5, java.util.concurrent.TimeUnit.SECONDS);
                return corrections.correct(user, original.id(), key, change);
            };
            var first = executor.submit(submit);
            var second = executor.submit(submit);
            result = first.get(10, java.util.concurrent.TimeUnit.SECONDS);
            assertEquals(result, second.get(10, java.util.concurrent.TimeUnit.SECONDS));
        }
        assertEquals("600", pockets.summary(owner).items().getFirst().balance());
        assertEquals("8500", pockets.summary(owner).unassigned());
        assertEquals(9100L, sql.queryForObject("select sum(paisas) from postings where owner=? and account=?",
            Long.class, owner, account));
        assertEquals(0L, sql.queryForObject("select sum(paisas) from postings where owner=?", Long.class, owner));
        assertEquals(4, sql.queryForObject("select count(*) from journals where owner=?", Integer.class, owner));
        assertEquals(2, sql.queryForObject("select count(*) from active_journals where owner=?", Integer.class, owner));
        assertEquals(1200L, sql.queryForObject("""
            select m.amount from expense_corrections c join pocket_movements m
            on m.owner=c.owner and m.id=c.restoration where c.owner=? and c.original=?
            """, Long.class, owner, original.id()));
        assertFalse(sql.queryForObject("select reviewed from statements where owner=?", Boolean.class, owner));

        var increase = new ExpenseCorrections.Change(2000L, "Lunch", "Dining");
        assertStatus(409, () -> corrections.correct(user, original.id(), key, increase));
        assertStatus(409, () -> corrections.correct(user, original.id(), UUID.randomUUID(), change));
        assertStatus(404, () -> corrections.correct(() -> "other", original.id(), key, change));
        assertStatus(409, () -> settlement.reconcileRows(user, new Settlement.Import(account,List.of(),
            List.of(new Settlement.Link(UUID.randomUUID(),original.id(),day,5000,true)))));
        corrections.correct(user, result.replacement(), UUID.randomUUID(), increase);
        assertEquals("600", pockets.summary(owner).items().getFirst().balance());
        assertEquals("7400", pockets.summary(owner).unassigned());
        assertEquals(result, corrections.correct(user, original.id(), key, change));
    }

    private void assertStatus(int status, Runnable action) {
        var error = assertThrows(org.springframework.web.server.ResponseStatusException.class, action::run);
        assertEquals(status, error.getStatusCode().value());
    }

    @Test void linkedOrOpeningJournalsCannotBeCorrected() {
        String owner = UUID.randomUUID().toString();
        java.security.Principal user = () -> owner;
        UUID account = account(owner, "Bank");
        var income = item("Opening", 500, null, account);
        var expense = item("Expense", 100, account, null);
        ledger.post(user, new Ledger.Batch(List.of(income, expense)));
        var link = new Settlement.Link(UUID.randomUUID(), expense.id(), day, 100, true);
        settlement.reconcileRows(user, new Settlement.Import(account, List.of(), List.of(link)));
        var change = new ExpenseCorrections.Change(250L, "Updated", "Dining");
        assertStatus(409, () -> corrections.correct(user, income.id(), UUID.randomUUID(), change));
        assertStatus(409, () -> corrections.correct(user, expense.id(), UUID.randomUUID(), change));
        assertEquals(0, sql.queryForObject("select count(*) from idempotency_keys where owner=?", Integer.class, owner));
    }

    @Test void failedFinalWriteRollsBackBothJournalsAndStatementReopening() {
        String owner = UUID.randomUUID().toString();
        java.security.Principal user = () -> owner;
        UUID account = account(owner, "Cash");
        var expense = item("Expense", 100, account, null);
        ledger.post(user, new Ledger.Batch(List.of(expense)));
        settlement.close(user, new Settlement.Closing(account, day, java.math.BigInteger.valueOf(-100)));
        UUID key = UUID.randomUUID();
        // A conflicting key without a matching correction forces a failure at the final insert.
        sql.update("insert into idempotency_keys values (?, 'correct-expense', ?, ?, ?)",
            owner, key, new byte[32], expense.id());
        var change = new ExpenseCorrections.Change(250L, "Updated", "Dining");
        assertThrows(DataIntegrityViolationException.class, () -> corrections.correct(user, expense.id(), key, change));
        assertTrue(sql.queryForObject("select reviewed from statements where owner=?", Boolean.class, owner));
        assertEquals(1, sql.queryForObject("select count(*) from journals where owner=?", Integer.class, owner));
        assertEquals(0, sql.queryForObject("select count(*) from expense_corrections where owner=?", Integer.class, owner));
    }

    @Test void referenceScenarioAndOverlappingStatementEvidence() {
        String owner=UUID.randomUUID().toString();
        java.security.Principal user=()->owner;
        UUID bank=account(owner,"Bank A"),wallet=account(owner,"Wallet B");
        var salary=item("Income",10000000,null,bank);
        ledger.post(user,new Ledger.Batch(List.of(salary)));
        var ids=new HashMap<String,UUID>();
        Map.of("Rent",3000000L,"Food",1500000L,"Savings",2000000L).forEach((name,amount)->{
            pockets.create(user,new Pockets.Label(name));
            UUID pocket=pockets.summary(owner).items().stream().filter(p->p.name().equals(name)).findFirst().orElseThrow().id();
            ids.put(name,pocket);
            pockets.move(user,new Pockets.Move(UUID.randomUUID(),null,pocket,amount));
        });
        var food=new Ledger.Entry(UUID.randomUUID(),day,"Expense","Lunch",150000L,bank,null,ids.get("Food"),"Dining",false);
        var transfer=item("Transfer",500000,bank,wallet);
        ledger.post(user,new Ledger.Batch(List.of(food,transfer)));
        for(int i=0;i<2;i++){
            var statement=new Settlement.Import(bank,List.of(),List.of(
                new Settlement.Link(UUID.randomUUID(),salary.id(),day,10000000,false),
                new Settlement.Link(UUID.randomUUID(),food.id(),day,150000,true),
                new Settlement.Link(UUID.randomUUID(),transfer.id(),day,500000,true)),List.of(),UUID.randomUUID(),List.of());
            settlement.reconcileRows(user,statement);
            settlement.reconcileRows(user,statement);
        }
        settlement.reconcileRows(user,new Settlement.Import(wallet,List.of(),List.of(
            new Settlement.Link(UUID.randomUUID(),transfer.id(),day,500000,false))));
        assertEquals(7,count(owner,"statement_links"));
        assertEquals(4,count(owner,"bank_events"));
        assertEquals(3,count(owner,"journals"));
        assertEquals(9350000L,balanceThrough(owner,bank,day));
        assertEquals(500000L,balanceThrough(owner,wallet,day));
        assertEquals("3500000",pockets.summary(owner).unassigned());
        assertEquals("1350000",pockets.summary(owner).items().getFirst().balance());
    }

    private int count(String owner,String table){
        return sql.queryForObject("select count(*) from "+table+" where owner=?",Integer.class,owner);
    }

    private long balanceThrough(String owner,UUID account,LocalDate date){
        return sql.queryForObject("""
            select coalesce(sum(paisas),0) from postings where owner=? and account=? and effective_day<=?
            """,Long.class,owner,account,date);
    }

    @Test void transferCorrectionOffsetsBothOriginalDaysAndReopensOnlyAffectedCloses(){
        String owner=UUID.randomUUID().toString();
        java.security.Principal user=()->owner;
        UUID a=account(owner,"Bank"),b=account(owner,"Wallet");
        var nov=LocalDate.of(2025,11,30);
        var dec=nov.plusDays(1);
        var t=new Ledger.Entry(UUID.randomUUID(),nov,"Transfer","Top up",500000L,a,b,null,null,false,dec);
        ledger.post(user,new Ledger.Batch(List.of(item("Opening",1000000,null,a),t)));
        assertEquals(1000000L,balanceThrough(owner,a,nov.minusDays(1)));
        assertEquals(500000L,balanceThrough(owner,a,nov));
        assertEquals(0L,balanceThrough(owner,b,nov));
        assertEquals(500000L,balanceThrough(owner,b,dec));
        settlement.close(user,new Settlement.Closing(b,nov,java.math.BigInteger.ZERO));
        settlement.close(user,new Settlement.Closing(b,dec,java.math.BigInteger.valueOf(500000)));
        var corrected=corrections.correct(user,t.id(),UUID.randomUUID(),
            new ExpenseCorrections.Change(500000L,"Top up",null,nov,dec.plusDays(1)));
        assertEquals(List.of(true,false),sql.queryForList("select reviewed from statements where owner=? order by day",Boolean.class,owner));
        assertEquals(0L,balanceThrough(owner,b,dec));
        assertEquals(500000L,balanceThrough(owner,b,dec.plusDays(1)));
        assertStatus(409,()->settlement.reconcileRows(user,new Settlement.Import(b,List.of(),List.of(
            new Settlement.Link(UUID.randomUUID(),corrected.replacement(),dec,500000,false)))));
        settlement.reconcileRows(user,new Settlement.Import(b,List.of(),List.of(
            new Settlement.Link(UUID.randomUUID(),corrected.replacement(),dec.plusDays(1),500000,false))));
        assertEquals("1000000",pockets.summary(owner).unassigned());
    }

    @Test void salaryCorrectionsUseHistoricalRulesAndRejectSpentAllocation(){
        String owner=UUID.randomUUID().toString();
        java.security.Principal user=()->owner;
        UUID bank=account(owner,"Bank");
        pockets.create(user,new Pockets.Label("Food"));
        var food=pockets.summary(owner).items().getFirst().id();
        planning.rules(user,new Planning.Rules(List.of(new Planning.Rule(food,3333))));
        var salary=new Ledger.Entry(UUID.randomUUID(),day,"Income","Pay",1000L,null,bank,null,null,true);
        ledger.post(user,new Ledger.Batch(List.of(salary)));
        planning.rules(user,new Planning.Rules(List.of()));
        var result=corrections.correct(user,salary.id(),UUID.randomUUID(),new ExpenseCorrections.Change(2001L,"Pay",null));
        assertEquals("666",pockets.summary(owner).items().getFirst().balance());
        pockets.move(user,new Pockets.Move(UUID.randomUUID(),food,null,650L));
        assertStatus(422,()->corrections.correct(user,result.replacement(),UUID.randomUUID(),
            new ExpenseCorrections.Change(100L,"Pay",null)));
        assertEquals("16",pockets.summary(owner).items().getFirst().balance());
        assertEquals(3,count(owner,"journals"));
        var refund=item("Refund",200,null,bank);
        ledger.post(user,new Ledger.Batch(List.of(refund)));
        corrections.correct(user,refund.id(),UUID.randomUUID(),new ExpenseCorrections.Change(100L,"Return","Food"));
        assertEquals(2101L,balanceThrough(owner,bank,day));
    }

    @Test void pendingEvidenceBlocksClosingAndArchiveUntilResolved(){
        String owner=UUID.randomUUID().toString();
        java.security.Principal user=()->owner;
        UUID bank=account(owner,"Bank"),wallet=account(owner,"Wallet"),row=UUID.randomUUID();
        var close=new Settlement.Closing(bank,day,java.math.BigInteger.ZERO);
        settlement.close(user,close);
        var pending=new Settlement.Pending(row,day,true,500,"Sent");
        var upload=new Settlement.Import(bank,List.of(),List.of(),List.of(pending),UUID.randomUUID(),List.of());
        settlement.reconcileRows(user,upload);
        settlement.reconcileRows(user,upload);
        assertStatus(409,()->ledger.archive(user,bank));
        assertStatus(409,()->settlement.close(user,close));
        assertEquals(0,count(owner,"journals"));
        var transfer=item("Transfer",500,bank,wallet);
        settlement.reconcileRows(user,new Settlement.Import(bank,List.of(transfer),List.of(),List.of(),UUID.randomUUID(),List.of(row)));
        assertEquals(0,count(owner,"pending_transfers"));
        assertStatus(409,()->ledger.archive(user,bank));
        ledger.post(user,new Ledger.Batch(List.of(item("Income",500,null,bank))));
        ledger.archive(user,bank);
        assertTrue(accounts.findByOwnerOrderByName(owner).getFirst().archived());
        assertThrows(DataIntegrityViolationException.class,()->ledger.post(user,new Ledger.Batch(List.of(item("Income",50,null,bank)))));
        assertEquals(2,count(owner,"journals"));
    }

    @Test void identicalPurchasesAndConcurrentImportReplay() throws Exception {
        String owner=UUID.randomUUID().toString();
        java.security.Principal user=()->owner;
        UUID a=account(owner,"Bank"),key=UUID.randomUUID(),row=UUID.randomUUID();
        var entries=List.of(item("Expense",10,a,null),item("Expense",10,a,null));
        var upload=new Settlement.Import(a,entries,List.of(),List.of(),key,List.of(row,UUID.randomUUID()));
        try(var pool=java.util.concurrent.Executors.newFixedThreadPool(2)){
            var first=pool.submit(()->settlement.reconcileRows(user,upload));
            var second=pool.submit(()->settlement.reconcileRows(user,upload));
            first.get();second.get();
        }
        assertStatus(409,()->settlement.reconcileRows(user,new Settlement.Import(a,List.of(),List.of(),List.of(),key,List.of())));
        assertStatus(409,()->settlement.reconcileRows(user,new Settlement.Import(a,List.of(item("Expense",15,a,null)),
            List.of(),List.of(),UUID.randomUUID(),List.of(row))));
        assertEquals(2,count(owner,"journals"));
        assertEquals(2,count(owner,"statement_links"));
        assertEquals(2,count(owner,"bank_events"));
        assertEquals(-20L,balanceThrough(owner,a,day));
    }

}
