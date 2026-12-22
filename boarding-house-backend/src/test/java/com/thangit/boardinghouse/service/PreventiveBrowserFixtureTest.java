package com.thangit.boardinghouse.service;
import java.nio.file.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import tools.jackson.databind.json.JsonMapper;

@EnabledIfSystemProperty(named="preventive.browser.fixture",matches="true")
class PreventiveBrowserFixtureTest {
    @Test void prepareIsolatedBrowserData()throws Exception{
        Path root=Path.of(System.getProperty("preventive.artifacts")).toAbsolutePath().normalize();
        if(!root.startsWith(Path.of("D:/DATN/test-data/artifacts/preventive-maintenance")))throw new IllegalArgumentException("Task artifact root required");
        var f=new DepositLedgerMysqlTest();f.setup("preventive_browser_test_",null);
        var encoder=new BCryptPasswordEncoder(4);String hash=encoder.encode("LocalPreventiveOnly123!");
        for(int user:List.of(1,2,3,4,5,6)){f.db.sql("UPDATE users SET password_hash=:hash,status='ACTIVE',must_change_password=FALSE WHERE id=:id").param("hash",hash).param("id",user).update();String role=user==1||user==4?"OWNER":user==2?"MANAGER":user==3?"ACCOUNTANT":user==5?"TENANT":"TECHNICIAN";f.db.sql("INSERT IGNORE INTO user_roles(user_id,role_id) SELECT :id,id FROM roles WHERE code=:role").param("id",user).param("role",role).update();}
        f.db.sql("INSERT IGNORE INTO technician_profiles(user_id,employee_code,expertise) VALUES(6,'LOCAL-PERIODIC-6','Điện và thiết bị')").update();
        long property=f.insert("INSERT INTO properties(owner_id,code,name,address) VALUES(1,'PERIODIC-DEMO','Nhà trọ bảo trì thử nghiệm','Dữ liệu tổng hợp')");
        long room=f.insert("INSERT INTO rooms(property_id,code,name,monthly_rent) VALUES("+property+",'P101','Phòng 101',1000)");
        long asset=f.insert("INSERT INTO room_assets(room_id,asset_code,name,category) VALUES("+room+",'LOCAL-FAN-1','Quạt phòng 101','ELECTRICAL')");
        f.db.sql("INSERT INTO property_managers(property_id,manager_id) VALUES(:p,2)").param("p",property).update();
        f.db.sql("INSERT INTO technician_property_assignments(technician_id,property_id,granted_by,can_update,can_record_cost) VALUES(6,:p,1,TRUE,TRUE)").param("p",property).update();
        var data=Map.of("schema",f.db.sql("SELECT DATABASE()").query(String.class).single(),"port",Integer.getInteger("prompt03.mysql.port"),"propertyId",property,"roomId",room,"assetId",asset,"accounts",Map.of("OWNER","p03-1@test.invalid","MANAGER","p03-2@test.invalid","TECHNICIAN","p03-6@test.invalid","ACCOUNTANT","p03-3@test.invalid","TENANT","p03-5@test.invalid"),"syntheticOnly",true);
        Files.writeString(root.resolve("browser-fixture.json"),new JsonMapper().writeValueAsString(data));
    }
}
