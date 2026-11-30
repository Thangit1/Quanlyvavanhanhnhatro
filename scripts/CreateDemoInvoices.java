import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.*;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import com.thangit.boardinghouse.domain.auth.RoleCode;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import com.thangit.boardinghouse.repository.AdminInvoiceRepository;
import com.thangit.boardinghouse.service.impl.AdminInvoiceServiceImpl;
import com.thangit.boardinghouse.dto.request.invoice.AdminInvoiceRequests.SaveInvoice;

/** Explicit local demo seed. New synthetic supporting records only; invoices use the application service. */
class CreateDemoInvoices {
    public static void main(String[] args) throws Exception {
        System.setOut(new java.io.PrintStream(System.out, true, StandardCharsets.UTF_8));
        var env = new Properties();
        try (var reader = Files.newBufferedReader(Path.of(".env"), StandardCharsets.UTF_8)) { env.load(reader); }
        var source = new DriverManagerDataSource(env.getProperty("DB_URL"), env.getProperty("DB_USERNAME"), env.getProperty("DB_PASSWORD"));
        var db = JdbcClient.create(source);
        var tx = new TransactionTemplate(new DataSourceTransactionManager(source));
        String ownerEmail = env.getProperty("DEMO_OWNER_EMAIL", "chunha@smarthome.local");
        long owner = db.sql("SELECT u.id FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id WHERE u.email=:email AND u.status='ACTIVE' AND r.code='OWNER'")
                .param("email", ownerEmail).query(Long.class).single();
        var actor = new AuthenticatedUser(owner, ownerEmail, RoleCode.OWNER);
        var invoices = new AdminInvoiceServiceImpl(new AdminInvoiceRepository(db));
        LocalDate today = LocalDate.now(ZoneId.of("Asia/Bangkok"));
        String marker = "DEMO-PAY-" + today.toString().replace("-", "");
        String propertyCode = marker + "-" + owner;
        Path credentials = Path.of(".env.demo-payment-credentials");
        var login = new Properties();
        if (Files.exists(credentials)) {
            try (var reader = Files.newBufferedReader(credentials, StandardCharsets.UTF_8)) { login.load(reader); }
        }
        String password = login.getProperty("DEMO_TENANT_PASSWORD");
        if (password == null) {
            byte[] bytes = new byte[8]; new java.security.SecureRandom().nextBytes(bytes);
            password = "DemoPay@" + HexFormat.of().formatHex(bytes);
        }
        String encoded = new BCryptPasswordEncoder().encode(password);
        var rows = tx.execute(status -> {
            var property = db.sql("SELECT id,owner_id FROM properties WHERE code=:code FOR UPDATE").param("code", propertyCode).query().listOfRows();
            long propertyId;
            if (property.isEmpty()) {
                db.sql("INSERT INTO properties(code,owner_id,name,type,address,description,status,operation_start_date) VALUES(:code,:owner,'DEMO - Kiểm thử thanh toán','BOARDING_HOUSE','Dữ liệu demo trên máy local','Nhà demo tạo theo yêu cầu để kiểm tra 5 hóa đơn, không phải dữ liệu vận hành thật','ACTIVE',:today)")
                        .param("code", propertyCode).param("owner", owner).param("today", today).update();
                propertyId = db.sql("SELECT id FROM properties WHERE code=:code").param("code", propertyCode).query(Long.class).single();
            } else {
                if (((Number) property.getFirst().get("owner_id")).longValue() != owner) throw new IllegalStateException("Demo property belongs to another owner");
                propertyId = ((Number) property.getFirst().get("id")).longValue();
            }
            var output = new ArrayList<Map<String, Object>>();
            for (int n = 1; n <= 5; n++) {
                String email = "demo-payment-" + owner + "-" + n + "@smarthome.local";
                String phone = "+84999999" + String.format("%03d", n);
                var user = db.sql("SELECT id FROM users WHERE email=:email").param("email", email).query(Long.class).optional();
                long tenant;
                if (user.isEmpty()) {
                    db.sql("INSERT INTO users(email,full_name,password_hash,status) VALUES(:email,:name,:password,'ACTIVE')")
                            .param("email", email).param("name", "DEMO Người thuê thanh toán " + n).param("password", encoded).update();
                    tenant = db.sql("SELECT id FROM users WHERE email=:email").param("email", email).query(Long.class).single();
                    db.sql("INSERT INTO user_roles(user_id,role_id) SELECT :user,id FROM roles WHERE code='TENANT'").param("user", tenant).update();
                    db.sql("INSERT INTO owner_staff_members(owner_id,user_id,role_code) VALUES(:owner,:user,'TENANT')").param("owner", owner).param("user", tenant).update();
                    db.sql("INSERT INTO tenant_profiles(tenant_code,user_id,full_name,phone,email,status,profile_status,created_by,management_property_id,note) VALUES(:code,:user,:name,:phone,:email,'ACTIVE','INCOMPLETE',:owner,:property,'DEMO - hồ sơ giả lập để kiểm thử hóa đơn')")
                            .param("code", marker + "-" + n).param("user", tenant).param("name", "DEMO Người thuê thanh toán " + n)
                            .param("phone", phone).param("email", email).param("owner", owner).param("property", propertyId).update();
                } else tenant = user.get();
                long profile = db.sql("SELECT id FROM tenant_profiles WHERE user_id=:user AND management_property_id=:property")
                        .param("user", tenant).param("property", propertyId).query(Long.class).single();
                String roomCode = String.format("DEMO-%02d", n);
                BigDecimal amount = BigDecimal.valueOf(n * 100000L);
                var room = db.sql("SELECT id FROM rooms WHERE property_id=:property AND code=:code FOR UPDATE")
                        .param("property", propertyId).param("code", roomCode).query(Long.class).optional();
                long roomId;
                if (room.isEmpty()) {
                    db.sql("INSERT INTO rooms(property_id,code,name,description,room_type,area,monthly_rent,capacity,status,building_name,floor_name) VALUES(:property,:code,:name,'DEMO - không phải phòng vận hành thật','DEMO',20,:rent,1,'OCCUPIED','DEMO','Tầng demo')")
                            .param("property", propertyId).param("code", roomCode).param("name", "DEMO thử thanh toán " + n).param("rent", amount).update();
                    roomId = db.sql("SELECT id FROM rooms WHERE property_id=:property AND code=:code").param("property", propertyId).param("code", roomCode).query(Long.class).single();
                } else roomId = room.get();
                String contractCode = marker + "-C" + n;
                var contract = db.sql("SELECT id FROM contracts WHERE code=:code AND room_id=:room AND tenant_id=:tenant")
                        .param("code", contractCode).param("room", roomId).param("tenant", tenant).query(Long.class).optional();
                long contractId;
                if (contract.isEmpty()) {
                    db.sql("INSERT INTO contracts(room_id,tenant_id,tenant_profile_id,code,start_date,end_date,deposit_amount,agreed_monthly_rent,occupant_count,status,payment_cycle,payment_due_day,initial_payment_required,creation_source,note) VALUES(:room,:tenant,:profile,:code,:start,:end,0,:rent,1,'ACTIVE','MONTHLY',5,FALSE,'DIRECT','DEMO - hợp đồng giả lập phục vụ kiểm thử 5 hóa đơn theo yêu cầu')")
                            .param("room", roomId).param("tenant", tenant).param("profile", profile).param("code", contractCode)
                            .param("start", today.withDayOfMonth(1)).param("end", today.plusYears(1)).param("rent", amount).update();
                    contractId = db.sql("SELECT id FROM contracts WHERE code=:code").param("code", contractCode).query(Long.class).single();
                } else contractId = contract.get();
                var existing = db.sql("SELECT id FROM invoices WHERE contract_id=:contract AND billing_period=:period AND status<>'CANCELLED'")
                        .param("contract", contractId).param("period", today.withDayOfMonth(1)).query(Long.class).optional();
                long invoiceId;
                if (existing.isEmpty()) {
                    var request = new SaveInvoice(roomId, contractId, today.toString().substring(0, 7), today.withDayOfMonth(1),
                            today.withDayOfMonth(today.lengthOfMonth()), today, today.plusDays(7), List.of(), BigDecimal.ZERO, false,
                            "DEMO TEST " + n + "/5 - chỉ dùng thử thanh toán, do người dùng yêu cầu", "ISSUE", null, today);
                    invoiceId = invoices.create(actor, request).id();
                } else invoiceId = existing.get();
                var detail = invoices.detail(actor, invoiceId);
                if (!"ISSUED".equals(detail.status()) || detail.paidAmount().signum() != 0
                        || detail.remainingAmount().compareTo(amount) != 0 || !detail.permissions().canRecordPayment()) {
                    throw new IllegalStateException("Demo invoice is not unpaid and collectable; no changes committed");
                }
                output.add(Map.of("id", invoiceId, "code", detail.invoiceCode(), "room", roomCode,
                        "amount", amount, "status", detail.status(), "tenantEmail", email));
            }
            return output;
        });
        StringBuilder credentialsText = new StringBuilder("# Local synthetic demo accounts; ignored by Git.\nDEMO_TENANT_PASSWORD=" + password + "\n");
        for (int n = 1; n <= 5; n++) credentialsText.append("DEMO_TENANT_").append(n).append("_EMAIL=demo-payment-").append(owner).append('-').append(n).append("@smarthome.local\n");
        Files.writeString(credentials, credentialsText, StandardCharsets.UTF_8);
        var json = tools.jackson.databind.json.JsonMapper.builder().build();
        Files.createDirectories(Path.of("scripts/.demo-local"));
        Files.writeString(Path.of("scripts/.demo-local/demo-invoices.json"), json.writerWithDefaultPrettyPrinter().writeValueAsString(rows), StandardCharsets.UTF_8);
        for (var row : rows) System.out.println("Invoice " + row.get("id") + " | " + row.get("room") + " | " + row.get("amount") + " VND | " + row.get("status"));
        System.out.println("Verified: exactly five unpaid, collectable demo invoices; no payments recorded.");
        System.out.println("Demo tenant credentials saved in ignored file: " + credentials);
    }
}
