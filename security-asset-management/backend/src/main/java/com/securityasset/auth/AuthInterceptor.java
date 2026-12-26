package com.securityasset.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.HandlerMapping;

@Component
public class AuthInterceptor implements HandlerInterceptor {
    public static final String AUTH_USER_ATTR = "securityasset.authUser";

    private final JwtService jwt;
    private final UserRepository users;

    public AuthInterceptor(JwtService jwt, UserRepository users) {
        this.jwt = jwt;
        this.users = users;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
            return true;
        }
        // Use Spring's matched route, which has already resolved encoded and matrix paths.
        Object matchedPattern = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
        String path = matchedPattern instanceof String pattern ? pattern : request.getRequestURI();
        String method = request.getMethod().toUpperCase();
        String token = extractToken(request, method, path);
        JwtService.TokenClaims claims = jwt.verify(token)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.UNAUTHORIZED, "Phiên đăng nhập không hợp lệ hoặc đã hết hạn."));
        AuthUser user = users.findActiveById(claims.userId())
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.UNAUTHORIZED, "Tài khoản không tồn tại hoặc đã bị khóa."));
        request.setAttribute(AUTH_USER_ATTR, user);

        enforceRole(user.role(), method, path);
        return true;
    }

    private String extractToken(HttpServletRequest request, String method, String path) {
        String header = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (header != null && header.regionMatches(true, 0, "Bearer ", 0, 7)) {
            return header.substring(7).strip();
        }
        if ("GET".equals(method) && allowsQueryToken(path)) {
            String queryToken = request.getParameter("token");
            if (queryToken != null && !queryToken.isBlank()) {
                return queryToken.strip();
            }
        }
        throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Vui lòng đăng nhập để tiếp tục.");
    }

    private static boolean allowsQueryToken(String path) {
        return path.startsWith("/api/qr")
                || path.startsWith("/api/reports/export")
                || (path.startsWith("/api/assets/") && path.endsWith("/qr"));
    }

    private static void enforceRole(String role, String method, String path) {
        if (path.startsWith("/api/users")) {
            if (!"admin".equals(role)) {
                throw new ResponseStatusException(
                        HttpStatus.FORBIDDEN, "Chỉ quản trị viên (admin) mới được quản lý người dùng.");
            }
            return;
        }
        if (path.startsWith("/api/reports/export")) {
            if (!"admin".equals(role)) {
                throw new ResponseStatusException(
                        HttpStatus.FORBIDDEN, "Chỉ quản trị viên (admin) mới được xuất file báo cáo.");
            }
            return;
        }
        if (path.startsWith("/api/reports")) {
            if (!"admin".equals(role) && !"technician".equals(role)) {
                throw new ResponseStatusException(
                        HttpStatus.FORBIDDEN, "Nhân viên không có quyền xem báo cáo tổng hợp.");
            }
            return;
        }
        if (path.startsWith("/api/maintenances")) {
            if ("DELETE".equals(method)) {
                if (!"admin".equals(role)) {
                    throw new ResponseStatusException(
                            HttpStatus.FORBIDDEN, "Chỉ quản trị viên (admin) mới được xóa phiếu bảo trì.");
                }
            } else if (!"admin".equals(role) && !"technician".equals(role)) {
                throw new ResponseStatusException(
                        HttpStatus.FORBIDDEN, "Chỉ quản trị viên hoặc kỹ thuật viên mới được truy cập phân hệ bảo trì.");
            }
            return;
        }
        if ("GET".equals(method) || "HEAD".equals(method)) {
            return;
        }
        if (path.startsWith("/api/categories") || path.startsWith("/api/assets")) {
            if (!"admin".equals(role)) {
                throw new ResponseStatusException(
                        HttpStatus.FORBIDDEN, "Chỉ quản trị viên (admin) mới được thêm, sửa hoặc xóa tài sản/danh mục.");
            }
        }
    }
}
