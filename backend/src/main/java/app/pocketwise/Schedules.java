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

@RestController @RequestMapping("/api/plan/schedules")
@Transactional
class Schedules {
    private final JdbcTemplate db;
    private final Ledger ledger;
    private final Planning plans;
    private final Pockets pockets;
    private final Commands commands;
    Schedules(JdbcTemplate db,Ledger ledger,Planning plans,Pockets pockets,Commands commands) {
        this.commands=commands;
        this.db=db; this.ledger=ledger; this.plans=plans; this.pockets=pockets;
    }

    record Schedule(@NotNull UUID id,@NotBlank @Size(max=80) String name,
                    @NotNull @Positive @Max(99999999999999L) Long amount,
                    @NotNull UUID account, UUID pocket,@NotBlank @Size(max=48) String category,
                    @NotNull @Pattern(regexp="Weekly|Monthly|Yearly") String frequency,
                    @NotNull LocalDate due,boolean subscription,
                    @NotNull @Pattern(regexp="Active|Paused|Ended") String status,Integer revision) {}
    record Payment(@NotNull LocalDate due, @NotNull LocalDate day, int revision, UUID match) {}

    @PutMapping
    void save(Principal p,@Valid @RequestBody Schedule s) {
        String owner=p.getName();
        pockets.lock(owner);
        if(!Boolean.TRUE.equals(db.queryForObject(
            "select exists(select 1 from accounts where owner=? and id=? and not archived)",
            Boolean.class,owner,s.account())))throw new ResponseStatusException(CONFLICT);
        if(s.pocket()!=null) plans.active(owner,s.pocket());
        if(s.revision()==null) {
            db.update("""
                insert into schedules(owner,id,name,amount,account,pocket,category,frequency,due,anchor,subscription,status)
                values(?,?,?,?,?,?,?,?,?,?,?,?)
                """,owner,s.id(),s.name().strip(),s.amount(),s.account(),s.pocket(),s.category().strip(),
                s.frequency(),s.due(),s.due().getDayOfMonth(),s.subscription(),s.status());
        } else {
            int changed=db.update("""
                update schedules set name=?,amount=?,account=?,pocket=?,category=?,frequency=?,
                    anchor=case when due=? then anchor else ? end,due=?,subscription=?,status=?,revision=revision+1
                where owner=? and id=? and revision=? and status<>'Ended'
                and not exists(select 1 from confirmations where owner=? and schedule=? and due>=?)
                """,s.name().strip(),s.amount(),s.account(),s.pocket(),s.category().strip(),s.frequency(),
                s.due(),s.due().getDayOfMonth(),s.due(),s.subscription(),s.status(),
                owner,s.id(),s.revision(),owner,s.id(),s.due());
            if(changed!=1)throw new ResponseStatusException(CONFLICT);
        }
    }

    static LocalDate advance(LocalDate due,String frequency,int anchor) {
        if(frequency.equals("Weekly"))return due.plusWeeks(1);
        YearMonth next=YearMonth.from(due).plusMonths(frequency.equals("Yearly")?12:1);
        return next.atDay(Math.min(anchor,next.lengthOfMonth()));
    }

    @PostMapping("/{id}/confirm")
    void confirm(Principal p,@PathVariable UUID id,@Valid @RequestBody Payment pay) {
        String owner=p.getName();
        pockets.lock(owner);
        if(commands.replay(owner,"occurrence-"+pay.due(),id,pay))return;
        var s=db.query("""
            select * from schedules where owner=? and id=? and due=? and status='Active' and revision=?
            """,(r,i)->new Schedule(id,r.getString("name"),r.getLong("amount"),r.getObject("account",UUID.class),
            r.getObject("pocket",UUID.class),r.getString("category"),r.getString("frequency"),pay.due(),
            r.getBoolean("subscription"),"Active",pay.revision()),owner,id,pay.due(),pay.revision())
            .stream().findFirst().orElseThrow(()->new ResponseStatusException(CONFLICT));
        UUID journal=pay.match();
        if(journal==null) {
            journal=UUID.randomUUID();
            var e=new Ledger.Entry(journal,pay.day(),"Expense",s.name(),s.amount(),s.account(),null,s.pocket(),s.category(),false);
            ledger.post(p,new Ledger.Batch(List.of(e)));
        } else if(!Boolean.TRUE.equals(db.queryForObject("""
            select exists(select 1 from active_journals where owner=? and id=? and kind='Expense' and source=? and amount=?)
            """,Boolean.class,owner,journal,s.account(),s.amount()))) throw new ResponseStatusException(CONFLICT);

        db.update("insert into confirmations(owner,schedule,due,journal) values (?,?,?,?)",owner,id,s.due(),journal);
        int anchor=db.queryForObject("select anchor from schedules where owner=? and id=?",Integer.class,owner,id);
        db.update("update schedules set due=?,revision=revision+1 where owner=? and id=?",
            advance(s.due(),s.frequency(),anchor),owner,id);
    }

    @ExceptionHandler(DataIntegrityViolationException.class) @ResponseStatus(CONFLICT)
    void conflict() {}
}
