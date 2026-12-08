import type { ExtensionContext, ExtensionFactory } from "@oh-my-pi/pi-coding-agent";
import { appendFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { applyLocale, type Applied } from "./apply";
import { localizeSlashAutocomplete, type ProviderLike } from "./slash-autocomplete";
import { zhCN } from "./zh-CN";

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function debug(entry: Record<string, unknown>): void {
  if (!process.env.OMP_ZH_DEBUG) return;
  try {
    const directory = join(homedir(), ".omp", "logs");
    mkdirSync(directory, { recursive: true });
    appendFileSync(join(directory, "omp-zh-lite.log"), `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`);
  } catch {
    // Debug logging must never affect startup.
  }
}

interface ToggleResult {
  ok: boolean;
  message: string;
}

const extension: ExtensionFactory = (pi) => {
  let applied: Applied | undefined;
  let queue: Promise<ToggleResult> = Promise.resolve({ ok: true, message: "" });
  let shuttingDown = false;
  let autocompleteRegistered = false;

  const enable = async (): Promise<string | undefined> => {
    if (applied) return undefined;
    try {
      const result = await applyLocale(zhCN, process.platform);
      applied = result;
      debug({ event: "apply", pid: process.pid, stats: result.stats });
      if (process.env.OMP_ZH_DEBUG) {
        try {
          // Dynamic: the host rewrites these specifiers at extension-load time to its
          // in-process modules, and a failure here must not abort localization.
          const sdk = pi.pi as unknown as { Settings?: unknown };
          const settingsModule = await import("@oh-my-pi/pi-coding-agent/config/settings");
          const { createSettingsHost } = await import("@oh-my-pi/pi-coding-agent/config/settings-ui");
          const panel = createSettingsHost();
          const rows = new Map(panel.entries.map((entry) => [entry.path, entry]));
          const sample = rows.get("tui.motion")?.ui?.label;
          const zhLabels = panel.entries.filter((entry) => entry.ui && /[\u4e00-\u9fff]/.test(String(entry.ui.label))).length;
          debug({ event: "panel", shared: sdk.Settings === settingsModule.Settings, entries: panel.entries.length, zhLabels, sample });
          debug({
            event: "untranslated-detail",
            rows: result.stats.untranslated.map((path) => {
              const ui = rows.get(path)?.ui;
              return { path, label: ui?.label, description: ui?.description };
            }),
          });
        } catch (error) {
          debug({ event: "panel-error", error: message(error) });
        }
      }
      return undefined;
    } catch (error) {
      debug({ event: "apply-error", error: message(error) });
      return message(error);
    }
  };

  const disable = async (): Promise<string | undefined> => {
    if (!applied) return undefined;
    const errors = applied.restore();
    applied = undefined;
    if (process.env.OMP_ZH_DEBUG) {
      try {
        const { createSettingsHost } = await import("@oh-my-pi/pi-coding-agent/config/settings-ui");
        const panel = createSettingsHost();
        const sample = panel.entries.find((entry) => entry.path === "tui.motion")?.ui?.label;
        const zhLabels = panel.entries.filter((entry) => entry.ui && /[\u4e00-\u9fff]/.test(String(entry.ui.label))).length;
        debug({ event: "restore", errors, sample, zhLabels });
      } catch (error) {
        debug({ event: "restore-check-error", errors, error: message(error) });
      }
    }
    return errors.length ? errors.join("；") : undefined;
  };

  const setLanguage = (language: "zh" | "en"): Promise<ToggleResult> => {
    queue = queue.then(async () => {
      if (shuttingDown) return { ok: false, message: "会话正在退出" };
      if (language === "zh") {
        if (applied) return { ok: true, message: "设置面板已是中文" };
        const reason = await enable();
        return reason ? { ok: false, message: `汉化未生效：${reason}` } : { ok: true, message: "设置面板已切换为中文" };
      }
      if (!applied) return { ok: true, message: "设置面板已是英文原文" };
      const reason = await disable();
      return reason ? { ok: false, message: `恢复未完成：${reason}` } : { ok: true, message: "设置面板已恢复英文原文" };
    });
    return queue;
  };

  pi.on("session_start", async (_event, context: ExtensionContext) => {
    if (context.agent.kind !== "main") return;
    if (!autocompleteRegistered) {
      context.ui.addAutocompleteProvider((current) =>
        localizeSlashAutocomplete(current as unknown as ProviderLike, () => applied !== undefined) as unknown as typeof current,
      );
      autocompleteRegistered = true;
    }
    const result = await setLanguage("zh");
    if (!result.ok) context.ui.notify(result.message, "warning");
  });

  pi.on("session_shutdown", async (_event, context: ExtensionContext) => {
    if (context.agent.kind !== "main") return;
    shuttingDown = true;
    const reason = await disable();
    if (reason) context.ui.notify(`设置原文恢复失败：${reason}`, "warning");
  });

  pi.registerCommand("zh", {
    description: "切换设置面板语言（zh / en）",
    handler: async (args, context) => {
      if (context.agent.kind !== "main") {
        context.ui.notify("设置语言由主会话管理", "warning");
        return;
      }
      const input = args.trim().toLowerCase();
      if (input !== "" && input !== "zh" && input !== "en") {
        context.ui.notify("用法：/zh [zh|en]", "warning");
        return;
      }
      const result = await setLanguage(input === "en" ? "en" : "zh");
      context.ui.notify(result.message, result.ok ? "info" : "warning");
    },
  });
};

export default extension;
