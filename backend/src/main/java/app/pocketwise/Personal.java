package app.pocketwise;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.crypto.password.*;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

@SpringBootApplication
public class Personal {
    public static void main(String[] args) { SpringApplication.run(Personal.class, args); }

    @Bean static PasswordEncoder passwords() {
        return Pbkdf2PasswordEncoder.defaultsForSpringSecurity_v5_8();
    }

    @Bean SecurityFilterChain personalOnly(HttpSecurity http, Identity identity,
            AuthLimit.Attempts attempts, @Value("${server.servlet.session.cookie.name}") String cookieName) throws Exception {
        return http.authorizeHttpRequests(a -> a
                .requestMatchers("/api/auth/csrf","/api/auth/register","/api/auth/recover","/api/auth/login").permitAll()
                .anyRequest().authenticated())
            .requestCache(c -> c.disable())
            .exceptionHandling(c -> c.authenticationEntryPoint((req,res,e) -> res.setStatus(401)))
            .addFilterBefore(new SessionRevisionFilter(identity, cookieName), CsrfFilter.class)
            .addFilterBefore(new AuthLimit(attempts), UsernamePasswordAuthenticationFilter.class)
            .formLogin(c -> c.loginProcessingUrl("/api/auth/login")
                .successHandler((req,res,user) -> res.setStatus(204))
                .failureHandler((req,res,e) -> res.setStatus(401)))
            .logout(c -> c.logoutUrl("/api/auth/logout").deleteCookies(cookieName)
                .logoutSuccessHandler((req,res,user) -> res.setStatus(204)))
            .build();
    }
}
