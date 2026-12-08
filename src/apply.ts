import type { LocalePack, OptionTranslation, SettingTranslationFields } from "./types";

interface UiLike {
  label?: unknown;
  description?: unknown;
  warning?: unknown;
  options?: unknown;
}

interface Mutation {
  target: Record<string, unknown>;
  key: string;
  location: string;
  original: PropertyDescriptor | undefined;
  value: unknown;
  getter?: () => string;
}

export interface ApplyStats {
  table: number;
  matched: number;
  mutations: number;
  missingInHost: string[];
  untranslated: string[];
  skipped: string[];
}

export interface Applied {
  restore(): string[];
  stats: ApplyStats;
}

const PLACEHOLDER = /\{([a-zA-Z]+)\}/g;

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Overlay Chinese labels/descriptions onto the live settings registry. The panel
 * rebuilds its rows from these objects on every open, so the mutation is visible
 * without touching the binary, config files, or values.
 */
export async function applyLocale(locale: LocalePack, platform: string): Promise<Applied> {
  const { orderedSettings } = await import("@oh-my-pi/pi-coding-agent/config/all-settings");
  const settings = orderedSettings();
  const byId = new Map(settings.map((setting) => [setting.id, setting]));

  const pending: Mutation[] = [];
  const missingInHost: string[] = [];
  const skipped: string[] = [];
  let matched = 0;

  for (const [path, translation] of Object.entries(locale.settings)) {
    const setting = byId.get(path);
    if (!setting) {
      missingInHost.push(path);
      continue;
    }
    const ui = setting.definition?.ui as unknown as UiLike | undefined;
    if (!ui) continue;
    const fields = translation.byPlatform?.[platform] ?? translation;
    matched += 1;
    queueText(pending, ui, "label", fields, path);
    queueDescription(pending, ui, fields, path);
    queueText(pending, ui, "warning", fields, path);
    queueOptions(pending, ui, fields, path);
  }

  const applied: Mutation[] = [];
  const failed: string[] = [];
  for (const mutation of pending) {
    if (write(mutation)) applied.push(mutation);
    else failed.push(mutation.location);
  }

  const untranslated: string[] = [];
  for (const setting of settings) {
    if (setting.definition?.ui && !Object.hasOwn(locale.settings, setting.id)) {
      untranslated.push(setting.id);
    }
  }

  const restore = (): string[] => {
    const errors: string[] = [];
    for (let index = applied.length - 1; index >= 0; index -= 1) {
      const mutation = applied[index]!;
      try {
        if (!isOurs(mutation)) continue;
        if (mutation.original) Reflect.defineProperty(mutation.target, mutation.key, mutation.original);
        else Reflect.deleteProperty(mutation.target, mutation.key);
      } catch (error) {
        errors.push(`${mutation.location}: ${message(error)}`);
      }
    }
    applied.length = 0;
    return errors;
  };

  return {
    restore,
    stats: {
      table: Object.keys(locale.settings).length,
      matched,
      mutations: applied.length,
      missingInHost,
      untranslated,
      skipped: [...failed, ...skipped],
    },
  };
}

function queueText(pending: Mutation[], target: Record<string, unknown>, key: "label" | "warning", fields: SettingTranslationFields, path: string): void {
  const value = fields[key];
  if (value === undefined) return;
  queue(pending, target, key, value, `schema.${path}.ui.${key}`);
}

function queueDescription(pending: Mutation[], target: Record<string, unknown>, fields: SettingTranslationFields, path: string): void {
  const template = fields.description;
  if (template === undefined) return;
  if (fields.descriptionSource) {
    queue(pending, target, "description", undefined, `schema.${path}.ui.description`, localizedDescription(target, fields.descriptionSource, template));
    return;
  }
  queue(pending, target, "description", template, `schema.${path}.ui.description`);
}

function queueOptions(pending: Mutation[], target: Record<string, unknown>, fields: SettingTranslationFields, path: string): void {
  const options = target.options;
  if (!Array.isArray(options) || !fields.options) return;
  let copy: unknown[] | undefined;
  options.forEach((option, index) => {
    const value = (option as { value?: unknown } | null)?.value;
    if (typeof value !== "string") return;
    const translation: OptionTranslation | undefined = fields.options?.[value];
    if (!translation) return;
    const next = { ...(option as Record<string, unknown>) };
    if (translation.label !== undefined) next.label = translation.label;
    if (translation.description !== undefined) next.description = translation.description;
    if (!copy) copy = options.slice();
    copy[index] = next;
  });
  if (copy) queue(pending, target, "options", copy, `schema.${path}.ui.options`);
}

function queue(pending: Mutation[], target: Record<string, unknown>, key: string, value: unknown, location: string, getter?: () => string): void {
  const original = Object.getOwnPropertyDescriptor(target, key);
  if (!getter && original?.get === undefined && Object.is(Reflect.get(target, key), value)) return;
  pending.push({ target, key, location, original, value, getter });
}

function write(mutation: Mutation): boolean {
  const descriptor = mutation.original;
  try {
    if (mutation.getter) {
      if (descriptor && descriptor.configurable === false) return false;
      return Reflect.defineProperty(mutation.target, mutation.key, {
        configurable: descriptor?.configurable ?? true,
        enumerable: descriptor?.enumerable ?? true,
        get: mutation.getter,
      });
    }
    if (descriptor && !("value" in descriptor)) {
      if (descriptor.configurable === false) return false;
      return Reflect.defineProperty(mutation.target, mutation.key, {
        configurable: true,
        enumerable: descriptor.enumerable ?? true,
        value: mutation.value,
        writable: true,
      });
    }
    if (descriptor && descriptor.writable === false) {
      if (descriptor.configurable === false) return false;
      return Reflect.defineProperty(mutation.target, mutation.key, {
        ...descriptor,
        configurable: true,
        value: mutation.value,
        writable: true,
      });
    }
    Reflect.set(mutation.target, mutation.key, mutation.value);
    return Object.is(Reflect.get(mutation.target, mutation.key), mutation.value);
  } catch {
    return false;
  }
}

function isOurs(mutation: Mutation): boolean {
  const current = Object.getOwnPropertyDescriptor(mutation.target, mutation.key);
  return mutation.getter ? current?.get === mutation.getter : (current ? Object.is(current.value, mutation.value) : false);
}

/** Keep live key hints (`{accept}` …) by reading them from the current English text. */
function localizedDescription(target: Record<string, unknown>, source: string, template: string): () => string {
  const original = Object.getOwnPropertyDescriptor(target, "description");
  const snapshot = String(Reflect.get(target, "description") ?? "");
  const names = [...source.matchAll(/\{([a-zA-Z]+)\}/g)].map((match) => match[1]!);
  const literals = source.split(/\{[a-zA-Z]+\}/g);
  return () => {
    let english = snapshot;
    try {
      if (original?.get) english = String(original.get.call(target) ?? "");
    } catch {
      return snapshot;
    }
    if (!english.startsWith(literals[0] ?? "")) return english;
    const hints: Record<string, string> = {};
    let offset = (literals[0] ?? "").length;
    for (let index = 0; index < names.length; index += 1) {
      const suffix = literals[index + 1] ?? "";
      const end = suffix ? english.indexOf(suffix, offset) : english.length;
      if (end < offset) return english;
      hints[names[index]!] = english.slice(offset, end);
      offset = end + suffix.length;
    }
    if (offset !== english.length) return english;
    return template.replace(PLACEHOLDER, (token, name: string) => hints[name] ?? token);
  };
}
