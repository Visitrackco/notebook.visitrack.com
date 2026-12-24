import { Injectable } from '@angular/core';

import { BaseRepository } from './base.repository';

/**
 * Una fila de la bitácora de estados de una actividad (store `ChangeLog`).
 *
 * Misma forma que la de la app (`ChangeLog` de SQLite): viaja tal cual a
 * `/createChangeLog`, que la guarda en el `ChangesLog` de Visitrack.
 */
export interface ChangeLogRow {
  ID?: number;
  CompanyID: string;
  /** El de esta fila (el servidor no la repite si llega dos veces). */
  GUID: string;
  /** El GUID de la actividad. */
  AnswerID: string;
  /** El estado anterior del ciclo (`StatusID`). */
  Old: string;
  /** El nuevo: `'4'` = eliminada en el equipo; `'5'` = consigna recibida. */
  New: string;
  Entity: '9';
  UserID: string;
  IsDeleted: '0';
  /** `'0'` mientras no llegue a Visitrack. */
  SyncOn: '0' | '1';
  /** UTC, `aaaa-mm-ddThh:mm:ss`. */
  Date: string;
}

@Injectable({ providedIn: 'root' })
export class ChangeLogRepository extends BaseRepository<ChangeLogRow> {
  protected readonly storeName = 'ChangeLog';

  /** Lo de una actividad, del más nuevo al más viejo. */
  async deLaActividad(answerGuid: string): Promise<ChangeLogRow[]> {
    const filas = await this.query({ index: 'byAnswerID', range: answerGuid });
    return filas.sort((a, b) => (b.ID ?? 0) - (a.ID ?? 0));
  }

  /** Lo que falta por subir de un usuario, en el orden en que pasó. */
  async pendientes(userId: string): Promise<ChangeLogRow[]> {
    const filas = await this.query({ index: 'byUserID', range: userId, filter: (f) => f.SyncOn !== '1' });
    return filas.sort((a, b) => (a.ID ?? 0) - (b.ID ?? 0));
  }
}
