-- Rollback del plan columnar (orden inverso de dependencia)
DROP TABLE IF EXISTS columnar_plan_cells CASCADE;
DROP TABLE IF EXISTS columnar_plan_rows CASCADE;
DROP TABLE IF EXISTS columnar_plan_subgroups CASCADE;
DROP TABLE IF EXISTS columnar_plans CASCADE;
