package com.thangit.boardinghouse.service.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.RETURNS_DEEP_STUBS;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.thangit.boardinghouse.service.integration.IntegrationCenter.Config;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.env.MockEnvironment;

/** Mặc định nền tảng: chủ nhà chưa cấu hình dùng được AI/VNPay bằng khóa trong .env; dữ liệu cũ không bị đổi. */
class PlatformDefaultsTest {
    @Test void platformEmailEnvironmentFollowsServerProfileAndExplicitTestOverride(){var env=platformEnv();assertThat(new PlatformDefaults(env).merge(notConfigured("EMAIL")).environment()).isEqualTo("TEST");env.setActiveProfiles("prod");assertThat(new PlatformDefaults(env).merge(notConfigured("EMAIL")).environment()).isEqualTo("PRODUCTION");env.setProperty("PLATFORM_EMAIL_ENVIRONMENT","TEST");assertThat(new PlatformDefaults(env).merge(notConfigured("EMAIL")).environment()).isEqualTo("TEST");}
    static MockEnvironment platformEnv() {
        return new MockEnvironment()
                .withProperty("PLATFORM_AI_PROVIDER", "gemini")
                .withProperty("PLATFORM_AI_MODEL", "gemini-3.6-flash")
                .withProperty("PLATFORM_AI_API_KEY", "TEST-PLATFORM-KEY")
                .withProperty("PLATFORM_PAYMENT_TMN_CODE", "TMN12345")
                .withProperty("PLATFORM_PAYMENT_VNPAY_HASH_KEY", "TEST-HASH")
                .withProperty("FRONTEND_PUBLIC_URL", "https://demo.example.com/")
                .withProperty("MAIL_USERNAME", "system@example.com")
                .withProperty("MAIL_PASSWORD", "TEST-MAIL-PASSWORD");
    }

    static Config notConfigured(String kind) {
        return new Config(7, kind, "RULE_BASED", "TEST", false, Map.of(), "NOT_CONFIGURED", 0);
    }

    @Test
    void nothingIsAvailableWithoutPlatformVariables() {
        var platform = new PlatformDefaults(new MockEnvironment());
        for (String kind : new String[]{"AI", "EMAIL", "WEB_PUSH", "PAYMENT"})
            assertThat(platform.available(kind)).as(kind).isFalse();
    }

    @Test
    void ownerWithoutConfigurationGetsPlatformTechnicalSettingsAndFeaturesOn() {
        var platform = new PlatformDefaults(platformEnv());
        assertThat(platform.available("AI")).isTrue();
        assertThat(platform.available("EMAIL")).isTrue();
        assertThat(platform.available("WEB_PUSH")).isFalse();
        var ai = platform.merge(notConfigured("AI"));
        assertThat(ai.enabled()).isTrue();
        assertThat(ai.provider()).isEqualTo("GEMINI");
        assertThat(ai.text("model")).isEqualTo("gemini-3.6-flash");
        assertThat(ai.bool("assistantEnabled")).isTrue();
        assertThat(ai.settings().get("monthlyLimit")).isEqualTo(300);
        assertThat(ai.status()).isEqualTo("PLATFORM");
        assertThat(platform.secret("AI", "API_KEY")).isEqualTo("TEST-PLATFORM-KEY");
        // Email nền tảng dùng lại MAIL_USERNAME/MAIL_PASSWORD đã có trong .env.
        assertThat(platform.merge(notConfigured("EMAIL")).text("username")).isEqualTo("system@example.com");
        assertThat(platform.secret("EMAIL", "PASSWORD")).isEqualTo("TEST-MAIL-PASSWORD");
    }

    @Test
    void ownerBusinessChoicesWinButTechnicalFieldsComeFromPlatform() {
        var platform = new PlatformDefaults(platformEnv());
        var own = new Config(7, "AI", "OPENROUTER", "TEST", true,
                Map.of("assistantEnabled", false, "monthlyLimit", 50, "model", "owner-model"), "CONFIGURED", 4);
        var merged = platform.merge(own);
        assertThat(merged.bool("assistantEnabled")).isFalse();
        assertThat(merged.settings().get("monthlyLimit")).isEqualTo(50);
        assertThat(merged.text("model")).isEqualTo("gemini-3.6-flash");
        assertThat(merged.version()).isEqualTo(4);
        // Chủ nhà đã tắt cả nhóm thì giữ tắt.
        var off = new Config(7, "AI", "GEMINI", "TEST", false, Map.of(), "DISABLED", 2);
        assertThat(platform.merge(off).enabled()).isFalse();
    }

    @Test
    void paymentUrlsAreGeneratedFromThePublicAddress() {
        var payment = new PlatformDefaults(platformEnv()).merge(notConfigured("PAYMENT"));
        assertThat(payment.provider()).isEqualTo("VNPAY");
        assertThat(payment.bool("vnpayEnabled")).isTrue();
        assertThat(payment.bool("momoEnabled")).isFalse();
        assertThat(payment.text("tmnCode")).isEqualTo("TMN12345");
        assertThat(payment.text("vnpayReturnUrl")).isEqualTo("https://demo.example.com/tenant/payment-return");
        assertThat(payment.text("momoIpnUrl")).isEqualTo("https://demo.example.com/api/backend/gateways/momo/ipn");
    }

    @Test
    void vaultReadsPlatformKeyOnlyWhenOwnerDoesNotUseCustomConfiguration() {
        JdbcClient db = mock(JdbcClient.class, RETURNS_DEEP_STUBS);
        var vault = new IntegrationVault(db, platformEnv());
        // Chủ nhà chọn "dùng mặc định" → khóa nền tảng.
        when(db.sql(anyString()).param(anyString(), org.mockito.ArgumentMatchers.any()).param(anyString(), org.mockito.ArgumentMatchers.any())
                .query(String.class).optional()).thenReturn(Optional.of("false"));
        assertThat(vault.custom(7, "AI")).isFalse();
        assertThat(vault.read(7, "AI", "API_KEY")).isEqualTo("TEST-PLATFORM-KEY");
        // Nền tảng chưa khai báo nhóm này → luôn dùng cấu hình riêng như trước.
        assertThat(vault.custom(7, "WEB_PUSH")).isTrue();
        assertThat(vault.custom(7, "ZALO")).isTrue();
    }
}
