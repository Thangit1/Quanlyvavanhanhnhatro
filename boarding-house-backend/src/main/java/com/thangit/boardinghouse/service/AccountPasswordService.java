package com.thangit.boardinghouse.service;

import com.thangit.boardinghouse.common.exception.AuthException;
import com.thangit.boardinghouse.domain.auth.User;
import com.thangit.boardinghouse.dto.request.auth.ChangePasswordRequest;
import com.thangit.boardinghouse.repository.RefreshTokenRepository;
import com.thangit.boardinghouse.repository.UserRepository;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import java.time.Instant;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AccountPasswordService {
    private final UserRepository users;
    private final RefreshTokenRepository tokens;
    private final PasswordEncoder passwords;

    public AccountPasswordService(UserRepository users, RefreshTokenRepository tokens, PasswordEncoder passwords) {
        this.users = users;
        this.tokens = tokens;
        this.passwords = passwords;
    }

    @Transactional
    public void change(AuthenticatedUser actor, ChangePasswordRequest request) {
        User user = users.findById(actor.id())
                .orElseThrow(() -> new AuthException(HttpStatus.NOT_FOUND, "ACCOUNT_NOT_FOUND", "Không tìm thấy tài khoản."));
        if (!passwords.matches(request.currentPassword(), user.getPasswordHash())) {
            throw bad("CURRENT_PASSWORD_INVALID", "Mật khẩu hiện tại không đúng.");
        }
        if (!request.newPassword().equals(request.confirmPassword())) {
            throw bad("PASSWORD_CONFIRMATION_MISMATCH", "Mật khẩu xác nhận không khớp.");
        }
        if (passwords.matches(request.newPassword(), user.getPasswordHash())) {
            throw bad("PASSWORD_UNCHANGED", "Mật khẩu mới phải khác mật khẩu hiện tại.");
        }
        if (!strong(request.newPassword())) {
            throw bad("PASSWORD_WEAK", "Mật khẩu mới cần ít nhất 8 ký tự, có chữ hoa, chữ thường và chữ số.");
        }
        user.changePassword(passwords.encode(request.newPassword()));
        users.save(user);
        if (request.logoutOtherSessions()) tokens.revokeAllForUser(actor.id(), Instant.now());
    }

    private static boolean strong(String value) {
        return value.length() >= 8 && value.chars().anyMatch(Character::isUpperCase)
                && value.chars().anyMatch(Character::isLowerCase) && value.chars().anyMatch(Character::isDigit);
    }

    private static AuthException bad(String code, String message) {
        return new AuthException(HttpStatus.BAD_REQUEST, code, message);
    }
}
