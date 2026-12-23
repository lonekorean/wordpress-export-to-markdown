# Software Architecture

## Overview

`wordpress-export-to-markdown` is a Node.js command-line application that converts a WordPress XML export into Markdown files suitable for a static-site generator. It is implemented as an ES module package (`"type": "module"`), requires Node.js 20.12.2 or newer, and is exposed as the `wordpress-export-to-markdown` executable through `app.js`.

The application has a four-stage pipeline:

1. Collect configuration from command-line options, YAML, and/or an interactive wizard.
2. Parse the WordPress RSS/XML export and translate post HTML into Markdown.
3. Collect frontmatter and attached or scraped images.
4. Write Markdown and image files to the configured output directory.

The pipeline is straightforward and linear:

```text
app.js
  |
  +--> intake.getConfig()
  |      |
  |      +--> questions.load()
  |      +--> Commander parses and normalizes options
  |      +--> Inquirer runs the wizard
  |      +--> shared.config is populated
  |
  +--> parser.parseFilePromise()
  |      |
  |      +--> fs.readFile + xml2js parsing
  |      +--> post and image discovery
  |      +--> HTML-to-Markdown translation
  |      +--> frontmatter population
  |
  +--> writer.writeFilesPromise(posts)
         |
         +--> write Markdown files
         +--> download/copy images or generate image download scripts
```

## Entry Point

### `app.js`

`app.js` is the executable entry point and orchestrates the complete conversion.

Its main flow is:

1. Configure a Commander program and application help.
2. Call `intake.getConfig()` to populate `shared.config`.
3. Start the optional export logger.
4. Call `parser.parseFilePromise()` to read and transform the export.
5. Call `writer.writeFilesPromise(posts)` to persist posts and images.
6. Finalize the optional logger and print the success message and output path.

Any unhandled exception is caught at the top level. The application then prints a generic halt message and the original error.
When logging is enabled, the error is also recorded and the log is finalized
before the process exits.

## Runtime Configuration

`src/shared.js` exports a single mutable `config` object. It acts as the application's shared configuration store and is populated during intake. Most modules read their runtime settings directly from `shared.config`.

Important configuration groups are:

- Input and output: `input`, `output`
- Output layout: `postFolders`, `prefixDate`, `dateFolders`
- Image handling: `saveImages`, `requestDelay`, `strictSsl`
- Alternative image acquisition: `imageGetter`, `imageDir`
- Gutenberg image handling: `gutenberg`
- Local link conversion: `convertLocalLink`, `baseBlogUrl`
- Export logging: `logfile`, `logpath`
- Frontmatter: `frontmatterFields`, `timezone`, `includeTime`, `dateFormat`, `quoteDate`
- File-writing behavior: `writeDelay`
- Interactive behavior: `wizard`

Configuration may come from command-line options, wizard answers, or a YAML
file selected with `--yaml`. YAML is an exclusive runtime configuration
source: it cannot be combined with other runtime options, uses the same
question definitions and defaults (with `wizard` defaulting to `false`), and
may invoke the wizard only for omitted prompted values. Commander defaults are
removed for wizard-controlled questions when the wizard is enabled, allowing
the wizard to supply the value instead.

The `--validate` intake control requires `--yaml`, performs the same YAML and
cross-option validation without starting the wizard or conversion, prints the
effective configuration, and exits before XML parsing and writing.

The `--version`/`-V` option reads the version from `package.json`. 

YAML
configuration is also used to select the image getter, Gutenberg conversion,
local-link conversion, and export logfile behavior. The YAML source is
exclusive with other runtime configuration options.

## Source Modules

### `src/intake.js`

Responsible for configuration intake.

Main exports:

- `getConfig()` - Parses command-line options, optionally runs the wizard, normalizes values, and merges the result into `shared.config`.
- `getWizardAnswers(questions, commandLineAnswers)` - Displays the selected interactive prompts and collects/validates answers.
- `buildSamplePostPath(overrideConfig)` - Builds an example post path for wizard descriptions.

It also reads and validates YAML documents, including duplicate-key and
multiple-document rejection, strict value types, known configuration keys, and
frontmatter field aliases.

It uses:

- Commander for command-line parsing and validation.
- `@inquirer/prompts` through the question definitions in `questions.js`.
- Chalk for terminal formatting.
- YAML for safe configuration parsing.

Intake validates the relationship between `image-getter`, `image-dir`,
`logfile`, `logpath`, and `save-images` before XML parsing. The default Axios
getter is represented by an omitted `imageGetter`; `bat`, `shell`, and `dir`
are advanced alternatives.
- Luxon for date-based sample paths.
- Shared normalizers for option values.

### `src/questions.js`

Defines all CLI and wizard questions.

Main export:

- `load()` - Returns question definitions with names, types, defaults, descriptions, choices, and optional Inquirer prompt functions.

The file separates wizard questions (`prompt` is set) from advanced command-line-only options (`prompt` is omitted).

### Export logging

When `logfile` is enabled, `shared.startLogger()` creates a timestamped
Markdown report and `shared.finishLogger()` finalizes it on both successful and
failed runs. Parser, writer, and image-getter modules record summaries,
exported post/page/image destinations, and errors through the shared logger.
The report is written as `<logpath or current directory>/YYYYMMDD_hhmmss.md`
and contains Configuration, Blog host URL, Summary, Post list, Pages list,
Images list, Categories list, Tags list, External URLs list, Errors, and
Total execution time sections. Post and page entries are grouped by parent
directory. Image entries include the first linking Markdown document and the
number of additional references. Image errors include the linking document,
source URL, and a short `fail-404` marker for HTTP 404 responses. Execution
time is formatted in seconds below one minute and minutes/seconds otherwise.

### `src/normalizers.js`

Converts and validates command-line/wizard values.

Main exports:

- `boolean(value)` - Accepts booleans or the strings `"true"` and `"false"`.
- `filePath(value)` - Resolves and verifies that a path exists and is a file.
- `list(value)` - Splits comma-separated lists or leaves an array unchanged.
- `integer(value)` - Returns a non-negative integer.

Normalization failures are converted into Commander or Inquirer validation messages.

### `src/data.js`

Wraps `xml2js` output in a convenient, consistent API.

It exports:

- `load(content)` - Parses XML, strips WordPress namespace prefixes, trims values, verifies the `<rss>` root node, and returns a `Data` wrapper.

The internal `Data` class provides:

- `children(propName)` - Returns an array of wrapped child nodes.
- `child(propName, index)` - Requires a child node and returns a wrapped node.
- `childValue(propName, index)` - Returns a child node's text value.
- `value()` - Requires and returns the current node's text value.
- `attribute(attrName)` - Requires and returns an XML attribute.
- `optionalChild*` and `optionalValue()` - Return `undefined` instead of throwing for missing optional data.

This wrapper improves parser error messages by retaining the expression path of the node being accessed.

### `src/parser.js`

The main parsing and post-model-building module.

Main export:

- `parseFilePromise()` - Reads the XML file, loads it, collects posts and images, merges image associations, and builds frontmatter.

Principal internal operations:

- `getPostTypes()` - Finds post types in the export while excluding WordPress system and internal attachment/revision types.
- `collectPosts()` - Filters trash and sample-page entries, orders post types, and creates post objects.
- `buildPost()` - Builds one normalized post with raw XML data, Markdown content, ID, slug, date, draft status, type, cover-image ID, and image arrays.
- `getPostDate()` - Parses the WordPress `pubDate` in the configured timezone.
- `getPostMetaValue()` - Reads post metadata such as `_thumbnail_id`.
- `collectAttachedImages()` - Finds image attachments by extension.
- `collectScrapedImages()` - Extracts `<img>` sources from post bodies and resolves relative URLs.
- `mergeImagesIntoPosts()` - Associates attached/scraped images with posts and identifies cover-image filenames.
- `populateFrontmatter()` - Executes configured frontmatter getter functions.

The export order prioritizes `post`, then `page`, then custom post types alphabetically.

### `src/translator.js`

Converts WordPress HTML post bodies to Markdown.

Main export:

- `getPostContent(content)` - Applies preprocessing and returns translated Markdown.

When `shared.config.gutenberg` is `clean` or `source`, Gutenberg
`wp:image` blocks are converted before normal image URL rewriting. The image
caption becomes the Markdown alt text; `source` additionally emits the
original image URL as an HTML comment. With the setting omitted, the existing
Turndown conversion is unchanged.

When `shared.config.convertLocalLink` is enabled, the parser obtains
`baseBlogUrl` from `<wp:base_blog_url>` in the export and the translator
rewrites same-host post and page anchors to relative Markdown destinations.

A reusable Turndown service is initialized once. Its rules:

- Enable GFM tables.
- Use ATX headings and fenced code blocks.
- Remove `<style>` content.
- Preserve Twitter, CodePen, scripts, iframes, figures, and figcaptions.
- Convert `<pre>` blocks to fenced code blocks and retain custom code-language information.
- Preserve WordPress "more" separators.
- Normalize line breaks and list-item whitespace.

If image saving is enabled, scraped image source paths are rewritten to
`images/<filename>` in the Markdown content. Alternative image getters use
temporary source markers during translation. Parser replacement processes
longer markers before shorter numeric prefixes so markers such as
`WETMImageSource1` cannot corrupt `WETMImageSource10`.

### `src/frontmatter.js`

Provides the functions used to populate configured frontmatter fields.

Supported fields are:

- `author`
- `categories`
- `coverImage`
- `date`
- `draft`
- `excerpt`
- `id`
- `slug`
- `tags`
- `title`
- `type`

Each function consumes normalized post data rather than parsing the XML itself. The frontmatter field list may be reordered or aliased in configuration, for example `date:created`.

### `src/writer.js`

Writes normalized posts and downloads associated images.

Main export:

- `writeFilesPromise(posts)` - Writes Markdown files first, then image files.

Writing is performed through delayed batched payloads:

- Markdown payloads render frontmatter and content.
- Image payloads request URLs and write returned binary data.
- Existing destination files are skipped, allowing a restart to resume work.
  When an alternative image getter is active, an existing Markdown file is
  regenerated if its image references do not match the current filename map.
- Writes/downloads run concurrently within each batch, staggered by configurable delays.
- `Promise.allSettled()` reports successes and failures without aborting the remaining batch.

Markdown rendering supports:

- Arrays as YAML lists.
- Integers and booleans as unquoted values.
- Luxon dates in ISO date/time format, a custom Luxon format, or a configured date format.
- Strings escaped for YAML double quotes.
- Optional omission of missing frontmatter values.

Default images use Axios with:

- A custom `User-Agent`.
- `arraybuffer` response data.
- Optional HTTP/HTTPS agents that disable certificate verification.
- Existing-file detection and generated filename sanitization.

Image payloads are planned once with the source URL and existing destination
layout. The default path dispatches to Axios as before. `dir` dispatches to
the local source mapper and copier, while `bat` and `shell` generate
platform-specific download scripts after Markdown files are written. Script
payloads use output-root-relative destinations and are never executed by the
application. Image URLs with the same host/path, including HTTP versus HTTPS
variants, share an identity. Distinct URLs with the same basename receive
deterministic `-1`, `-2`, and subsequent suffixes before Markdown and script
destinations are written. All original basenames are reserved before suffixes
are assigned, so a generated suffix cannot consume another image's natural
filename.

### `src/image-getters.js`

Implements the alternative image acquisition modes:

- Validates `/wp-content/` URL mapping and copies regular files from a local
  WordPress content tree with symlink/junction containment checks.
- Falls back to Axios for valid HTTP(S) image URLs outside `/wp-content/` in
  `dir` mode.
- Generates readable Windows batch files with explicit `curl.exe` commands
  and POSIX shell scripts with target-specific quoting, curl options, delays,
  temporary files, and failure aggregation.
- Writes `failed_fetches.bat` or `failed_fetches.sh` for failed external
  fallback downloads and refuses to overwrite an existing retry script.
- Reports per-image failures while continuing other work and refuses to
  overwrite an existing generated script.

### `src/shared.js`

Contains cross-module configuration and utility functions.

Main exports:

- `config` - Shared application configuration object.
- `camelCase(str)` - Converts dash-separated option names to property names.
- `getSlugWithFallback(post)` - Uses the post slug or `id-<id>` as a fallback.
- `logHeading(text)` - Prints a cyan section heading.
- `buildPostPath(post, overrideConfig)` - Calculates the destination Markdown path.
- `getFilenameFromUrl(url)` - Derives a safe filename from an image URL.
- `getImageIdentity(url)` / `getImageFilename(url)` - Resolve collision-safe
  image identities and assigned filenames.
- `startLogger()` / `finishLogger()` - Create and finalize the optional
  timestamped Markdown export report.

`buildPostPath()` follows this layout:

```text
<output>/
  posts|pages|custom/<type>/<optional _drafts>/...
  <optional year>/<optional month>/<optional date-prefix><slug>/index.md
```

With `postFolders=false`, the post is written directly as `<slug>.md` instead of under an index file. The exact layout is also influenced by:

- `dateFolders=year`
- `dateFolders=year-month`
- `prefixDate=true`
- `isDraft=true`

Images are placed in an `images` directory next to the post's Markdown file.
Image destination collisions are resolved centrally so copied/downloaded
files and Markdown references use the same assigned filename.

## Data Model

After parsing, each post is represented by an object similar to:

```js
{
  data: Data,              // Wrapped raw XML item
  content: string,         // HTML translated to Markdown
  type: string,            // "post", "page", or custom post type
  id: string,              // WordPress post ID
  isDraft: boolean,
  slug: string,
  date: DateTime | undefined,
  coverImageId: string | undefined,
  coverImage: string | undefined,
  imageUrls: string[],
  frontmatter: object
}
```

The `data` field is retained so frontmatter getters can access raw WordPress values. Transformed fields are used for layout and output, while `frontmatter` is a plain object whose keys and values are rendered by the writer.

## Error and Resilience Behavior

- Invalid or missing XML paths are handled during configuration or parsing.
- XML parse failures are wrapped with a malformed-import explanation.
- Missing required WordPress RSS nodes produce descriptive `Data` wrapper errors.
- Optional post metadata is tolerated through optional data accessors.
- Invalid image URLs, destination writes, and HTTP failures are logged per payload.
- A failed image or post does not prevent all other payloads from being attempted.
- Existing image files are not overwritten or downloaded again.
- Existing Markdown files are regenerated only when an alternative image getter
  detects stale image references.
- Failed external image fallbacks produce a retry script with a nonzero failure
  status rather than silently succeeding.
- User cancellation in the wizard is handled as a clean process exit.
- Top-level exceptions stop execution after printing a halt message.

## Dependencies

The direct runtime dependencies declared in `package.json` are:

| Dependency | Purpose in this application |
| --- | --- |
| `@guyplusplus/turndown-plugin-gfm` | Adds GFM table support to Turndown |
| `@inquirer/prompts` | Supplies interactive wizard prompts |
| `axios` | Downloads image responses |
| `chalk` | Adds terminal colors and styles |
| `commander` | Defines, parses, validates, and documents CLI options |
| `luxon` | Parses post dates and formats date folders/frontmatter |
| `turndown` | Converts HTML post content to Markdown |
| `xml2js` | Parses WordPress RSS/XML and strips namespace prefixes |
| `yaml` | Parses runtime YAML configuration files |

Node.js built-in modules are also used:

| Built-in | Usage |
| --- | --- |
| `fs` | Read XML files, inspect output files, create directories, and write files |
| `path` | Resolve input/output paths and assemble platform-correct paths |
| `http` / `https` | Configure optional insecure HTTP and HTTPS image agents |
| `process` / `Buffer` | Process control and binary image handling |

The package manager and lockfile are pnpm (`pnpm-lock.yaml`). No application test framework or build step is declared in `package.json`.

## Packaging and Execution

- `package.json` identifies `app.js` as the package entry point.
- The `bin` entry maps `wordpress-export-to-markdown` to `app.js`.
- `app.js` has a Node shebang for direct CLI execution.
- Source modules are ES modules.
- The application does not maintain a server, database, or long-lived process.
