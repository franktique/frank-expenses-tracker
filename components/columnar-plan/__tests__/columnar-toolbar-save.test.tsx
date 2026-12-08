import { render, screen } from '@testing-library/react';
import { ColumnarToolbar } from '@/components/columnar-plan/columnar-toolbar';
import { MONTHS } from './fixtures';

const base = {
  name: 'Plan',
  initialBalanceCents: 0,
  startMonthKey: MONTHS[0],
  monthCount: MONTHS.length,
  firstNegativeMonthKey: null,
  onSetInitialBalance: jest.fn(),
  onAddMonth: jest.fn(),
  onPrependMonth: jest.fn(),
  onAddYear: jest.fn(),
  onDeleteMonth: jest.fn(),
  onJumpToMonth: jest.fn(),
};

describe('ColumnarToolbar estado de guardado', () => {
  it('error reintentable dice "reintentando"', () => {
    render(<ColumnarToolbar {...base} saveStatus="error" />);
    expect(screen.getByTestId('save-status')).toHaveTextContent('reintentando');
  });

  it('error rechazado por el servidor no dice "reintentando" (T120c)', () => {
    render(<ColumnarToolbar {...base} saveStatus="error" saveRejected />);
    expect(screen.getByTestId('save-status')).not.toHaveTextContent(
      'reintentando'
    );
    expect(screen.getByTestId('save-status')).toHaveTextContent(
      'No se pudo guardar'
    );
  });
});
