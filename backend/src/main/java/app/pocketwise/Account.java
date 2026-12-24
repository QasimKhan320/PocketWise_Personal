package app.pocketwise;

import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

record Account(UUID id, String name, String kind, boolean archived, String currency) {}

@Repository
class Accounts {
    private final JdbcTemplate sql;

    Accounts(JdbcTemplate sql) {
        this.sql = sql;
    }

    List<Account> findByOwnerOrderByName(String owner) {
        return sql.query("""
            select id, name, kind, archived, currency from accounts
            where owner = ? order by name
            """, (row, index) -> new Account(row.getObject("id", UUID.class),
                row.getString("name"), row.getString("kind"), row.getBoolean("archived"), row.getString("currency")), owner);
    }

    UUID create(String owner, String name, String kind) {
        UUID id = UUID.randomUUID();
        sql.update("insert into accounts (id, owner, name, kind) values (?, ?, ?, ?)",
            id, owner, name, kind);
        return id;
    }
}
