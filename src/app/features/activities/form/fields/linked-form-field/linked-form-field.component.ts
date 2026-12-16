import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';

import { FieldValue, FormField } from '../../../../../core/forms/form-schema';
import { LinkedFormService } from '../../../../../core/forms/linked-form.service';
import { FlujoSinPantallaService } from '../../../../../core/forms/flujo-sin-pantalla.service';
import { AutosaveService } from '../../../../../core/services/autosave.service';
import { SurveyAnswer } from '../../../../../core/models/entities.model';
import { SurveyAnswerRepository } from '../../../../../core/repositories/survey-answer.repository';
import { DispatchStatusRepository } from '../../../../../core/repositories/entity.repositories';
import { ANSWER_STATE } from '../../../../../core/models/activity.model';
import { IconComponent } from '../../../../../shared/components/icon/icon.component';
import { traducir } from '../../../../../core/i18n/idioma.service';
import { TPipe } from '../../../../../core/i18n/t.pipe';

/**
 * Un formulario vinculado: otra actividad que cuelga de esta.
 *
 * ## Por qué es un enlace y no un formulario embebido
 *
 * Lo que hay detrás es **una actividad completa** —con su ubicación, sus
 * archivos, su estado y su propio envío a Visitrack—, no una sección de ésta.
 * Dibujarla dentro obligaría a decidir qué significa guardar la de fuera cuando
 * la de dentro está a medias, y en la app tampoco se hace así: se abre.
 *
 * ## Qué enseña
 *
 * Antes de crearla, el nombre del formulario y un botón. Después, en qué va: si
 * está sin responder, guardada o ya enviada. Eso es lo que permite saber, desde
 * el padre, qué visitas quedan pendientes sin entrar a cada una.
 */
/** Lo que el flujo permite en un campo vinculado (comportamiento del campo, 2-dic-2026). */
export interface VinculoDelFlujo {
  /** Si la hija no está disponible, comenzar una nueva. */
  nuevaSiNoDisponible: boolean;
  /** Más de una actividad hija. */
  variosHijos: boolean;
  /** Quitar el vínculo cuando no hay hija o no está disponible. */
  quitarVinculo: boolean;
}

@Component({
  selector: 'vt-linked-form-field',
  standalone: true,
  imports: [IconComponent, TPipe],
  templateUrl: './linked-form-field.component.html',
  styleUrl: './linked-form-field.component.scss',
})
export class LinkedFormFieldComponent {
  private readonly linked = inject(LinkedFormService);
  private readonly answers = inject(SurveyAnswerRepository);
  private readonly dispatch = inject(DispatchStatusRepository);
  private readonly router = inject(Router);
  private readonly sinPantalla = inject(FlujoSinPantallaService);
  private readonly autosave = inject(AutosaveService);

  readonly field = input.required<FormField>();
  readonly value = input<FieldValue>(null);
  readonly readOnly = input(false);

  /** La actividad que estamos diligenciando, de la que colgará la hija. */
  readonly parentGuid = input.required<string>();
  readonly vinculoDelFlujo = input<VinculoDelFlujo | null>(null);

  readonly valueChange = output<FieldValue>();

  readonly child = signal<SurveyAnswer | null>(null);
  readonly title = signal('');
  readonly missing = signal(false);
  readonly working = signal(false);

  readonly exists = computed(() => this.child() !== null);

  /** El campo apunta a una hija que no está («Actividad no disponible»). */
  readonly noDisponible = signal(false);

  /** Las demás hijas, con «Permitir más de una actividad hija». */
  readonly otras = signal<SurveyAnswer[]>([]);

  /**
   * El estado de despacho de la hija —el que configuró la compañía— con su
   * color, debajo del título. Es lo que la app enseña en el mismo sitio, y lo
   * que dice de un vistazo cómo va esa actividad sin abrirla.
   */
  readonly estado = signal<{ nombre: string; color: string } | null>(null);

  /** En qué va la actividad hija. */
  readonly state = computed(() => {
    const answer = this.child();

    if (!answer) return '';
    if (answer.eraser === 1) return traducir('campo.hijaSinResponder');

    switch (answer.isSaved) {
      case ANSWER_STATE.SYNCED:
        return traducir('campo.hijaEnviada');
      case ANSWER_STATE.WAITING_BINARIES:
        return traducir('campo.hijaEsperandoArchivos');
      case ANSWER_STATE.PENDING:
        return traducir('campo.hijaPorEnviar');
      default:
        return traducir('campo.hijaSinGuardar');
    }
  });

  constructor() {
    effect(() => {
      const fid = String(this.field().fid ?? '');
      const value = this.value();

      untracked(() => void this.load(fid, value));
    });
  }

  private async load(fid: string, value: FieldValue): Promise<void> {
    const { answer, survey } = await this.linked.resolve(fid, value);

    this.child.set(answer);
    this.estado.set(await this.estadoDe(answer));

    // El título sale del formulario; si no está descargado, del propio valor,
    // que lo guardó cuando sí lo estaba.
    const stored = (value as { tit?: unknown })?.tit;

    this.title.set(survey?.Title || String(stored ?? '') || this.field().lab);

    /**
     * El formulario hijo no está en este dispositivo.
     *
     * Pasa cuando no se le asignó al usuario. La app lo dice al pulsar; aquí se
     * dice antes, porque un botón que solo sirve para dar un error no debería
     * verse como disponible.
     */
    this.missing.set(!survey && !answer);

    const guid = String((value as { gui?: unknown })?.gui ?? '');
    this.noDisponible.set(!!guid && !answer);

    const hijas = this.vinculoDelFlujo()?.variosHijos ? await this.linked.children(this.parentGuid(), survey) : [];
    this.otras.set(hijas.filter((h) => h.GUID !== guid));
  }

  /** Crea otra hija y deja el campo apuntando a ella (nueva o «agregar otra»). */
  async nueva(): Promise<void> {
    if (this.working() || this.missing()) return;
    this.working.set(true);
    try {
      const parent = await this.answers.findByGuid(this.parentGuid());
      const { survey } = await this.linked.resolve(String(this.field().fid ?? ''), null);
      if (!parent || !survey) return;
      // Sin valor actual: así `create` no devuelve la que ya había.
      const created = await this.linked.create(parent, survey, null, this.field().id);
      if (!created) return;
      this.valueChange.emit(created.value as unknown as FieldValue);
      await this.goTo(created.answer);
    } finally {
      this.working.set(false);
    }
  }

  /** Quita el vínculo: el campo queda vacío. La hija, si existe, no se borra. */
  quitar(): void {
    if (!confirm(traducir('campo.quitarVinculoPregunta'))) return;
    this.valueChange.emit(null);
    this.noDisponible.set(false);
  }

  /** Abre una de las otras hijas. */
  abrirOtra(answer: SurveyAnswer): void {
    void this.goTo(answer);
  }

  private async estadoDe(answer: SurveyAnswer | null): Promise<{ nombre: string; color: string } | null> {
    const id = Number(answer?.Status ?? 0);
    if (!id) return null;

    try {
      const estado = await this.dispatch.findByDispatchId(id);
      if (!estado) return null;

      return {
        nombre: String(estado.Name ?? ''),
        color: String(estado.Color ?? '').startsWith('#') ? String(estado.Color) : '',
      };
    } catch {
      return null;
    }
  }

  /** Abre la actividad hija, creándola la primera vez. */
  async open(): Promise<void> {
    if (this.working() || this.missing()) return;

    this.working.set(true);

    try {
      const existing = this.child();

      if (existing) {
        // «Mantener la hija al día»: con lo último del padre ya escrito, la
        // hija se vuelve a llenar antes de abrirla.
        await this.autosave.flush(`form:${this.parentGuid()}`);
        await this.sinPantalla.heredarAlDiaYa(this.parentGuid());
        await this.goTo(existing);
        return;
      }

      const parent = await this.answers.findByGuid(this.parentGuid());
      const { survey } = await this.linked.resolve(String(this.field().fid ?? ''), null);

      if (!parent || !survey) {
        this.missing.set(true);
        return;
      }

      const created = await this.linked.create(parent, survey, this.value(), this.field().id);

      if (!created) return;

      // El campo del padre guarda el enlace: sin esto, volver a entrar crearía
      // otra actividad y la primera quedaría huérfana.
      this.valueChange.emit(created.value as unknown as FieldValue);
      this.child.set(created.answer);
      this.estado.set(await this.estadoDe(created.answer));

      await this.goTo(created.answer);
    } finally {
      this.working.set(false);
    }
  }

  /**
   * A la actividad hija, por la misma ruta que abre cualquier actividad.
   *
   * Iba a `/actividades/…`, que no existe: el comodín la mandaba al inicio
   * y «diligenciar» parecía no hacer nada.
   */
  private async goTo(answer: SurveyAnswer): Promise<void> {
    await this.router.navigate(['/formularios', answer.SurveyID, 'actividad', answer.GUID]);
  }
}
