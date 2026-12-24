import { Injectable, inject } from '@angular/core';

import { ChangeLogRepository, ChangeLogRow } from '../repositories/change-log.repository';
import { SurveyAnswerRepository } from '../repositories/survey-answer.repository';
import { AuthService } from '../services/auth.service';
import { nuevoGuid } from '../../shared/utils/guid';
import { UploadApiService } from './upload-api.service';

/** El ciclo de la actividad en el equipo: eliminada por el usuario. */
export const ELIMINADA_EN_EL_EQUIPO = '4';

/**
 * La bitácora de estados de las actividades (el `ChangesLog` de Visitrack).
 *
 * Anota dos cosas:
 *
 * - que el usuario **eliminó** una actividad que ya había llegado a Visitrack.
 *   Un borrador que nunca subió no se anota: para el servidor nunca existió. Es
 *   la misma regla de la app (`_deleteSurveysAnswers`).
 * - que una consigna nueva **llegó** a este navegador (`5`, ver
 *   `consigna-recibida.ts`): el servidor la pasa a «Received».
 *
 * La fila se guarda primero en el equipo y se sube después —enseguida si hay
 * conexión, y si no en la siguiente corrida de la cola—, así que un borrado sin
 * cobertura tampoco se pierde.
 */
@Injectable({ providedIn: 'root' })
export class ChangeLogService {
  private readonly filas = inject(ChangeLogRepository);
  private readonly answers = inject(SurveyAnswerRepository);
  private readonly api = inject(UploadApiService);
  private readonly auth = inject(AuthService);

  private enviando: Promise<number> | null = null;

  /** Anota un cambio del ciclo de la actividad. */
  async anotar(answerGuid: string, nuevo: string): Promise<void> {
    const user = this.auth.currentUser();
    if (!user || !answerGuid) return;

    const ultima = (await this.filas.deLaActividad(answerGuid))[0];
    const fila: ChangeLogRow = {
      CompanyID: String(user.CompanyID ?? ''),
      GUID: nuevoGuid(),
      AnswerID: answerGuid,
      Old: ultima?.New ?? '0',
      New: nuevo,
      Entity: '9',
      UserID: String(user.UserID),
      IsDeleted: '0',
      SyncOn: '0',
      Date: new Date().toISOString().slice(0, 19),
    };
    await this.filas.add(fila);
  }

  /**
   * Sube lo pendiente. Si ya hay una subida en marcha, espera esa.
   *
   * @returns cuántas filas llegaron.
   */
  enviarPendientes(): Promise<number> {
    if (!this.enviando) {
      this.enviando = this.enviar().finally(() => (this.enviando = null));
    }
    return this.enviando;
  }

  private async enviar(): Promise<number> {
    const user = this.auth.currentUser();
    if (!user) return 0;

    let llegaron = 0;
    for (const fila of await this.filas.pendientes(String(user.UserID))) {
      const r = await this.api.createChangeLog({ ...fila } as Record<string, unknown>);
      if (!r.ok) continue; // Sin red o el servidor falló: en la próxima corrida.

      /*
       * `aceptada = false` es que Visitrack no tiene esa actividad: no hay
       * nada que anotarle y reintentar no lo cambia. Se da por cerrada igual.
       */
      if (fila.ID != null) await this.filas.update(fila.ID, { SyncOn: '1' });
      if (r.aceptada) llegaron++;

      // Con el borrado ya en Visitrack, la actividad marcada sobra en el equipo.
      if (fila.New === ELIMINADA_EN_EL_EQUIPO) await this.olvidar(fila.AnswerID);
    }
    return llegaron;
  }

  /** Quita del equipo la actividad eliminada y su bitácora. */
  private async olvidar(answerGuid: string): Promise<void> {
    const answer = await this.answers.getByIndex('byGUID', answerGuid).catch(() => null);
    if (answer?.ID != null && answer.IsDelete === '1') await this.answers.delete(answer.ID);
    await this.filas.deleteWhere({ index: 'byAnswerID', range: answerGuid });
  }
}
