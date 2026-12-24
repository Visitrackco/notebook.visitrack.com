import { describe, expect, it } from 'vitest';

import { estadoAlRecibir } from './consigna-recibida';

/** Parte del catálogo de la compañía de pruebas (1782). */
const catalogo = [
  { DispatchID: 13542, CompanyID: 1782, Name: 'NUEVO', BaseStatusID: 1 },
  { DispatchID: 13546, CompanyID: 1782, Name: 'ASIGNADOA USUARIO', BaseStatusID: 2 },
  { DispatchID: 13547, CompanyID: 1782, Name: 'Completado', BaseStatusID: 3 },
  { DispatchID: 13549, CompanyID: 1782, Name: 'Open', BaseStatusID: 5 },
  { DispatchID: 14084, CompanyID: 1782, Name: 'Entregado al supervisor', BaseStatusID: 6 },
  { DispatchID: 13550, CompanyID: 1782, Name: 'Received', BaseStatusID: 6 },
  { DispatchID: 13552, CompanyID: 1782, Name: 'En progreso', BaseStatusID: 8 },
];

describe('consigna recibida', () => {
  it('Created, Assigned u Open pasan al «Received» de la compañía', () => {
    expect(estadoAlRecibir(13542, catalogo)).toBe('13550');
    expect(estadoAlRecibir('13546', catalogo)).toBe('13550');
    expect(estadoAlRecibir(13549, catalogo)).toBe('13550');
  });

  it('sin uno llamado Received, el primero de base 6', () => {
    const sinReceived = catalogo.filter((s) => s.Name !== 'Received');
    expect(estadoAlRecibir(13546, sinReceived)).toBe('14084');
  });

  it('un estado posterior no se marca', () => {
    expect(estadoAlRecibir(13547, catalogo)).toBeNull();
    expect(estadoAlRecibir(13552, catalogo)).toBeNull();
    expect(estadoAlRecibir(13550, catalogo)).toBeNull();
  });

  it('sin estado no se marca', () => {
    expect(estadoAlRecibir(null, catalogo)).toBeNull();
    expect(estadoAlRecibir('', catalogo)).toBeNull();
    expect(estadoAlRecibir(0, catalogo)).toBeNull();
  });

  it('sin el catálogo en el navegador conserva el estado y decide el servidor', () => {
    expect(estadoAlRecibir(13546, [])).toBe('13546');
  });
});
