import { Component, computed, inject, input, output, signal } from '@angular/core';

import { ListChoice, ListSource } from '../../../../../core/forms/list-source.service';
import { llaveDeItem } from '../../../../../core/forms/flujo-motor';
import { ListDefinition, ListDetail } from '../../../../../core/models/entities.model';
import { PermissionsService } from '../../../../../core/services/permissions.service';
import { PermisosDeModuleService } from '../../../../../core/services/permisos-de-module.service';
import { DisponibleComponent } from '../disponible/disponible.component';
import { IconComponent } from '../../../../../shared/components/icon/icon.component';
import { ListItemFormComponent } from './list-item-form.component';
import { localeActual, traducir } from '../../../../../core/i18n/idioma.service';
import { TPipe } from '../../../../../core/i18n/t.pipe';

/**
 * Ventana para elegir un ítem de una lista.
 *
 * ## Solo presenta
 *
 * No sabe de dónde salen los ítems ni cómo se buscan: los recibe ya resueltos y
 * avisa cuando el usuario escribe. Es lo que le permite servir a dos campos que
 * los resuelven de forma muy distinta —el desplegable, por `ent` y `lst`; la
 * tabla de detalle, por la configuración de su lista— sin que ninguno de los
 * dos tenga que copiar la ventana entera para cambiar de dónde lee.
 */
@Component({
  selector: 'vt-list-picker',
  standalone: true,
  imports: [DisponibleComponent, IconComponent, ListItemFormComponent, TPipe],
  templateUrl: './list-picker.component.html',
  styleUrl: './list-picker.component.scss',
})
export class ListPickerComponent {
  /** Título de la ventana. */
  readonly title = input('');

  /** Aclaración bajo el título: el paso, o de qué se está eligiendo. */
  readonly subtitle = input('');

  /** Los ítems, ya resueltos. `null` mientras no hay nada aún. */
  readonly source = input<ListSource | null>(null);

  readonly loading = input(false);

  /** Ítem ya elegido, para señalarlo. */
  readonly selectedId = input('');

  /**
   * Nombres que ya están en uso.
   *
   * En una tabla de detalle se marcan los ítems que ya tienen fila. No se
   * bloquean —repetir puede ser legítimo, dos revisiones del mismo equipo— pero
   * verlo antes de pulsar evita el duplicado por descuido. La app hace lo mismo.
   */
  readonly usedNames = input<readonly string[]>([]);

  /**
   * Ítems que ya tienen fila en una tabla que no deja repetir, por la llave de
   * su ID. Salen marcados; tocarlos solo avisa.
   */
  readonly yaElegidos = input<Readonly<Record<string, true>>>({});

  /** El aviso de «ya lo seleccionaste», unos segundos. */
  readonly avisoElegido = signal('');
  private timerAviso?: ReturnType<typeof setTimeout>;

  /**
   * Ítems que **no** se pueden escoger, por la llave de su ID (`llaveDeItem`),
   * con el aviso que se enseña al lado.
   *
   * Los cierra una regla `no-repetir-items` cuando el ítem ya llegó a su tope en
   * las demás filas. Se dejan a la vista, deshabilitados: que desaparezcan haría
   * pensar que el ítem no existe.
   */
  readonly bloqueados = input<Readonly<Record<string, string>>>({});

  /**
   * Lista a la que se pueden añadir ítems.
   *
   * Sin ella no se ofrece crear: hay orígenes —ubicaciones, activos, usuarios—
   * donde el ítem no es un registro de lista y darlo de alta aquí no
   * significaría nada.
   */
  readonly listDefinition = input<ListDefinition | null>(null);

  /** Contexto con el que nace el ítem, si la lista lo relaciona. */
  readonly parentGuid = input('');
  readonly locationId = input('');
  readonly locationGuid = input('');
  readonly assetId = input('');

  readonly search = output<string>();

  /** Se llegó al final de lo cargado y hay más. */
  readonly loadMore = output<void>();
  readonly choose = output<ListChoice>();

  /** Se marcan varios y se confirman juntos. */
  readonly multiple = input(false);
  readonly chooseMany = output<ListChoice[]>();

  /** Los marcados, en el orden en que se marcaron. Sobreviven a la búsqueda. */
  readonly marcados = signal<readonly ListChoice[]>([]);
  readonly cancel = output<void>();

  /** Se acaba de crear un ítem: quien escucha debe recargar y elegirlo. */
  readonly created = output<ListDetail>();

  /** Se está dando de alta un ítem en vez de elegir uno. */
  readonly creating = signal(false);

  /**
   * Se puede crear aquí.
   *
   * Lo decide **solo el permiso del rol** y que la lista exista. Antes esto
   * dependía además de cómo estuviera configurada la lista, y eso dejaba sin
   * poder dar de alta a quien lo necesitaba en la mitad de los casos — sin
   * ninguna razón de negocio detrás.
   */
  readonly canCreate = computed(
    () => Boolean(this.listDefinition()) && this.permissions.canCreateListItems() && !this.soloInventario(),
  );

  /**
   * La lista se maneja desde Inventario (marca de Module): sus items solo los
   * crea y edita Inventario. El servidor revertiría lo creado aquí, así que no
   * se ofrece. Igual que en el teléfono.
   */
  readonly soloInventario = computed(() => this.permisosDeModule.esListaSoloInventario(this.listDefinition()?.ID));

  readonly createBlocked = computed(() => {
    if (!this.listDefinition()) return '';
    if (this.soloInventario()) return traducir('inv.soloDesdeInventario');
    return this.permissions.canCreateListItems() ? '' : this.permissions.listsReason();
  });

  startCreate(): void {
    if (this.canCreate()) this.creating.set(true);
  }

  cancelCreate(): void {
    this.creating.set(false);
  }

  onCreated(item: ListDetail): void {
    this.creating.set(false);
    this.created.emit(item);
  }

  readonly term = signal('');

  readonly choices = computed(() => this.source()?.choices ?? []);
  readonly hasChoices = computed(() => this.choices().length > 0);
  readonly isOnline = computed(() => this.source()?.origin === 'online');
  readonly truncated = computed(() => this.source()?.truncated === true);
  readonly paginable = computed(() => this.source()?.paginable === true);

  /** «20 de 1.250 cargados». Vacío si la lista no pagina. */
  readonly contador = computed(() => {
    const source = this.source();
    if (!source?.paginable || source.total === undefined) return '';
    const n = (valor: number) => valor.toLocaleString(localeActual());
    return traducir('campo.cargadosDe', { x: n(source.choices.length), n: n(source.total) });
  });

  /** Cuánto va, en porcentaje, para la barra del contador. */
  readonly avance = computed(() => {
    const source = this.source();
    return source?.total ? Math.round((source.choices.length / source.total) * 100) : 0;
  });
  readonly message = computed(() => this.source()?.message ?? '');

  private readonly permissions = inject(PermissionsService);
  private readonly permisosDeModule = inject(PermisosDeModuleService);

  private readonly used = computed(
    () => new Set(this.usedNames().map((name) => name.trim().toLowerCase())),
  );

  /** Filas fantasma del estado de carga. */
  readonly ghosts = [1, 2, 3, 4, 5];

  private timer?: ReturnType<typeof setTimeout>;

  /**
   * Avisa de la búsqueda con retardo.
   *
   * Cada pulsación recorre la lista entera. Sin esperar a que el usuario
   * termine de escribir, teclear «medellín» dispara ocho recorridos de veinte
   * mil registros y la pantalla se atasca justo mientras se escribe.
   */
  onSearch(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.term.set(value);

    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.search.emit(value), 300);
  }

  /** El scroll infinito de las listas locales. */
  onScroll(event: Event): void {
    if (!this.paginable() || !this.truncated() || this.loading()) return;

    const panel = event.target as HTMLElement;
    if (panel.scrollTop + panel.clientHeight >= panel.scrollHeight - 200) this.loadMore.emit();
  }

  close(): void {
    clearTimeout(this.timer);
    this.cancel.emit();
  }

  select(choice: ListChoice): void {
    if (this.avisoDe(choice)) return;

    if (this.yaElegido(choice)) {
      clearTimeout(this.timerAviso);
      this.avisoElegido.set(traducir('md.yaElegidoAviso', { item: choice.txt }));
      this.timerAviso = setTimeout(() => this.avisoElegido.set(''), 3500);
      return;
    }

    if (this.multiple()) {
      this.marcados.update((ya) =>
        ya.some((c) => c.id === choice.id) ? ya.filter((c) => c.id !== choice.id) : [...ya, choice],
      );
      return;
    }

    clearTimeout(this.timer);
    this.choose.emit(choice);
  }

  estaMarcado(choice: ListChoice): boolean {
    return this.marcados().some((c) => c.id === choice.id);
  }

  confirmarMarcados(): void {
    clearTimeout(this.timer);
    if (this.marcados().length) this.chooseMany.emit([...this.marcados()]);
  }

  /** ¿Ya tiene fila en una tabla que no deja repetir? */
  yaElegido(choice: ListChoice): boolean {
    return !!this.yaElegidos()[llaveDeItem(choice.id)];
  }

  /** Por qué no se puede escoger este ítem. Vacío si se puede. */
  avisoDe(choice: ListChoice): string {
    return this.bloqueados()[llaveDeItem(choice.id)] ?? '';
  }

  /** ¿Este ítem ya tiene una fila? */
  isUsed(choice: ListChoice): boolean {
    return this.used().has((choice.txt ?? '').trim().toLowerCase());
  }

  /** Inicial del ítem, para la marca de la fila. */
  initialOf(text: string): string {
    return (text ?? '').trim().charAt(0).toUpperCase() || '·';
  }
}
