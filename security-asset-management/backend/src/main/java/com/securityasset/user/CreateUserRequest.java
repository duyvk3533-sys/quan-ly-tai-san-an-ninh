package com.securityasset.user;

import com.fasterxml.jackson.annotation.JsonIgnore;
import java.nio.charset.StandardCharsets;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record CreateUserRequest(
        @NotBlank @Size(max = 50) String username,
        @NotBlank @Size(max = 150) String fullName,
        @NotBlank @Email @Size(max = 150) String email,
        @NotBlank @Size(min = 8, max = 72) String password,
        @NotBlank @Pattern(regexp = "admin|technician|staff") String role,
        @Size(max = 100) String department,
        @Size(max = 20) String phone,
        Boolean isActive) {
    public CreateUserRequest {
        username = username == null ? null : username.strip();
        fullName = fullName == null ? null : fullName.strip();
        email = email == null ? null : email.strip();
    }

    @JsonIgnore
    @AssertTrue(message = "Mật khẩu không được vượt quá 72 byte UTF-8.")
    public boolean isPasswordWithinByteLimit() {
        return password == null || password.getBytes(StandardCharsets.UTF_8).length <= 72;
    }

    @Override
    public String toString() {
        return "CreateUserRequest[username=" + username + ", password=<redacted>]";
    }
}
