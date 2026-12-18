/**
 * Dónde está el navegador, para las reglas que preguntan por `GPS_AQUI`
 * (18-dic-2026).
 *
 * El motor de flujos es síncrono y no puede esperar al GPS, así que aquí se
 * guarda la última posición conocida y el motor la lee al evaluar. Solo se
 * empieza a vigilar cuando un flujo de verdad pregunta por ella: pedir permiso
 * de ubicación a quien llena un formulario que no la usa no tiene sentido.
 */
let ultima: { lat: number; lng: number } | null = null;
let vigilando = false;

/** La última posición conocida, o `null` si todavía no hay ninguna. */
export function posicionDelAparato(): { lat: number; lng: number } | null {
  return ultima;
}

/** Empieza a seguir la posición. Llamarla más de una vez no hace nada. */
export function vigilarPosicion(): void {
  if (vigilando || typeof navigator === 'undefined' || !navigator.geolocation) return;
  vigilando = true;

  navigator.geolocation.watchPosition(
    (p) => {
      ultima = { lat: p.coords.latitude, lng: p.coords.longitude };
    },
    () => {
      // Sin permiso o sin señal: las reglas con `GPS_AQUI` no se cumplen.
    },
    { enableHighAccuracy: true, maximumAge: 60_000 },
  );
}
