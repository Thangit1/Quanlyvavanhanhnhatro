package com.thangit.boardinghouse.service;

import static org.assertj.core.api.Assertions.*;
import com.thangit.boardinghouse.common.exception.AuthException;
import com.thangit.boardinghouse.domain.auth.RoleCode;
import com.thangit.boardinghouse.dto.request.property.AdminPropertyRequests.*;
import com.thangit.boardinghouse.repository.AdminPropertyRepository;
import com.thangit.boardinghouse.repository.AdminInvoiceRepository;
import com.thangit.boardinghouse.repository.AdminMaintenanceRepository;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import com.thangit.boardinghouse.service.impl.AdminPropertyServiceImpl;
import java.math.BigDecimal;
import java.util.*;
import java.util.function.Supplier;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Fresh schema on the dedicated local test instance only. No .env, application DB or cleanup. */
@EnabledIfSystemProperty(named="floors.mysql",matches="true")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PropertyFloorMysqlTest {
    JdbcClient db; TransactionTemplate tx; AdminPropertyRepository repo; AdminPropertyServiceImpl service;
    AuthenticatedUser owner,manager,outsider,accountant;
    long property,legacyBuilding,legacyFloor;
    <T>T run(Supplier<T> call){return tx.execute(status->call.get());}
    long insert(String sql){var key=new GeneratedKeyHolder();db.sql(sql).update(key,"id");return key.getKey().longValue();}
    @BeforeAll void setup(){
        String schema="floor_structure_test_"+UUID.randomUUID().toString().replace("-","");
        String server="jdbc:mysql://127.0.0.1:13319/";
        JdbcClient.create(new DriverManagerDataSource(server+"?serverTimezone=UTC","root","")).sql("CREATE DATABASE "+schema+" CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci").update();
        var ds=new DriverManagerDataSource(server+schema+"?serverTimezone=UTC","root","");
        db=JdbcClient.create(ds);tx=new TransactionTemplate(new JdbcTransactionManager(ds));
        Flyway.configure().dataSource(ds).target("48").load().migrate();
        long user=insert("INSERT INTO users(email,password_hash,full_name) VALUES('floor-owner@test.invalid','test-only','Owner')");
        long mgr=insert("INSERT INTO users(email,password_hash,full_name) VALUES('floor-manager@test.invalid','test-only','Manager')");
        owner=new AuthenticatedUser(user,"floor-owner@test.invalid",RoleCode.OWNER);
        manager=new AuthenticatedUser(mgr,"floor-manager@test.invalid",RoleCode.MANAGER);
        outsider=new AuthenticatedUser(mgr,"floor-manager@test.invalid",RoleCode.OWNER);
        accountant=new AuthenticatedUser(user,"floor-owner@test.invalid",RoleCode.ACCOUNTANT);
        property=insert("INSERT INTO properties(owner_id,code,name,address) VALUES("+user+",'FLOORS','Floor test','Test')");
        legacyBuilding=insert("INSERT INTO buildings(property_id,code,name) VALUES("+property+",'OLD','Legacy building')");
        legacyFloor=insert("INSERT INTO floors(building_id,code,name) VALUES("+legacyBuilding+",'OLD','Legacy floor')");
        insert("INSERT INTO rooms(property_id,building_id,floor_id,code,monthly_rent) VALUES("+property+","+legacyBuilding+","+legacyFloor+",'LEGACY',1000)");
        var before=snapshot();
        Map<String,String> originalColumns=new TreeMap<>();
        for(String table:before.keySet())originalColumns.put(table,String.join(",",db.sql("SELECT column_name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=:table ORDER BY ordinal_position").param("table",table).query(String.class).list().stream().map(column->"`"+column+"`").toList()));
        var oldFloor=db.sql("SELECT * FROM floors WHERE id=:f").param("f",legacyFloor).query().singleRow();
        Flyway.configure().dataSource(ds).target("49").load().migrate();
        assertThat(snapshot()).isEqualTo(before);
        var migratedFloor=db.sql("SELECT * FROM floors WHERE id=:f").param("f",legacyFloor).query().singleRow();
        assertThat(migratedFloor).containsAllEntriesOf(oldFloor);
        assertThat(db.sql("SELECT property_id FROM floors WHERE id=:f").param("f",legacyFloor).query(Long.class).single()).isEqualTo(property);
        assertThat(db.sql("SELECT building_id FROM floors WHERE id=:f").param("f",legacyFloor).query(Long.class).single()).isEqualTo(legacyBuilding);
        Flyway.configure().dataSource(ds).load().migrate();
        var latestOriginalData=new TreeMap<String,List<Map<String,Object>>>();
        for(var entry:originalColumns.entrySet())latestOriginalData.put(entry.getKey(),db.sql("SELECT "+entry.getValue()+" FROM `"+entry.getKey()+"`").query().listOfRows());
        assertThat(latestOriginalData).as("Later migrations preserve all original V48 data").isEqualTo(before);
        assertThat(db.sql("SELECT * FROM floors WHERE id=:f").param("f",legacyFloor).query().singleRow()).containsAllEntriesOf(migratedFloor);
        repo=new AdminPropertyRepository(db);service=new AdminPropertyServiceImpl(repo,new RoomLifecycleGuard(db));
        System.out.println("Isolated V48 -> V49 schema retained: "+schema+" (port 13319)");
    }
    Map<String,List<Map<String,Object>>> snapshot(){
        var result=new TreeMap<String,List<Map<String,Object>>>();
        for(String table:db.sql("SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE() AND table_type='BASE TABLE'").query(String.class).list()){
            if(!table.equals("floors")&&!table.equals("flyway_schema_history"))result.put(table,db.sql("SELECT * FROM `"+table+"`").query().listOfRows());
        }
        return result;
    }
    SaveRoom room(String code,Long building,Long floor){return new SaveRoom(property,building,floor,code,"Room "+code,null,null,new BigDecimal("20"),new BigDecimal("1000"),BigDecimal.ZERO,2,null,List.of(),List.of(),null);}
    SavePropertyFloor floor(Long building,String code){return new SavePropertyFloor(building,code,"Floor "+code,1,1);}
    @Test void allFourModelsCreateAndUpdateAndExposeCorrectNames(){
        long direct=run(()->service.createPropertyFloor(owner,property,floor(null,"DIRECT"))).id();
        long building=run(()->service.createBuilding(owner,property,new SaveBuilding("B","Building B",1))).id();
        long nested=run(()->service.createFloor(owner,building,new SaveFloor("NESTED","Nested floor",2,1))).id();
        Long[][] models={{null,null},{null,direct},{building,null},{building,nested}};
        for(int i=0;i<models.length;i++){
            var request=room("MODEL"+i,models[i][0],models[i][1]);
            long id=run(()->service.createRoom(owner,request)).id();
            var detail=service.room(owner,id).room();
            assertThat(detail.buildingId()).isEqualTo(models[i][0]);assertThat(detail.floorId()).isEqualTo(models[i][1]);
            if(models[i][1]!=null)assertThat(detail.floorName()).isNotBlank();
            run(()->service.updateRoom(owner,id,request));
        }
        assertThat(service.property(owner,property).floors()).anyMatch(f->f.id()==direct);
        assertThat(service.options(owner).floors()).anyMatch(f->f.id()==direct&&f.parentId()==null&&f.propertyId()==property);
        assertThat(service.listRooms(owner,property,null,direct,null,null,0,20).page().items()).allMatch(r->r.floorId()==direct);
        assertThat(repo.properties(owner.id(),RoleCode.OWNER,"FLOORS",null,0,20).getFirst().floorCount()).isEqualTo(repo.floorOptions(owner.id(),RoleCode.OWNER).stream().filter(f->f.propertyId()==property).count());
        assertThat(new AdminInvoiceRepository(db).floors(owner.id(),RoleCode.OWNER)).anyMatch(f->f.id()==direct&&f.parentId()==null&&f.propertyId()==property);
        assertThat(new AdminMaintenanceRepository(db,new RoomLifecycleGuard(db)).floors(owner.id(),RoleCode.OWNER)).anyMatch(f->f.id()==direct&&f.parentId()==null&&f.propertyId()==property);
    }
    @Test void scopeDuplicatesAndForeignKeysProtectBothKindsOfFloor(){
        long root=run(()->service.createPropertyFloor(owner,property,floor(null,"DUP"))).id();
        assertThatThrownBy(()->run(()->service.createPropertyFloor(owner,property,floor(null,"DUP")))).isInstanceOf(AuthException.class).extracting(e->((AuthException)e).code()).isEqualTo("FLOOR_EXISTS");
        run(()->service.createPropertyFloor(owner,property,floor(legacyBuilding,"DUP")));
        assertThatThrownBy(()->run(()->service.createPropertyFloor(outsider,property,floor(null,"DENIED")))).isInstanceOf(AuthException.class);
        assertThatThrownBy(()->run(()->service.createPropertyFloor(accountant,property,floor(null,"DENIED")))).isInstanceOf(AuthException.class);
        assertThatThrownBy(()->run(()->service.createPropertyFloor(manager,property,floor(null,"DENIED")))).isInstanceOf(AuthException.class);
        db.sql("INSERT INTO property_managers(property_id,manager_id) VALUES(:p,:m)").param("p",property).param("m",manager.id()).update();
        run(()->service.createPropertyFloor(manager,property,floor(null,"MANAGER")));
        long other=insert("INSERT INTO properties(owner_id,code,name,address) VALUES("+owner.id()+",'OTHER','Other','Test')");
        long foreign=insert("INSERT INTO buildings(property_id,code,name) VALUES("+other+",'B','Foreign')");
        assertThatThrownBy(()->run(()->service.createPropertyFloor(owner,property,floor(foreign,"BAD")))).isInstanceOf(AuthException.class);
        assertThatThrownBy(()->run(()->service.createRoom(owner,room("BADROOT",legacyBuilding,root)))).isInstanceOf(AuthException.class);
        assertThatThrownBy(()->run(()->service.createRoom(owner,room("BADNESTED",null,legacyFloor)))).isInstanceOf(AuthException.class);
        assertThatThrownBy(()->db.sql("INSERT INTO floors(property_id,building_id,code,name) VALUES(:p,:b,'BAD','Bad')").param("p",property).param("b",foreign).update()).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(()->db.sql("INSERT INTO floors(property_id,code,name) VALUES(:p,'DUP','Duplicate')").param("p",property).update()).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(()->db.sql("DELETE FROM floors WHERE id=:id").param("id",legacyFloor).update()).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(()->db.sql("DELETE FROM buildings WHERE id=:id").param("id",legacyBuilding).update()).isInstanceOf(RuntimeException.class);
    }
    @Test void concurrentDuplicateNamesAreSerialized() throws Exception {
        try(var pool=java.util.concurrent.Executors.newFixedThreadPool(2)){
            var tasks=java.util.stream.IntStream.range(0,2).<java.util.concurrent.Callable<Boolean>>mapToObj(i->()->{
                try{run(()->service.createPropertyFloor(owner,property,new SavePropertyFloor(null,"RACE"+i,"Concurrent floor",1,1)));return true;}
                catch(AuthException e){assertThat(e.code()).isEqualTo("FLOOR_EXISTS");return false;}
            }).toList();
            var results=pool.invokeAll(tasks);
            assertThat(results.get(0).get() ^ results.get(1).get()).isTrue();
        }
    }
}
