// Palabras que aparecen en muchos comercios y no identifican a ninguno.
const COMUNES = new Set([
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
const MUNICIPIOS =
  'bogota medellin cali barranquilla cartagena bucaramanga cucuta pereira manizales armenia ibague neiva pasto popayan villavicencio monteria valledupar tunja soacha chia cota cajica zipaquira facatativa funza madrid mosquera envigado itagui bello sabaneta rionegro palmira floridablanca'.split(
    ' '
  );
const esMunicipio = (p: string) =>
  MUNICIPIOS.some((m) => m === p || (p.length >= 5 && m.startsWith(p)));

export function palabras(texto: string): string[] {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(
      (p) =>
        (p.length >= 3 || /^[a-z]\d$/.test(p)) &&
        !COMUNES.has(p) &&
        !esMunicipio(p)
    );
}

const parecidas = (a: string, b: string) =>
  a === b ||
  (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)));

/** 0 a 1: qué tanto del nombre más corto aparece en el otro. */
export function similitud(a: string, b: string): number {
  const pa = palabras(a);
  const pb = palabras(b);
  if (!pa.length || !pb.length) return 0;
  const [corta, larga] = pa.length <= pb.length ? [pa, pb] : [pb, pa];
  return (
    corta.filter((x) => larga.some((y) => parecidas(x, y))).length /
    corta.length
  );
}
