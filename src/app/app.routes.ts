import { Routes } from '@angular/router';

import { esModoPublico } from './core/config/modo-publico';
import { authGuard, guestGuard } from './core/guards/auth.guard';
import { permisoDeModuleGuard } from './core/guards/permiso-de-module.guard';
import { publicoGuard } from './core/guards/publico.guard';
import { vincularGuard } from './core/guards/vincular.guard';
import { surveyGuard } from './core/guards/survey.guard';
import { PERMISO_SEGUIMIENTO_GEOCERCAS } from './core/services/permisos-de-module.service';

/**
 * Rutas de la aplicación.
 *
 * Van en español porque la URL es parte de la interfaz: el usuario la ve, la
 * comparte y a veces la escribe.
 *
 * Todo lo autenticado cuelga del `ShellComponent`, que aporta la barra lateral
 * y la cabecera. Cada pantalla se carga de forma diferida (`loadComponent`)
 * para que el primer arranque descargue solo lo indispensable — algo que
 * importa cuando alguien abre la aplicación por primera vez con mala señal.
 */
/**
 * Las pantallas de una tabla de detalle (MD) que no son de una actividad: las
 * de una ubicación o un activo. Son las mismas de la actividad, colgadas del
 * editor para que siga montado detrás —y con él el campo que espera la fila—.
 */
const FILAS_DE_TABLA: Routes = [
  {
    path: 'registro/:trail',
    title: 'Registro · Visitrack',
    loadComponent: () =>
      import('./features/activities/form/master-detail-row/master-detail-row.component').then(
        (m) => m.MasterDetailRowComponent,
      ),
  },
  {
    path: 'registros/:panel',
    title: 'Registros · Visitrack',
    loadComponent: () =>
      import('./features/activities/form/master-detail-row/master-detail-list.component').then(
        (m) => m.MasterDetailListComponent,
      ),
  },
];

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [guestGuard],
    title: 'Iniciar sesión · Visitrack',
    loadComponent: () =>
      import('./features/auth/login/login.component').then((m) => m.LoginComponent),
  },
  /** «¿Olvidaste tu contraseña?»: código al correo y contraseña nueva, sin sesión. */
  {
    path: 'recuperar',
    canActivate: [guestGuard],
    title: 'Recuperar contraseña · Visitrack',
    loadComponent: () =>
      import('./features/auth/recuperar/recuperar.component').then((m) => m.RecuperarComponent),
  },
  /**
   * La descarga que va entre entrar y trabajar.
   *
   * Fuera del armazón a propósito: no hay menú al que ir ni nada que consultar
   * todavía. Es el equivalente de la pantalla de carga del teléfono.
   */
  {
    path: 'cargando',
    canActivate: [authGuard],
    title: 'Preparando tus datos · Visitrack',
    loadComponent: () =>
      import('./features/auth/loading/loading.component').then((m) => m.LoadingComponent),
  },
  /**
   * «Entrar como» abierto desde Module: `#/entrar-como?pase=<pase>`.
   *
   * Sin guardia: la abre un navegador sin sesión —o con otra, que se
   * reemplaza—. El pase es de un solo uso y vence al minuto; se canjea en
   * cloud-server. Ver `EntrarComoComponent` y `AuthService.canjearEntrarComo`.
   */
  {
    path: 'entrar-como',
    title: 'Entrando · Visitrack',
    loadComponent: () =>
      import('./features/auth/entrar-como/entrar-como.component').then((m) => m.EntrarComoComponent),
  },
  /**
   * La puerta de un enlace público: `#/e/<guid>`.
   *
   * Fuera del armazón y **sin guardia de sesión**, que es toda la gracia: aquí
   * llega alguien que no tiene cuenta. Va antes del `''` porque ese lo atrapa
   * todo, y antes del `**` por lo mismo.
   *
   * Detrás del tramo va **solo el GUID de la fila** y nada más: ni el
   * formulario, ni la compañía, ni quien la llena. Quien recibe el enlace no
   * puede deducir de la dirección qué hay al otro lado — eso lo resuelve el
   * servidor. Y el tramo es corto —`e`— porque estas direcciones se pegan en
   * correos, se meten en códigos QR y a veces se dictan por teléfono.
   */
  {
    path: 'e/:guid',
    title: 'Formulario · Visitrack',
    loadComponent: () =>
      import('./features/publico/enlace-publico.component').then((m) => m.EnlacePublicoComponent),
  },
  {
    path: '',
    canActivate: [authGuard, publicoGuard],
    /**
     * Qué armazón, según cómo se abrió esta pestaña.
     *
     * Las rutas hijas son **las mismas** en los dos casos, y eso no es un
     * detalle: es lo que permite montar el mismo `ActivityDetailComponent` sin
     * tocarlo, con sus rutas hijas de tablas de detalle, que arman su dirección
     * de vuelta a partir de esta forma. Con un prefijo propio para lo público
     * habría que cambiarlas, y con ello dejar de compartir el renderizador —que
     * era justo lo que había que evitar.
     *
     * Lo único que cambia es el marco: sin barra lateral, sin sincronización,
     * sin perfil. Ver `PublicoShellComponent`.
     */
    loadComponent: () =>
      esModoPublico()
        ? import('./features/publico/publico-shell.component').then((m) => m.PublicoShellComponent)
        : import('./layout/shell/shell.component').then((m) => m.ShellComponent),
    children: [
      /**
       * El final de un enlace público.
       *
       * Cuelga del armazón como las demás para que sea el mismo marco, y no
       * lleva `surveyGuard`: se llega aquí después de guardar, cuando ya no hay
       * formulario que comprobar.
       */
      {
        path: 'gracias',
        title: 'Listo · Visitrack',
        loadComponent: () =>
          import('./features/publico/gracias.component').then((m) => m.GraciasComponent),
      },
      {
        path: 'inicio',
        title: 'Inicio · Visitrack',
        loadComponent: () => import('./features/home/home.component').then((m) => m.HomeComponent),
      },
      {
        path: 'formularios',
        title: 'Formularios · Visitrack',
        loadComponent: () =>
          import('./features/forms/forms.component').then((m) => m.FormsComponent),
      },

      /**
       * Flujo de apertura de una actividad.
       *
       * Cada paso es una ruta propia y la actividad viaja en la URL. Podría
       * resolverse con estado en memoria y menos rutas, pero entonces recargar
       * la página en mitad del flujo —o compartir el enlace, o volver con el
       * botón atrás del navegador— dejaría al usuario en una pantalla sin
       * contexto y con una actividad ya creada de la que no volvería a saber.
       */
      {
        path: 'formularios/:surveyId',
        title: 'Actividades · Visitrack',
        loadComponent: () =>
          import('./features/activities/activities.component').then((m) => m.ActivitiesComponent),
      },
      /**
       * De aquí en adelante, `surveyGuard`.
       *
       * `formularios/:surveyId` se queda sin él a propósito: es quien enseña el
       * mensaje de que el formulario no está, y protegerla la haría redirigirse
       * a sí misma. Todas las que cuelgan de ella sí lo llevan — a ellas se
       * llega por un enlace guardado o recargando la página, sin haber pasado
       * por el listado, y sin formulario no tienen nada que dibujar.
       */
      {
        path: 'formularios/:surveyId/ubicaciones',
        canActivate: [surveyGuard],
        title: 'Elegir ubicación · Visitrack',
        loadComponent: () =>
          import('./features/activities/location-picker.component').then(
            (m) => m.LocationPickerComponent,
          ),
      },
      {
        path: 'formularios/:surveyId/activos',
        canActivate: [surveyGuard],
        title: 'Elegir activo · Visitrack',
        loadComponent: () =>
          import('./features/activities/asset-picker.component').then((m) => m.AssetPickerComponent),
      },
      {
        /**
         * El guard va en la actividad y **no** en `registro`/`registros`: las
         * hijas no se activan sin activar antes a su padre, así que cubrirlas
         * por separado solo repetiría la consulta a la base en cada fila que se
         * abre.
         */
        path: 'formularios/:surveyId/actividad/:guid',
        canActivate: [surveyGuard],
        title: 'Actividad · Visitrack',
        loadComponent: () =>
          import('./features/activities/activity-detail.component').then(
            (m) => m.ActivityDetailComponent,
          ),
        children: [
          /**
           * Una fila de tabla de detalle.
           *
           * **Hija de la actividad, no hermana**, y eso es lo que la hace
           * funcionar: como ruta hermana, abrir una fila destruiría la pantalla
           * de la actividad —y con ella el campo que está esperando lo que se
           * responda en la fila—. Como hija, la actividad sigue montada detrás.
           *
           * Que sea una ruta y no una ventana flotante es lo que hace que el
           * botón atrás cierre la fila en vez de salir de la actividad entera, y
           * que una tabla dentro de otra sea solo un rastro más largo.
           *
           * El rastro identifica la fila: `campo~fila`, y separados por comas
           * los niveles anidados.
           */
          {
            path: 'registro/:trail',
            title: 'Registro · Visitrack',
            loadComponent: () =>
              import(
                './features/activities/form/master-detail-row/master-detail-row.component'
              ).then((m) => m.MasterDetailRowComponent),
          },

          /**
           * El listado completo de una tabla de detalle.
           *
           * En el formulario solo caben unos pocos registros; aquí se ven
           * todos, en tabla y con buscador. Igual que la fila, es una pantalla y
           * no una ventana para que el botón atrás devuelva al formulario.
           */
          {
            path: 'registros/:panel',
            title: 'Registros · Visitrack',
            loadComponent: () =>
              import(
                './features/activities/form/master-detail-row/master-detail-list.component'
              ).then((m) => m.MasterDetailListComponent),
          },
        ],
      },
      /**
       * Consignas: el trabajo que llega asignado.
       *
       * Aparte de los formularios porque responde otra pregunta: no «¿qué he
       * hecho?» sino «¿qué me toca?». Repartidas dentro de cada formulario, con
       * tres formularios hay que mirar en tres sitios.
       */
      {
        /*
         * El chat, con la sala en la direccion.
         *
         * `/chat/12` abre la doce. Es lo que permite que el aviso de dentro y
         * la notificacion del telefono lleven a una sala concreta: con seis
         * salas, «tienes un mensaje» sin decir donde obliga a abrirlas una a
         * una. `/chat` a secas sigue llevando a la lista.
         */
        path: 'chat',
        loadComponent: () =>
          import('./features/chat/chat.component').then((m) => m.ChatComponent),
      },
      {
        path: 'chat/:salaId',
        loadComponent: () =>
          import('./features/chat/chat.component').then((m) => m.ChatComponent),
      },
      {
        // La ruta del día del control de ingreso (rutas de Module).
        path: 'mi-ruta',
        title: 'Mi ruta · Visitrack',
        loadComponent: () => import('./features/mi-ruta/mi-ruta.component').then((m) => m.MiRutaComponent),
      },
      {
        path: 'consignas',
        title: 'Mis consignas · Visitrack',
        loadComponent: () =>
          import('./features/dispatches/dispatches.component').then((m) => m.DispatchesComponent),
      },

      /**
       * Traer al navegador el trabajo que está en el teléfono.
       *
       * Fuera del flujo de sincronización a propósito: no es una descarga del
       * servidor, es un traspaso entre dos equipos de la misma persona.
       */
      {
        path: 'vincular',
        title: 'Vincular teléfono · Visitrack',
        canActivate: [vincularGuard],
        loadComponent: () => import('./features/link/link.component').then((m) => m.LinkComponent),
      },

      /**
       * Historial de una ubicación o un activo.
       *
       * La única pantalla que exige conexión: lo que responde —qué se le ha
       * hecho antes a este equipo— vive en el servidor, no en el dispositivo.
       * De ahí sale también la descarga puntual de una actividad concreta.
       */
      {
        path: 'historial',
        title: 'Historial · Visitrack',
        loadComponent: () =>
          import('./features/history/activity-history.component').then(
            (m) => m.ActivityHistoryComponent,
          ),
      },
      {
        path: 'historial/:guid',
        title: 'Actividad · Visitrack',
        loadComponent: () =>
          import('./features/history/activity-view.component').then((m) => m.ActivityViewComponent),
      },

      /**
       * Lo creado aquí que todavía no está en Visitrack.
       *
       * Aparte de «Pendientes», que son actividades: una entidad sin subir
       * bloquea a las actividades que la usan, así que es una cola propia con
       * su propia razón de existir.
       */
      {
        path: 'entidades',
        title: 'Entidades por subir · Visitrack',
        loadComponent: () =>
          import('./features/entities/entities.component').then((m) => m.EntitiesComponent),
      },

      /**
       * Ubicaciones: el catálogo, no el selector.
       *
       * Es donde se consultan las sedes con sus datos, sus activos y sus
       * actividades, y donde se crean las que faltan. Distinto de
       * `formularios/:surveyId/ubicaciones`, que solo sirve para elegir una al
       * abrir una actividad.
       */
      {
        path: 'ubicaciones',
        title: 'Ubicaciones · Visitrack',
        loadComponent: () =>
          import('./features/locations/locations.component').then((m) => m.LocationsComponent),
      },
      {
        path: 'ubicaciones/nueva',
        title: 'Nueva ubicación · Visitrack',
        loadComponent: () =>
          import('./features/locations/entity-editor.component').then(
            (m) => m.EntityEditorComponent,
          ),
        // Las tablas (MD) de la ubicación o el activo abren sus filas aquí.
        children: FILAS_DE_TABLA,
      },
      {
        path: 'ubicaciones/:guid',
        title: 'Ubicación · Visitrack',
        loadComponent: () =>
          import('./features/locations/location-detail.component').then(
            (m) => m.LocationDetailComponent,
          ),
      },
      {
        path: 'ubicaciones/:guid/editar',
        title: 'Editar ubicación · Visitrack',
        loadComponent: () =>
          import('./features/locations/entity-editor.component').then(
            (m) => m.EntityEditorComponent,
          ),
        // Las tablas (MD) de la ubicación o el activo abren sus filas aquí.
        children: FILAS_DE_TABLA,
      },

      /**
       * Los activos cuelgan de su ubicación, también en la dirección.
       *
       * Un activo no existe por su cuenta: es el equipo que está **en** esa
       * sede. Que la dirección lo diga hace que volver atrás lleve a la
       * ubicación, que es de donde se venía.
       *
       * `nuevo` va antes que `:asset` o el editor de creación se leería como la
       * ficha de un activo llamado «nuevo».
       */
      {
        path: 'ubicaciones/:guid/activo/nuevo',
        title: 'Nuevo activo · Visitrack',

        /**
         * `nuevo` es literal en la ruta, así que no llega como parámetro.
         *
         * El editor decide si está trabajando sobre una ubicación o sobre un
         * activo mirando su entrada `asset`, y aquí se quedaba vacía: pulsar
         * «Nuevo activo» abría el editor de **la ubicación**. Se pasa por
         * `data`, que el enlace de entradas del router trata igual que un
         * parámetro de la dirección.
         */
        data: { asset: 'nuevo' },

        loadComponent: () =>
          import('./features/locations/entity-editor.component').then(
            (m) => m.EntityEditorComponent,
          ),
        // Las tablas (MD) de la ubicación o el activo abren sus filas aquí.
        children: FILAS_DE_TABLA,
      },
      {
        path: 'ubicaciones/:guid/activo/:asset',
        title: 'Activo · Visitrack',
        loadComponent: () =>
          import('./features/locations/location-detail.component').then(
            (m) => m.LocationDetailComponent,
          ),
      },
      {
        path: 'ubicaciones/:guid/activo/:asset/editar',
        title: 'Editar activo · Visitrack',
        loadComponent: () =>
          import('./features/locations/entity-editor.component').then(
            (m) => m.EntityEditorComponent,
          ),
        // Las tablas (MD) de la ubicación o el activo abren sus filas aquí.
        children: FILAS_DE_TABLA,
      },

      /**
       * Escanear la etiqueta de una sede o un equipo para comenzar allí.
       *
       * El botón de escanear de «Apps» en el móvil. Es una ruta y no solo un
       * diálogo para que la paleta y la cabecera puedan llevar a ella, y para
       * que la lista de varios resultados tenga dónde quedarse. Ver
       * `EscanearComponent`.
       */
      {
        path: 'escanear',
        title: 'Escanear código · Visitrack',
        loadComponent: () =>
          import('./features/escanear/escanear.component').then((m) => m.EscanearComponent),
      },
      {
        path: 'perfil',
        title: 'Mi perfil · Visitrack',
        loadComponent: () =>
          import('./features/profile/profile.component').then((m) => m.ProfileComponent),
      },
      {
        // Renovar el identificador de un navegador que trae uno demasiado
        // largo. La abre el armazón al arrancar. Ver `RenovarEquipoComponent`.
        path: 'renovar-equipo',
        title: 'Actualizar el equipo · Visitrack',
        loadComponent: () =>
          import('./features/profile/renovar-equipo/renovar-equipo.component').then(
            (m) => m.RenovarEquipoComponent,
          ),
      },
      {
        path: 'sincronizacion',
        title: 'Sincronización · Visitrack',
        loadComponent: () => import('./features/sync/sync.component').then((m) => m.SyncComponent),
      },
      /**
       * Borradores: lo que se abrió y nunca se guardó.
       *
       * Aparte porque caducan: sin un sitio donde verlos, lo que está a medias
       * solo aparece al entrar al formulario del que salió — y para entonces
       * puede haberse borrado solo.
       */
      {
        path: 'borradores',
        title: 'Borradores · Visitrack',
        loadComponent: () =>
          import('./features/drafts/drafts.component').then((m) => m.DraftsComponent),
      },
      {
        path: 'pendientes',
        title: 'Pendientes por subir · Visitrack',
        loadComponent: () =>
          import('./features/pending/pending.component').then((m) => m.PendingComponent),
      },
      {
        path: 'novedades',
        title: 'Novedades · Visitrack',
        loadComponent: () =>
          import('./features/novedades/novedades.component').then((m) => m.NovedadesComponent),
      },
      {
        path: 'correos-flujo',
        title: 'Correos del flujo · Visitrack',
        loadComponent: () =>
          import('./features/flow-emails/flow-emails.component').then(
            (m) => m.FlowEmailsComponent,
          ),
      },
      {
        path: 'avisos-flujo',
        title: 'Notificaciones del flujo · Visitrack',
        loadComponent: () =>
          import('./features/flow-pushes/flow-pushes.component').then(
            (m) => m.FlowPushesComponent,
          ),
      },
      /**
       * A donde lleva tocar una alerta de geocerca (push o aviso del navegador).
       *
       * `titulo` y `texto` llegan en la dirección: son lo que decía la alerta, y
       * así se enseñan aunque no haya red para traer el evento.
       */
      /**
       * El historial de eventos de geocerca. Los filtros van en la dirección
       * (`?desde=…&hasta=…&geocerca=…&pagina=…`) para que «Volver» desde el
       * detalle regrese a la misma página.
       */
      {
        path: 'geocerca-eventos',
        title: 'Eventos de geocerca · Visitrack',
        // Solo con el seguimiento por geocercas. El detalle de un evento, no:
        // se abre desde una push y no lee el GPS.
        canActivate: [permisoDeModuleGuard(PERMISO_SEGUIMIENTO_GEOCERCAS)],
        loadComponent: () =>
          import('./features/geocerca-eventos/geocerca-eventos.component').then(
            (m) => m.GeocercaEventosComponent,
          ),
      },
      {
        path: 'geocerca-evento/:clave',
        title: 'Evento de geocerca · Visitrack',
        loadComponent: () =>
          import('./features/geocerca-evento/geocerca-evento.component').then(
            (m) => m.GeocercaEventoComponent,
          ),
      },
      {
        path: 'archivos',
        title: 'Archivos · Visitrack',
        loadComponent: () =>
          import('./features/binaries/binaries.component').then((m) => m.BinariesComponent),
      },
      { path: '', pathMatch: 'full', redirectTo: 'inicio' },
    ],
  },
  { path: '**', redirectTo: '' },
];
