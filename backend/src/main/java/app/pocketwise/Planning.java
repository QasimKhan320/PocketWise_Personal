package app.pocketwise;

import java.time.*;
import java.util.*;
import java.security.Principal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.dao.DataIntegrityViolationException;
import static org.springframework.http.HttpStatus.*;

@RestController @RequestMapping("/api/plan")
@Transactional
class Planning {
    private final JdbcTemplate db;
    private final Pockets pockets;
    Planning(JdbcTemplate db,Pockets pockets) { this.db=db; this.pockets=pockets; }

    Map<String,Object> snapshot(String owner) {
        return Map.of(
            "budgets",db.queryForList("select month::text as month,category,amount from budgets where owner=? order by category",owner),
            "goals",db.queryForList("select pocket,target,deadline::text as deadline from goals where owner=? order by deadline nulls last",owner),
            "rules",db.queryForList("select pocket,bps from salary_rules where owner=?",owner),
            "schedules",db.queryForList("""
                select id,name,amount,account,pocket,category,frequency,due::text as due,subscription,status,revision
                from schedules where owner=? and status<>'Ended' order by due,name
                """,owner),
            "paid",db.queryForList("select journal,due::text as due,schedule from confirmations where owner=?",owner),
            "hidden",db.queryForList("select key from notification_settings where owner=?",String.class,owner));
    }

    record Budget(@NotNull LocalDate month,@NotBlank @Size(max=48) String category,
                  @Min(0) @Max(99999999999999L) long amount) {}
    record Goal(@NotNull UUID pocket,@Min(0) @Max(99999999999999L) long target,LocalDate deadline) {}
    record Rule(@NotNull UUID pocket,@Min(1) @Max(10000) int bps) {}
    record Rules(@NotNull @Size(max=100) List<@NotNull @Valid Rule> items) {}
    record Setting(@NotBlank @Size(max=160) String key,boolean hidden) {}

    @PutMapping("/budget")
    void budget(Principal p,@RequestBody @Valid Budget b) {
        String owner=p.getName();
        pockets.lock(owner);
        LocalDate first=b.month().withDayOfMonth(1);
        String category=b.category().strip();
        db.update("delete from budgets where owner=? and month=? and lower(category)=lower(?)",owner,first,category);
        if(b.amount()>0)db.update("insert into budgets values (?,?,?,?)",owner,first,category,b.amount());
    }

    @PutMapping("/goal")
    void goal(Principal p,@RequestBody @Valid Goal g) {
        String owner=p.getName();
        pockets.lock(owner);
        active(owner,g.pocket());
        db.update("delete from goals where owner=? and pocket=?",owner,g.pocket());
        if(g.target()>0)db.update("insert into goals values (?,?,?,?)",owner,g.pocket(),g.target(),g.deadline());
    }

    void active(String owner,UUID pocket) {
        if(!Boolean.TRUE.equals(db.queryForObject(
                "select exists(select 1 from pockets where owner=? and id=? and not archived)",
                Boolean.class,owner,pocket))) throw new ResponseStatusException(NOT_FOUND);
    }

    @PutMapping("/rules")
    void rules(Principal p,@RequestBody @Valid Rules r) {
        String owner=p.getName();
        pockets.lock(owner);
        if(r.items().stream().mapToInt(Rule::bps).sum()>10000) throw new ResponseStatusException(BAD_REQUEST);
        db.update("delete from salary_rules where owner=?",owner);
        for(var rule:r.items()) {
            active(owner,rule.pocket());
            db.update("insert into salary_rules values (?,?,?)",owner,rule.pocket(),rule.bps());
        }
    }

    // Invoked only after a new income journal has been inserted under the owner lock.
    void allocate(String owner, Ledger.Entry salary) {
        List<Rule> rules=db.query("select pocket,bps from salary_rules where owner=?",
            (r,i)->new Rule(r.getObject(1,UUID.class),r.getInt(2)),owner);
        for(var rule:rules) {
            db.update("insert into salary_splits values (?,?,?,?)",owner,salary.id(),rule.pocket(),rule.bps());
            long amount=Math.multiplyExact(salary.amount(),rule.bps())/10000;
            if(amount>0)db.update("""
                insert into pocket_movements(owner,id,destination,amount,salary_id) values (?,?,?,?,?)
                """,owner,UUID.randomUUID(),rule.pocket(),amount,salary.id());
        }
    }

    @PutMapping("/notification")
    void setting(Principal p,@RequestBody @Valid Setting s) {
        if(s.hidden()) db.update("insert into notification_settings values (?,?) on conflict do nothing",p.getName(),s.key());
        else db.update("delete from notification_settings where owner=? and key=?",p.getName(),s.key());
    }

    @ExceptionHandler(DataIntegrityViolationException.class) @ResponseStatus(CONFLICT)
    void conflict() {}
}
