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
    private final Commands commands;
    Settlement(JdbcTemplate db,Pockets pockets,Ledger ledger,Commands commands){
        this.commands=commands;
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
    record Pending(@NotNull UUID row,@NotNull LocalDate day, boolean debit,
                   @Positive @Max(99999999999999L) long amount,@NotBlank @Size(max=100) String description){}
    record Import(@NotNull UUID account,@NotNull @Size(max=1000) List<@NotNull @Valid Entry> entries,
                  @NotNull @Size(max=1000) List<@NotNull @Valid Link> matches,
                  @Size(max=1000) List<@NotNull @Valid Pending> pending, UUID requestKey,
                  @Size(max=1000) List<@NotNull UUID> observations) {
        Import(UUID account,List<Entry> entries,List<Link> matches){
            this(account,entries,matches,List.of(),null,null);
        }
        Import { if(pending==null)pending=List.of(); }
    }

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
        if(commands.replay(owner,"loan",cash.id(),input))return;
        if(input.due()!=null&&input.due().isBefore(cash.day()))throw new ResponseStatusException(BAD_REQUEST);
        recordCash(owner,cash,input.kind(),input.alias().strip());
        db.update("insert into debts(owner,id,alias,due) values (?,?,?,?)",
            owner,cash.id(),input.alias().strip(),input.due());
    }

    @PostMapping("/debts/{id}/payments")
    void repay(Principal user,@PathVariable UUID id,@Valid @RequestBody Cash cash){
        String owner=user.getName();
        pockets.lock(owner);
        if(commands.replay(owner,"repayment",cash.id(),List.of(id,cash)))return;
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
        if(Boolean.TRUE.equals(db.queryForObject("""
            select exists(select 1 from pending_transfers where owner=? and account=? and day<=?)
            """,Boolean.class,owner,input.account(),input.day())))throw new ResponseStatusException(CONFLICT);
        BigInteger total=db.queryForObject("""
            select coalesce(sum(p.paisas),0) from postings p
            where p.owner=? and p.account=? and p.effective_day<=?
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
        if(commands.replay(owner,"import",batch.requestKey(),batch))return;
        if(batch.entries().size()+batch.matches().size()+batch.pending().size()>1000 ||
           batch.observations()!=null && batch.observations().size()!=batch.entries().size())
            throw new ResponseStatusException(BAD_REQUEST);
        if(!Boolean.TRUE.equals(db.queryForObject(
            "select exists(select 1 from accounts where owner=? and id=? and not archived)",
            Boolean.class,owner,account)))throw new ResponseStatusException(CONFLICT);

        Set<UUID> used=new HashSet<>(), rows=new HashSet<>();
        for(var item:batch.pending()){
            validate(item.day());
            if(!rows.add(item.row())||db.update("""
                insert into pending_transfers(owner,account,row_id,day,debit,amount,description)
                select ?,?,?,?,?,?,? where not exists(
                    select 1 from statement_links where owner=? and account=? and row_id=?)
                """,owner,account,item.row(),item.day(),item.debit(),item.amount(),item.description(),
                owner,account,item.row())!=1)throw new ResponseStatusException(CONFLICT);
            db.update("update statements set reviewed=false where owner=? and account=? and day>=?",
                owner,account,item.day());
        }
        if(!batch.entries().isEmpty())ledger.post(user,new Ledger.Batch(batch.entries()));
        var links=new ArrayList<>(batch.matches());
        for(int i=0;i<batch.entries().size();i++){
            var e=batch.entries().get(i);
            boolean debit=account.equals(e.source());
            if(!debit&&!account.equals(e.destination()))throw new ResponseStatusException(BAD_REQUEST);
            var row=batch.observations()==null?e.id():batch.observations().get(i);
            links.add(new Link(row,e.id(),!debit&&e.destinationDay()!=null?e.destinationDay():e.day(),e.amount(),debit));
        }
        for(var link:links){
            if(!used.add(link.journal())||!rows.add(link.row()))throw new ResponseStatusException(CONFLICT);
            attach(owner,account,link);
        }
    }

    private void attach(String owner,UUID account,Link link){
        if(!Boolean.TRUE.equals(db.queryForObject("""
            select exists(select 1 from active_journals j
              where j.owner=? and j.id=? and j.amount=?
              and (case when ? then j.source else j.destination end)=?
              and (case when ? then j.day else coalesce(j.destination_day,j.day) end)=?
              and not exists(select 1 from pending_transfers p where p.owner=j.owner and p.account=?
                and p.row_id=? and (p.day<>? or p.debit<>? or p.amount<>?)))
            """,Boolean.class,owner,link.journal(),link.amount(),link.debit(),account,link.debit(),link.day(),
            account,link.row(),link.day(),link.debit(),link.amount())))throw new ResponseStatusException(CONFLICT);
        db.update("insert into bank_events(owner,account,journal) values (?,?,?) on conflict do nothing",
            owner,account,link.journal());
        if(db.update("""
            insert into statement_links(owner,account,row_id,journal) values (?,?,?,?)
            on conflict(owner,account,row_id) do nothing
            """,owner,account,link.row(),link.journal())==0 && !Boolean.TRUE.equals(db.queryForObject("""
                select journal=? from statement_links where owner=? and account=? and row_id=?
                """,Boolean.class,link.journal(),owner,account,link.row())))
            throw new ResponseStatusException(CONFLICT);
        db.update("delete from pending_transfers where owner=? and account=? and row_id=?",
            owner,account,link.row());
    }
    @ExceptionHandler(DataIntegrityViolationException.class) @ResponseStatus(CONFLICT)
    void conflict() {}
}
