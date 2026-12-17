import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  StatementPicker,
  UploadList,
  useUploads,
  type CardMismatch,
  type UploadOptions,
  type UploadResult,
} from '../upload-statements';

const CARD_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const MISMATCH = {
  code: 'card_mismatch',
  error:
    'Este extracto es de la tarjeta ···1111, no de ···2222. ¿Asociarlo a esta tarjeta?',
  bank: 'nu',
  lastFour: '1111',
  expectedLastFour: '2222',
};
const SAVED: UploadResult = {
  id: 's1',
  bank: 'nu',
  lastFour: '1111',
  minimumPayment: 50_000,
  lines: 3,
  matches: true,
  replaced: false,
  month: 11,
  year: 2026,
  cutoff: '2026-11-19',
  totalBalance: 1_250_000,
  totalBalanceSource: 'printed',
};

const answer = (status: number, body: unknown) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve(body),
  });
const fetchMock = jest.fn();
const sent = (call: number) =>
  Object.fromEntries(
    Array.from((fetchMock.mock.calls[call][1].body as FormData).entries()).map(
      ([key, value]) => [key, value instanceof File ? value.name : value]
    )
  );

let uploadsRef: ReturnType<typeof useUploads>;
function Harness({ options }: { options?: UploadOptions }) {
  const uploads = useUploads(() => {}, options);
  uploadsRef = uploads;
  return (
    <>
      <StatementPicker uploads={uploads} compact />
      <UploadList
        uploads={uploads}
        currentMonth={null}
        onMonthChange={() => null}
      />
    </>
  );
}

const pick = async (name = 'extracto.pdf') => {
  const file = new File(['%PDF-1.7 x'], name, { type: 'application/pdf' });
  await userEvent.upload(screen.getByTestId('statement-files'), file);
  return file;
};

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe('useUploads con tarjeta esperada', () => {
  it('manda expectedCardId como campo del formulario', async () => {
    fetchMock.mockReturnValue(answer(201, SAVED));
    render(<Harness options={{ expectedCardId: CARD_ID }} />);
    await pick();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls[0][0]).toBe('/api/card-statements/upload');
    expect(sent(0)).toEqual({
      file: 'extracto.pdf',
      expectedCardId: CARD_ID,
    });
  });

  it('sin expectedCardId solo manda el archivo, como en Conciliación', async () => {
    fetchMock.mockReturnValue(answer(201, SAVED));
    render(<Harness />);
    await pick();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(sent(0)).toEqual({ file: 'extracto.pdf' });
    expect(await screen.findByText(/3 movimientos, suma exacta/)).toBeTruthy();
  });

  it('avisa cada resultado guardado con onResult', async () => {
    fetchMock.mockReturnValue(answer(201, SAVED));
    const onResult = jest.fn();
    render(<Harness options={{ expectedCardId: CARD_ID, onResult }} />);
    await pick();
    await waitFor(() => expect(onResult).toHaveBeenCalledTimes(1));
    expect(onResult).toHaveBeenCalledWith(SAVED);
  });

  it('un 409 card_mismatch llama onMismatch con el archivo y la clave en memoria', async () => {
    fetchMock.mockReturnValueOnce(answer(422, { code: 'needs_password' }));
    fetchMock.mockReturnValueOnce(answer(409, MISMATCH));
    const onMismatch = jest.fn();
    render(<Harness options={{ expectedCardId: CARD_ID, onMismatch }} />);
    const file = await pick();
    const input = await screen.findByLabelText('Clave de extracto.pdf');
    await userEvent.type(input, 'secreta');
    await userEvent.click(screen.getByRole('button', { name: 'Abrir' }));
    await waitFor(() => expect(onMismatch).toHaveBeenCalledTimes(1));
    const mismatch: CardMismatch = onMismatch.mock.calls[0][0];
    expect(mismatch.file).toBe(file);
    expect(mismatch).toEqual({
      uploadId: expect.any(Number),
      file,
      password: 'secreta',
      bank: 'nu',
      lastFour: '1111',
      expectedLastFour: '2222',
    });
    expect(sent(1)).toEqual({
      file: 'extracto.pdf',
      password: 'secreta',
      expectedCardId: CARD_ID,
    });
  });

  it('asociar vuelve a enviar el mismo archivo con confirmCardId', async () => {
    fetchMock.mockReturnValueOnce(answer(409, MISMATCH));
    fetchMock.mockReturnValueOnce(answer(201, SAVED));
    const onMismatch = jest.fn();
    const onResult = jest.fn();
    render(
      <Harness options={{ expectedCardId: CARD_ID, onMismatch, onResult }} />
    );
    await pick();
    await waitFor(() => expect(onMismatch).toHaveBeenCalledTimes(1));
    await act(async () => {
      await uploadsRef.associate(onMismatch.mock.calls[0][0], CARD_ID);
    });
    expect(sent(1)).toEqual({
      file: 'extracto.pdf',
      expectedCardId: CARD_ID,
      confirmCardId: CARD_ID,
    });
    expect(onResult).toHaveBeenCalledWith(SAVED);
  });

  it('descartar el desajuste no envía nada más', async () => {
    fetchMock.mockReturnValueOnce(answer(409, MISMATCH));
    const onMismatch = jest.fn();
    render(<Harness options={{ expectedCardId: CARD_ID, onMismatch }} />);
    await pick();
    await waitFor(() => expect(onMismatch).toHaveBeenCalledTimes(1));
    act(() => uploadsRef.dismiss(onMismatch.mock.calls[0][0]));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(uploadsRef.uploads).toEqual([]);
  });
});
