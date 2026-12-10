// Palabras que aparecen en muchos comercios y no identifican a ninguno.
const COMMON_WORDS = new Set([
  'compra',
  'compras',
  'nacional',
  'tienda',
  'tiendas',
  'plaza',
  'com',
  'sas',
  'calle',
  'centro',
  'este',
  'pago',
  'del',
  'las',
  'los',
  'una',
  'por',
  'con',
  'para',
  'sub',
  'subscription',
]);

// Los bancos cierran el nombre del comercio con el municipio, a veces cortado.
const CITIES =
  'bogota medellin cali barranquilla cartagena bucaramanga cucuta pereira manizales armenia ibague neiva pasto popayan villavicencio monteria valledupar tunja soacha chia cota cajica zipaquira facatativa funza madrid mosquera envigado itagui bello sabaneta rionegro palmira floridablanca'.split(
    ' '
  );
const isCity = (p: string) =>
  CITIES.some((m) => m === p || (p.length >= 5 && m.startsWith(p)));

export function words(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(
      (p) =>
        (p.length >= 3 || /^[a-z]\d$/.test(p)) &&
        !COMMON_WORDS.has(p) &&
        !isCity(p)
    );
}

const alike = (a: string, b: string) =>
  a === b ||
  (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)));

/** 0 a 1: qué tanto del nombre más corto aparece en el otro. */
export function similarity(a: string, b: string): number {
  const pa = words(a);
  const pb = words(b);
  if (!pa.length || !pb.length) return 0;
  const [short, long] = pa.length <= pb.length ? [pa, pb] : [pb, pa];
  return (
    short.filter((x) => long.some((y) => alike(x, y))).length / short.length
  );
}
