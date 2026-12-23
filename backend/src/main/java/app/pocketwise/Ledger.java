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
    Ledger(Accounts accounts, JdbcTemplate sql, Pockets pockets, Planning planning) { this.planning=planning; this.pockets=pockets; this.accounts=accounts; this.sql=sql; }

    record NewAccount(@NotBlank @Size(max=60) String name,
                      @NotNull @Pattern(regexp="Bank|Wallet|Cash") String kind,
                      @NotNull @Min(0) @Max(99999999999999L) Long opening,
                      @NotNull LocalDate day) {}
    record Entry(@NotNull UUID id, @NotNull LocalDate day,
                 @NotNull @Pattern(regexp="Income|Expense|Transfer|Refund") String kind,
                 @NotBlank @Size(max=100) String description,
                 @NotNull @Positive @Max(99999999999999L) Long amount,
                 UUID source, UUID destination, UUID pocket, @Size(max=48) String category, Boolean salary) {
        Entry {
            salary = Boolean.TRUE.equals(salary);
            category=(category==null || category.isBlank())?"Uncategorized":category.strip();
        }
    }
    record Batch(@NotEmpty @Size(max=1000) List<@NotNull @Valid Entry> entries) {}

    @GetMapping("/book")
    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
    Map<String,Object> read(Principal p, CsrfToken csrf) {
        var list = accounts.findByOwnerOrderByName(p.getName());
        // Expose calendar dates as ISO strings. JDBC Date otherwise becomes a UTC instant in Jackson 3.
        var rows = sql.queryForList("""
            select j.id,j.day::text as day,j.kind,j.description,j.amount,j.source,j.destination,
                   j.pocket,j.category,j.salary,coalesce(m.amount,0) as covered
            from active_journals j
            left join pocket_movements m on m.owner=j.owner and m.journal=j.id
            where j.owner=? order by j.day desc,j.id
            """,p.getName());
        return Map.of("accounts",list,"entries",rows,"csrf",csrf.getToken(),"pockets",pockets.summary(p.getName()),"plan",planning.snapshot(p.getName()),
            "corrections",sql.queryForList("""
                select c.original,c.reversal,c.replacement,j.amount,j.description,j.category,j.source
                from expense_corrections c join journals j on j.owner=c.owner and j.id=c.original
                where c.owner=? order by c.recorded_at desc
                """,p.getName()),
            "debts",sql.queryForList("select id,alias,kind,day::text as day,due::text as due,amount,outstanding from debt_summary where owner=? order by due nulls last,day desc",p.getName()),
            "payments",sql.queryForList("select debt,id from repayments where owner=?",p.getName()),
            "statements",sql.queryForList("select account,day::text as day,closing::text as closing,reviewed from statements where owner=? order by day desc",p.getName()),
            "links",sql.queryForList("select account,row_id,journal from statement_links where owner=?",p.getName()));
    }

    @PostMapping("/accounts") @Transactional
    void create(Principal p,@Valid @RequestBody NewAccount input) {
        checkDate(input.day());
        pockets.lock(p.getName());
        UUID accountId = accounts.create(p.getName(), input.name().strip(), input.kind());
        if (input.opening()>0) {
            insert(p.getName(), new Entry(UUID.randomUUID(),input.day(),"Opening",
                "Opening balance",input.opening(),null,accountId,null,null,false));
        }
    }

    @PostMapping("/entries") @Transactional
    void post(Principal p,@Valid @RequestBody Batch batch) {
        pockets.lock(p.getName());
        for (Entry entry:batch.entries()) {
            checkDate(entry.day());
            insert(p.getName(),entry);
        }
    }

    private void checkDate(LocalDate date) {
        if (date.isAfter(LocalDate.now(ZoneId.of("Asia/Karachi"))))
            throw new ResponseStatusException(BAD_REQUEST);
    }

    private void insert(String owner,Entry e) {
        int count=sql.update("""
            insert into journals(owner,id,day,kind,description,amount,source,destination,pocket,category,salary)
            values (?,?,?,?,?,?,?,?,?,?,?) on conflict(owner,id) do nothing
            """,owner,e.id(),e.day(),e.kind(),e.description(),e.amount(),e.source(),e.destination(),e.pocket(),e.category(),e.salary());
        if (count==1 && e.salary()) planning.allocate(owner,e);
        if (count==1 && e.pocket()!=null) pockets.consume(owner,e);
        if (count==0) {
            Boolean identical=sql.queryForObject("""
                select exists(select 1 from journals where owner=? and id=? and day=? and kind=?
                  and description=? and amount=? and source is not distinct from ?
                  and destination is not distinct from ? and pocket is not distinct from ? and category=? and salary=?)
                """,Boolean.class,owner,e.id(),e.day(),e.kind(),e.description(),e.amount(),e.source(),e.destination(),e.pocket(),e.category(),e.salary());
            if (!Boolean.TRUE.equals(identical)) throw new ResponseStatusException(CONFLICT);
        }
    }
    @ExceptionHandler(DataIntegrityViolationException.class) @ResponseStatus(CONFLICT)
    void invalidOperation() {}
}
