-- Preserve every existing floor and its parent; never create placeholder buildings.
ALTER TABLE floors ADD COLUMN property_id BIGINT UNSIGNED NULL AFTER id;
UPDATE floors f JOIN buildings b ON b.id=f.building_id SET f.property_id=b.property_id,f.updated_at=f.updated_at;

ALTER TABLE buildings ADD UNIQUE KEY uk_buildings_property_id (property_id,id);
ALTER TABLE floors
    DROP FOREIGN KEY fk_floors_building,
    MODIFY property_id BIGINT UNSIGNED NOT NULL,
    MODIFY building_id BIGINT UNSIGNED NULL,
    ADD COLUMN scope_building_id BIGINT UNSIGNED GENERATED ALWAYS AS (COALESCE(building_id,0)) STORED,
    ADD CONSTRAINT fk_floors_property FOREIGN KEY (property_id) REFERENCES properties(id),
    ADD CONSTRAINT fk_floors_property_building FOREIGN KEY (property_id,building_id) REFERENCES buildings(property_id,id),
    ADD UNIQUE KEY uk_floors_scope_code (property_id,scope_building_id,code),
    ADD UNIQUE KEY uk_floors_property_id (property_id,id),
    ADD INDEX idx_floors_property_order (property_id,display_order);

ALTER TABLE rooms ADD CONSTRAINT fk_rooms_property_floor
    FOREIGN KEY (property_id,floor_id) REFERENCES floors(property_id,id);
