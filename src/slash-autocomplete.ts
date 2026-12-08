import { slashCommandDescriptions } from "./slash-commands";

interface Item {
  value: string;
  label?: string;
  description?: string;
  nativeDetail?: string;
  state?: string;
  [key: string]: unknown;
}

interface Suggestions {
  items: Item[];
  prefix: string;
}

export interface ProviderLike {
  getSuggestions(...args: unknown[]): Promise<Suggestions | null>;
  trySyncSlashCompletion?(text: string): Suggestions | null;
  applyCompletion?(...args: unknown[]): unknown;
  [key: string]: unknown;
}

const byDescription = new Map(slashCommandDescriptions.map((entry) => [entry.en, entry]));

/** English live labels of dynamic commands whose autocomplete line is `Label: state`. */
const labels: Record<string, string> = {
  Advisor: "顾问",
  Browser: "浏览器",
  Collab: "协作",
  Compact: "上下文压缩",
  Context: "上下文",
  "Extended context": "扩展上下文",
  Fast: "快速服务",
  Force: "强制工具",
  Goal: "目标",
  Jobs: "后台任务",
  "Leave collab": "离开协作",
  Login: "登录",
  Loop: "循环",
  Model: "模型",
  Plan: "计划",
  Presets: "预设",
  Scheduled: "已安排",
  "Skill listing": "技能列表",
  Thinking: "思考",
  Todos: "待办",
  Tools: "工具",
  Ultrafast: "Ultrafast",
  Vibe: "Vibe",
};

const states: Record<string, string> = {
  on: "开启",
  off: "关闭",
  paused: "已暂停",
  disabled: "已禁用",
  headless: "无头",
  visible: "可见",
  guest: "访客",
  none: "无",
  "none selected": "未选择",
  "none saved": "尚未保存",
  "none available": "无可用工具",
  "no active tools": "无启用的工具",
  "not in collab": "未加入协作",
  "read-only guest": "只读访客",
  "disabled in settings": "已在设置中禁用",
  "blocked by plan mode": "计划模式启用中，无法开启",
  "blocked by goal mode": "目标模式启用中，无法开启",
  "configured, no model": "已配置，未选择模型",
  "context unavailable": "上下文不可用",
  "model default": "模型默认",
};

const goalStates: Record<string, string> = {
  active: "进行中",
  paused: "已暂停",
  "budget-limited": "预算受限",
  complete: "已完成",
  dropped: "已放弃",
};

function translateState(label: string, state: string): string {
  switch (label) {
    case "Goal": {
      const match = /^(active|paused|budget-limited|complete|dropped) \((.*)\)$/.exec(state);
      if (match) return `${goalStates[match[1]!]}（${match[2]}）`;
      break;
    }
    case "Advisor": {
      const advisors = /^on \((\d+) advisors?\)$/.exec(state);
      if (advisors) return `开启（${advisors[1]} 位顾问）`;
      const detail = /^on \((.*)\)$/.exec(state);
      if (detail) return `开启（${detail[1]}）`;
      break;
    }
    case "Collab": {
      const hosting = /^hosting \((\d+) guests?\)$/.exec(state);
      if (hosting) return `主持中（${hosting[1]} 位访客）`;
      break;
    }
    case "Force": {
      const tools = /^(\d+) active tools$/.exec(state);
      if (tools) return `${tools[1]} 个启用的工具`;
      break;
    }
    case "Compact": {
      const used = /^context (\d+)% used$/.exec(state);
      if (used) return `上下文已使用 ${used[1]}%`;
      break;
    }
    case "Presets": {
      const saved = /^(\d+) saved$/.exec(state);
      if (saved) return `已保存 ${saved[1]} 项`;
      break;
    }
    case "Scheduled": {
      if (/^\d+$/.test(state)) return `${state} 条已安排`;
      break;
    }
    case "Todos": {
      const open = /^(\d+) open \((\d+) in progress, (\d+) done\)$/.exec(state);
      if (open) return `${open[1]} 项未完成（${open[2]} 项进行中，${open[3]} 项已完成）`;
      break;
    }
    case "Jobs": {
      const jobs = /^(\d+) running, (\d+) recent$/.exec(state);
      if (jobs) return `${jobs[1]} 项运行中，${jobs[2]} 项最近`;
      break;
    }
    case "Tools": {
      const tools = /^(\d+) active \/ (\d+) available$/.exec(state);
      if (tools) return `${tools[1]} 个启用 / ${tools[2]} 个可用`;
      break;
    }
    case "Context": {
      const context = /^(\d+)% \(([\d,]+)\/([\d,]+)\)$/.exec(state);
      if (context) return `${context[1]}%（${context[2]}/${context[3]}）`;
      break;
    }
    case "Login": {
      const waiting = /^waiting for (.+) callback$/.exec(state);
      if (waiting) return `等待 ${waiting[1]} 回调`;
      break;
    }
    case "Loop": {
      const detail = /^on \((.*)\)$/.exec(state);
      if (detail) {
        let text = detail[1]!;
        if (text === "repeating prompt") text = "重复提示";
        else if (text === "waiting for next prompt") text = "等待下一条提示";
        return `开启（${text}）`;
      }
      break;
    }
    case "Plan":
    case "Vibe":
    case "Fast":
    case "Ultrafast": {
      const detail = /^on(?: \((.*)\))?$/.exec(state);
      if (detail) return detail[1] ? `开启（${detail[1]}）` : "开启";
      break;
    }
  }
  return states[state] ?? state;
}

/** Translate one `Label: state` line, or return it unchanged when the label is unknown. */
function translateLabeled(text: string): string {
  const match = /^([A-Za-z][A-Za-z ]*?): (.*)$/.exec(text);
  if (!match) return text;
  const zhLabel = labels[match[1]!];
  if (!zhLabel) return text;
  return `${zhLabel}：${translateState(match[1]!, match[2]!)}`;
}

function translateSegment(text: string): string {
  const direct = byDescription.get(text);
  if (direct) return direct.zh.replace("{key}", direct.keyHint ?? "");
  const labeled = translateLabeled(text);
  if (labeled !== text) return labeled;
  const spaced = /^(\d+) skills?$/.exec(text);
  if (spaced) return `${spaced[1]} 项技能`;
  for (const entry of slashCommandDescriptions) {
    if (!entry.keyHint) continue;
    const offset = entry.en.indexOf(entry.keyHint);
    if (offset < 0) continue;
    const before = entry.en.slice(0, offset);
    const after = entry.en.slice(offset + entry.keyHint.length);
    if (text.startsWith(before) && text.endsWith(after)) {
      const key = text.slice(before.length, text.length - after.length);
      if (key) return entry.zh.replace("{key}", key);
    }
  }
  return text;
}

/** Translate a full autocomplete description, preserving an argument hint prefix. */
function translateText(text: string | undefined): string | undefined {
  if (!text) return text;
  const direct = translateSegment(text);
  if (direct !== text) return direct;
  const split = text.lastIndexOf(" - ");
  if (split > 0) {
    const tail = text.slice(split + 3);
    const translated = translateSegment(tail);
    if (translated !== tail) return `${text.slice(0, split + 3)}${translated}`;
  }
  return text;
}

function translateItem(item: Item): Item {
  let description = translateText(item.description);
  const nativeDetail = translateText(item.nativeDetail);
  let state = item.state;
  if (state !== undefined && item.description) {
    const split = item.description.lastIndexOf(" - ");
    const segment = split > 0 ? item.description.slice(split + 3) : item.description;
    const label = /^([A-Za-z][A-Za-z ]*?): /.exec(segment)?.[1];
    if (label && labels[label]) state = translateState(label, state);
  }
  if (description === item.description && nativeDetail === item.nativeDetail && state === item.state) return item;
  return {
    ...item,
    ...(description !== undefined && { description }),
    ...(nativeDetail !== undefined && { nativeDetail }),
    ...(state !== undefined && { state }),
  };
}

/**
 * Wrap only the display fields of the built-in autocomplete provider; matching,
 * insertion, and command execution stay owned by the host.
 */
export function localizeSlashAutocomplete<T extends ProviderLike>(current: T, isChinese: () => boolean): T {
  const originals = new WeakMap<object, object>();
  const localize = (result: Suggestions | null): Suggestions | null => {
    if (!result || !isChinese() || !/^\s*\/[^\s/]*$/.test(result.prefix)) return result;
    let items: Item[] | undefined;
    for (let index = 0; index < result.items.length; index += 1) {
      const item = result.items[index]!;
      const translated = translateItem(item);
      if (translated === item) continue;
      originals.set(translated, item);
      items ??= result.items.slice();
      items[index] = translated;
    }
    return items ? { ...result, items } : result;
  };
  return new Proxy(current, {
    get(target, property, receiver) {
      if (property === "getSuggestions") {
        return async (...args: unknown[]) => localize(await target.getSuggestions.apply(target, args));
      }
      if (property === "trySyncSlashCompletion" && target.trySyncSlashCompletion) {
        const method = target.trySyncSlashCompletion;
        return (text: string) => localize(method.call(target, text));
      }
      if (property === "applyCompletion") {
        const apply = target.applyCompletion;
        if (!apply) return undefined;
        return (...args: unknown[]) => {
          const item = args[3];
          if (item && typeof item === "object" && originals.has(item)) args[3] = originals.get(item);
          return apply.apply(target, args);
        };
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) as T;
}
