import { describe, expect, it } from 'vitest';

import { firstAllowedDay, HISTORY_MAX_MONTHS } from './activity-history.api';

describe('Buscar actividades: tope de meses', () => {
  it('son seis meses', () => {
    expect(HISTORY_MAX_MONTHS).toBe(6);
  });

  it('el primer día permitido es hoy menos seis meses', () => {
    expect(firstAllowedDay(new Date(2026, 11, 1))).toBe('2026-06-01');
  });

  it('cruza el año hacia atrás', () => {
    expect(firstAllowedDay(new Date(2026, 2, 15))).toBe('2025-09-15');
  });
});
