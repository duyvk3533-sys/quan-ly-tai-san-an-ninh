package com.securityasset.common;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.ServletWebRequest;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

@RestControllerAdvice
public class ApiExceptionHandler extends ResponseEntityExceptionHandler {
    private static final Logger LOG = LoggerFactory.getLogger(ApiExceptionHandler.class);

    private ApiError body(HttpStatusCode status, String message, WebRequest request,
                          Map<String, String> errors) {
        String path = ((ServletWebRequest) request).getRequest().getRequestURI();
        return new ApiError(Instant.now(), status.value(), message, path, errors);
    }

    private HttpHeaders jsonHeaders(HttpHeaders headers) {
        var result = new HttpHeaders();
        result.putAll(headers);
        result.setContentType(MediaType.APPLICATION_JSON);
        return result;
    }

    @Override
    protected ResponseEntity<Object> handleMethodArgumentNotValid(
            MethodArgumentNotValidException exception, HttpHeaders headers,
            HttpStatusCode status, WebRequest request) {
        Map<String, String> errors = new LinkedHashMap<>();
        exception.getBindingResult().getFieldErrors().forEach(error -> {
            String field = error.getField().replaceAll("([a-z0-9])([A-Z])", "$1_$2")
                    .toLowerCase(Locale.ROOT);
            errors.putIfAbsent(field, error.getDefaultMessage());
        });
        return new ResponseEntity<>(body(status, "Dữ liệu không hợp lệ.", request, errors), jsonHeaders(headers), status);
    }

    @Override
    protected ResponseEntity<Object> handleExceptionInternal(
            Exception exception, Object ignored, HttpHeaders headers,
            HttpStatusCode status, WebRequest request) {
        String message = switch (status.value()) {
            case 400 -> "Yêu cầu hoặc dữ liệu JSON không hợp lệ.";
            case 404 -> "Không tìm thấy tài nguyên.";
            case 405 -> "Phương thức HTTP không được hỗ trợ.";
            case 415 -> "Yêu cầu phải sử dụng Content-Type phù hợp.";
            default -> "Không thể xử lý yêu cầu.";
        };
        if (exception instanceof ResponseStatusException response && response.getReason() != null) {
            message = response.getReason();
        }
        return new ResponseEntity<>(body(status, message, request, Map.of()), jsonHeaders(headers), status);
    }

    @ExceptionHandler(DuplicateKeyException.class)
    ResponseEntity<ApiError> duplicate(DuplicateKeyException exception, WebRequest request) {
        return ResponseEntity.status(HttpStatus.CONFLICT).contentType(MediaType.APPLICATION_JSON).body(
                body(HttpStatus.CONFLICT, "Mã hoặc tên đã tồn tại.", request, Map.of()));
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    ResponseEntity<ApiError> integrity(DataIntegrityViolationException exception, WebRequest request) {
        return ResponseEntity.status(HttpStatus.CONFLICT).contentType(MediaType.APPLICATION_JSON).body(body(HttpStatus.CONFLICT,
                "Thao tác vi phạm ràng buộc dữ liệu hoặc bản ghi đang được tham chiếu.", request, Map.of()));
    }

    @ExceptionHandler(DataAccessException.class)
    ResponseEntity<ApiError> database(DataAccessException exception, WebRequest request) {
        LOG.error("Database operation failed", exception);
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).contentType(MediaType.APPLICATION_JSON).body(body(
                HttpStatus.SERVICE_UNAVAILABLE, "Cơ sở dữ liệu tạm thời không khả dụng.", request, Map.of()));
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<ApiError> unexpected(Exception exception, WebRequest request) {
        LOG.error("Unexpected API error", exception);
        return ResponseEntity.internalServerError().contentType(MediaType.APPLICATION_JSON).body(body(
                HttpStatus.INTERNAL_SERVER_ERROR, "Có lỗi khi xử lý yêu cầu.", request, Map.of()));
    }
}
