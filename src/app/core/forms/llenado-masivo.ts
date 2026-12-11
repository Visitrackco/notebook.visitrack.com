import { Campo, Regla } from './flujo-modelo';
import { comoLoGuarda, comoTexto, datoDelOrigen } from './flujo-motor';
import { AnswerField, FieldValue, FormField } from './form-schema';
import { InheritedSource, inheritsDefault, resolveInheritedDefault } from './inherited-defaults';
import { MasterDetailRow } from './master-detail';

/** Lo que hace falta para repetir una fila en otro ítem. */
export interface LlenadoMasivo {
  /** La fila que se llenó. */
  base: MasterDetailRow;
  /** La fila recién creada, vacía, del otro ítem. */
  otra: MasterDetailRow;
  /** Los campos del formulario de la fila. */
  campos: FormField[];
  /** Las reglas del flujo, y con qué nombres llaman a esta tabla. */
  reglas: Regla[];
  tabla: string[];
  /** Los campos que no se pueden repetir entre filas: quedan por responder. */
  vacios: Set<string>;
}

/**
 * Lo respondido en una fila, llevado a la de otro ítem.
 *
 * Gemela de `filaDelLlenadoMasivo` en la app. Todas quedan con lo mismo menos
 * lo que cada una hereda de **su** ítem: si en la primera ese dato sigue siendo
 * el heredado, en las demás va el suyo; si se cambió a mano, va lo que se puso.
 */
export function filaDelLlenadoMasivo(x: LlenadoMasivo): MasterDetailRow {
  const fila = structuredClone(x.base);
  const deLaBase = origenDe(x.base);
  const deLaOtra = origenDe(x.otra);
  const titulos = new Map<string, string>();
  const JSONValues: AnswerField[] = x.otra.JSONValues.filter((v) => v.id === 'name');

  for (const dato of fila.JSONValues) {
    if (dato.id === 'name' || x.vacios.has(dato.id)) continue;

    const campo = x.campos.find((c) => c.id === dato.id);
    if (campo) {
      const def: Campo = { apiId: campo.id, fty: campo.fty, opt: campo.opt as Campo['opt'] };
      const apiId = (campo.apiId ?? '').toString().trim() || campo.id;
      const pares: [unknown, unknown][] = [];

      if (inheritsDefault(campo)) {
        pares.push([
          resolveInheritedDefault(campo, deLaBase as InheritedSource),
          resolveInheritedDefault(campo, deLaOtra as InheritedSource),
        ]);
      }

      for (const regla of x.reglas) {
        if ((regla.ambito ?? 'actividad') !== 'fila') continue;
        if (regla.md && !x.tabla.includes(regla.md)) continue;

        for (const a of [...(regla.entonces ?? []), ...(regla.sino ?? [])]) {
          if (a.accion !== 'heredar' || a.campo !== apiId) continue;
          const que = String(a.valor ?? '');
          pares.push([datoDelOrigen(deLaBase, que), datoDelOrigen(deLaOtra, que)]);
        }
      }

      const tenia = comoTexto(dato.val, def);
      const par = pares.find(([suyo]) => comoTexto(comoLoGuarda(suyo, def) ?? suyo, def) === tenia);

      if (par) {
        const nuevo = comoLoGuarda(par[1] ?? '', def) ?? '';
        dato.val = nuevo as FieldValue;
        titulos.set(campo.lab, comoTexto(nuevo, def));
      }
    }

    JSONValues.push(dato);
  }

  return {
    ...x.otra,
    JSONValues,
    JSONTitle: fila.JSONTitle.map((t) =>
      t.lab === '[DEF]' ? { ...t, val: x.otra.Name } : { ...t, val: titulos.get(t.lab) ?? t.val },
    ),
  };
}

function origenDe(fila: MasterDetailRow): Record<string, unknown> {
  return {
    Name: fila.Name,
    itemsInfo: fila.itemsInfo,
    LocationInfo: fila.LocationInfo,
    AssetInfo: fila.AssetInfo,
  };
}
