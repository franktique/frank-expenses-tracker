import { type NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import {
  CreateCreditCardSchema,
  CREDIT_CARD_ERROR_MESSAGES,
} from '@/types/credit-cards';
import {
  isMissingLimitColumn,
  missingMigrationResponse,
} from '@/lib/credit-cards/missing-limit-column';

/** BIGINT llega como texto desde Neon: el cupo se expone como número o null. */
const withLimit = <T extends { credit_limit?: unknown }>(card: T) => ({
  ...card,
  credit_limit: card.credit_limit == null ? null : Number(card.credit_limit),
});

async function listCards() {
  try {
    return await sql`
      SELECT
        id,
        bank_name,
        franchise,
        last_four_digits,
        is_active,
        cutoff_day,
        credit_limit,
        created_at,
        updated_at
      FROM credit_cards
      ORDER BY bank_name, franchise, last_four_digits
    `;
  } catch (error) {
    if (!isMissingLimitColumn(error)) throw error;
    // Sin la migración del cupo las tarjetas siguen listándose, sin cupo.
    return await sql`
      SELECT
        id,
        bank_name,
        franchise,
        last_four_digits,
        is_active,
        cutoff_day,
        created_at,
        updated_at
      FROM credit_cards
      ORDER BY bank_name, franchise, last_four_digits
    `;
  }
}

export async function GET() {
  try {
    const creditCards = await listCards();

    return NextResponse.json({
      credit_cards: creditCards.map(withLimit),
      total_count: creditCards.length,
    });
  } catch (error) {
    console.error('Error fetching credit cards:', error);
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    // Validate the request body
    const validationResult = CreateCreditCardSchema.safeParse(body);
    if (!validationResult.success) {
      return NextResponse.json(
        {
          error: 'Validation failed',
          details: validationResult.error.errors,
        },
        { status: 400 }
      );
    }

    const {
      bank_name,
      franchise,
      last_four_digits,
      is_active,
      cutoff_day,
      credit_limit,
    } = validationResult.data;

    // Check for duplicate credit card (same bank + franchise + last four digits)
    const existingCard = await sql`
      SELECT id FROM credit_cards 
      WHERE bank_name = ${bank_name} 
        AND franchise = ${franchise} 
        AND last_four_digits = ${last_four_digits}
    `;

    if (existingCard.length > 0) {
      return NextResponse.json(
        {
          error: CREDIT_CARD_ERROR_MESSAGES.DUPLICATE_CREDIT_CARD,
          code: 'DUPLICATE_CREDIT_CARD',
        },
        { status: 409 }
      );
    }

    // Create the credit card
    let newCreditCard;
    try {
      [newCreditCard] = await sql`
        INSERT INTO credit_cards (bank_name, franchise, last_four_digits, is_active, cutoff_day, credit_limit)
        VALUES (${bank_name}, ${franchise}, ${last_four_digits}, ${
          is_active ?? true
        }, ${cutoff_day ?? null}, ${credit_limit || null})
        RETURNING
          id,
          bank_name,
          franchise,
          last_four_digits,
          is_active,
          cutoff_day,
          credit_limit,
          created_at,
          updated_at
      `;
    } catch (error) {
      if (!isMissingLimitColumn(error)) throw error;
      if (credit_limit) return missingMigrationResponse();
      // Sin cupo que guardar, la tarjeta se crea aunque falte la columna.
      [newCreditCard] = await sql`
        INSERT INTO credit_cards (bank_name, franchise, last_four_digits, is_active, cutoff_day)
        VALUES (${bank_name}, ${franchise}, ${last_four_digits}, ${
          is_active ?? true
        }, ${cutoff_day ?? null})
        RETURNING
          id,
          bank_name,
          franchise,
          last_four_digits,
          is_active,
          cutoff_day,
          created_at,
          updated_at
      `;
    }

    return NextResponse.json(
      {
        success: true,
        credit_card: withLimit(newCreditCard),
        message: CREDIT_CARD_ERROR_MESSAGES.CREDIT_CARD_CREATE_SUCCESS,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error creating credit card:', error);
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}
