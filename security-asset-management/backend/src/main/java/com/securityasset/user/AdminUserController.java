package com.securityasset.user;

import com.securityasset.auth.AuthInterceptor;
import com.securityasset.auth.AuthUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;
import java.net.URI;
import java.util.List;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/users")
public class AdminUserController {
    private final AdminUserService service;

    public AdminUserController(AdminUserService service) {
        this.service = service;
    }

    @GetMapping
    public ResponseEntity<List<ManagedUser>> list(
            @RequestAttribute(AuthInterceptor.AUTH_USER_ATTR) AuthUser actor) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.list(actor));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ManagedUser> get(@PathVariable @Positive int id,
            @RequestAttribute(AuthInterceptor.AUTH_USER_ATTR) AuthUser actor) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.get(id, actor));
    }

    @PostMapping
    public ResponseEntity<ManagedUser> create(@Valid @RequestBody CreateUserRequest request,
            @RequestAttribute(AuthInterceptor.AUTH_USER_ATTR) AuthUser actor) {
        ManagedUser user = service.create(request, actor);
        return ResponseEntity.created(URI.create("/api/users/" + user.id()))
                .cacheControl(CacheControl.noStore()).body(user);
    }

    @PutMapping("/{id}")
    public ResponseEntity<ManagedUser> update(@PathVariable @Positive int id,
            @Valid @RequestBody UpdateUserRequest request,
            @RequestAttribute(AuthInterceptor.AUTH_USER_ATTR) AuthUser actor) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.update(id, request, actor));
    }

    @PutMapping("/{id}/lock")
    public ResponseEntity<ManagedUser> lock(@PathVariable @Positive int id,
            @RequestAttribute(AuthInterceptor.AUTH_USER_ATTR) AuthUser actor) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.setActive(id, false, actor));
    }

    @PutMapping("/{id}/unlock")
    public ResponseEntity<ManagedUser> unlock(@PathVariable @Positive int id,
            @RequestAttribute(AuthInterceptor.AUTH_USER_ATTR) AuthUser actor) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.setActive(id, true, actor));
    }
}
