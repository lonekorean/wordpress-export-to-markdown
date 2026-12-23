# Changelog

This changelog describes changes in this fork compared with upstream
`lonekorean/wordpress-export-to-markdown` at version `3.0.6`.

This fork is version `3.1.2` with no breaking changes.

This fork is tested on node version 26.15.0 and pnpm 12.29.0.


### YAML runtime configuration

- Added `--yaml <filename>` for loading runtime configuration from a YAML file.
- Added strict validation for YAML mappings, duplicate keys, multiple documents,
  unknown keys, types, choices, delays, frontmatter fields, and aliases.
- Added YAML-mode defaults, including non-interactive `wizard: false`.
- YAML may optionally run the wizard for omitted prompted values when
  `wizard: true`.
- YAML configuration cannot be combined with other runtime CLI options.
- YAML paths resolve relative to the process working directory.
- YAML configuration failures return a nonzero process exit status.
- Added the `yaml` runtime dependency.

### Alternative image getters

- Added `--image-getter=bat` to generate a Windows batch download script.
- Added `--image-getter=shell` to generate a POSIX shell download script.
- Added `--image-getter=dir` to copy images from a local WordPress content
  tree specified by `--image-dir`.
- Added safe local `/wp-content/` URL mapping with path traversal and
  symlink/junction containment checks.
- Added script-side curl checks, redirects, HTTP failure handling, temporary
  files, delays, TLS behavior, existing-file skips, and failure aggregation.
- Added deterministic suffixes for distinct image URLs that share a
  destination filename, with Markdown references updated accordingly.
- Preserved Axios downloading as the default when no getter is selected.
- Added Axios fallback for `dir` mode URLs outside `/wp-content/`.
- Failed fallback downloads now generate `failed_fetches.bat` on Windows or
  `failed_fetches.sh` on other platforms with retryable curl commands.

### Gutenberg image processing

- Added `--gutenberg=clean` to convert Gutenberg `wp:image` blocks into
  regular Markdown image links.
- Added `--gutenberg=source` to retain the original image URL in an HTML
  comment after the cleaned Markdown image.
- Uses Gutenberg captions as image alt text.
- Preserves the existing conversion behavior when the option is omitted.
- Added equivalent YAML configuration support with `gutenberg: clean` and
  `gutenberg: source`.

### Local link conversion

- Added `--convert-local-link=true` and YAML `convert-local-link: true`.
- Converts local post and page hyperlinks from canonical URLs to relative
  `/posts/...` and `/pages/...` Markdown links.
- Uses `<wp:base_blog_url>` from the WordPress export to identify local links.
- Leaves external links and the existing behavior unchanged when disabled.

### YAML validation

- Added `--validate --yaml <filename>` to validate YAML configuration without
  parsing or writing.
- Reports YAML syntax, value, input-file, and `image-dir` errors with a
  nonzero exit status.
- Prints the effective validated configuration when validation succeeds.

### Export logging

- Added YAML `logfile: true` to generate a Markdown export report.
- Added optional `logpath` for selecting the report directory.
- Reports configuration, blog URL, parser summaries, exported destinations,
  errors, and total execution time.
- Reports grouped post/page and image lists, image references, category and tag
  usage counts, external URL usage counts, and document-specific image errors.

### Failed image retry scripts

- Windows `failed_fetches.bat` files now contain readable `curl.exe`
  commands instead of hiding the commands in an encoded PowerShell payload.

### Image link regeneration

- Existing Markdown files are regenerated when an alternative image getter is
  configured and their image references no longer match the current
  collision-safe filenames. This repairs links produced by older runs.
- Fixed image source marker replacement for exports with more than ten images;
  numeric marker prefixes no longer corrupt later Markdown image filenames.
- Collision suffixes now reserve every original basename first, preventing a
  generated name such as `image-1.png` from colliding with a real
  `image-1.png` source file.

### Package management and documentation

- Added `--version` and `-V` to display the version from `package.json`.
- Added pnpm support and a tracked `pnpm-lock.yaml`.
- Added `pnpm test` using Node's built-in test runner.
- Added focused YAML configuration and Gutenberg translator tests.
- Added architecture documentation and implementation plans for the fork
  features.
- Expanded the README with YAML configuration, pnpm development, alternative
  image getter, and Gutenberg usage documentation.
- Corrected the documented `write-delay` default to `25` milliseconds.
