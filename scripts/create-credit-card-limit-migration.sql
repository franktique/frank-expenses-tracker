-- Credit limit ("cupo") of a credit card, in whole pesos. NULL means not set.
ALTER TABLE credit_cards ADD COLUMN IF NOT EXISTS credit_limit BIGINT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'credit_cards'
      AND constraint_name = 'check_valid_credit_limit'
  ) THEN
    ALTER TABLE credit_cards
      ADD CONSTRAINT check_valid_credit_limit
      CHECK (credit_limit IS NULL OR credit_limit >= 0);
  END IF;
END $$;
