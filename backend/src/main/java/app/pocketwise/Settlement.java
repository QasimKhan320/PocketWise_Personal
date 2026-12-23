package app.pocketwise;

import app.pocketwise.Ledger.Entry;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigInteger;
import java.security.Principal;
import java.time.*;
import java.util.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

@RestController @RequestMapping("/api") @Transactional
class Settlement {
    private final JdbcTemplate db;
    private final Pockets pockets;
    private final Ledger ledger;
    Settlement(JdbcTemplate db,Pockets pockets,Ledger ledger){
        this.db=db; this.pockets=pockets; this.ledger=ledger;
    }
    record Cash(@NotNull UUID id,@NotNull UUID account,@NotNull LocalDate day,
                @Positive @Max(99999999999999L) long amount) {}
    record Loan(@NotNull @Valid Cash cash,@NotBlank @Size(max=60) String alias,
                @NotNull @Pattern(regexp="Borrowed|Lent") String kind,LocalDate due) {}
    record Closing(@NotNull UUID account,@NotNull LocalDate day,
                   @NotNull @Digits(integer=24,fraction=0) BigInteger closing) {}
    record Link(@NotNull UUID row,@NotNull UUID journal,@NotNull LocalDate day,
                @Positive @Max(99999999999999L) long amount,boolean debit) {}
    record Import(@NotNull UUID account,@NotNull @Size(max=1000) List<@NotNull @Valid Entry> entries,
                  @NotNull @Size(max=1000) List<@NotNull @Valid Link> matches) {}

    private void validate(LocalDate day){
        if(day.isAfter(LocalDate.now(ZoneId.of("Asia/Karachi"))))throw new ResponseStatusException(BAD_REQUEST);
    }

    private void recordCash(String owner,Cash cash,String kind,String alias){
        validate(cash.day());
        boolean out=kind.equals("Lent")||kind.equals("Repaid");
        db.update("""
          insert into journals(owner,id,day,kind,description,amount,source,destination)
          values (?,?,?,?,?,?,?,?)
          """,owner,cash.id(),cash.day(),kind,kind+" · "+alias,cash.amount(),
          out?cash.account():null,out?null:cash.account());
    }

    @PostMapping("/debts")
    void loan(Principal user,@Valid @RequestBody Loan input){
        String owner=user.getName();
        pockets.lock(owner);
        Cash cash=input.cash();
        if(input.due()!=null&&input.due().isBefore(cash.day()))throw new ResponseStatusException(BAD_REQUEST);
        recordCash(owner,cash,input.kind(),input.alias().strip());
        db.update("insert into debts(owner,id,alias,due) values (?,?,?,?)",
            owner,cash.id(),input.alias().strip(),input.due());
    }

    @PostMapping("/debts/{id}/payments")
    void repay(Principal user,@PathVariable UUID id,@Valid @RequestBody Cash cash){
        String owner=user.getName();
        pockets.lock(owner);
        record Open(String alias,String kind,long outstanding,LocalDate day){}
        var debt=db.query("select * from debt_summary where owner=? and id=?",
            (r,i)->new Open(r.getString("alias"),r.getString("kind"),r.getLong("outstanding"),
                r.getObject("day",LocalDate.class)),owner,id)
            .stream().findFirst().orElseThrow(()->new ResponseStatusException(NOT_FOUND));
        if(cash.day().isBefore(debt.day())||cash.amount()>debt.outstanding())
            throw new ResponseStatusException(CONFLICT);
        recordCash(owner,cash,debt.kind().equals("Lent")?"Collected":"Repaid",debt.alias());
        db.update("insert into repayments(owner,id,debt) values (?,?,?)",owner,cash.id(),id);
    }

    @PostMapping("/reconcile")
    void close(Principal user,@Valid @RequestBody Closing input){
        String owner=user.getName();
        pockets.lock(owner);
        validate(input.day());
        BigInteger total=db.queryForObject("""
            select coalesce(sum(p.paisas),0) from postings p join journals j using(owner,id)
            where p.owner=? and p.account=? and j.day<=?
            """,BigInteger.class,owner,input.account(),input.day());
        if(!input.closing().equals(total))throw new ResponseStatusException(CONFLICT);
        db.update("""
            insert into statements(owner,account,day,closing) values (?,?,?,?)
            on conflict (owner,account,day) do update set reviewed=true,closing=excluded.closing
            """,owner,input.account(),input.day(),total);
    }

    // A match attaches evidence to a posting without moving any money.
    @PostMapping("/imports")
    void reconcileRows(Principal user,@Valid @RequestBody Import batch){
        String owner=user.getName();
        pockets.lock(owner);
        UUID account=batch.account();
        Set<UUID> used=new HashSet<>();
        if(batch.entries().size()+batch.matches().size()>1000)throw new ResponseStatusException(BAD_REQUEST);
        for(var match:batch.matches()){
            if(!used.add(match.journal()))throw new ResponseStatusException(CONFLICT);
            int count=db.update("""
                insert into statement_links(owner,account,row_id,journal)
                select owner,?, ?,id from active_journals where owner=? and id=? and day=? and amount=?
                and (case when ? then source else destination end)=?
                on conflict(owner,account,row_id) do nothing
                """,account,match.row(),owner,match.journal(),match.day(),match.amount(),match.debit(),account);
            if(count!=1)throw new ResponseStatusException(CONFLICT);
        }
        for(var e:batch.entries()){
            if(!account.equals(e.source())&&!account.equals(e.destination()))throw new ResponseStatusException(BAD_REQUEST);
            if(Boolean.TRUE.equals(db.queryForObject("""
                select exists(select 1 from statement_links where owner=? and account=? and row_id=?)
                """,Boolean.class,owner,account,e.id())))throw new ResponseStatusException(CONFLICT);
        }
        if(!batch.entries().isEmpty())ledger.post(user,new Ledger.Batch(batch.entries()));
    }
    @ExceptionHandler(DataIntegrityViolationException.class) @ResponseStatus(CONFLICT)
    void conflict() {}
}
