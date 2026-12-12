/**
 * Vigilante del proceso padre. La app de escritorio lanza el backend con la entrada estándar en una tubería: si la app muere de golpe
 * (fallo, `kill -9`), el sistema cierra la tubería y el backend se apaga solo en vez de quedarse huérfano. Solo se activa con
 * `SPECUI_DESKTOP=1`: `npm run start:dev` o un `node dist/main.js` normal pueden tener la entrada cerrada sin que eso signifique nada.
 * Devuelve si quedó activo. `exit` y el flujo son inyectables para poder probarlo.
 */
export function watchParent(
  env: NodeJS.ProcessEnv = process.env,
  stdin: NodeJS.ReadableStream = process.stdin,
  exit: (code: number) => void = (code) => process.exit(code),
): boolean {
  if (env.SPECUI_DESKTOP !== '1') return false;
  let stopped = false;
  const stop = (): void => { if (!stopped) { stopped = true; exit(0); } };
  stdin.on('end', stop);
  stdin.on('close', stop);
  stdin.on('error', stop);
  stdin.resume(); // sin esto un flujo en pausa no llega a emitir `end`
  return true;
}
