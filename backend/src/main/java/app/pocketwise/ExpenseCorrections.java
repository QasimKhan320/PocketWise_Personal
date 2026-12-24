package app.pocketwise;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.security.Principal;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import static org.springframework.http.HttpStatus.*;

@RestController
@RequestMapping("/api/entries")
class ExpenseCorrections {
    private static final String OPERATION = "correct-expense";
    private final JdbcTemplate db;
    private final Pockets pockets;

    ExpenseCorrections(JdbcTemplate db, Pockets pockets) {
        this.db = db;
        this.pockets = pockets;
    }

    record Change(@NotNull @Positive @Max(99999999999999L) Long amount,
                  @NotBlank @Size(max=100) String description,
                  @Size(max=48) String category, LocalDate day, LocalDate destinationDay) {
        Change(Long amount,String description,String category) {
            this(amount,description,category,null,null);
        }
        Change {
            if (description != null) description = description.strip();
            category = category == null || category.isBlank() ? "Uncategorized" : category.strip();
        }
    }

    record Result(UUID original, UUID reversal, UUID replacement) {}
    private record Prior(byte[] hash, Result result) {}
    private record Expense(LocalDate day, UUID account, UUID pocket, long covered,
                           long amount, String description, String category, boolean blocked,
                           String kind, UUID destination, LocalDate credit, boolean salary) {}

    @PostMapping("/{id}/correct")
    @Transactional
    Result correct(Principal principal, @PathVariable UUID id,
                   @RequestHeader("Idempotency-Key") UUID key, @Valid @RequestBody Change change) {
        String owner = principal.getName();
        pockets.lock(owner);
        // A fixed-order, typed array makes the fingerprint independent of JSON field order.
        byte[] fingerprint = db.queryForObject("""
            select sha256(convert_to(jsonb_build_array(?::uuid, ?::bigint, ?::text, ?::text)::text, 'UTF8'))
            """, byte[].class, id, change.amount(), change.description(), change.category());
        if(change.day()!=null || change.destinationDay()!=null)
            fingerprint=db.queryForObject("""
                select sha256(?::bytea || convert_to(jsonb_build_array(?::date,?::date)::text,'UTF8'))
                """,byte[].class,fingerprint,change.day(),change.destinationDay());
        var prior = db.query("""
            select k.request_hash, c.original, c.reversal, c.replacement
            from idempotency_keys k join expense_corrections c
              on c.owner=k.owner and c.replacement=k.result_id
            where k.owner=? and k.operation=? and k.request_key=?
            """, (r, i) -> new Prior(r.getBytes(1), new Result(r.getObject(2, UUID.class),
                r.getObject(3, UUID.class), r.getObject(4, UUID.class))), owner, OPERATION, key);
        if (!prior.isEmpty()) {
            var saved = prior.getFirst();
            if (!Arrays.equals(fingerprint, saved.hash())) throw new ResponseStatusException(CONFLICT);
            return saved.result();
        }

        var expense = original(owner, id);
        if (expense.blocked()) throw new ResponseStatusException(CONFLICT);
        var day=change.day()==null?expense.day():change.day();
        var credit=change.destinationDay()==null?expense.credit():change.destinationDay();
        var today=LocalDate.now(java.time.ZoneId.of("Asia/Karachi"));
        if(day.isAfter(today) || credit!=null && (!expense.kind().equals("Transfer")
                || credit.isBefore(day) || credit.isAfter(today))) throw new ResponseStatusException(BAD_REQUEST);
        if (day.equals(expense.day()) && java.util.Objects.equals(credit,expense.credit())
                && expense.amount() == change.amount() && expense.description().equals(change.description())
                && expense.category().equals(change.category())) {
            throw new ResponseStatusException(BAD_REQUEST);
        }

        var result = new Result(id, UUID.randomUUID(), UUID.randomUUID());
        // Swap the accounts AND the effective dates. This cancels each leg at its original cutoff.
        db.update("""
            insert into journals(owner,id,day,kind,description,amount,source,destination,category,destination_day)
            values (?,?,?,?,?,?,?,?,?,?)
            """,owner,result.reversal(),expense.credit()==null?expense.day():expense.credit(),
            expense.kind()+"Reversal",expense.description(),expense.amount(),expense.destination(),
            expense.account(),expense.category(),expense.credit()==null?null:expense.day());
        db.update("""
            insert into journals(owner,id,day,kind,description,amount,source,destination,category,destination_day,pocket,salary)
            values (?,?,?,?,?,?,?,?,?,?,?,?)
            """,owner,result.replacement(),day,expense.kind(),change.description(),change.amount(),
            expense.account(),expense.destination(),change.category(),credit,expense.pocket(),expense.salary());

        if(expense.salary()) replaceSalary(owner,id,result,expense.amount(),change.amount());
        UUID restoration = restoreCoverage(owner, expense, result.replacement(), change.amount());
        db.update("""
            insert into expense_corrections(owner,original,reversal,replacement,restoration)
            values (?,?,?,?,?)
            """, owner, id, result.reversal(), result.replacement(), restoration);
        db.update("""
            insert into idempotency_keys(owner,operation,request_key,request_hash,result_id)
            values (?,?,?,?,?)
            """, owner, OPERATION, key, fingerprint, result.replacement());
        return result;
    }

    private Expense original(String owner, UUID id) {
        return db.query("""
            select j.day, j.source, j.pocket, coalesce(m.amount,0), j.amount, j.description, j.category,
                   (j.kind not in ('Expense','Income','Transfer','Refund') or p.archived is true
                    or exists(select 1 from accounts where owner=j.owner and id in (j.source,j.destination) and archived)
                    or exists(select 1 from expense_corrections where owner=j.owner and original=j.id)
                    or exists(select 1 from confirmations where owner=j.owner and journal=j.id)
                    or exists(select 1 from statement_links where owner=j.owner and journal=j.id)), j.kind,j.destination,j.destination_day,j.salary
            from journals j
            left join pocket_movements m on m.owner=j.owner and m.journal=j.id
            left join pockets p on p.owner=j.owner and p.id=j.pocket
            where j.owner=? and j.id=?
            """, (r, i) -> new Expense(r.getObject(1, LocalDate.class), r.getObject(2, UUID.class),
                r.getObject(3, UUID.class), r.getLong(4), r.getLong(5), r.getString(6),
                r.getString(7), r.getBoolean(8), r.getString(9),r.getObject(10,UUID.class),
                r.getObject(11,LocalDate.class),r.getBoolean(12)), owner, id)
            .stream().findFirst().orElseThrow(() -> new ResponseStatusException(NOT_FOUND));
    }

    private void replaceSalary(String owner, UUID id, Result result, long prior, long amount) {
        // V5 lacks rule snapshots. Preserve its observed ratios, without guessing old rules.
        record Split(UUID pocket,Integer bps,long before,long after,boolean available){}
        var splits=db.query("""
            select s.pocket,s.bps,coalesce(m.amount,0),
              floor(case when s.bps is null then coalesce(m.amount,0)::numeric * ? / ?
                         else s.bps::numeric * ? / 10000 end), p.id is not null
            from salary_splits s
            left join pocket_movements m on m.owner=s.owner and m.salary_id=s.journal and m.destination=s.pocket
            left join pocket_balances p on p.owner=s.owner and p.id=s.pocket
            where s.owner=? and s.journal=?
            """,(r,i)->new Split(r.getObject(1,UUID.class),r.getObject(2,Integer.class),
                r.getLong(3),r.getLong(4),r.getBoolean(5)),amount,prior,amount,owner,id);
        for(var s:splits) {
            if(!s.available()) throw new ResponseStatusException(CONFLICT);
            db.update("insert into salary_splits values (?,?,?,?)",owner,result.replacement(),s.pocket(),s.bps());
            if(s.before()>0) db.update("""
                insert into pocket_movements(owner,id,source,amount,undo_salary) values (?,?,?,?,?)
                """,owner,UUID.randomUUID(),s.pocket(),s.before(),result.reversal());
            if(s.after()>0) db.update("""
                insert into pocket_movements(owner,id,destination,amount,salary_id) values (?,?,?,?,?)
                """,owner,UUID.randomUUID(),s.pocket(),s.after(),result.replacement());
        }
        if(Boolean.TRUE.equals(db.queryForObject(
            "select exists(select 1 from pocket_balances where owner=? and balance<0)",Boolean.class,owner)))
            throw new ResponseStatusException(UNPROCESSABLE_ENTITY);
    }

    private UUID restoreCoverage(String owner, Expense expense, UUID replacement, long amount) {
        if (expense.covered() == 0) return null;
        UUID restoration = UUID.randomUUID();
        // Later top-ups must not change how much the original purchase could draw.
        db.update("""
            insert into pocket_movements(owner,id,source,destination,amount,journal)
            values (?,?,null,?,?,null), (?,?,?,null,?,?)
            """, owner, restoration, expense.pocket(), expense.covered(),
            owner, UUID.randomUUID(), expense.pocket(), Math.min(amount, expense.covered()), replacement);
        return restoration;
    }
}
