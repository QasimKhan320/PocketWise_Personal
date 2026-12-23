package app.pocketwise;

import java.time.Duration;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class AuthLimitTest {
    private final AtomicLong clock = new AtomicLong();
    private final AuthLimit filter = new AuthLimit(new AuthLimit.Attempts(clock::get, 4096));

    private int post(MockHttpSession session, String action, String handle) throws Exception {
        var request = new MockHttpServletRequest("POST", "/api/auth/" + action);
        request.setServletPath(request.getRequestURI());
        request.setSession(session);
        request.setParameter("username", handle);
        var response = new MockHttpServletResponse();
        filter.doFilter(request, response, (req, res) -> response.setStatus(204));
        return response.getStatus();
    }

    @Test void clientsRoutesAndLogoutRemainIndependent() throws Exception {
        var first = new MockHttpSession();
        for (int i = 0; i < 12; i++) assertEquals(204, post(first, "login", "user" + i));
        assertEquals(429, post(first, "login", "more"));
        assertEquals(204, post(first, "logout", ""));
        assertEquals(204, post(first, "recover", "more"));
        assertEquals(204, post(new MockHttpSession(), "login", "more"));
        clock.addAndGet(Duration.ofMinutes(1).toNanos());
        assertEquals(204, post(first, "login", "more"));
    }

    @Test void changingSessionDoesNotResetHandleOrPeerLimit() throws Exception {
        for (int i = 0; i < 10; i++) assertEquals(204, post(new MockHttpSession(), "login", "Alice"));
        assertEquals(429, post(new MockHttpSession(), "login", " alice "));
        for (int i = 0; i < 60; i++) assertEquals(204, post(new MockHttpSession(), "register", "u"+i));
        assertEquals(429, post(new MockHttpSession(), "register", "other"));
    }

    @Test void boundedBucketsEvictLeastRecentlyUsedKey() {
        var attempts = new AuthLimit.Attempts(clock::get, 2);
        assertTrue(attempts.allow("login", "client", "a", 1));
        assertTrue(attempts.allow("login", "client", "b", 1));
        assertTrue(attempts.allow("login", "client", "c", 1));
        assertFalse(attempts.allow("login", "client", "b", 1));
        assertTrue(attempts.allow("login", "client", "a", 1));
    }

    @Test @SuppressWarnings("unchecked")
    void failedRecoveryAlwaysChecksOneHashAndReusesDummy() {
        var db = mock(JdbcTemplate.class);
        var encoder = mock(PasswordEncoder.class);
        when(encoder.encode(anyString())).thenReturn("dummy");
        when(db.query(anyString(), any(RowMapper.class), eq("known"))).thenReturn(List.of("stored"));
        var identity = new Identity(db, encoder, new AuthLimit.Attempts());
        for (String handle : List.of("unknown", "unknown", "known")) {
            var input = new Identity.Credentials(handle, "synthetic password", "wrong");
            var error = assertThrows(ResponseStatusException.class, () -> identity.recover(input));
            assertEquals(401, error.getStatusCode().value());
        }
        verify(encoder, times(1)).encode(anyString());
        verify(encoder, times(2)).matches("wrong", "dummy");
        verify(encoder).matches("wrong", "stored");
    }
}
