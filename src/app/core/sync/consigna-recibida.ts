import { DispatchStatus } from '../models/entities.model';

/**
 * Una consigna que llega por primera vez a este navegador queda **recibida**.
 *
 * Es la misma regla de la app (`DBProvider.estadoAlRecibir`): al bajar una
 * actividad que no estaba aquí se guarda con el estado «Received» de su
 * compañía y se anota en la bitácora un `5`. Esa fila sube por
 * `/createChangeLog` y el servidor (`marcarConsignaRecibida` en cloud-server)
 * deja el `StatusID → 5` en su `ChangesLog` y, si su estado sigue siendo uno
 * anterior, la pasa a «Received». Una sola vez: lo que ya estaba no se anota.
 */

/** El ciclo de la actividad (`StatusID`) cuando la recibe el equipo. */
export const RECIBIDA_EN_EL_EQUIPO = '5';

/** Estados base que aún no son «recibida»: Created (1), Assigned (2) y Open (5). */
export const BASES_ANTES_DE_RECIBIR: ReadonlySet<number> = new Set([1, 2, 5]);

/** El estado base «Received». */
export const BASE_RECIBIDA = 6;

export type EstadoParaRecibir = Pick<DispatchStatus, 'DispatchID' | 'CompanyID' | 'BaseStatusID' | 'Name'> & {
  IsDeleted?: number;
};

/**
 * Con qué estado se guarda una consigna que baja por primera vez.
 *
 * - `null`: no se marca recibida. No trae estado, o el que trae ya pasó de
 *   Created / Assigned / Open (completada, cancelada, en progreso...).
 * - Si no, el estado con el que se guarda: el «Received» de su compañía (el
 *   que se llama `Received` o, si no, el primero de base 6). Si los estados
 *   aún no están en el navegador, el mismo que traía: decide el servidor.
 */
export function estadoAlRecibir(estado: unknown, estados: readonly EstadoParaRecibir[]): string | null {
  const actual = String(estado ?? '').trim();
  if (!actual || actual === 'null' || actual === '0') return null;

  const suyo = estados.find((s) => String(s.DispatchID) === actual);
  if (!suyo) return actual;
  if (!BASES_ANTES_DE_RECIBIR.has(Number(suyo.BaseStatusID))) return null;

  const recibidos = estados
    .filter(
      (s) =>
        Number(s.CompanyID) === Number(suyo.CompanyID) &&
        Number(s.BaseStatusID) === BASE_RECIBIDA &&
        Number(s.IsDeleted ?? 0) !== 1,
    )
    .sort((a, b) => Number(b.Name === 'Received') - Number(a.Name === 'Received') || Number(a.DispatchID) - Number(b.DispatchID));

  return recibidos.length ? String(recibidos[0].DispatchID) : actual;
}
