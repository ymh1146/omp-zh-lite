# omp-zh-lite

给官方 Oh My Pi（OMP）提供简体中文显示：原生 `/settings` 的设置名与说明，以及斜杠命令补全说明。插件在运行时覆盖宿主内存中的实时元数据，不分叉、不替换二进制、不写配置。

## 功能

- 设置面板：OMP 19.4.8 的 521 项设置全部覆盖，包括名称、说明、风险提示与选项文案；页签、分组、设置值保持官方原样。
- 命令补全：93 个内置命令及 5 个扩展命令的说明；动态状态一并翻译（如 `计划：开启（plan.md）`、`上下文压缩：上下文已使用 3%`），模型 ID、effort 级别、路径与命令名保持原文。
- 即时切换：`/zh` 或 `/zh zh` 挂载中文，`/zh en` 还原英文；会话结束时自动还原原始描述符。
- 升级安全：设置按路径匹配，命令按精确英文匹配；上游新增或改写的条目自动保持英文，不会误译、不会阻止启动。
- 无副作用：只改显示属性，不读取设置值或凭据，不写 `config.yml`。

## 环境

- 官方 OMP 19.x，Bun ≥ 1.4
- 已验证：Windows x64 + OMP 19.4.8（插件仅使用 OMP 扩展 API，无平台相关代码）

## 安装

GitHub（上传后把 `<owner>` 换成实际仓库所有者）：

```sh
omp plugin install github:<owner>/omp-zh-lite
```

本地开发：

```sh
omp plugin link /path/to/omp-zh-lite
omp plugin doctor omp-zh-lite --json
```

安装或更新后重启 OMP。

## 使用

- 打开 `/settings`，设置名与说明显示中文。
- `/zh`：挂载中文；`/zh en`：恢复英文原文；无需重启。
- 在输入框输入 `/` 查看中文命令说明。

## 升级后

- 新版本新增的设置项保持英文，已有条目继续生效；改名的设置按路径自动跳过。
- 需要补齐译文时：
  - 设置：编辑 `src/zh-CN.ts`，键为设置路径（如 `tui.motion`），支持 `label`、`description`、`warning`、`options`。
  - 命令：编辑 `src/slash-commands.ts`，`en` 必须与上游 TUI 文案逐字一致；动态键位用 `keyHint` 标记。
- 已翻译但上游改过文案的条目会回退英文，这是刻意的安全策略。

## 调试

```sh
OMP_ZH_DEBUG=1 omp
```

日志写入 `~/.omp/logs/omp-zh-lite.log`，包含应用/还原结果、未匹配的设置路径与面板自检。

## 目录

```
src/index.ts              扩展入口：会话启动挂载、退出还原、/zh 命令
src/apply.ts              设置元数据覆盖与还原
src/zh-CN.ts              设置翻译表
src/slash-commands.ts     命令说明翻译表
src/slash-autocomplete.ts 补全列表显示包装
src/types.ts              翻译数据类型
```

## 许可

MIT。`src/zh-CN.ts` 的数据集源自 [rockythink/omp-settings-zh](https://github.com/rockythink/omp-settings-zh)（MIT），详见 `THIRD_PARTY_NOTICES.md`。
