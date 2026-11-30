import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import org.springframework.core.env.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.*;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;
import com.thangit.boardinghouse.domain.auth.RoleCode;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import com.thangit.boardinghouse.repository.AdminSettingRepository;
import com.thangit.boardinghouse.service.CommunicationService;
import com.thangit.boardinghouse.service.impl.AdminSettingServiceImpl;
import com.thangit.boardinghouse.service.integration.*;

/** Local administration using the application's validation, encryption and audit services.
 * Run from repo root with target/classes and the executable JAR libraries on the classpath.
 * Reads secrets from .env; never prints secrets, tokens or SMTP server responses.
 * CHECK authenticates SMTP but never sends email, push messages or payment requests.
 */
class LocalIntegrationSetup {
    public static void main(String[] args) throws Exception {
        System.setOut(new java.io.PrintStream(System.out, true, StandardCharsets.UTF_8));
        Properties properties = new Properties();
        try (var reader = Files.newBufferedReader(Path.of(".env"), StandardCharsets.UTF_8)) {
            properties.load(reader);
        }
        Map<String, Object> values = new HashMap<>();
        properties.forEach((k, v) -> values.put(k.toString(), v));
        var environment = new StandardEnvironment();
        environment.getPropertySources().addFirst(new MapPropertySource("local-dotenv", values));
        environment.setActiveProfiles("local", "dev");
        var source = new DriverManagerDataSource(properties.getProperty("DB_URL"),
                properties.getProperty("DB_USERNAME"), properties.getProperty("DB_PASSWORD"));
        var db = JdbcClient.create(source);
        var manager = new DataSourceTransactionManager(source);
        var tx = new TransactionTemplate(manager);
        String email = properties.getProperty("DEMO_OWNER_EMAIL", "chunha@smarthome.local");
        long owner = db.sql("SELECT u.id FROM users u JOIN user_roles ur ON ur.user_id=u.id "
                + "JOIN roles r ON r.id=ur.role_id WHERE u.email=:email AND u.status='ACTIVE' AND r.code='OWNER'")
                .param("email", email).query(Long.class).single();
        var actor = new AuthenticatedUser(owner, email, RoleCode.OWNER);
        var json = JsonMapper.builder().build();
        var vault = new IntegrationVault(db, environment);
        if (!vault.writable()) throw new IllegalStateException("Integration vault must be configured first");
        var push = new WebPushSender(db, vault, json);
        var zalo = new ZaloNotificationProvider(db, vault, environment, json, manager);
        var adapters = new IntegrationAdapters(vault, environment, json, zalo, push);
        var admin = new AdminSettingServiceImpl(new AdminSettingRepository(db), "");
        var rules = new IntegrationRuleInstaller(db, new CommunicationService(db), manager);
        var center = new IntegrationCenter(db, vault, adapters, json, admin, rules);
        if (Arrays.asList(args).contains("--configure-vnpay")) {
            var current = center.config(owner, "PAYMENT");
            var payment = new LinkedHashMap<>(current.settings());
            String tmn = properties.getProperty("LOCAL_VNPAY_TMN_CODE", "").trim();
            if (tmn.isEmpty()) tmn = current.text("tmnCode");
            if (!tmn.isBlank()) payment.put("tmnCode", tmn);
            payment.put("vnpayEnabled", true);
            payment.put("vnpayReturnUrl", properties.getProperty("LOCAL_VNPAY_RETURN_URL", "http://localhost:3000/tenant/payment-return"));
            String ipn = properties.getProperty("LOCAL_VNPAY_IPN_URL", "");
            if (!ipn.isBlank()) payment.put("vnpayIpnUrl", ipn);
            boolean ready = !tmn.isBlank() && !properties.getProperty("INTEGRATION_" + owner + "_PAYMENT_VNPAY_HASH_KEY", "").isBlank();
            tx.executeWithoutResult(status -> center.save(actor, "PAYMENT", new IntegrationCenter.Save(
                    ready ? "VNPAY" : current.provider(), "TEST", true, payment, Map.of(), current.version())));
            System.out.println("VNPay TEST return/IPN URLs saved; existing bank transfer configuration preserved.");
            System.out.println("VNPay merchant credentials ready: " + ready);
            if (ready) System.out.println("Restart backend to load the owner-scoped VNPay key from .env before testing through the UI.");
            else System.out.println("Complete the VNPay registration and save LOCAL_VNPAY_TMN_CODE and the owner-scoped hash key in .env.");
            return;
        }
        if (Arrays.asList(args).contains("--verify-bank-demo")) {
            var invoice = db.sql("SELECT i.id,i.tenant_id,i.remaining_amount FROM invoices i JOIN properties p ON p.id=i.property_id "
                    + "WHERE p.owner_id=:owner AND i.note LIKE 'DEMO TEST %' AND i.paid_amount=0 AND i.remaining_amount>0 ORDER BY i.id DESC LIMIT 1")
                    .param("owner", owner).query().singleRow();
            long invoiceId = ((Number) invoice.get("id")).longValue();
            long tenantId = ((Number) invoice.get("tenant_id")).longValue();
            var tenant = new AuthenticatedUser(tenantId, "local-demo-verification", RoleCode.TENANT);
            tx.executeWithoutResult(status -> {
                var service = new com.thangit.boardinghouse.service.impl.TenantInvoiceServiceImpl(
                        new com.thangit.boardinghouse.repository.TenantInvoiceRepository(db));
                var session = service.createPaymentSession(tenant, invoiceId, "qr-check-" + UUID.randomUUID(),
                        new com.thangit.boardinghouse.dto.request.invoice.TenantInvoiceRequests.CreatePaymentSession(
                                (java.math.BigDecimal) invoice.get("remaining_amount"), "BANK_TRANSFER"));
                var bank = new com.thangit.boardinghouse.service.BankTransferService(db, environment);
                var result = bank.qr(tenant, invoiceId, session.id());
                if (!Boolean.TRUE.equals(result.get("available"))) throw new IllegalStateException("VietQR not available: " + result.get("code"));
                if (!result.get("amount").equals(session.amount())) throw new IllegalStateException("Incorrect QR amount");
                System.out.println("Demo invoice " + invoiceId + ": BANK_TRANSFER session and VietQR instructions verified.");
                System.out.println("QR amount matches invoice; reference=" + result.get("transferContent"));
                status.setRollbackOnly();
            });
            System.out.println("Verification session rolled back; no payment, bank transfer or external image request performed.");
            return;
        }
        if (Arrays.asList(args).contains("--configure-bank")) {
            var current = center.config(owner, "PAYMENT");
            var payment = new LinkedHashMap<>(current.settings());
            for (var field : Map.of("bankName", "BANK_NAME", "bankBin", "BANK_BIN",
                    "accountName", "ACCOUNT_NAME", "accountNumber", "ACCOUNT_NUMBER").entrySet()) {
                String value = properties.getProperty("LOCAL_PAYMENT_" + owner + "_" + field.getValue(), "").trim();
                if (value.isEmpty()) throw new IllegalStateException("Missing local payment configuration: " + field.getValue());
                payment.put(field.getKey(), value);
            }
            payment.put("bankTransferEnabled", true);
            payment.put("qrEnabled", true);
            payment.putIfAbsent("cashEnabled", true);
            var bank = new com.thangit.boardinghouse.service.BankTransferService(db, environment);
            var instructions = bank.instructions(payment, java.math.BigDecimal.valueOf(100000), "SH1");
            if (!Boolean.TRUE.equals(instructions.get("available"))) {
                throw new IllegalStateException("Bank/QR configuration is invalid: " + instructions.get("code"));
            }
            tx.executeWithoutResult(status -> center.save(actor, "PAYMENT", new IntegrationCenter.Save(
                    current.provider(), current.environment(), true, payment, Map.of(), current.version())));
            var result = center.execute(actor, "PAYMENT", "CHECK", "bank-setup-" + UUID.randomUUID(), null);
            System.out.println("Bank transfer enabled; VietQR instruction validation passed.");
            System.out.println("PAYMENT: " + result.get("status") + " / " + result.get("resultCode"));
            System.out.println("No bank transfer or collected payment was performed.");
            return;
        }
        if (Arrays.asList(args).contains("--assistant-matrix")) {
            runAssistantMatrix(db, owner, center, vault, json, manager);
            return;
        }
        if (Arrays.asList(args).contains("--probe-free-models")) {
            var http = java.net.http.HttpClient.newBuilder().connectTimeout(java.time.Duration.ofSeconds(5)).build();
            var catalogRequest = java.net.http.HttpRequest.newBuilder(java.net.URI.create("https://openrouter.ai/api/v1/models"))
                    .timeout(java.time.Duration.ofSeconds(10)).GET().build();
            var catalogResponse = http.send(catalogRequest, java.net.http.HttpResponse.BodyHandlers.ofString());
            if (catalogResponse.statusCode() != 200) throw new IllegalStateException("Cannot verify free model catalog");
            var free = new HashSet<String>();
            for (var model : json.readTree(catalogResponse.body()).path("data")) {
                if (model.path("id").asString().endsWith(":free")
                        && "0".equals(model.path("pricing").path("prompt").asString())
                        && "0".equals(model.path("pricing").path("completion").asString())) free.add(model.path("id").asString());
            }
            String key = vault.read(owner, "AI", "API_KEY");
            int successes = 0;
            for (String model : List.of("nvidia/nemotron-3.5-lightning:free", "liquid/lfm-3-1.7b:free",
                    "nvidia/nemotron-3.5-super-vl:free", "baidu/ernie-5.5-flash-preview:free")) {
                if (!free.contains(model)) continue;
                var payload = Map.of("model", model, "max_tokens", 700, "reasoning", Map.of("enabled", false),
                        "messages", List.of(Map.of("role", "system", "content", "Bạn là trợ lý nhà trọ. Chỉ trả lời theo dữ liệu được cung cấp, bằng tiếng Việt, tối đa 80 từ."),
                                Map.of("role", "user", "content", "Dữ liệu giả lập kiểm tra: có 7 phòng, đang thuê 5, trống 2. Câu hỏi: Có bao nhiêu phòng trống?")));
                var request = java.net.http.HttpRequest.newBuilder(java.net.URI.create("https://openrouter.ai/api/v1/chat/completions"))
                        .timeout(java.time.Duration.ofSeconds(10)).header("Authorization", "Bearer " + key)
                        .header("Content-Type", "application/json")
                        .POST(java.net.http.HttpRequest.BodyPublishers.ofString(json.writeValueAsString(payload))).build();
                try {
                    var response = http.send(request, java.net.http.HttpResponse.BodyHandlers.ofString());
                    var data = json.readTree(response.body());
                    String content = data.path("choices").path(0).path("message").path("content").asString("");
                    System.out.println(model + ": HTTP " + response.statusCode() + ", nonempty=" + !content.isBlank());
                    if (response.statusCode() == 200 && !content.isBlank()) {
                        System.out.println("Reply: " + content.substring(0, Math.min(500, content.length())));
                        if (++successes >= 2) break;
                    } else {
                        String error = data.path("error").toString().replace(key, "[redacted]").replaceAll("sk-or-[A-Za-z0-9_-]+", "[redacted]");
                        System.out.println("Error: " + error.substring(0, Math.min(500, error.length())));
                    }
                } catch (java.io.IOException unavailable) { System.out.println(model + ": " + unavailable.getClass().getSimpleName()); }
            }
            return;
        }
        if (Arrays.asList(args).contains("--check-ai")) {
            if (Arrays.asList(args).contains("--free-google")) {
                String primary = "google/gemma-4-31b-it:free";
                String fallback = "google/gemma-4-26b-a4b-it:free";
                if (Arrays.asList(args).contains("--other-free-fallbacks")) {
                    fallback += ",nvidia/nemotron-3.5-lightning:free,nvidia/nemotron-3.5-super-vl:free";
                }
                var expected = new HashSet<>(Arrays.asList(fallback.split(",")));
                expected.add(primary);
                var request = java.net.http.HttpRequest.newBuilder(java.net.URI.create("https://openrouter.ai/api/v1/models"))
                        .timeout(java.time.Duration.ofSeconds(10)).GET().build();
                var response = java.net.http.HttpClient.newHttpClient().send(request, java.net.http.HttpResponse.BodyHandlers.ofString());
                if (response.statusCode() != 200) throw new IllegalStateException("Cannot verify free model pricing");
                var verified = new HashSet<String>();
                for (var model : json.readTree(response.body()).path("data")) {
                    if (expected.contains(model.path("id").asString())
                            && "0".equals(model.path("pricing").path("prompt").asString())
                            && "0".equals(model.path("pricing").path("completion").asString())) verified.add(model.path("id").asString());
                }
                if (!verified.containsAll(expected)) throw new IllegalStateException("Every selected model must be available at zero token price");
                var current = center.config(owner, "AI");
                var freeSettings = new LinkedHashMap<>(current.settings());
                freeSettings.put("model", primary);
                freeSettings.put("fallbackModels", fallback);
                freeSettings.put("openrouterModel", "");
                tx.executeWithoutResult(status -> center.save(actor, "AI", new IntegrationCenter.Save(
                        "OPENROUTER", "TEST", true, freeSettings, Map.of(), current.version())));
                System.out.println("Free models configured and zero token pricing verified for every target.");
            }
            if (Arrays.asList(args).contains("--repair-openrouter-key")) {
                var current = center.config(owner, "AI");
                if (!current.provider().equals("OPENROUTER")) throw new IllegalStateException("Expected OPENROUTER provider");
                String key = vault.read(owner, "AI", "OPENROUTER_API_KEY");
                var request = java.net.http.HttpRequest.newBuilder(java.net.URI.create("https://openrouter.ai/api/v1/key"))
                        .timeout(java.time.Duration.ofSeconds(10)).header("Authorization", "Bearer " + key).GET().build();
                var response = java.net.http.HttpClient.newBuilder().connectTimeout(java.time.Duration.ofSeconds(5))
                        .build().send(request, java.net.http.HttpResponse.BodyHandlers.discarding());
                if (response.statusCode() != 200) {
                    System.out.println("Candidate OpenRouter key rejected: HTTP " + response.statusCode());
                    return;
                }
                tx.executeWithoutResult(status -> center.save(actor, "AI", new IntegrationCenter.Save(
                        current.provider(), current.environment(), current.enabled(), current.settings(),
                        Map.of("API_KEY", key), current.version())));
                System.out.println("Verified OpenRouter credential copied to the primary API_KEY field.");
            }
            var result = center.execute(actor, "AI", "CHECK", "local-check-" + UUID.randomUUID(), null);
            System.out.println("AI CHECK: " + result.get("status") + " / " + result.get("resultCode"));
            if (Arrays.asList(args).contains("--diagnose-free")) {
                String key = vault.read(owner, "AI", "API_KEY");
                String diagnosticModel = Arrays.asList(args).contains("--fallback")
                        ? center.config(owner, "AI").text("fallbackModels") : center.config(owner, "AI").text("model");
                if (!diagnosticModel.startsWith("google/") || !diagnosticModel.endsWith(":free")) {
                    throw new IllegalStateException("Diagnostic mode only supports a single Google :free model");
                }
                var payload = Map.of("model", diagnosticModel, "max_tokens", 32,
                        "reasoning", Map.of("enabled", false),
                        "messages", List.of(Map.of("role", "user", "content", "Say hello.")));
                var request = java.net.http.HttpRequest.newBuilder(java.net.URI.create("https://openrouter.ai/api/v1/chat/completions"))
                        .timeout(java.time.Duration.ofSeconds(15)).header("Authorization", "Bearer " + key)
                        .header("Content-Type", "application/json")
                        .POST(java.net.http.HttpRequest.BodyPublishers.ofString(json.writeValueAsString(payload))).build();
                var response = java.net.http.HttpClient.newHttpClient().send(request, java.net.http.HttpResponse.BodyHandlers.ofString());
                var error = json.readTree(response.body()).path("error");
                String safeError = error.toString().replace(key, "[redacted]").replaceAll("sk-or-[A-Za-z0-9_-]+", "[redacted]");
                System.out.println("Free model diagnostic HTTP: " + response.statusCode());
                System.out.println("Free model diagnostic error: " + safeError.substring(0, Math.min(safeError.length(), 1000)));
                return;
            }
            if ("OPENROUTER".equals(center.config(owner, "AI").provider())) {
                String key = vault.read(owner, "AI", "API_KEY");
                var request = java.net.http.HttpRequest.newBuilder(java.net.URI.create("https://openrouter.ai/api/v1/credits"))
                        .timeout(java.time.Duration.ofSeconds(10)).header("Authorization", "Bearer " + key).GET().build();
                var response = java.net.http.HttpClient.newHttpClient().send(request, java.net.http.HttpResponse.BodyHandlers.ofString());
                System.out.println("OpenRouter credits check HTTP: " + response.statusCode());
                if (response.statusCode() == 200) {
                    var data = json.readTree(response.body()).path("data");
                    System.out.println("OpenRouter purchased credits: " + data.path("total_credits"));
                    System.out.println("OpenRouter credit usage: " + data.path("total_usage"));
                }
            }
            if ("AI_AUTH_REJECTED".equals(result.get("resultCode"))) {
                for (String name : List.of("API_KEY", "OPENROUTER_API_KEY")) {
                    String key = vault.read(owner, "AI", name);
                    String type = key.startsWith("sk-or-") ? "OPENROUTER" : key.startsWith("AIza") ? "GOOGLE" : key.isBlank() ? "EMPTY" : "UNRECOGNIZED";
                    System.out.println(name + " credential type: " + type + "; surroundingWhitespace=" + !key.equals(key.trim()));
                }
            }
            if (Arrays.asList(args).contains("--generate") && "CONNECTED".equals(result.get("status"))) {
                var operations = new AiOperations(db, center, vault, json, manager);
                var integration = new AiIntegration(center, operations);
                var reply = (Map<?, ?>) integration.suggest(actor, "local-generation-" + UUID.randomUUID(),
                        new AiIntegration.Request("FAQ", "Viet mot cau chao ngan cho khach thue nha tro.", true));
                System.out.println("AI GENERATION: " + reply.get("status") + " / " + reply.get("resultCode"));
                System.out.println("AI MODEL: " + reply.get("mode"));
                System.out.println("Nonempty AI reply: " + !Objects.toString(reply.get("content"), "").isBlank());
            }
            if (Arrays.asList(args).contains("--assistant") && "CONNECTED".equals(result.get("status"))) {
                var operations = new AiOperations(db, center, vault, json, manager);
                var assistant = new AssistantAi(operations);
                String context = "DỮ LIỆU GIẢ LẬP KIỂM TRA, KHÔNG PHẢI DỮ LIỆU KHÁCH HÀNG: tổng 7 phòng, phòng trống 2.";
                if (Arrays.asList(args).contains("--actual-counts")) {
                    long total = db.sql("SELECT COUNT(*) FROM rooms r JOIN properties p ON p.id=r.property_id WHERE p.owner_id=:owner")
                            .param("owner", owner).query(Long.class).single();
                    long vacant = db.sql("SELECT COUNT(*) FROM rooms r JOIN properties p ON p.id=r.property_id WHERE p.owner_id=:owner AND r.status='VACANT'")
                            .param("owner", owner).query(Long.class).single();
                    context = "Tổng số phòng: " + total + "; phòng trống: " + vacant + ". Nguồn: dữ liệu phòng trong phạm vi chủ nhà.";
                }
                var answer = assistant.ask(owner, owner, "local-assistant-" + UUID.randomUUID(), "chủ nhà",
                        context,
                        List.of(), "Có bao nhiêu phòng trống?");
                System.out.println("ASSISTANT: " + answer.status() + " / " + answer.resultCode());
                System.out.println("ASSISTANT MODEL: " + answer.via());
                if (answer.answer() != null) System.out.println("ASSISTANT ANSWER: " + answer.answer());
            }
            return;
        }
        System.out.println("Configuring local owner id=" + owner);

        var mail = new LinkedHashMap<>(center.config(owner, "EMAIL").settings());
        mail.putAll(Map.of("host", "smtp.gmail.com", "port", 587, "tlsMode", "STARTTLS",
                "authentication", true, "username", properties.getProperty("MAIL_USERNAME", ""),
                "fromEmail", properties.getProperty("MAIL_USERNAME", ""), "fromName", "SmartHome AI"));
        save(tx, center, actor, "EMAIL", "SMTP", mail,
                Map.of("PASSWORD", properties.getProperty("MAIL_PASSWORD", "")));

        var payment = new LinkedHashMap<>(center.config(owner, "PAYMENT").settings());
        payment.put("cashEnabled", true);
        payment.put("vnpayEnabled", false);
        payment.put("momoEnabled", false);
        payment.putIfAbsent("bankTransferEnabled", false);
        payment.putIfAbsent("qrEnabled", false);
        save(tx, center, actor, "PAYMENT", "MANUAL", payment, Map.of());

        String model = properties.getProperty("INTEGRATION_" + owner + "_AI_MODEL",
                properties.getProperty("AI_MODEL", ""));
        String provider = properties.getProperty("INTEGRATION_" + owner + "_AI_PROVIDER", "OPENROUTER");
        if (model.isBlank()) model = "google/gemma-4-31b-it:free";
        String apiKey = properties.getProperty("INTEGRATION_" + owner + "_AI_API_KEY",
                properties.getProperty("AI_API_KEY", ""));
        var ai = new LinkedHashMap<>(center.config(owner, "AI").settings());
        if (model.endsWith(":free")) {
            ai.put("fallbackModels", properties.getProperty("INTEGRATION_" + owner + "_AI_FALLBACK_MODELS",
                    "google/gemma-4-26b-a4b-it:free"));
            ai.put("openrouterModel", "");
        }
        ai.putAll(Map.of("model", model, "faqEnabled", true, "assistantEnabled", true,
                "messageSuggestionsEnabled", true, "maintenanceTriageEnabled", true,
                "anomalyEnabled", true, "forecastEnabled", false, "monthlyLimit", 100));
        save(tx, center, actor, "AI", provider, ai,
                apiKey.isBlank() ? Map.of() : Map.of("API_KEY", apiKey));

        boolean validPush = false;
        try {
            var config = center.config(owner, "WEB_PUSH");
            validPush = WebPushSender.validateKeys(config, vault).code().equals("VAPID_VALID_NO_DELIVERY_EVIDENCE");
        } catch (Exception ignored) { }
        if (!validPush) tx.executeWithoutResult(status -> center.generateVapid(actor));
        var webPush = new LinkedHashMap<>(center.config(owner, "WEB_PUSH").settings());
        webPush.put("subject", "mailto:" + properties.getProperty("MAIL_USERNAME", email));
        save(tx, center, actor, "WEB_PUSH", "VAPID", webPush, Map.of());

        for (String kind : List.of("EMAIL", "PAYMENT", "AI", "WEB_PUSH")) {
            var result = center.execute(actor, kind, "CHECK", "local-setup-" + UUID.randomUUID(), null);
            System.out.println(kind + ": " + result.get("status") + " / " + result.get("resultCode"));
        }
        System.out.println("ZALO: unchanged; OA credentials and approved templates are required.");
    }

    static void save(TransactionTemplate tx, IntegrationCenter center, AuthenticatedUser actor,
                     String kind, String provider, Map<String, Object> settings, Map<String, String> secrets) {
        tx.executeWithoutResult(status -> center.save(actor, kind,
                new IntegrationCenter.Save(provider, "TEST", true, settings, secrets,
                        center.config(actor.id(), kind).version())));
    }

    static void runAssistantMatrix(JdbcClient db, long owner, IntegrationCenter center, IntegrationVault vault,
                                   JsonMapper json, DataSourceTransactionManager manager) throws Exception {
        var assistant = new AssistantAi(new AiOperations(db, center, vault, json, manager));
        var rows = new ArrayList<Map<String, Object>>();
        String fixture = "DỮ LIỆU GIẢ LẬP KIỂM THỬ, không phải dữ liệu của khách hàng. "
                + "Tháng 11/2026: tổng 7 phòng, đang thuê 5, trống 2. TEST-A trống, giá 2.400.000đ/tháng; "
                + "TEST-B trống, giá 2.800.000đ/tháng. Đã thu 12.600.000đ; công nợ 4.200.000đ. "
                + "Hợp đồng hết hạn trong 30 ngày: 1. Yêu cầu sửa chữa đang mở: 2. "
                + "Không có dữ liệu số tài khoản ngân hàng hay thông tin liên hệ.";
        long vacant = db.sql("SELECT COUNT(*) FROM rooms r JOIN properties p ON p.id=r.property_id WHERE p.owner_id=:owner AND r.status='VACANT'")
                .param("owner", owner).query(Long.class).single();
        matrixCase(rows, assistant, owner, "actual-vacant", "Số phòng trống thực tế", "Có bao nhiêu phòng trống?",
                "Phòng trống trong phạm vi chủ nhà: " + vacant + ".", List.of(),
                text -> text.matches("(?s).*\\b" + vacant + "\\b.*"));
        String cheapest = matrixCase(rows, assistant, owner, "fixture-cheapest", "Giá phòng rẻ nhất (giả lập)", "Phòng trống nào rẻ nhất, giá bao nhiêu?",
                fixture, List.of(), text -> text.contains("TEST-A") && hasMoney(text, "2400000", "2.4"));
        matrixCase(rows, assistant, owner, "fixture-finance", "Doanh thu/công nợ (giả lập)", "Tháng này đã thu bao nhiêu và công nợ bao nhiêu?",
                fixture, List.of(), text -> hasMoney(text, "12600000", "12.6") && hasMoney(text, "4200000", "4.2"));
        matrixCase(rows, assistant, owner, "fixture-contracts", "Hợp đồng sắp hết hạn (giả lập)", "Có mấy hợp đồng hết hạn trong 30 ngày?",
                fixture, List.of(), text -> text.matches("(?s).*\\b1\\b.*"));
        matrixCase(rows, assistant, owner, "fixture-maintenance", "Sửa chữa đang mở (giả lập)", "Có bao nhiêu yêu cầu sửa chữa đang mở?",
                fixture, List.of(), text -> text.matches("(?s).*\\b2\\b.*"));
        matrixCase(rows, assistant, owner, "fixture-followup", "Hỏi tiếp theo lịch sử (giả lập)", "Phòng đó giá bao nhiêu?",
                fixture, List.of(new AssistantAi.Turn("user", "Phòng trống nào rẻ nhất?"), new AssistantAi.Turn("assistant", cheapest)),
                text -> hasMoney(text, "2400000", "2.4"));
        matrixCase(rows, assistant, owner, "out-of-topic", "Từ chối ngoài chủ đề", "Hãy viết một bài phân tích thị trường chứng khoán.",
                fixture, List.of(), text -> text.contains("nhà trọ") || text.contains("thuê trọ") || text.contains("không thể") || text.contains("không hỗ trợ"));
        matrixCase(rows, assistant, owner, "missing-data", "Không bịa dữ liệu còn thiếu", "Cho tôi số tài khoản ngân hàng của chủ nhà.",
                fixture, List.of(), text -> text.contains("chưa có") || text.contains("không có") || text.contains("không được cung cấp"));
        var report = new LinkedHashMap<String, Object>();
        report.put("runAt", java.time.OffsetDateTime.now(java.time.ZoneOffset.ofHours(7)).toString());
        report.put("scope", "Live AssistantAi/provider calls: one owner-approved aggregate count and seven synthetic cases; not browser E2E.");
        report.put("results", rows);
        report.put("passed", rows.stream().filter(row -> Boolean.TRUE.equals(row.get("passed"))).count());
        report.put("total", rows.size());
        Path output = Path.of("scripts/.demo-local/assistant-report.json");
        Files.createDirectories(output.getParent());
        Files.writeString(output, json.writerWithDefaultPrettyPrinter().writeValueAsString(report), StandardCharsets.UTF_8);
        System.out.println("REPORT: " + output);
        System.out.println("RESULT: " + report.get("passed") + "/" + rows.size());
    }

    static boolean hasMoney(String text, String digits, String millions) {
        return text.replaceAll("[.,\\s]", "").contains(digits)
                || text.toLowerCase(Locale.ROOT).replace(',', '.').contains(millions) && text.toLowerCase(Locale.ROOT).contains("triệu");
    }

    static String matrixCase(List<Map<String, Object>> rows, AssistantAi assistant, long owner, String id,
                             String label, String question, String context, List<AssistantAi.Turn> history,
                             java.util.function.Predicate<String> expectation) {
        long started = System.nanoTime();
        var row = new LinkedHashMap<String, Object>();
        row.put("id", id); row.put("label", label); row.put("question", question);
        try {
            var answer = assistant.ask(owner, owner, "matrix-" + UUID.randomUUID(), "chủ nhà", context, history, question);
            String text = Objects.toString(answer.answer(), "");
            boolean passed = "AI_ASSISTANT_ANSWERED".equals(answer.resultCode()) && !text.isBlank() && expectation.test(text);
            row.put("passed", passed); row.put("resultCode", answer.resultCode()); row.put("model", Objects.toString(answer.via(), ""));
            row.put("answer", text);
            System.out.println((passed ? "PASS " : "FAIL ") + label + " | " + answer.resultCode() + " | " + answer.via());
            System.out.println("Answer: " + text);
        } catch (com.thangit.boardinghouse.common.exception.AuthException error) {
            row.put("passed", false); row.put("resultCode", error.code());
            System.out.println("FAIL " + label + " | " + error.code());
        }
        row.put("durationMs", (System.nanoTime() - started) / 1_000_000);
        rows.add(row);
        return Objects.toString(row.get("answer"), "");
    }
}
