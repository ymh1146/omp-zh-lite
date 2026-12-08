export interface OptionTranslation {
  label?: string;
  description?: string;
}

export interface SettingTranslationFields {
  /** SHA-256 of the upstream UI metadata this entry was reviewed against. */
  sourceHash?: string;
  label?: string;
  description?: string;
  /** Official English template used to capture live key hints from its original getter. */
  descriptionSource?: string;
  warning?: string;
  options?: Record<string, OptionTranslation>;
}

export interface SettingTranslation extends SettingTranslationFields {
  byPlatform?: Record<string, SettingTranslationFields | undefined>;
}

export interface LocalePack {
  locale: "zh-CN";
  sourceOmpVersion: string;
  settings: Record<string, SettingTranslation>;
}
