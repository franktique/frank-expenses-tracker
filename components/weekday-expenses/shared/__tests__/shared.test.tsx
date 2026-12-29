import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LoadState } from '@/components/weekday-expenses/shared/load-state';
import { NoticesBlock } from '@/components/weekday-expenses/shared/notices-block';

describe('NoticesBlock', () => {
  it('renders nothing without notices', () => {
    const { container } = render(<NoticesBlock notices={[]} />);

    expect(container).toBeEmptyDOMElement();
  });

  it('shows a single notice in full', () => {
    const { container } = render(<NoticesBlock notices={['Aviso uno.']} />);

    expect(container).toHaveTextContent(/^Aviso uno\.$/);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('folds two or more notices until asked', async () => {
    const user = userEvent.setup();
    render(<NoticesBlock notices={['Aviso uno.', 'Aviso dos.']} />);
    const trigger = screen.getByRole('button', { name: '2 avisos' });

    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Aviso uno.')).not.toBeInTheDocument();

    await user.click(trigger);

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(
      screen.getAllByRole('listitem').map((item) => item.textContent)
    ).toEqual(['Aviso uno.', 'Aviso dos.']);
  });
});

describe('LoadState', () => {
  it('announces the loading', () => {
    render(<LoadState status="loading" />);

    expect(screen.getByRole('status')).toHaveTextContent(/^Cargando gastos…$/);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('announces the error and offers to retry', async () => {
    const user = userEvent.setup();
    const onRetry = jest.fn();
    render(<LoadState status="error" onRetry={onRetry} />);

    expect(screen.getByRole('alert')).toHaveTextContent(
      /^No se pudieron cargar los gastos$/
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(onRetry.mock.calls).toHaveLength(1);
  });
});
