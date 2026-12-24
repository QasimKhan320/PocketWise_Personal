package app.pocketwise;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigInteger;
import java.security.Principal;
import java.util.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

@RestController
@RequestMapping("/api/pockets")
class Pockets {
    private final JdbcTemplate db;
    Pockets(JdbcTemplate db) { this.db=db; }

    // Serialize all balance-affecting commands for one owner before reading balances.
    void lock(String owner) {
        db.query("select pg_advisory_xact_lock(hashtextextended(?, 0))",rs->{},owner);
    }

    record Pocket(UUID id,String name,String balance) {}
    record Summary(List<Pocket> items,String unassigned) {}
    record Label(@NotBlank @Size(max=48) String name) {}
    record Move(@NotNull UUID id, UUID source, UUID destination,
                @NotNull @Positive @Max(99999999999999L) Long amount) {}

    Summary summary(String owner) {
        var pockets=db.query("select id,name,balance from pocket_balances where owner=? order by lower(name)",
            (r,i)->new Pocket(r.getObject(1,UUID.class),r.getString(2),r.getString(3)),owner);
        BigInteger total=db.queryForObject("""
            select coalesce(sum(paisas),0) from postings where owner=? and account is not null
            """, BigInteger.class,owner);
        for (Pocket p:pockets) total=total.subtract(new BigInteger(p.balance()));
        return new Summary(pockets,total.toString());
    }

    private BigInteger balance(String owner,UUID pocket) {
        return db.query("select balance from pocket_balances where owner=? and id=?",
            (r,i)->r.getBigDecimal(1).toBigIntegerExact(),owner,pocket).stream().findFirst()
            .orElseThrow(()->new ResponseStatusException(NOT_FOUND));
    }

    @PostMapping @Transactional
    void create(Principal user,@Valid @RequestBody Label input) {
        lock(user.getName());
        db.update("insert into pockets(owner,id,name) values (?,?,?)",
            user.getName(),UUID.randomUUID(),input.name().strip());
    }

    @PatchMapping("/{id}") @Transactional
    void rename(Principal user,@PathVariable UUID id,@Valid @RequestBody Label input) {
        lock(user.getName());
        if(db.update("update pockets set name=? where owner=? and id=? and not archived",
            input.name().strip(),user.getName(),id)!=1) throw new ResponseStatusException(NOT_FOUND);
    }

    @DeleteMapping("/{id}") @Transactional
    void archive(Principal user,@PathVariable UUID id) {
        lock(user.getName());
        if(balance(user.getName(),id).signum()!=0) throw new ResponseStatusException(CONFLICT);
        if(Boolean.TRUE.equals(db.queryForObject("""
            select exists(select 1 from goals where owner=? and pocket=?
                union all select 1 from salary_rules where owner=? and pocket=?
                union all select 1 from schedules where owner=? and pocket=? and status<>'Ended')
            """,Boolean.class,user.getName(),id,user.getName(),id,user.getName(),id)))
            throw new ResponseStatusException(CONFLICT);
        db.update("update pockets set archived=true where owner=? and id=?",user.getName(),id);
    }

    @PostMapping("/moves") @Transactional
    void move(Principal user,@Valid @RequestBody Move move) {
        String owner=user.getName();
        if(Objects.equals(move.source(),move.destination())) throw new ResponseStatusException(BAD_REQUEST);
        lock(owner);
        var prior=db.query("select source,destination,amount,journal from pocket_movements where owner=? and id=?",
            (r,i)->r.getObject(4)==null && Objects.equals(r.getObject(1),move.source())
                && Objects.equals(r.getObject(2),move.destination()) && r.getLong(3)==move.amount(),
            owner,move.id());
        if(!prior.isEmpty()) {
            if(!prior.getFirst()) throw new ResponseStatusException(CONFLICT);
            return;
        }
        if(move.destination()!=null) balance(owner,move.destination());
        BigInteger available=move.source()==null ? new BigInteger(summary(owner).unassigned())
            : balance(owner,move.source());
        if(available.compareTo(BigInteger.valueOf(move.amount()))<0)
            throw new ResponseStatusException(UNPROCESSABLE_ENTITY);
        db.update("insert into pocket_movements(owner,id,source,destination,amount) values (?,?,?,?,?)",
            owner,move.id(),move.source(),move.destination(),move.amount());
    }

    // Called only for newly inserted expenses, within the ledger's transaction.
    void consume(String owner,Ledger.Entry e, Map<UUID,BigInteger> balances) {
        var available=balances.computeIfAbsent(e.pocket(),id->balance(owner,id));
        BigInteger amount=available.min(BigInteger.valueOf(e.amount()));
        balances.put(e.pocket(),available.subtract(amount));
        if(amount.signum()>0) db.update("""
            insert into pocket_movements(owner,id,source,amount,journal) values (?,?,?,?,?)
            """,owner,UUID.randomUUID(),e.pocket(),amount.longValueExact(),e.id());
    }

    @ExceptionHandler(DataIntegrityViolationException.class) @ResponseStatus(CONFLICT)
    void conflict() {}
}
