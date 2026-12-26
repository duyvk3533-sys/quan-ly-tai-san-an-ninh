package com.securityasset.user;

import com.securityasset.auth.AuthUser;
import java.util.List;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@Transactional(readOnly = true)
public class AdminUserService {
    private final AdminUserRepository repository;
    private final BCryptPasswordEncoder passwordEncoder = new BCryptPasswordEncoder();

    public AdminUserService(AdminUserRepository repository) {
        this.repository = repository;
    }

    public List<ManagedUser> list(AuthUser actor) {
        requireAdmin(actor);
        return repository.findAll();
    }

    public ManagedUser get(int id, AuthUser actor) {
        requireAdmin(actor);
        return find(id);
    }

    @Transactional
    public ManagedUser create(CreateUserRequest request, AuthUser actor) {
        lockAndAuthorize(actor);
        try {
            return find(repository.insert(request, passwordEncoder.encode(request.password())));
        } catch (DuplicateKeyException exception) {
            throw duplicateIdentity();
        }
    }

    @Transactional
    public ManagedUser update(int id, UpdateUserRequest request, AuthUser actor) {
        List<Integer> activeAdmins = lockAndAuthorize(actor);
        ManagedUser target = lockedTarget(id);
        boolean active = request.isActive() == null ? target.isActive() : request.isActive();
        validateChange(actor.id(), target, request.role(), active, activeAdmins);
        String passwordHash = request.password() == null ? null : passwordEncoder.encode(request.password());
        try {
            if (repository.update(id, request, passwordHash, active) == 0) {
                throw missingUser();
            }
            return find(id);
        } catch (DuplicateKeyException exception) {
            throw duplicateIdentity();
        }
    }

    @Transactional
    public ManagedUser setActive(int id, boolean active, AuthUser actor) {
        List<Integer> activeAdmins = lockAndAuthorize(actor);
        ManagedUser target = lockedTarget(id);
        validateChange(actor.id(), target, target.role(), active, activeAdmins);
        if (repository.setActive(id, active) == 0) {
            throw missingUser();
        }
        return find(id);
    }

    private ManagedUser find(int id) {
        return repository.findById(id).orElseThrow(AdminUserService::missingUser);
    }

    private ManagedUser lockedTarget(int id) {
        return repository.findByIdForUpdate(id).orElseThrow(AdminUserService::missingUser);
    }

    private List<Integer> lockAndAuthorize(AuthUser actor) {
        requireAdmin(actor);
        // Lock current administrators in one order before any user mutation. A concurrent
        // demotion/lock cannot leave a request authorized using the interceptor's stale read.
        List<Integer> activeAdmins = repository.lockActiveAdminIds();
        if (!activeAdmins.contains(actor.id())) {
            throw forbidden();
        }
        return activeAdmins;
    }

    private void validateChange(int actorId, ManagedUser target, String role, boolean active,
                                List<Integer> activeAdmins) {
        if (target.id() == actorId && (!active || !"admin".equals(role))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Không thể tự khóa tài khoản hoặc tự hạ quyền quản trị viên.");
        }
        if (target.isActive() && "admin".equals(target.role())
                && (!active || !"admin".equals(role)) && activeAdmins.size() <= 1) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Phải giữ ít nhất một tài khoản quản trị viên đang hoạt động.");
        }
    }

    private void requireAdmin(AuthUser actor) {
        if (actor == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Vui lòng đăng nhập để tiếp tục.");
        }
        if (!"admin".equals(actor.role())) {
            throw forbidden();
        }
    }

    private static ResponseStatusException forbidden() {
        return new ResponseStatusException(HttpStatus.FORBIDDEN,
                "Chỉ quản trị viên (admin) mới được quản lý người dùng.");
    }

    private static ResponseStatusException missingUser() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy người dùng.");
    }

    private static ResponseStatusException duplicateIdentity() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "Tên đăng nhập hoặc email đã tồn tại.");
    }
}
