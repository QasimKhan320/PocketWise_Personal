package app.pocketwise;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.LongSupplier;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

final class AuthLimit extends OncePerRequestFilter {
    private static final Map<String,Integer> LIMITS = Map.of(
        "/api/auth/login", 12, "/api/auth/register", 6, "/api/auth/recover", 6);
    private final Attempts attempts;

    AuthLimit(Attempts attempts) {
        this.attempts = attempts;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getServletPath();
        return !request.getMethod().equals("POST") || path.equals("/api/auth/logout")
            || !LIMITS.containsKey(path);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        String route = request.getServletPath();
        String address = request.getRemoteAddr();
        var session = request.getSession(false);
        String client = session == null ? address : session.getId();
        // The local proxy can share one peer address across several browsers.
        // Cap session rotation separately and never accept client-supplied forwarding headers.
        if (!attempts.allow(route, "client", client, LIMITS.get(route))
                || !attempts.allow(route, "peer", address, 60)
                || (route.equals("/api/auth/login")
                    && !attempts.allowHandle(route, request.getParameter("username")))) {
            response.setStatus(429);
            response.setHeader("Retry-After", "60");
            return;
        }
        chain.doFilter(request, response);
    }

    @Component
    static final class Attempts {
        private record Key(String route, String scope, String value) {}
        private static final long WINDOW = Duration.ofMinutes(1).toNanos();
        private final LinkedHashMap<Key,ArrayDeque<Long>> buckets = new LinkedHashMap<>();
        private final LongSupplier clock;
        private final int capacity;

        Attempts() {
            this(System::nanoTime, 4096);
        }

        Attempts(LongSupplier clock, int capacity) {
            this.clock = clock;
            this.capacity = capacity;
        }

        boolean allowHandle(String route, String handle) {
            if (handle == null) return true;
            String normalized = Identity.normalize(handle);
            return normalized.length() > 32 || allow(route, "handle", normalized, 10);
        }

        synchronized boolean allow(String route, String scope, String value, int limit) {
            long now = clock.getAsLong();
            Key key = new Key(route, scope, value);
            var times = buckets.get(key);
            if (times == null) {
                if (buckets.size() >= capacity) buckets.pollFirstEntry();
                times = new ArrayDeque<>();
                buckets.put(key, times);
            }
            while (!times.isEmpty() && now - times.getFirst() >= WINDOW) times.removeFirst();
            if (times.size() >= limit) return false;
            times.addLast(now);
            buckets.putLast(key, times);
            return true;
        }
    }
}
