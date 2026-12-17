import { isNewFee, isPending, pairKey, reconcile } from '../matching';
import { statement, expense, line } from './factory';
import type {
  StoredStatement,
  RegisteredExpense,
} from '@/types/card-statements';

const run = (statements: StoredStatement[], expenses: RegisteredExpense[]) =>
  reconcile({
    statements,
    expenses,
    historyStart: '2026-01-01',
    decisions: [],
  });
const one = (e: StoredStatement, expenses: RegisteredExpense[]) =>
  run([e], expenses).lines[0];

describe('conciliar', () => {
  it('cuadra el mismo valor en la misma tarjeta', () => {
    expect(one(statement([line()]), [expense()]).verdict).toBe('matches');
  });

  it('una compra a cuotas se compara por su valor total', () => {
    const l = line({
      amount: 1_200_000,
      installment: 2,
      installments: 12,
      principal: 100_000,
      interest: 20_000,
      balance: 1_000_000,
      date: '2026-10-05',
    });
    const r = one(statement([l]), [
      expense({ amount: 1_200_000, date: '2026-10-05' }),
    ]);
    expect(r.verdict).toBe('matches');
    expect(r.amountDue).toBe(120_000);
  });

  it.each([
    ['otra tarjeta', { creditCardId: 'c2' }, 'wrong_card'],
    ['ninguna tarjeta', { creditCardId: null }, 'wrong_card'],
    [
      'efectivo',
      { creditCardId: null, method: 'cash' },
      'wrong_payment_method',
    ],
  ])('reconoce un gasto puesto en %s', (_n, x, verdict) => {
    const r = one(statement([line()]), [expense(x)]);
    expect(r.verdict).toBe(verdict);
    expect(r.expenses).toHaveLength(1);
  });

  it('un efectivo del mismo valor en otro comercio no es el mismo gasto', () => {
    const g = expense({
      description: 'Zapatos',
      method: 'cash',
      creditCardId: null,
    });
    expect(one(statement([line()]), [g]).verdict).toBe('unregistered');
  });

  it('no llama tarjeta equivocada si el gasto ya respalda otro cobro', () => {
    const a = statement([line()]);
    const b = statement([line()], {
      id: 'e2',
      lastFour: '2222',
      numbers: ['2222'],
      creditCardId: 'c2',
      cardIds: ['c2'],
    });
    const r = run([a, b], [expense()]);
    expect(r.lines.map((l) => l.verdict)).toEqual(['matches', 'suspicious']);
  });

  it('dice que no está registrado', () => {
    expect(one(statement([line()]), []).verdict).toBe('unregistered');
  });

  it('no culpa a lo que es anterior a usar la app', () => {
    expect(one(statement([line({ date: '2025-06-01' })]), []).verdict).toBe(
      'no_history'
    );
  });

  it('detecta el monto mal escrito', () => {
    expect(
      one(statement([line()]), [expense({ amount: 45_000 })]).verdict
    ).toBe('different_amount');
  });

  it('avisa del doble cobro solo si se registró uno', () => {
    const e = statement([line(), line()]);
    const r = run([e], [expense()]).lines;
    expect(r.map((l) => l.verdict).sort()).toEqual(['matches', 'suspicious']);
    expect(
      run([e], [expense(), expense()]).lines.every(
        (l) => l.verdict === 'matches'
      )
    ).toBe(true);
  });

  it('marca la cuota que no corresponde a la fecha', () => {
    const l = line({
      date: '2026-08-10',
      installment: 9,
      installments: 12,
      balance: 10_000,
    });
    expect(one(statement([l]), [expense({ date: '2026-08-10' })]).verdict).toBe(
      'suspicious'
    );
  });

  it('marca el interés en una compra a una cuota', () => {
    expect(one(statement([line({ interest: 900 })]), [expense()]).verdict).toBe(
      'suspicious'
    );
  });

  it('el interés de mora siempre espera respuesta', () => {
    const l = line({
      type: 'late',
      fee: 'late_interest',
      installment: null,
      installments: null,
    });
    const r = one(statement([l]), []);
    expect(r.verdict).toBe('bank_fee');
    expect(isPending(r)).toBe(true);
  });

  it('un cobro partido en dos gastos cuadra', () => {
    const r = one(statement([line()]), [
      expense({ amount: 30_000 }),
      expense({ amount: 20_000 }),
    ]);
    expect(r.verdict).toBe('matches');
    expect(r.expenses).toHaveLength(2);
  });

  it('separa el repetido de lo que el banco no cobró', () => {
    const r = run(
      [statement([line()])],
      [
        expense(),
        expense(),
        expense({ amount: 9_999, description: 'Otra cosa' }),
      ]
    );
    expect(r.leftovers.map((s) => s.type).sort()).toEqual([
      'duplicate',
      'not_charged',
    ]);
  });

  it('una decisión cierra la línea', () => {
    const e = statement([line()]);
    const r = reconcile({
      statements: [e],
      expenses: [],
      historyStart: '2026-01-01',
      decisions: [
        { statementId: 'e1', key: e.lines[0].key, decision: 'correct' },
      ],
    });
    expect(isPending(r.lines[0])).toBe(false);
  });

  it('el orden de entrada no cambia el resultado', () => {
    const e = statement([
      line(),
      line({ amount: 15_000 }),
      line({ amount: 15_000, date: '2026-11-12' }),
    ]);
    const gs = [
      expense(),
      expense({ amount: 15_000, date: '2026-11-12' }),
      expense({ amount: 15_000 }),
    ];
    expect(run([e], gs)).toEqual(run([e], [...gs].reverse()));
  });

  it.each([
    ['mismo nombre, 7 días', 'Panadería Aurora', '2026-11-17', 'matches'],
    ['mismo nombre, 8 días', 'Panadería Aurora', '2026-11-18', 'unregistered'],
    ['otro nombre, 3 días', 'Desayuno', '2026-11-13', 'matches'],
    ['otro nombre, 4 días', 'Desayuno', '2026-11-14', 'unregistered'],
  ])('la fecha puede correrse: %s', (_, description, date, verdict) => {
    const r = one(statement([line()]), [expense({ description, date })]);
    expect(r.verdict).toBe(verdict);
  });

  it('busca el pago que recibió el banco, y avisa si falta', () => {
    const e = statement([line({ type: 'payment', amount: 90_000 })], {
      paymentCategoryId: 'kp',
    });
    const payment = expense({
      amount: 90_000,
      categoryId: 'kp',
      method: 'debit',
    });
    expect(one(e, [payment])).toMatchObject({
      verdict: 'payment',
      expenses: [{ id: payment.id }],
      alerts: [],
    });
    expect(one(e, []).alerts[0].type).toBe('unregistered_payment');
  });

  it('un saldo en mora con el pago registrado dice que lo reclames', () => {
    const e = statement(
      [line({ type: 'late', fee: 'overdue_balance', amount: 90_000 })],
      { paymentCategoryId: 'kp' }
    );
    const parts = [
      expense({ amount: 40_000, categoryId: 'kp', method: 'debit' }),
      expense({ amount: 50_000, categoryId: 'kp', method: 'debit' }),
    ];
    const r = one(e, parts);
    expect(r.verdict).toBe('bank_fee');
    expect(r.expenses).toHaveLength(2);
    expect(r.alerts[0].text).toContain('90.000');
    expect(one(e, []).alerts[0].text).not.toContain('90.000');
  });

  it('un avance es un cobro como una compra', () => {
    const e = statement([line({ type: 'cash_advance' })]);
    expect(one(e, [expense()]).verdict).toBe('matches');
  });

  describe('el nombre del comercio manda', () => {
    it('dos gastos ajenos que suman igual no respaldan un cobro', () => {
      const e = statement([line({ description: 'Casino', amount: 90_000 })]);
      const r = one(e, [
        expense({ description: 'Corte de pelo', amount: 35_000 }),
        expense({ description: 'Almuerzo', amount: 55_000 }),
      ]);
      expect(r.verdict).toBe('unregistered');
    });

    it('un cobro parecido en valor no se queda con el gasto de otra tarjeta', () => {
      const a = statement([line({ description: 'Domicilio' })]);
      const b = statement([line()], { id: 'e2', cardIds: ['c2'] });
      const r = run([a, b], [expense()]).lines;
      expect(r.map((l) => l.verdict)).toEqual(['unregistered', 'wrong_card']);
    });

    it('con otro nombre exige el valor exacto, y lo dice', () => {
      const e = statement([line({ amount: 200_000 })]);
      const other = (amount: number) =>
        one(e, [expense({ description: 'Gasolina', amount })]);
      expect(other(200_000)).toMatchObject({
        verdict: 'matches',
        amountOnly: true,
      });
      expect(other(199_000).verdict).toBe('unregistered');
      expect(one(e, [expense({ amount: 199_000 })])).toMatchObject({
        verdict: 'matches',
        amountOnly: false,
      });
    });

    it('la categoría no es el nombre', () => {
      const e = statement([line({ description: 'Mercadolibre' })]);
      const g = expense({ description: 'Frutas', amount: 60_000 });
      expect(one(e, [g]).verdict).toBe('unregistered');
    });
  });

  it('un gasto igual con otro nombre no es un repetido', () => {
    const e = statement([line()]);
    const dinner = expense({ description: 'Cena con amigos' });
    const r = run([e], [expense(), dinner]).leftovers;
    expect(r).toMatchObject([{ type: 'not_charged', twin: null }]);
  });

  it('una compra a cuotas con el valor mal escrito', () => {
    const l = line({ amount: 1_200_000, installment: 1, installments: 12 });
    const r = run([statement([l])], [expense({ amount: 1_250_000 })]);
    expect(r.lines[0].verdict).toBe('different_amount');
    expect(r.leftovers).toEqual([]);
  });

  it('un interés raro no tapa la tarjeta equivocada', () => {
    const e = statement([line({ interest: 900 })]);
    const r = one(e, [expense({ creditCardId: 'c2' })]);
    expect(r.verdict).toBe('wrong_card');
    expect(r.alerts[0].type).toBe('high_interest');
  });

  it('dos pagos iguales necesitan dos gastos', () => {
    const p = line({ type: 'payment', amount: 80_000 });
    const e = statement([p, p], { paymentCategoryId: 'kp' });
    const g = expense({ amount: 80_000, categoryId: 'kp', method: 'debit' });
    const r = run([e], [g]).lines;
    expect(r.map((l) => l.expenses.length).sort()).toEqual([0, 1]);
  });
});

describe('rechazar el gasto asignado', () => {
  const e = statement([line()]);
  const decideWith = (
    decision: 'is_match' | 'not_match',
    g: RegisteredExpense,
    line: 'correct' | 'disputed' | null = null
  ) =>
    reconcile({
      statements: [e],
      expenses: [g],
      historyStart: '2026-01-01',
      decisions: [
        { statementId: e.id, key: pairKey(e.lines[0].key, g.id), decision },
        ...(line
          ? [{ statementId: e.id, key: e.lines[0].key, decision: line }]
          : []),
      ],
    }).lines[0];
  const other = expense({ description: 'Gasolina Terpel Centro', store: null });

  it('un gasto con otro nombre vuelve a quedar por aclarar', () => {
    expect(one(e, [other]).amountOnly).toBe(true);
    const l = decideWith('not_match', other);
    expect(l.verdict).toBe('unregistered');
    expect(l.decision).toBeNull();
    expect(isPending(l)).toBe(true);
  });

  it('el rechazo sigue en pie al reclamar o ignorar el cobro', () => {
    for (const d of ['disputed', 'correct'] as const) {
      expect(decideWith('not_match', other, d)).toMatchObject({
        expenses: [],
        decision: d,
      });
    }
  });

  it('confirmado, deja de preguntarse', () => {
    expect(decideWith('is_match', other)).toMatchObject({
      verdict: 'matches',
      amountOnly: false,
    });
  });

  it.each([
    ['en efectivo', { method: 'cash', creditCardId: null }],
    ['cinco días después', { date: '2026-11-15' }],
  ])('propone el gasto del mismo valor %s, y no lo da por sobrante', (_, x) => {
    const g = expense({ description: 'Mercado', ...x });
    const r = run([e], [g]);
    expect(r.lines[0]).toMatchObject({
      verdict: 'unregistered',
      candidate: g,
    });
    expect(r.leftovers).toEqual([]);
    const no = decideWith('not_match', g);
    expect(no.candidate).toBeNull();
  });
});

describe('devoluciones', () => {
  const refund = (x: Partial<ReturnType<typeof line>> = {}) =>
    line({ type: 'refund', date: '2026-11-15', principal: 0, ...x });

  it('la compra devuelta y sin registrar deja de estar por aclarar', () => {
    const [bought, returned] = run([statement([line(), refund()])], []).lines;
    expect(bought).toMatchObject({ verdict: 'matches', expenses: [] });
    expect(bought.alerts[0].text).toContain('devolvió');
    expect(isPending(bought)).toBe(false);
    expect(returned.verdict).toBe('refund');
    expect(isPending(returned)).toBe(false);
  });

  it('nunca pide registrarla como un pago', () => {
    const e = statement([refund()], { paymentCategoryId: 'k9' });
    expect(one(e, []).alerts).toEqual([]);
  });

  it('avisa si el gasto devuelto sigue registrado', () => {
    const [bought, returned] = run(
      [statement([line(), refund()])],
      [expense()]
    ).lines;
    expect(bought.verdict).toBe('matches');
    expect(returned.alerts.map((a) => a.type)).toEqual(['refunded_expense']);
  });

  it('de un cobro doble, devuelven el que sobraba', () => {
    const r = run([statement([line(), line(), refund()])], [expense()]).lines;
    expect(r.filter(isPending)).toEqual([]);
    expect(r[2].alerts).toEqual([]);
  });

  it('dos cobros y una devolución: el que queda no es doble', () => {
    const r = run([statement([line(), line(), refund()])], []).lines;
    expect(r.map((l) => l.verdict).sort()).toEqual([
      'matches',
      'refund',
      'unregistered',
    ]);
  });

  it.each([
    ['otro valor', { amount: 49_000 }],
    ['otro comercio', { description: 'Librería Faro' }],
    ['antes de la compra', { date: '2026-11-09' }],
  ])('no la empareja con %s', (_n, x) => {
    const [bought] = run([statement([line(), refund(x)])], []).lines;
    expect(bought.verdict).toBe('unregistered');
  });

  it('un reverso sin nombre solo vale si hay una candidata', () => {
    const anonymous = refund({ description: 'REVERSO' });
    const other = line({ description: 'Librería Faro' });
    expect(run([statement([line(), anonymous])], []).lines[0].verdict).toBe(
      'matches'
    );
    expect(
      run([statement([line(), other, anonymous])], []).lines[0].verdict
    ).toBe('unregistered');
  });
});

describe('cobros nuevos del banco', () => {
  const fee = line({
    type: 'fee',
    fee: 'handling_fee',
    description: 'Cuota de manejo',
    amount: 20_000,
    installment: null,
    installments: null,
  });
  const withPrevious = (
    previous: ReturnType<typeof statement>['lines'][],
    decision?: 'correct'
  ) => {
    const e = statement([fee]);
    return reconcile({
      statements: [e],
      expenses: [],
      historyStart: '2026-01-01',
      decisions: decision
        ? [{ statementId: e.id, key: e.lines[0].key, decision }]
        : [],
      previous: { [e.id]: previous },
    }).lines[0];
  };

  it('espera respuesta si antes no lo cobraban, hasta que la das', () => {
    const l = withPrevious([[]]);
    expect(l.verdict).toBe('bank_fee');
    expect(isNewFee(l)).toBe(true);
    expect(isPending(l)).toBe(true);
    expect(isPending(withPrevious([[]], 'correct'))).toBe(false);
  });

  it('no pregunta por lo de siempre ni sin extractos anteriores', () => {
    expect(isPending(withPrevious([statement([fee]).lines]))).toBe(false);
    expect(isPending(withPrevious([]))).toBe(false);
  });
});

describe('método de pago equivocado', () => {
  const e = statement([line()]);
  const confirmed = (g: RegisteredExpense) =>
    reconcile({
      statements: [e],
      expenses: [g],
      historyStart: '2026-01-01',
      decisions: [
        {
          statementId: e.id,
          key: pairKey(e.lines[0].key, g.id),
          decision: 'is_match',
        },
      ],
    }).lines[0];

  it.each([
    ['efectivo', { method: 'cash', creditCardId: null }],
    ['débito', { method: 'debit', creditCardId: null }],
  ])(
    'un gasto en %s con el mismo nombre no es una tarjeta equivocada',
    (_n, x) => {
      const g = expense(x);
      const l = one(e, [g]);
      expect(l.verdict).toBe('wrong_payment_method');
      expect(l.expenses).toEqual([g]);
      expect(isPending(l)).toBe(true);
    }
  );

  it('un gasto a crédito en otra tarjeta sigue siendo tarjeta equivocada', () => {
    const g = expense({ creditCardId: 'c2' });
    const l = one(e, [g]);
    expect(l.verdict).toBe('wrong_card');
    expect(l.expenses).toEqual([g]);
    expect(isPending(l)).toBe(true);
  });

  it('un gasto a crédito sin tarjeta sigue siendo tarjeta equivocada', () => {
    const g = expense({ creditCardId: null });
    expect(one(e, [g]).verdict).toBe('wrong_card');
  });

  it('un par confirmado a crédito en otra tarjeta es tarjeta equivocada', () => {
    const g = expense({
      description: 'Gasolina Terpel Centro',
      store: null,
      creditCardId: 'c2',
    });
    const l = confirmed(g);
    expect(l.verdict).toBe('wrong_card');
    expect(l.expenses).toEqual([g]);
  });

  it('un par confirmado que no es a crédito es método de pago equivocado', () => {
    const g = expense({
      description: 'Gasolina Terpel Centro',
      store: null,
      method: 'cash',
      creditCardId: null,
    });
    const l = confirmed(g);
    expect(l.verdict).toBe('wrong_payment_method');
    expect(l.expenses).toEqual([g]);
    expect(isPending(l)).toBe(true);
  });

  it('una decisión sobre la línea la cierra', () => {
    const g = expense({ method: 'cash', creditCardId: null });
    const l = reconcile({
      statements: [e],
      expenses: [g],
      historyStart: '2026-01-01',
      decisions: [
        { statementId: e.id, key: e.lines[0].key, decision: 'disputed' },
      ],
    }).lines[0];
    expect(l.verdict).toBe('wrong_payment_method');
    expect(isPending(l)).toBe(false);
  });
});
