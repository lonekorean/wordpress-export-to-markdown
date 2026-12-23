# Plan: YAML runtime configuration

## Goal

Add `--yaml <filename>` so a user can supply the application's runtime configuration in a YAML file instead of passing individual configuration options on the command line. This document proposes behavior; the feature is not implemented yet.

```sh
npx wordpress-export-to-markdown --yaml config.yaml
```

## Proposed behavior

- `--yaml` selects a YAML file. Its path may be absolute or relative to the process working directory.
- In YAML mode, reject explicitly supplied runtime configuration options such as `--input` or `--wizard`, rather than silently ignoring them or merging two sources. Help remains available through `--help`.
- The YAML file may omit settings. Omitted settings use the existing defaults from [`src/questions.js`](../src/questions.js), **except `wizard` defaults to `false` in YAML mode**. This makes a configuration file suitable for unattended execution.
- If the file explicitly sets `wizard: true`, run the existing wizard only for wizard questions absent from the file. The file's values take precedence over wizard answers, and the wizard fills missing prompted values. Use existing defaults for other missing values.
- Without `--yaml`, preserve the current CLI and wizard behavior.
- Resolve relative `input` and `output` paths against the process working directory, not the YAML file's directory. This matches current CLI behavior. The input file must exist; the output directory can be created by the writer.
- Reject unreadable or malformed YAML, an empty document or non-mapping root, duplicate or unknown keys, and invalid values with a useful error before parsing the WordPress export or writing output. YAML configuration failures should result in a nonzero process exit status.

In YAML mode the effective order is: YAML values, then wizard answers for missing prompted values if enabled, then defaults. No runtime CLI options are merged. `--yaml` itself is an intake control and must not be copied into `shared.config`.

## Proposed YAML format

Use one flat mapping with the existing long option names as keys, without `--`. Use YAML booleans and integers rather than strings for those types. Keys are case-sensitive. `frontmatter-fields` is a sequence of strings; aliases use the existing `field:alias` syntax.

| Key | YAML type / allowed values | Default in YAML mode |
| --- | --- | --- |
| `input` | String; path to an existing XML file | `export.xml` |
| `output` | String; output directory path | `output` |
| `post-folders` | Boolean | `true` |
| `prefix-date` | Boolean | `false` |
| `date-folders` | `none`, `year`, or `year-month` | `none` |
| `save-images` | `all`, `attached`, `scraped`, or `none` | `all` |
| `wizard` | Boolean | `false` |
| `frontmatter-fields` | Sequence of field names or `field:alias` strings | `[title, date, categories, tags, coverImage, draft]` |
| `request-delay` | Non-negative integer, milliseconds | `500` |
| `write-delay` | Non-negative integer, milliseconds | `25` |
| `timezone` | String; Luxon timezone | `utc` |
| `include-time` | Boolean | `false` |
| `date-format` | String; Luxon format, or empty string | `""` |
| `quote-date` | Boolean | `false` |
| `strict-ssl` | Boolean | `true` |

Defaults should be obtained from the question definitions rather than duplicated in code. The current [`README.md`](../README.md) lists a `write-delay` default of `10`, but the implementation in `questions.js` uses `25`; use the implementation's value and update the documentation when implementing the feature.

### Example `config.yaml`

```yaml
# Paths are relative to the directory where the command is run.
input: export.xml
output: output

post-folders: true
prefix-date: false
date-folders: year-month
save-images: all
wizard: false

frontmatter-fields:
  - title
  - "date:created"
  - categories
  - tags
  - coverImage
  - draft

request-delay: 500
write-delay: 25
timezone: utc
include-time: false
date-format: ""
quote-date: false
strict-ssl: true
```

For `frontmatter-fields`, support the existing getters (`author`, `categories`, `coverImage`, `date`, `draft`, `excerpt`, `id`, `slug`, `tags`, `title`, and `type`), preserving sequence order. Validate each field and any non-empty alias before the conversion starts. A minimal file may use `{}` to select all YAML-mode defaults; a zero-length or otherwise empty YAML document is rejected.

## Implementation plan

1. **Add a YAML parser.** Add a direct runtime dependency such as `yaml` to [`package.json`](../package.json), choosing a version compatible with the project's declared Node.js requirement. Update the tracked [`package-lock.json`](../package-lock.json) with the package manager. Use the parser's safe data parsing and duplicate-key error handling; reject multiple YAML documents.
2. **Register the option.** Add `--yaml <filename>` to the Commander setup in [`src/intake.js`](../src/intake.js), keeping it separate from normal runtime questions. Parse the CLI once and use Commander option value sources to detect explicitly supplied runtime options, including ones set to their default value. Reject mixed sources with an actionable message, without treating Commander defaults as explicit options.
3. **Load and validate the file.** Read it as UTF-8, report the filename and underlying read/parse error, require a mapping, and compare keys against [`questions.load()`](../src/questions.js). Do not use prototype-inherited keys as configuration. Check YAML value types before calling existing normalizers: `filePath` expects a string, `integer` uses permissive `parseInt`, and `list` accepts arrays without checking their elements. Validate choices against each question's `choices`, and validate frontmatter field and alias strings. Do not silently coerce invalid YAML values.
4. **Build the effective configuration.** Convert accepted kebab-case keys to the camelCase names used by `shared.config`. Normalize file values and missing defaults through the same relevant paths as CLI values. In particular, validate a defaulted `input` only after deciding whether YAML or the wizard supplies it; otherwise a missing default `export.xml` could fail before an explicit YAML path is used. Apply the YAML-mode wizard default and, when explicitly enabled, reuse `getWizardAnswers()` for missing prompted questions. Populate `shared.config` only after successful validation.
5. **Preserve error and compatibility behavior.** Provide a nonzero exit status for YAML load/validation failures; [`app.js`](../app.js) currently catches top-level errors without explicitly setting one. Scope any error-handling change so existing CLI behavior is not unintentionally changed. Leave XML parsing, Markdown conversion, and writing unchanged.
6. **Document usage.** Update [`README.md`](../README.md) with the option, format, example, defaults, source exclusivity, wizard behavior, path resolution, and errors. Correct its `write-delay` default. Update [`sw_arch.md`](./sw_arch.md) to describe the added configuration source and dependency.

## Verification plan

The repository currently has no declared test runner or test suite. Use Node's built-in `node:test` and temporary fixtures for focused automated tests; avoid network access by setting `save-images: none` in end-to-end cases.

- Run a real CLI conversion with a small valid XML fixture and YAML settings; verify output path, Markdown, frontmatter order/alias, and exit status.
- Verify omitted options use the stated defaults, including `wizard: false`, and that a valid YAML `input` works even when the default input file is absent.
- Verify `wizard: true` prompts only for missing wizard settings, using a controlled prompt stub or isolated intake test; supplied YAML answers must not be prompted for or overwritten.
- Verify that explicitly passing any runtime option alongside `--yaml` fails, including an option whose value equals its default; `--help` remains usable.
- Verify relative YAML, input, and output paths from a working directory different from the configuration file's directory.
- Verify missing/unreadable files, invalid YAML, duplicate keys, multiple documents, empty/non-mapping roots, unknown keys, invalid types, invalid choices, negative or fractional delays, invalid list elements, and invalid frontmatter names/aliases all fail before conversion with a clear error and nonzero exit.
- Regression-test ordinary CLI usage without `--yaml`, including CLI-provided options, defaults with `--wizard=false`, and wizard behavior.

Run the focused tests and a CLI help smoke test after implementation. No production code changes are included in this plan.
