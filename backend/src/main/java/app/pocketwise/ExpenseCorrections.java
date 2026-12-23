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
                  @Size(max=48) String category) {
        Change {
            if (description != null) description = description.strip();
            category = category == null || category.isBlank() ? "Uncategorized" : category.strip();
        }
    }

    record Result(UUID original, UUID reversal, UUID replacement) {}
    private record Prior(byte[] hash, Result result) {}
    private record Expense(LocalDate day, UUID account, UUID pocket, long covered,
                           long amount, String description, String category, boolean blocked) {}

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
        if (expense.amount() == change.amount() && expense.description().equals(change.description())
                && expense.category().equals(change.category())) {
            throw new ResponseStatusException(BAD_REQUEST);
        }

        var result = new Result(id, UUID.randomUUID(), UUID.randomUUID());
        db.update("""
            insert into journals(owner,id,day,kind,description,amount,source,destination,pocket,category)
            values (?,?,?,'ExpenseReversal',?,?,null,?,null,?),
                   (?,?,?,'Expense',?,?,?,null,?,?)
            """, owner, result.reversal(), expense.day(), expense.description(), expense.amount(),
            expense.account(), expense.category(), owner, result.replacement(), expense.day(),
            change.description(), change.amount(), expense.account(), expense.pocket(), change.category());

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
                   (j.kind <> 'Expense' or p.archived is true
                    or exists(select 1 from expense_corrections where owner=j.owner and original=j.id)
                    or exists(select 1 from confirmations where owner=j.owner and journal=j.id)
                    or exists(select 1 from statement_links where owner=j.owner and journal=j.id))
            from journals j
            left join pocket_movements m on m.owner=j.owner and m.journal=j.id
            left join pockets p on p.owner=j.owner and p.id=j.pocket
            where j.owner=? and j.id=?
            """, (r, i) -> new Expense(r.getObject(1, LocalDate.class), r.getObject(2, UUID.class),
                r.getObject(3, UUID.class), r.getLong(4), r.getLong(5), r.getString(6),
                r.getString(7), r.getBoolean(8)), owner, id)
            .stream().findFirst().orElseThrow(() -> new ResponseStatusException(NOT_FOUND));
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
