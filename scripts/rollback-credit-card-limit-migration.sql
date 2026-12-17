ALTER TABLE credit_cards DROP CONSTRAINT IF EXISTS check_valid_credit_limit;
ALTER TABLE credit_cards DROP COLUMN IF EXISTS credit_limit;
