import { describe, expect, it } from 'vitest';

import { FormEngine } from './form-engine';

/**
 * El campo de consecutivo (`def` `frmConsecutive`): antes salía la clave
 * escrita en el campo, también en los enlaces públicos (QA, 26-dic-2026).
 */
describe('Campo de consecutivo', () => {
  const preguntas = [
    {
      id: 'p1',
      fty: 'page',
      fie: [
        { id: 'c1', fty: 'text', lab: 'Consecutivo', def: 'frmConsecutive' },
        { id: 't1', fty: 'text', lab: 'Texto', def: 'Hola' },
      ],
    },
  ];

  it('una actividad nueva lo deja vacío, nunca con la clave', () => {
    const motor = new FormEngine({ questions: preguntas, answers: [] });

    expect(motor.valueOf('c1') ?? '').toBe('');
    expect(motor.valueOf('t1')).toBe('Hola');
  });

  it('con el consecutivo de la actividad, lo pone', () => {
    const motor = new FormEngine({ questions: preguntas, answers: [], consecutivo: 'OT-0042' });

    expect(motor.valueOf('c1')).toBe('OT-0042');
  });
});
