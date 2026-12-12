// Se ejecuta en el proceso REAL de Jest (no en el sandbox de los tests), así que el PATH que fija
// llega a los procesos hijo. Instala un `ssh` falso: ningún test unitario puede tocar un host real.
const { chmodSync, mkdirSync, writeFileSync } = require('fs');
const { tmpdir } = require('os');
const { join } = require('path');

module.exports = async () => {
  const dir = join(tmpdir(), 'specui-fake-ssh');
  mkdirSync(dir, { recursive: true });

  // Señales por fichero (las variables de entorno del test no llegan al proceso hijo):
  //   <dir>/sleep      → segundos a dormir antes de responder
  //   <dir>/fail       → responde con error (stderr "boom", stdout "parcial", código 7)
  //   <dir>/out.<cmd>  → salida a devolver cuando el comando remoto es `pwd`, `ls`, `printenv`, `mkdir` o `find`
  //   <dir>/ssh.calls  → una línea por llamada (salvo `-O`), para comprobar cuántas hace un servicio
  // Cada llamada deja sus argumentos, uno por línea, en <dir>/ssh.log (la última llamada gana).
  // `-O` (control master) responde 0.
  const script = [
    '#!/bin/sh',
    `dir="${dir}"`,
    'for a in "$@"; do',
    '  if [ "$a" = "-O" ]; then exit 0; fi',
    '  last="$a"',
    'done',
    'echo x >> "$dir/ssh.calls"',
    'if [ -f "$dir/sleep" ]; then sleep "$(cat "$dir/sleep")"; fi',
    'if [ -f "$dir/fail" ]; then echo boom 1>&2; echo parcial; exit 7; fi',
    'printf \'%s\\n\' "$@" > "$dir/ssh.log"',
    'case "$last" in',
    '  *"\'pwd\'"*) f="$dir/out.pwd";;',
    '  *"\'ls\'"*) f="$dir/out.ls";;',
    '  *"\'printenv\'"*) f="$dir/out.printenv";;',
    '  *"\'mkdir\'"*) f="$dir/out.mkdir";;',
    '  *"\'find\'"*) f="$dir/out.find";;',
    '  *) f="";;',
    'esac',
    'if [ -n "$f" ] && [ -f "$f" ]; then cat "$f"; else echo ok; fi',
  ].join('\n');
  writeFileSync(join(dir, 'ssh'), script);
  chmodSync(join(dir, 'ssh'), 0o755);

  process.env.PATH = `${dir}:${process.env.PATH}`;
  process.env.SPECUI_SSH_CONTROL_DIR = join(dir, 'ctl');
  // Ningún test debe leer ni escribir el ~/.specui/settings.json real (los que lo necesitan fijan el suyo).
  process.env.SPECUI_SETTINGS_PATH = join(dir, 'settings', 'settings.json');
};
