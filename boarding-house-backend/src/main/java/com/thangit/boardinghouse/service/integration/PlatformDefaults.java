package com.thangit.boardinghouse.service.integration;

import com.thangit.boardinghouse.service.integration.IntegrationCenter.Config;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/**
 * Cấu hình mặc định của nền tảng (khai báo 1 lần trong {@code .env}, biến {@code PLATFORM_*}): chủ nhà chưa cấu hình
 * riêng vẫn dùng được AI, Email, Web Push, VNPay/MoMo mà không cần biết API key.
 * <p>Phần <b>kỹ thuật</b> (provider, model, SMTP, TMN, URL, khóa) lấy từ nền tảng; phần <b>nghiệp vụ</b> (bật tắt
 * tính năng, hạn mức tháng, bật VNPay/MoMo, tên người gửi, tiền mặt/chuyển khoản) vẫn theo từng chủ nhà.
 * Khóa bí mật của nền tảng chỉ đọc từ biến môi trường, không lưu DB, không trả ra API.
 */
@Component
public class PlatformDefaults {
    /** Khóa nghiệp vụ chủ nhà luôn tự quyết, kể cả khi dùng mặc định nền tảng. */
    static final Map<String, Set<String>> OWNER_KEYS = Map.of(
            "AI", Set.of("faqEnabled", "messageSuggestionsEnabled", "maintenanceTriageEnabled", "assistantEnabled",
                    "anomalyEnabled", "forecastEnabled", "monthlyLimit"),
            "PAYMENT", Set.of("cashEnabled", "bankTransferEnabled", "bankName", "bankBin", "qrEnabled", "accountName",
                    "accountNumber", "transferContent", "vnpayEnabled", "momoEnabled"),
            "EMAIL", Set.of("fromName"),
            "WEB_PUSH", Set.of());

    private final Environment env;

    public PlatformDefaults(Environment env) {
        this.env = env;
    }

    private String get(String name) {
        String value = env.getProperty(name);
        return value == null ? "" : value.trim();
    }

    private String get(String name, String fallback) {
        String value = get(name);
        return value.isEmpty() ? fallback : value;
    }

    /** Khóa bí mật của nền tảng: PLATFORM_&lt;KIND&gt;_&lt;NAME&gt;; Email dùng lại MAIL_PASSWORD nếu chưa khai báo riêng. */
    public String secret(String kind, String name) {
        String value = get("PLATFORM_" + kind + "_" + name.toUpperCase(Locale.ROOT));
        if (value.isEmpty() && kind.equals("EMAIL") && name.equals("PASSWORD")) value = get("MAIL_PASSWORD");
        return value;
    }

    /** Nền tảng có đủ để chạy nhóm này không (đủ khóa + thông số tối thiểu). */
    public boolean available(String kind) {
        return switch (kind) {
            case "AI" -> !get("PLATFORM_AI_MODEL").isEmpty() && !secret("AI", "API_KEY").isEmpty();
            case "EMAIL" -> !emailUser().isEmpty() && !secret("EMAIL", "PASSWORD").isEmpty();
            case "WEB_PUSH" -> !get("PLATFORM_WEB_PUSH_PUBLIC_KEY").isEmpty() && !secret("WEB_PUSH", "PRIVATE_KEY").isEmpty();
            case "PAYMENT" -> vnpay() || momo();
            default -> false;
        };
    }

    private String emailUser() {
        return get("PLATFORM_EMAIL_USERNAME", get("MAIL_USERNAME"));
    }

    private boolean vnpay() {
        return !get("PLATFORM_PAYMENT_TMN_CODE").isEmpty() && !secret("PAYMENT", "VNPAY_HASH_KEY").isEmpty();
    }

    private boolean momo() {
        return !get("PLATFORM_PAYMENT_PARTNER_CODE").isEmpty() && !secret("PAYMENT", "MOMO_ACCESS_KEY").isEmpty()
                && !secret("PAYMENT", "MOMO_SECRET_KEY").isEmpty();
    }

    /** Địa chỉ web công khai (link tunnel hoặc tên miền) để tự sinh Return/Redirect/IPN URL. */
    private String publicUrl() {
        return get("FRONTEND_PUBLIC_URL", "http://localhost:3000").replaceAll("/+$", "");
    }

    /**
     * Cấu hình hiệu lực khi chủ nhà dùng mặc định nền tảng: kỹ thuật của nền tảng + nghiệp vụ của chủ nhà.
     * {@code own} là cấu hình đã lưu của chủ nhà (có thể chưa có dòng nào: status NOT_CONFIGURED).
     */
    public Config merge(Config own) {
        String kind = own.kind();
        var settings = new LinkedHashMap<String, Object>(technical(kind));
        settings.putAll(ownerDefaults(kind));
        for (String key : OWNER_KEYS.getOrDefault(kind, Set.of()))
            if (own.settings().containsKey(key)) settings.put(key, own.settings().get(key));
        // Chưa có dòng cấu hình = bật sẵn; chủ nhà đã tắt nhóm này thì giữ tắt.
        boolean enabled = own.status().equals("NOT_CONFIGURED") || own.enabled();
        String environment = kind.equals("PAYMENT") ? get("PLATFORM_PAYMENT_ENVIRONMENT", "TEST")
                : kind.equals("EMAIL") ? get("PLATFORM_EMAIL_ENVIRONMENT", env.acceptsProfiles(org.springframework.core.env.Profiles.of("prod", "production")) ? "PRODUCTION" : "TEST") : "TEST";
        return new Config(own.owner(), kind, provider(kind), environment, enabled, settings, "PLATFORM", own.version());
    }

    private String provider(String kind) {
        return switch (kind) {
            case "AI" -> get("PLATFORM_AI_PROVIDER", "GEMINI").toUpperCase(Locale.ROOT);
            case "EMAIL" -> "SMTP";
            case "WEB_PUSH" -> "VAPID";
            default -> vnpay() ? "VNPAY" : momo() ? "MOMO" : "MANUAL";
        };
    }

    private Map<String, Object> technical(String kind) {
        var out = new LinkedHashMap<String, Object>();
        switch (kind) {
            case "AI" -> {
                out.put("model", get("PLATFORM_AI_MODEL"));
                out.put("fallbackModels", get("PLATFORM_AI_FALLBACK_MODELS"));
                out.put("openrouterModel", get("PLATFORM_AI_OPENROUTER_MODELS"));
            }
            case "EMAIL" -> {
                out.put("host", get("PLATFORM_EMAIL_HOST", "smtp.gmail.com"));
                out.put("port", get("PLATFORM_EMAIL_PORT", "587"));
                out.put("tlsMode", get("PLATFORM_EMAIL_TLS_MODE", "STARTTLS"));
                out.put("authentication", true);
                out.put("username", emailUser());
                out.put("fromEmail", get("PLATFORM_EMAIL_FROM", emailUser()));
            }
            case "WEB_PUSH" -> {
                out.put("publicKey", get("PLATFORM_WEB_PUSH_PUBLIC_KEY"));
                out.put("subject", get("PLATFORM_WEB_PUSH_SUBJECT", "mailto:" + emailUser()));
            }
            case "PAYMENT" -> {
                String back = publicUrl() + "/tenant/payment-return";
                String ipnBase = get("PLATFORM_PAYMENT_IPN_BASE_URL", publicUrl() + "/api/backend").replaceAll("/+$", "");
                out.put("tmnCode", get("PLATFORM_PAYMENT_TMN_CODE"));
                out.put("vnpayReturnUrl", back);
                out.put("vnpayIpnUrl", ipnBase + "/gateways/vnpay/ipn");
                out.put("partnerCode", get("PLATFORM_PAYMENT_PARTNER_CODE"));
                out.put("momoRedirectUrl", back);
                out.put("momoIpnUrl", ipnBase + "/gateways/momo/ipn");
                out.put("momoRequestType", get("PLATFORM_PAYMENT_MOMO_REQUEST_TYPE", "captureWallet"));
            }
            default -> { }
        }
        return out;
    }

    /** Mặc định phần nghiệp vụ khi chủ nhà chưa chọn: bật sẵn các tính năng, hạn mức AI theo nền tảng. */
    private Map<String, Object> ownerDefaults(String kind) {
        var out = new LinkedHashMap<String, Object>();
        switch (kind) {
            case "AI" -> {
                for (String flag : new String[]{"faqEnabled", "messageSuggestionsEnabled", "maintenanceTriageEnabled",
                        "assistantEnabled", "anomalyEnabled", "forecastEnabled"}) out.put(flag, true);
                int limit;
                try {
                    limit = Integer.parseInt(get("PLATFORM_AI_MONTHLY_LIMIT", "300"));
                } catch (NumberFormatException invalid) {
                    limit = 300;
                }
                out.put("monthlyLimit", limit);
            }
            case "PAYMENT" -> {
                out.put("vnpayEnabled", vnpay());
                out.put("momoEnabled", momo());
            }
            case "EMAIL" -> out.put("fromName", get("PLATFORM_EMAIL_FROM_NAME", "SmartHome AI"));
            default -> { }
        }
        return out;
    }
}
