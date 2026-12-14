// Directo de los paneles que están en todas las vistas (últimas jugadas y chat). Van por
// una sola conexión: sin HTTP/2 el navegador solo admite 6 por web entre todas las
// pestañas. Por lo mismo, las que no se ven cierran la suya.
const RETRY = 5000;
const panels = new Map(); // tema → fn(estado)
export const onPanel = (topic, fn) => panels.set(topic, fn);

let source = null;
let retry;
function connect() {
  clearTimeout(retry);
  source?.close();
  source = null;
  if (document.hidden) return;
  source = new EventSource(`/api/live/${[...panels.keys()].join(',')}`);
  for (const [topic, fn] of panels) source.addEventListener(topic, (e) => fn(JSON.parse(e.data)));
  // Los cortes los reintenta solo el navegador, pero no las respuestas de error
  source.onerror = () => { if (source?.readyState === EventSource.CLOSED) retry = setTimeout(connect, RETRY); };
}
// Se llama una vez, cuando todos los paneles se han apuntado
export function startPanels() {
  document.addEventListener('visibilitychange', connect);
  connect();
}
