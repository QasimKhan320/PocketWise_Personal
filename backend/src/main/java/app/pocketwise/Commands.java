package app.pocketwise;

import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.json.JsonMapper;
import static org.springframework.http.HttpStatus.CONFLICT;

@Component
class Commands {
    private final JdbcTemplate db;
    private final JsonMapper json;

    Commands(JdbcTemplate db, JsonMapper json) {
        this.db = db;
        this.json = json;
    }

    // Called under the owner lock. A failed command rolls back its claim too.
    boolean replay(String owner, String operation, UUID key, Object input) {
        if (key == null) return false; // older clients without a request ID
        byte[] body = json.writeValueAsBytes(input);
        if (db.update("""
            insert into idempotency_keys(owner,operation,request_key,request_hash)
            values (?,?,?,sha256(?)) on conflict do nothing
            """,owner,operation,key,body) == 1) return false;
        if (!Boolean.TRUE.equals(db.queryForObject("""
            select request_hash=sha256(?) from idempotency_keys
            where owner=? and operation=? and request_key=?
            """,Boolean.class,body,owner,operation,key))) throw new ResponseStatusException(CONFLICT);
        return true;
    }
}
