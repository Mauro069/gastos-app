-- Necesidad del gasto: independiente de `fijo` (si se repite todos los meses).
-- NULL = se usa el default por categoría definido en src/utils/gastos.ts
alter table public.gastos
  add column if not exists necesidad text
  check (necesidad in ('necesario', 'prescindible'));
