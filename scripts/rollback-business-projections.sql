-- Rollback of the business income projections migration.
DROP INDEX IF EXISTS idx_business_projection_scenarios_updated_at;
DROP TABLE IF EXISTS business_projection_scenarios;
