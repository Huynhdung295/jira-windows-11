import { execFileSync } from "node:child_process";
import http from "node:http";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PORT_START = 4590;
const PORT_END = 4599;

export function probeJiraControllerHealth(port) {
  return new Promise((resolveProbe) => {
    const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        resolveProbe(null);
        return;
      }
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (c) => {
        body += c;
      });
      res.on("end", () => {
        try {
          const parsed = JSON.parse(body);
          if (parsed && parsed.ok === true && parsed.service === "jira-controller") {
            resolveProbe({
              port,
              pid: typeof parsed.pid === "number" ? parsed.pid : undefined,
            });
            return;
          }
        } catch {
          // ignore
        }
        resolveProbe(null);
      });
    });
    req.setTimeout(350, () => {
      req.destroy();
      resolveProbe(null);
    });
    req.on("error", () => resolveProbe(null));
  });
}

function findLegacyPidByPortWindows(port) {
  if (process.platform !== "win32") return null;
  try {
    const psScript = [
      `$c = Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1;`,
      "if ($c) {",
      "  $p = Get-CimInstance Win32_Process -Filter \"ProcessId=$($c.OwningProcess)\" -ErrorAction SilentlyContinue;",
      "  if ($p -and ($p.CommandLine -match 'jira-controller')) { Write-Output $p.ProcessId }",
      "}",
    ].join(" ");
    const out = execFileSync("powershell.exe", ["-NoProfile", "-Command", psScript], {
      encoding: "utf8",
      timeout: 2500,
    }).trim();
    const pid = Number(out);
    return Number.isInteger(pid) && pid > 0 ? pid : null;
  } catch {
    return null;
  }
}

async function waitForPortRelease(port, timeoutMs = 2500) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!(await probeJiraControllerHealth(port))) return;
    await new Promise((r) => setTimeout(r, 120));
  }
}

export async function stopExistingJiraControllers() {
  const stoppedPids = [];
  for (let port = PORT_START; port <= PORT_END; port++) {
    const active = await probeJiraControllerHealth(port);
    if (!active) continue;
    const targetPid = active.pid ?? findLegacyPidByPortWindows(port);
    if (!targetPid || targetPid === process.pid) continue;
    try {
      process.kill(targetPid);
      stoppedPids.push(targetPid);
      await waitForPortRelease(port);
    } catch {
      // ignore
    }
  }
  return stoppedPids;
}

const isCli =
  Boolean(process.argv[1]) && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]);

if (isCli) {
  const stopped = await stopExistingJiraControllers();
  if (stopped.length > 0) {
    console.log(`[jira-controller] Cleared previous instance PID(s): ${stopped.join(", ")}`);
  }
}
