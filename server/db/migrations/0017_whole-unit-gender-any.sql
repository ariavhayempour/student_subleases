-- A gender preference is only lawful for shared living, so whole-unit listings fall back to any.
UPDATE "listings" SET "gender_preference" = 'any' WHERE "roommates_count" = 0 AND "gender_preference" <> 'any';
