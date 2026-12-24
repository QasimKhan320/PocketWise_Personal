package app.pocketwise;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.security.Principal;
import java.time.*;
import java.util.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.transaction.annotation.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

@RestController @RequestMapping("/api")
class Ledger {
    private final Accounts accounts;
    private final JdbcTemplate sql;
    private final Pockets pockets;
    private final Planning planning;
    private final Commands commands;
    Ledger(Accounts accounts, JdbcTemplate sql, Pockets pockets, Planning planning, Commands commands) { this.commands=commands; this.planning=planning; this.pockets=pockets; this.accounts=accounts; this.sql=sql; }

    record NewAccount(@NotBlank @Size(max=60) String name,
                      @NotNull @Pattern(regexp="Bank|Wallet|Cash") String kind,
                      @NotNull @Min(0) @Max(99999999999999L) Long opening,
                      @NotNull LocalDate day, UUID requestKey) {
        NewAccount(String name,String kind,Long opening,LocalDate day){this(name,kind,opening,day,null);}
    }
    record Entry(@NotNull UUID id, @NotNull LocalDate day,
                 @NotNull @Pattern(regexp="Income|Expense|Transfer|Refund") String kind,
                 @NotBlank @Size(max=100) String description,
                 @NotNull @Positive @Max(99999999999999L) Long amount,
                 UUID source, UUID destination, UUID pocket, @Size(max=48) String category, Boolean salary, LocalDate destinationDay) {
        Entry(UUID id, LocalDate day, String kind, String description, Long amount,
              UUID source,UUID destination,UUID pocket,String category,Boolean salary) {
            this(id,day,kind,description,amount,source,destination,pocket,category,salary,null);
        }
        Entry {
            salary = Boolean.TRUE.equals(salary);
            category=(category==null || category.isBlank())?"Uncategorized":category.strip();
        }
    }
    record Batch(@NotEmpty @Size(max=1000) List<@NotNull @Valid Entry> entries) {}

    record Activity(String id,String day,String kind,String description,long amount,String source,
                    String destination,String destinationDay,String pocket,String category,boolean salary,long covered) {}

    Map<String,Object> read(Principal p,CsrfToken csrf) {
        return read(p,csrf,false);
    }

    @GetMapping("/book")
    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
    Map<String,Object> read(Principal p, CsrfToken csrf, @RequestParam(defaultValue="false") boolean compact) {
        var list = accounts.findByOwnerOrderByName(p.getName());
        // Expose calendar dates as ISO strings. JDBC Date otherwise becomes a UTC instant in Jackson 3.
        var rows = sql.query("""
            select j.id,j.day::text as day,j.kind,j.description,j.amount,j.source,j.destination,
                   j.destination_day::text as "destinationDay",j.pocket,j.category,j.salary,coalesce(m.amount,0) as covered
            from active_journals j
            left join pocket_movements m on m.owner=j.owner and m.journal=j.id
            where j.owner=? order by j.day desc,j.id
            """,(r,i)->{
                // Fixed column order for compact v1. The original object contract remains the default.
                String id=r.getString(1),day=r.getString(2),kind=r.getString(3),description=r.getString(4);
                long amount=r.getLong(5);
                String source=r.getString(6),destination=r.getString(7),credit=r.getString(8);
                String pocket=r.getString(9),category=r.getString(10);
                boolean salary=r.getBoolean(11);
                long covered=r.getLong(12);
                return compact?new Object[]{id,day,kind,description,amount,source,destination,credit,pocket,category,salary,covered}
                    :new Activity(id,day,kind,description,amount,source,destination,credit,pocket,category,salary,covered);
            },p.getName());
        var book=new LinkedHashMap<String,Object>();
        if(compact)book.put("entryFormat","compact-v1");
        book.put("pending",sql.queryForList("""
            select account,row_id,day::text as day,debit,amount,description
            from pending_transfers where owner=? order by day,row_id
            """,p.getName()));
        book.putAll(Map.of("accounts",list,"entries",rows,"csrf",csrf.getToken(),"pockets",pockets.summary(p.getName()),"plan",planning.snapshot(p.getName()),
            "corrections",sql.queryForList("""
                select c.original,c.reversal,c.replacement,j.amount,j.description,j.category,j.source,j.destination,j.day::text as day,j.destination_day::text as "destinationDay",j.kind
                from expense_corrections c join journals j on j.owner=c.owner and j.id=c.original
                where c.owner=? order by c.recorded_at desc
                """,p.getName()),
            "debts",sql.queryForList("select id,alias,kind,day::text as day,due::text as due,amount,outstanding from debt_summary where owner=? order by due nulls last,day desc",p.getName()),
            "payments",sql.queryForList("select debt,id from repayments where owner=?",p.getName()),
            "statements",sql.queryForList("select account,day::text as day,closing::text as closing,reviewed from statements where owner=? order by day desc",p.getName()),
            "links",sql.queryForList("select account,row_id,journal,id as event from statement_links join bank_events using(owner,account,journal) where owner=?",p.getName())));
        return book;
    }

    @PostMapping("/accounts") @Transactional
    void create(Principal p,@Valid @RequestBody NewAccount input) {
        checkDate(input.day());
        pockets.lock(p.getName());
        if(commands.replay(p.getName(),"create-account",input.requestKey(),input))return;
        UUID accountId = accounts.create(p.getName(), input.name().strip(), input.kind());
        if (input.opening()>0) {
            insert(p.getName(), new Entry(UUID.randomUUID(),input.day(),"Opening",
                "Opening balance",input.opening(),null,accountId,null,null,false));
        }
    }

    @DeleteMapping("/accounts/{id}") @Transactional
    void archive(Principal p,@PathVariable UUID id) {
        String owner=p.getName();
        pockets.lock(owner);
        if(sql.update("""
            update accounts a set archived=true where a.owner=? and a.id=?
            and (select coalesce(sum(paisas),0) from postings where owner=a.owner and account=a.id)=0
            and not exists(select 1 from schedules where owner=a.owner and account=a.id and status<>'Ended')
            and not exists(select 1 from pending_transfers where owner=a.owner and account=a.id)
            """,owner,id)!=1) throw new ResponseStatusException(CONFLICT);
    }

    @PostMapping("/entries") @Transactional
    void post(Principal p,@Valid @RequestBody Batch batch) {
        pockets.lock(p.getName());
        var balances=new HashMap<UUID,java.math.BigInteger>();
        for (Entry entry:batch.entries()) {
            checkDate(entry.day());
            if(entry.destinationDay()!=null) {
                checkDate(entry.destinationDay());
                if(!"Transfer".equals(entry.kind())||entry.destinationDay().isBefore(entry.day()))
                    throw new ResponseStatusException(BAD_REQUEST);
            }
            if(insert(p.getName(),entry)){
                if(entry.salary()){
                    planning.allocate(p.getName(),entry);
                    balances.clear();
                }
                if(entry.pocket()!=null)pockets.consume(p.getName(),entry,balances);
            }
        }
    }

    private void checkDate(LocalDate date) {
        if (date.isAfter(LocalDate.now(ZoneId.of("Asia/Karachi"))))
            throw new ResponseStatusException(BAD_REQUEST);
    }

    private boolean insert(String owner,Entry e) {
        int count=sql.update("""
            insert into journals(owner,id,day,kind,description,amount,source,destination,pocket,category,salary,destination_day)
            values (?,?,?,?,?,?,?,?,?,?,?,?) on conflict(owner,id) do nothing
            """,owner,e.id(),e.day(),e.kind(),e.description(),e.amount(),e.source(),e.destination(),e.pocket(),e.category(),e.salary(),e.destinationDay());
        if (count==0) {
            Boolean identical=sql.queryForObject("""
                select exists(select 1 from journals where owner=? and id=? and day=? and kind=?
                  and description=? and amount=? and source is not distinct from ?
                  and destination is not distinct from ? and pocket is not distinct from ? and category=? and salary=? and destination_day is not distinct from ?)
                """,Boolean.class,owner,e.id(),e.day(),e.kind(),e.description(),e.amount(),e.source(),e.destination(),e.pocket(),e.category(),e.salary(),e.destinationDay());
            if (!Boolean.TRUE.equals(identical)) throw new ResponseStatusException(CONFLICT);
        }
        return count==1;
    }
    @ExceptionHandler(DataIntegrityViolationException.class) @ResponseStatus(CONFLICT)
    void invalidOperation() {}
}
