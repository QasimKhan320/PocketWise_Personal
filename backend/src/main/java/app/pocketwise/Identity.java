package app.pocketwise;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.*;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

@RestController
@RequestMapping("/api/auth")
class Identity implements UserDetailsService {
    private final JdbcTemplate db;
    private final PasswordEncoder encoder;
    private final AuthLimit.Attempts attempts;
    private final String dummyRecoveryHash;

    Identity(JdbcTemplate db, PasswordEncoder encoder, AuthLimit.Attempts attempts) {
        this.attempts = attempts;
        this.dummyRecoveryHash = encoder.encode(UUID.randomUUID().toString());
        this.db=db;
        this.encoder=encoder;
    }

    // Spring supplies this opaque ID to the ledger through Principal.getName().
    static final class Member extends User {
        final int revision;
        Member(String id,String hash,int revision) {
            super(id,hash,List.of());
            this.revision=revision;
        }
    }

    public UserDetails loadUserByUsername(String name) {
        return db.query("select id,password_hash,revision from members where handle=?",
            (r,i)->new Member(r.getString(1),r.getString(2),r.getInt(3)),normalize(name))
            .stream().findFirst().orElseThrow(()->new UsernameNotFoundException("Invalid credentials"));
    }

    boolean current(Object principal) {
        return principal instanceof Member m && Boolean.TRUE.equals(db.queryForObject(
            "select exists(select 1 from members where id=? and revision=?)",
            Boolean.class,m.getUsername(),m.revision));
    }

    static String normalize(String name) { return name.strip().toLowerCase(Locale.ROOT); }
    record Credentials(@NotBlank @Pattern(regexp="[a-zA-Z0-9_]{3,32}") String username,
                       @NotBlank @Size(min=15,max=128) String password,
                       @Size(max=128) String code) {}

    @GetMapping("/csrf")
    Map<String,String> csrf(CsrfToken csrf) { return Map.of("csrf",csrf.getToken()); }

    @PostMapping("/register")
    Map<String,String> register(@Valid @RequestBody Credentials user) {
        if (!attempts.allowHandle("/api/auth/register", user.username()))
            throw new ResponseStatusException(TOO_MANY_REQUESTS);
        String code=UUID.randomUUID().toString();
        try {
            db.update("insert into members(id,handle,password_hash,recovery_hash) values (?,?,?,?)",
                UUID.randomUUID().toString(),normalize(user.username()),
                encoder.encode(user.password()),encoder.encode(code));
        } catch (DuplicateKeyException duplicate) { throw new ResponseStatusException(CONFLICT); }
        return Map.of("code",code);
    }

    @PostMapping("/recover")
    Map<String,String> recover(@Valid @RequestBody Credentials user) {
        String handle=normalize(user.username());
        if (!attempts.allowHandle("/api/auth/recover", handle))
            throw new ResponseStatusException(TOO_MANY_REQUESTS);
        var match=db.query("select recovery_hash from members where handle=?",
            (r,i)->r.getString(1),handle).stream().findFirst();
        String hash = match.orElse(dummyRecoveryHash);
        if (user.code()==null || !encoder.matches(user.code().strip(),hash) || match.isEmpty())
            throw new ResponseStatusException(UNAUTHORIZED);
        String code=UUID.randomUUID().toString();
        int changed=db.update("""
            update members set password_hash=?,recovery_hash=?,revision=revision+1
            where handle=? and recovery_hash=?
            """,encoder.encode(user.password()),encoder.encode(code),handle,hash);
        if(changed!=1) throw new ResponseStatusException(UNAUTHORIZED);
        return Map.of("code",code);
    }
}
