# Plan: alternative image getters

## Goal

Add `--image-getter={type}` to select an alternative to downloading images during the conversion:

- `bat`: create a Windows batch file containing `curl` commands.
- `shell`: create a Linux shell script containing `curl` commands.
- `dir`: copy images from a local WordPress content tree specified by `--image-dir=<dir>`.

This is a proposal, not an implemented feature. Markdown generation, image selection and output layout remain the same; only image acquisition changes.

## Current behavior

[`src/parser.js`](../src/parser.js) collects images based on `--save-images` (`attached`, `scraped`, `all`, or `none`) and associates their URLs with posts. [`src/writer.js`](../src/writer.js) builds image destination paths next to the corresponding Markdown files, skips existing destinations, and downloads the remaining images with Axios. Markdown files are written first. [`src/translator.js`](../src/translator.js) rewrites scraped image references when `save-images` is `scraped` or `all`.

The new modes should use the existing post/image associations and destination path calculation rather than introducing a separate image-discovery or naming scheme.

## Proposed command-line contract

| Option | Proposed behavior |
| --- | --- |
| `--image-getter=bat` | Write `<output>/download-images.bat`; do not fetch or copy images during conversion. |
| `--image-getter=shell` | Write `<output>/download-images.sh`; do not fetch or copy images during conversion. |
| `--image-getter=dir` | Copy image files from the local tree under `--image-dir`. Do not make image HTTP requests. |
| `--image-dir=<dir>` | Required only with `--image-getter=dir`; specifies the parent directory of `wp-content`. |

If `--image-getter` is omitted, retain the current Axios download behavior. The new option is advanced and does not add a wizard question.

After the wizard has supplied any missing answers, validate the complete configuration **before parsing or writing**:

- An explicitly supplied `--image-getter` is invalid when the effective `--save-images` is `none`. An omitted getter with `save-images=none` remains valid.
- Reject unknown getter types.
- Require a non-empty existing directory for `dir`, and reject `--image-dir` when the getter is not `dir`. Resolve a relative image directory against the process working directory.
- Check that `wp-content` exists as a directory beneath the supplied image directory; report the actual path on failure.
- Report configuration errors clearly and exit nonzero. Distinguish an omitted getter from an explicitly supplied one; a default Axios mode must not make `save-images=none` invalid.

For example:

```sh
npx wordpress-export-to-markdown --wizard=false --save-images=all --image-getter=bat
npx wordpress-export-to-markdown --wizard=false --save-images=scraped --image-getter=shell
npx wordpress-export-to-markdown --wizard=false --save-images=all --image-getter=dir --image-dir="/backups/mysite"
```

On Windows, the last path could instead be `--image-dir="C:\backups\mysite"`.

## Local directory mapping

Treat `image-dir` as the **parent** of `wp-content`, not as the `wp-content` directory itself. For the requested example:

```text
URL:           https://example.org/wp-content/uploads/sites/1/2022/02/example.jpg
Linux source:  /backups/mysite/wp-content/uploads/sites/1/2022/02/example.jpg
Windows source: C:\backups\mysite\wp-content\uploads\sites\1\2022\02\example.jpg
```



Proposed mapping and failure rules:

1. Require an absolute HTTP(S) URL whose pathname starts with the path segment `/wp-content/`. Ignore the host, query string and fragment; preserve all segments below `wp-content`. URLs outside that path are reported as failed images, with no network fallback.
2. Decode URL path segments exactly once as UTF-8 for filesystem lookup, preserving case. Reject malformed encoding, empty or unsafe segments, encoded separators, dot segments, NULs, and paths invalid on the host filesystem. Inspect the original path as well as decoded segments so URL normalization cannot hide traversal.
3. Join the validated segments using Node's platform-native `path` functions. Verify the resolved source stays within the configured `wp-content` tree, including when existing symlinks or Windows junctions are involved. Do not copy a source outside that tree.
4. Copy a regular source file to the destination calculated by the existing writer, creating destination directories as needed. Do not overwrite an existing destination. Missing, unreadable or invalid sources are logged per image, and processing continues for the remaining images.

Use the full URL path for **source lookup**, not just the filename; use the existing post-relative filename for the **destination**. Local copies should not apply `request-delay`, since there are no HTTP requests.

## Generated script behavior

Both script modes create the Markdown files normally, then produce a script in the output root. Announce its path and explain that images are pending until the user runs it. Create a script even when there are no pending images, so the requested artifact is predictable. Do not execute it automatically.

For each pending image, the script should:

1. Create the destination directory and skip an image if its destination already exists at execution time.
2. Invoke `curl` with the URL and the output path, following redirects, failing on HTTP errors, and using the application's `wordpress-export-to-markdown` user agent. Match the current URL-encoding behavior. Add curl's insecure TLS option only when `--strict-ssl=false`.
3. Download to a temporary file in the destination directory and move it into place only after success, without replacing an existing destination; clean up a failed partial file. Log each failure, continue with the other images, and return a nonzero script exit status if any operation failed.
4. Honor `request-delay` as a delay in milliseconds **between** actual requests. Scripts may execute requests sequentially rather than using the current staggered concurrent scheduling; document this difference. The Windows script may use Windows PowerShell for subsecond delays, and the Linux script may use a documented `sleep` implementation that accepts fractional seconds.

Use paths relative to the script's output-root location, rather than the shell's current directory, so users can run the script from another directory. Generate the syntax and separators for the target script platform, not the platform running Node. Use CRLF for BAT and LF plus a shell shebang for the Linux script; the latter can be run with `sh download-images.sh` without relying on an executable bit.

`curl` must be available on the target machine; Windows PowerShell is additionally required by the proposed BAT delay implementation. Report missing tools clearly. If the script filename already exists, fail rather than overwrite it; the user can move it aside or select a different output directory. This avoids silently destroying an edited script.

Treat all URL and path text as data, not shell code. Implement and test platform-specific argument quoting for spaces, quotes, `%`, `!`, `&`, parentheses, Unicode and other metacharacters; disable delayed expansion where appropriate in batch scripts. If a value cannot be represented safely on a target platform, reject script generation with an actionable error instead of emitting a dangerous or incorrect command. Do not assume POSIX quoting works in `cmd.exe`.

## Image payloads and collisions

Refactor the image payload construction in [`src/writer.js`](../src/writer.js) so each mode receives the same URL and post-relative destination. Preserve the existing `save-images` selection and post-folder/date-folder layout. Skip files already present when the conversion runs; generated scripts must also check at execution time.

The current writer can schedule multiple URLs for the same destination if filenames collide. For the new modes, collapse exact duplicate URL/destination pairs, but report a collision when different URLs map to the same destination rather than silently selecting or overwriting one. Cover shared image directories and repeated references in tests. Do not inadvertently change the existing Axios mode while introducing this handling.

## Implementation steps

1. Add `image-getter` and `image-dir` definitions in [`src/questions.js`](../src/questions.js), and validate their relationship with the final `saveImages` value in [`src/intake.js`](../src/intake.js). Ensure invalid combinations and directory errors stop before conversion, with a nonzero exit; [`app.js`](../app.js) currently catches top-level exceptions without explicitly setting an exit code.
2. Extract common image payload planning from `writeImageFilesPromise()` in [`src/writer.js`](../src/writer.js), keeping the current Axios behavior as the default. Dispatch the planned image work to the selected mode after Markdown writing.
3. Implement local source mapping and copy operations using Node's built-in `URL`, `path` and `fs` APIs. Validate containment and per-file errors, and preserve the existing no-overwrite behavior.
4. Implement BAT and shell script generation with target-specific quoting and line endings, runtime directory creation, delay, curl options, failure handling and existing-file checks described above. No new npm dependency is required unless implementation proves one is necessary.
5. Update [`README.md`](../README.md) with options, examples, the `wp-content` root convention, script prerequisites, delay/TLS behavior and limitations. Update [`sw_arch.md`](./sw_arch.md) to describe the new dispatch. If the separately proposed [YAML configuration feature](./plan_yaml_conf.md) is implemented, include the two new settings in its schema and apply the same cross-option validation.

## Verification plan

The repository has no declared test runner; use focused Node `node:test` cases and temporary fixtures. Test on **both Windows and Linux**, including generated scripts executed on their target OS. Use a local HTTP server for curl/Axios tests; do not rely on an external site.

- Check every getter with each `save-images` mode, including a wizard-supplied `none`; verify invalid combinations and missing, extra or non-directory `image-dir` fail before output is written.
- Verify default Axios behavior and `save-images=none` remain unchanged when no getter is supplied. Exercise `attached`, `scraped` and `all`, and compare image destinations and Markdown references against the current behavior.
- Copy from nested `wp-content` paths with spaces, Unicode and encoded characters on Linux and Windows; verify byte-for-byte contents, output layout, existing-file skips, and operation without network requests.
- Test external/non-`wp-content` URLs, absent source files, query strings/fragments, malformed encodings, encoded traversal and separators, symlink/junction escapes, and platform-invalid paths. Verify failures are visible while other valid copies continue.
- Generate and run both scripts from a working directory different from the output directory. Check no image request occurs during generation, directories are created, existing files are skipped, curl retrieves expected bytes, redirects and HTTP errors are handled, partial files are removed, and failure yields a nonzero script exit.
- Exercise script arguments with spaces and shell metacharacters, including URL query strings with `&` and `%`, and confirm no injected command executes. Verify the generated scripts' line endings and target-platform paths.
- Verify delays and `strict-ssl` behavior, duplicate references and destination collisions, an empty image list, and an existing script filename. Test configuration and runtime error reporting and exit statuses.

Record any platform-specific test that cannot run rather than claiming it passed.
