import { NextResponse } from 'next/server';
import { testConnection } from '@/lib/db';

const LIMIT_CONSTRAINT = 'check_valid_credit_limit';

const unreachable = (error?: string | null) =>
  NextResponse.json(
    {
      success: false,
      message: 'Could not connect to the database: ' + error,
    },
    { status: 500 }
  );

const failure = (error: unknown) =>
  NextResponse.json(
    { success: false, error: (error as Error).message },
    { status: 500 }
  );

export async function GET() {
  try {
    const connectionTest = await testConnection();
    if (!connectionTest.connected) return unreachable(connectionTest.error);

    const { sql } = await import('@/lib/db');

    const columnExists = await sql`
      SELECT EXISTS (
        SELECT FROM information_schema.columns
        WHERE table_name = 'credit_cards'
        AND column_name = 'credit_limit'
      ) as exists
    `;
    const constraintExists = await sql`
      SELECT EXISTS (
        SELECT FROM information_schema.table_constraints
        WHERE table_name = 'credit_cards'
        AND constraint_name = ${LIMIT_CONSTRAINT}
      ) as exists
    `;

    const column = columnExists[0]?.exists || false;
    const constraint = constraintExists[0]?.exists || false;

    return NextResponse.json({
      success: true,
      status: {
        credit_limit_column_exists: column,
        constraint_exists: constraint,
        migration_completed: column && constraint,
      },
      message: 'Migration status retrieved successfully',
    });
  } catch (error) {
    console.error('Error checking credit_limit migration status:', error);
    return failure(error);
  }
}

export async function POST() {
  try {
    const connectionTest = await testConnection();
    if (!connectionTest.connected) return unreachable(connectionTest.error);

    const { sql } = await import('@/lib/db');

    await sql`BEGIN`;
    try {
      const columnExists = await sql`
        SELECT EXISTS (
          SELECT FROM information_schema.columns
          WHERE table_name = 'credit_cards' AND column_name = 'credit_limit'
        ) as exists
      `;
      if (!columnExists[0]?.exists) {
        await sql`ALTER TABLE credit_cards ADD COLUMN credit_limit BIGINT`;
      }

      const constraintExists = await sql`
        SELECT EXISTS (
          SELECT FROM information_schema.table_constraints
          WHERE table_name = 'credit_cards'
          AND constraint_name = ${LIMIT_CONSTRAINT}
        ) as exists
      `;
      if (!constraintExists[0]?.exists) {
        // The constraint name is a hardcoded constant, never user input.
        await sql`
          ALTER TABLE credit_cards
          ADD CONSTRAINT check_valid_credit_limit
            CHECK (credit_limit IS NULL OR credit_limit >= 0)
        `;
      }

      const cardCount = await sql`
        SELECT COUNT(*) as count, COUNT(credit_limit) as cards_with_credit_limit
        FROM credit_cards
      `;

      await sql`COMMIT`;

      return NextResponse.json({
        success: true,
        message: 'Credit card credit_limit migration completed successfully',
        results: {
          total_cards: cardCount[0]?.count || 0,
          cards_with_credit_limit: cardCount[0]?.cards_with_credit_limit || 0,
        },
      });
    } catch (error) {
      await sql`ROLLBACK`;
      throw error;
    }
  } catch (error) {
    console.error('Error during credit card credit_limit migration:', error);
    return failure(error);
  }
}

export async function DELETE() {
  try {
    const connectionTest = await testConnection();
    if (!connectionTest.connected) return unreachable(connectionTest.error);

    const { sql } = await import('@/lib/db');

    await sql`BEGIN`;
    try {
      const constraintExists = await sql`
        SELECT EXISTS (
          SELECT FROM information_schema.table_constraints
          WHERE table_name = 'credit_cards'
          AND constraint_name = ${LIMIT_CONSTRAINT}
        ) as exists
      `;
      if (constraintExists[0]?.exists) {
        await sql`
          ALTER TABLE credit_cards DROP CONSTRAINT check_valid_credit_limit
        `;
      }

      const columnExists = await sql`
        SELECT EXISTS (
          SELECT FROM information_schema.columns
          WHERE table_name = 'credit_cards' AND column_name = 'credit_limit'
        ) as exists
      `;
      if (columnExists[0]?.exists) {
        await sql`ALTER TABLE credit_cards DROP COLUMN credit_limit`;
      }

      await sql`COMMIT`;

      return NextResponse.json({
        success: true,
        message:
          'Credit card credit_limit migration rollback completed successfully',
      });
    } catch (error) {
      await sql`ROLLBACK`;
      throw error;
    }
  } catch (error) {
    console.error('Error during credit card credit_limit rollback:', error);
    return failure(error);
  }
}
