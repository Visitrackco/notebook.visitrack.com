import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { traducir } from '../i18n/idioma.service';

import { ANSWER_STATE } from '../models/activity.model';
import { SurveyAnswer } from '../models/entities.model';
import { BinaryResourceRepository } from '../repositories/binary.repository';
import { SurveyAnswerRepository } from '../repositories/survey-answer.repository';
import { ActivityService, ConsistencyIssue } from '../services/activity.service';
import { AuthService } from '../services/auth.service';
import { ConnectivityService } from '../services/connectivity.service';
import { DespachoService } from '../services/despacho.service';
import { NotifyService } from '../services/notify.service';
import { AnswerSubmitService } from './answer-submit.service';
import { ChangeLogService } from './change-log.service';
import { BinaryUploadService } from './binary-upload.service';
import { EntityUploadService } from './entity-upload.service';
import { BinaryVerifyService } from './binary-verify.service';
import { DataRevisionService } from './data-revision.service';
import { BrillantexMailService } from '../rules/brillantex-mail.service';

/** Una actividad esperando salir, con el detalle de por qué. */
export interface PendingActivity {
  answer: SurveyAnswer;
  /** Archivos que impiden enviarla. */
  blockingFiles: number;
  /** Archivos que tiene en total. */
  totalFiles: number;

  /**
   * Descuadre en sus datos, si lo hay.
   *
   * Con valor, la actividad **no se envía sola**: hace falta que una persona la
   * abra y elija. Reintentarla cada minuto no la arreglaría y solo llenaría la
   * bitácora de fallos idénticos.
   */
  issue: ConsistencyIssue | null;

  /**
   * Espera a una entidad creada en este dispositivo.
   *
   * A diferencia de [issue], esto **sí** se resuelve solo: la ubicación, el
   * activo o el ítem de lista suben en la corrida siguiente y la actividad sale
   * detrás. Está aquí para poder decirlo en pantalla — una actividad detenida
   * sin explicación se lee como un fallo.
   */
  waitingEntities: string;
}

/** Resumen de una corrida. */
export interface RunSummary {
  /** Ubicaciones, activos e ítems de lista creados aquí que llegaron al servidor. */
  uploadedEntities: number;

  uploadedFiles: number;
  confirmedFiles: number;
  sentActivities: number;
  stillWaiting: number;
  message: string;
}

/** Cada cuánto corre el proceso automático. */
const INTERVAL_MS = 60_000;

/**
 * El proceso que vacía la cola de pendientes.
 *
 * Corre cada minuto y hace las cuatro cosas en el único orden que funciona:
 *
 * 0. **Crear** en Visitrack las ubicaciones, activos e ítems de lista dados de
 *    alta en este dispositivo. Una actividad que los referencia lleva sus GUID
 *    donde van los identificadores del servidor, así que salir antes que ellos
 *    la dejaría apuntando a nada — y eso, a diferencia de un archivo que llega
 *    tarde, ya no se arregla.
 * 1. **Subir** los archivos que solo están en el navegador.
 * 2. **Confirmar** contra el servidor cuáles llegaron ya al bucket.
 * 3. **Enviar** las actividades cuyos archivos estén todos confirmados.
 *
 * Invertir cualquier paso rompe la garantía: enviar antes de confirmar deja
 * actividades apuntando a fotos inexistentes, y confirmar antes de subir
 * pregunta por archivos que el servidor nunca recibió.
 *
 * ## Por qué un temporizador y no un service worker
 *
 * Un service worker seguiría corriendo con la pestaña cerrada, que sería mejor,
 * pero necesita `Background Sync` —que Safari no implementa— y no puede tocar
 * IndexedDB con la misma capa de repositorios que usa el resto. Con el
 * temporizador el proceso vive mientras la aplicación esté abierta, que es el
 * caso real: quien diligencia formularios tiene la pestaña delante.
 *
 * Lo que sí se hace es **no trabajar en balde**: si la pestaña está oculta o no
 * hay conexión, la corrida se salta entera.
 */
@Injectable({ providedIn: 'root' })
export class PendingUploadService {
  private readonly answers = inject(SurveyAnswerRepository);
  private readonly binaries = inject(BinaryResourceRepository);
  private readonly uploads = inject(BinaryUploadService);
  private readonly entities = inject(EntityUploadService);
  private readonly verify = inject(BinaryVerifyService);
  private readonly submit = inject(AnswerSubmitService);
  private readonly bitacora = inject(ChangeLogService);
  private readonly activities = inject(ActivityService);
  private readonly notify = inject(NotifyService);
  private readonly brillantexMail = inject(BrillantexMailService);
  private readonly revisions = inject(DataRevisionService);
  private readonly connectivity = inject(ConnectivityService);
  private readonly despachos = inject(DespachoService);
  private readonly auth = inject(AuthService);

  readonly running = signal(false);
  readonly lastRun = signal<Date | null>(null);
  readonly lastSummary = signal<RunSummary | null>(null);

  /** Actividades pendientes, para la pantalla de pendientes por subir. */
  readonly pending = signal<PendingActivity[]>([]);

  readonly pendingCount = computed(() => this.pending().length);

  readonly waitingCount = computed(
    () => this.pending().filter((entry) => entry.blockingFiles > 0).length,
  );

  private timer?: ReturnType<typeof setInterval>;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  /**
   * Arranca el proceso automático.
   *
   * Lo llama el armazón de la aplicación una vez iniciada la sesión. Es
   * idempotente: llamarlo dos veces no crea dos temporizadores.
   */
  start(): void {
    if (this.timer) return;

    this.timer = setInterval(() => void this.tick(), INTERVAL_MS);

    // Una primera pasada al arrancar: si la sesión anterior se cerró con cosas
    // pendientes, esperar un minuto para empezar a resolverlas no tiene sentido.
    void this.refresh();
    void this.tick();
  }

  stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  /**
   * Una corrida automática.
   *
   * Se salta cuando no aportaría nada: sin sesión, sin conexión, con otra
   * corrida en marcha o con la pestaña en segundo plano. Lo último importa más
   * de lo que parece — subir fotos desde una pestaña que nadie mira consume la
   * batería y los datos del usuario sin que él lo haya pedido.
   */
  private async tick(): Promise<void> {
    if (!this.auth.currentUser()) return;
    if (!this.connectivity.isOnline()) return;
    if (this.running()) return;
    if (typeof document !== 'undefined' && document.hidden) return;

    await this.run();
  }

  /**
   * Vacía la cola. Es también lo que ejecuta el botón de «Subir ahora».
   *
   * @param answerGuid limita el trabajo a una sola actividad.
   */
  async run(answerGuid?: string): Promise<RunSummary> {
    if (this.running()) {
      return this.lastSummary() ?? emptySummary(traducir('sync.up.enCurso'));
    }

    this.running.set(true);

    try {
      /**
       * Las entidades, primero.
       *
       * Una actividad creada contra una sede dada de alta aquí lleva su GUID
       * donde debería ir el identificador de Visitrack. Si sale antes que la
       * sede, queda allí apuntando a nada — y nadie lo corrige, porque el
       * registro ya existe y parece completo. Ver [EntityUploadService].
       */
      const t0 = performance.now();
      const marca = (paso: string) => console.debug(`[Cola] ${paso} · ${Math.round(performance.now() - t0)} ms`);

      const entities = await this.entities.run();
      marca('entidades');

      const uploadedFiles = await this.uploads.uploadPending(answerGuid);
      marca(`archivos subidos (${uploadedFiles})`);

      // Confirmar en bloque y no actividad por actividad: una sola llamada
      // resuelve todos los archivos, y el servidor responde igual de rápido
      // para uno que para cincuenta.
      const report = await this.verify.verifyAll(false);
      marca(`archivos confirmados (${report.confirmed}, en espera ${report.queued})`);

      // Las que necesitan una decisión del usuario no entran: reintentarlas
      // cada minuto no las arregla y solo llena la bitácora de fallos iguales.
      const targets = (await this.collectPending(answerGuid)).filter(
        (entry) => !entry.issue && !entry.waitingEntities,
      );

      let sent = 0;

      for (const entry of targets) {
        // Rondas cortas: aquí no hay nadie esperando en pantalla, y si todavía
        // no está lista se reintenta en la corrida siguiente.
        const result = await this.submit.submit(entry.answer, 1);
        marca(`actividad ${entry.answer.GUID.slice(0, 8)}: ${result.outcome}`);

        if (result.outcome !== 'sent') continue;

        sent++;

        /*
         * Y sus consignas, ahora que la actividad ya está en Visitrack.
         *
         * Es el único momento en que se puede: el servidor rechaza el despacho
         * mientras la actividad de origen no exista. Sin esto, quien guardó sin
         * cobertura dejaba la consigna apuntada y no salía hasta que volviera a
         * abrir esa actividad y la guardara otra vez.
         */
        await this.despachos.enviarPendientes(entry.answer.GUID);
      }

      // La bitácora de estados: los borrados de actividades que ya estaban en
      // Visitrack y no pudieron subir en su momento.
      await this.bitacora.enviarPendientes().catch(() => 0);

      await this.refresh();

      // Un último aviso a las dos familias de pantallas. Los servicios ya
      // notificaron lo suyo sobre la marcha; esto cierra la corrida para lo que
      // dependa del conjunto —contadores, resúmenes— y no de un registro.
      this.revisions.touchAll();

      const summary: RunSummary = {
        uploadedEntities: entities.locations + entities.assets + entities.items,
        uploadedFiles,
        confirmedFiles: report.confirmed,
        sentActivities: sent,
        stillWaiting: this.pendingCount(),
        message: describe(
          entities.locations + entities.assets + entities.items,
          uploadedFiles,
          report.confirmed,
          sent,
          this.pendingCount(),
        ),
      };

      this.lastRun.set(new Date());
      this.lastSummary.set(summary);

      /**
       * Se anuncia solo cuando salió una actividad.
       *
       * Ni los archivos ni las entidades: son pasos intermedios, y avisar de
       * cada uno convertiría el aviso en ruido que se aprende a ignorar. Lo que
       * el usuario espera saber es que su trabajo **ya está en Visitrack** y no
       * depende del equipo.
       */
      /**
       * Los informes de Brillantex, si toca.
       *
       * Aquí y no solo tras sincronizar: lo que retiene un informe son los
       * archivos sin confirmar, y esta corrida es precisamente la que los
       * confirma. Esperar a la sincronización siguiente sería dejarlo quieto
       * hasta quince minutos con todo listo.
       */
      try {
        await this.brillantexMail.run();
      } catch (error) {
        console.warn('[Pendientes] no se pudo enviar el correo de Brillantex', error);
      }

      if (sent > 0) {
        void this.notify.success(
          sent === 1 ? 'Actividad enviada' : `${sent} actividades enviadas`,
          summary.message,
        );
      }

      return summary;
    } finally {
      this.running.set(false);
    }
  }

  /** Reenvía una sola actividad, desde el botón de su tarjeta. */
  async retry(answer: SurveyAnswer): Promise<string> {
    const result = await this.submit.submit(answer, 2);

    await this.refresh();
    this.revisions.touchAll();

    if (result.outcome === 'sent') {
      void this.notify.success('Actividad enviada', result.message);
    }

    return result.message;
  }

  /** Vuelve a leer la cola. La usan las pantallas al abrirse. */
  async refresh(): Promise<void> {
    this.pending.set(await this.collectPending());
  }

  /**
   * Las actividades que faltan por llegar a Visitrack.
   *
   * Son las pendientes y las que esperan archivos. Los borradores no cuentan:
   * el usuario nunca pulsó guardar, y subirlos sería enviar trabajo a medias
   * que nadie dio por terminado.
   */
  private async collectPending(answerGuid?: string): Promise<PendingActivity[]> {
    const user = this.auth.currentUser();
    if (!user) return [];

    const all = await this.answers.query({ index: 'byUserID', range: user.UserID });

    const candidates = all.filter(
      (answer) =>
        answer.eraser !== 1 &&
        answer.IsDelete !== '1' &&
        (answer.isSaved === ANSWER_STATE.PENDING ||
          answer.isSaved === ANSWER_STATE.WAITING_BINARIES) &&
        (!answerGuid || answer.GUID === answerGuid),
    );

    const result: PendingActivity[] = [];

    // Una sola lectura de lo pendiente para toda la cola: preguntarlo por
    // actividad recorrería las tres tablas de entidades una vez por cada una.
    const entities = await this.entities.snapshot();

    for (const answer of candidates) {
      const files = await this.binaries.findByAnswer(answer.GUID);

      result.push({
        answer,
        totalFiles: files.length,
        blockingFiles: await this.binaries.countBlockingByAnswer(answer.GUID),
        issue: await this.activities.findIssueOf(answer),
        waitingEntities: await this.entities.blockersOf(answer, entities),
      });
    }

    // Primero las que ya pueden salir: son las que se van a resolver en la
    // siguiente corrida, y verlas arriba explica el orden en que desaparecen.
    // Las que necesitan una decisión van al final, porque ninguna corrida las
    // va a mover.
    return result.sort(
      (a, b) =>
        Number(Boolean(a.issue)) - Number(Boolean(b.issue)) ||
        a.blockingFiles - b.blockingFiles,
    );
  }
}

function describe(
  entities: number,
  uploaded: number,
  confirmed: number,
  sent: number,
  waiting: number,
): string {
  const parts: string[] = [];

  if (entities > 0) parts.push(traducir('sync.pend.entidades', { n: entities }));
  if (uploaded > 0) parts.push(traducir('sync.pend.archivos', { n: uploaded }));
  if (confirmed > 0) parts.push(traducir('sync.pend.confirmados', { n: confirmed }));
  if (sent > 0) parts.push(traducir('sync.pend.actividades', { n: sent }));

  if (parts.length === 0) {
    return waiting > 0
      ? traducir('sync.pend.nadaNuevo')
      : traducir('sync.todoAlDia');
  }

  return parts.join(' · ');
}

function emptySummary(message: string): RunSummary {
  return {
    uploadedEntities: 0,
    uploadedFiles: 0,
    confirmedFiles: 0,
    sentActivities: 0,
    stillWaiting: 0,
    message,
  };
}
