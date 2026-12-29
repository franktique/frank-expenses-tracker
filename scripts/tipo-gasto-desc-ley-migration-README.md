# Tipo de gasto "Desc ley"

Adds `DL` (Desc ley) to the values allowed in `categories.tipo_gasto`.

Run once, with a session cookie (see `docs/fix-protect-routes.md`):

```bash
curl -X POST -b cookies.txt http://localhost:3000/api/migrate-tipo-gasto-desc-ley
```

Rollback: `scripts/rollback-tipo-gasto-desc-ley-migration.sql`. Categories
marked `DL` become unclassified.
