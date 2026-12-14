package com.thangit.boardinghouse.service;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import com.thangit.boardinghouse.common.exception.AuthException;
import com.thangit.boardinghouse.domain.auth.RoleCode;
import com.thangit.boardinghouse.dto.request.property.AdminPropertyRequests.SaveFloorNumber;
import com.thangit.boardinghouse.repository.AdminPropertyRepository;
import com.thangit.boardinghouse.security.AuthenticatedUser;
import com.thangit.boardinghouse.service.impl.AdminPropertyServiceImpl;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class FloorNumberServiceTest {
    final AdminPropertyRepository repo=mock(AdminPropertyRepository.class);
    final AdminPropertyServiceImpl service=new AdminPropertyServiceImpl(repo,mock(RoomLifecycleGuard.class));
    AuthenticatedUser user(RoleCode role){return new AuthenticatedUser(1L,"floor@test.invalid",role);}
    @Test void allowedRolesOnlyUpdateTheNumberAndAudit(){
        for(RoleCode role:new RoleCode[]{RoleCode.OWNER,RoleCode.MANAGER}){
            reset(repo);when(repo.propertyIdForFloor(9)).thenReturn(Optional.of(7L));when(repo.canAccess(1,role,7)).thenReturn(true);
            service.updateFloorNumber(user(role),9,new SaveFloorNumber(0));
            verify(repo).updateFloorNumber(9,0);verify(repo).lockStructure(7);
            verify(repo).addActivity(eq(7L),eq(1L),eq("FLOOR_NUMBER_UPDATED"),anyString(),eq("/admin/properties/7"));
        }
    }
    @Test void invalidNumberAndCrossScopeOrReadOnlyRolesCannotWrite(){
        when(repo.propertyIdForFloor(9)).thenReturn(Optional.of(7L));
        for(RoleCode role:new RoleCode[]{RoleCode.OWNER,RoleCode.MANAGER,RoleCode.ACCOUNTANT,RoleCode.TECHNICIAN})
            assertThatThrownBy(()->service.updateFloorNumber(user(role),9,new SaveFloorNumber(0))).isInstanceOf(AuthException.class);
        when(repo.canAccess(1,RoleCode.OWNER,7)).thenReturn(true);
        assertThatThrownBy(()->service.updateFloorNumber(user(RoleCode.OWNER),9,new SaveFloorNumber(-1))).isInstanceOf(AuthException.class);
        verify(repo,never()).updateFloorNumber(anyLong(),any());
    }
    @Test void optionalNullClearsOnlyTheFloorNumber(){
        when(repo.propertyIdForFloor(9)).thenReturn(Optional.of(7L));when(repo.canAccess(1,RoleCode.OWNER,7)).thenReturn(true);
        service.updateFloorNumber(user(RoleCode.OWNER),9,new SaveFloorNumber(null));
        verify(repo).updateFloorNumber(9,null);
    }
}
