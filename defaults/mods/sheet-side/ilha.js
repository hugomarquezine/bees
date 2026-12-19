// Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
// Ilha: abre a janelinha do topo da tela (mods/ilha/ilha.ps1) junto com o Bees e de novo
// quando ela é ligada nos ajustes. Ela mesma fecha ao ser desligada ou quando o Bees fecha,
// e não abre duas vezes para a mesma casa. Só no Windows.

import { appHome, exec, readTextFile } from "herdr";
import os from "os";

const INTERVALO = 2000;
let rodando = false;

// null: desligada. Senão, a marca da última vez que foi ligada: desligar e ligar depressa
// entre duas olhadas também abre de novo.
async function ligada() {
  const texto = await readTextFile(appHome() + "\\ilha.json").catch(() => null);
  try { const a = JSON.parse(texto); return a?.ligada === false ? null : `vez ${a?.vez ?? 0}`; } catch { return "vez 0"; }
}

async function abrir() {
  const q = (s) => `'${s.replace(/'/g, "''")}'`;
  const casa = appHome();
  // Lido como UTF-8 e rodado como bloco: não depende da política de scripts do Windows.
  // O pai deste PowerShell é o próprio Bees: a ilha fecha junto com ele.
  const cmd = `$p = (Get-CimInstance Win32_Process -Filter "ProcessId=$PID").ParentProcessId; $a = [string](Get-Process -Id $p).Path; `
    + `$c = ${q(`. ([scriptblock]::Create([IO.File]::ReadAllText(${q(casa + "\\mods\\ilha\\ilha.ps1")}))) -Casa ${q(casa)} -Bees `)} + $p + " -App '" + $a.Replace("'", "''") + "'"; `
    + `Start-Process -FilePath powershell -WindowStyle Hidden -ArgumentList ('-NoProfile -NonInteractive -Command "' + $c + '"')`;
  const r = await exec("powershell", ["-NoProfile", "-NonInteractive", "-Command", cmd], { timeout: 15000 });
  if (r.code !== 0) throw new Error(r.stderr.trim().slice(0, 200));
}

/** Liga a ilha uma vez por janela (a parte "foot" da barra lateral chama). */
export function vigiarIlha(cx) {
  if (rodando || !/^win/i.test(os.platform())) return null;
  rodando = true;
  return cx.spawn(async (cx) => {
    let aberta = null;
    for (;;) {
      try {
        const quer = await ligada();
        const antes = aberta;
        aberta = quer; // antes de abrir: se falhar, não insiste a cada volta
        if (quer && quer !== antes) await abrir();
      } catch (e) {
        console.warn("ilha:", String(e?.message ?? e));
      }
      await cx.sleep(INTERVALO);
    }
  });
}
