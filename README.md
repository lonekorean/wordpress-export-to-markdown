# wordpress-export-to-markdown

Javascript app that converts a WordPress export XML file into Markdown files. This makes it easy to migrate from WordPress to a static site generator such as [Eleventy](https://www.11ty.dev/), [Gatsby](https://www.gatsbyjs.com/), [Hugo](https://gohugo.io/), [Astro](https://astro.build/) etc...

![wordpress-export-to-markdown running in a terminal](https://github.com/user-attachments/assets/7ac1aa07-b6ee-46f4-ab49-291c1c45f350)

## Features

- Saves each post as a separate Markdown file with frontmatter.
- Also saves drafts, pages, and custom post types, if you have any.
- Downloads images and updates references to them.
- User-friendly wizard guides you through the process.
- You can also use a YAML file to configure the various options
- Lots of command line options for configuration, if needed.
- Many options for image file downloading
- Creates a markdown formatted log file

## About this fork

This is a developed fork from upstream repo `lonekorean/wordpress-export-to-markdown` at version 3.0.6.

Many new features have been added, see the [Changelog](CHANGELOG.md) for details. Upstream repo might not be accepting pull requests so this repo is the best way to get the new features.

## Quick Start with wizard

You'll need:

- [Node.js](https://nodejs.org/) installed.
- Your [WordPress export file](https://wordpress.org/support/article/tools-export-screen/). Be sure to export "All Content".

Then run this in your terminal:

```
npx wordpress-export-to-markdown
```
The app will start by default with a wizard to ask you a few questions.

## Options and YAML configuration

Optionally, you can provide answers to any of the wizard questions via command line arguments or use YAML file to configure them. If using command line argument or YAML file, the wizard will skip asking those questions. Here's an example of using command line:

```
npx wordpress-export-to-markdown --post-folders=false --prefix-date=true
```

The questions are given below, including a snippet for each one showing its command line argument set to its default value.

You can also use a YAML file to configure the options:
```
npx wordpress-export-to-markdown --yaml config.yaml
```

### Show the version

Display the version defined in `package.json` without starting configuration
or conversion:

```
npx wordpress-export-to-markdown --version
```

The short form `-V` is also supported.

### Path to WordPress export file?

```
--input=export.xml
```

The path to your [WordPress export file](https://wordpress.org/documentation/article/tools-export-screen/). To make things easier, you can rename it to `export.xml` and drop it into the same directory that you run the script from.

Allowed values:

- Any path to a file that exists.

### Put each post into its own folder?

```
--post-folders=true
```

Whether or not to create a separate folder for each post's Markdown file (and images).

Allowed values:

- `true` - A folder is created for each post, with an `index.md` file and `/images` folder within. The post slug is used to name the folder.
- `false` - The post slug is used to name each post's Markdown file. These files are all saved in the same folder. All images are saved in a shared `/images` folder.

### Add date prefix to posts?

```
--prefix-date=false
```

Whether or not to prepend the post date when naming a post's folder or file.

Allowed values:

- `true` - Prepend the date, in the format `<year>-<month>-<day>`. Nothing will be prepended if there is no date (for example, an undated draft post).
- `false` - Don't prepend the date.

### Organize posts into date folders?

```
--date-folders=none
```

If and how output is organized into folders based on date.

Allowed values:

- `year` - Output is organized into folders by year. This won't happen for posts with no date (for example, an undated draft post).
- `year‑month` - Output is organized into folders by year, then into nested folders by month. Again, for posts with no date, this won't happen.
- `none` - No date folders are created.

### Save images?

```
--save-images=all
```

Which images you want to download and save and how to get them.

Allowed values:

- `attached` - Save images attached to posts. Generally speaking, these are images that were uploaded by using **Add Media** or **Set Featured Image** in WordPress.
- `scraped` - Save images scraped from `<img>` tags in post body content. The `<img>` tags are updated to point to where the images are saved.
- `all` - Save all images, essentially the results of `attached` and `scraped` combined.
- `none` - Don't save any images.

If you specify `all`, `attached` or `scraped` you can also configure if this app should download them from the WordPress site, or if you want to use a shell script or BAT file for that or direct file access. See section below for more detail.

## Advanced Options

These are not included in the wizard, so you'll need to set them on the command line or use YAML file.

### Use wizard?

```
--wizard=true
```

Whether or not to use the wizard.

Allowed values:

- `true` - The script will start with a wizard to ask five questions (the ones from the [Options](#options) section) minus any that were answered on the command line.
- `false` - Skip wizard. Options set via command line are taken, while the rest have their default values used.

### Path to output folder?

```
--output=output
```

The path to the output folder where files will be saved. It'll be created if it doesn't exist. Existing files there won't be overwritten and won't be downloaded again. This lets you resume progress by restarting the script, if it was previously terminated early. To start clean, delete the output folder.

Allowed values:

- Any valid folder path.

### Frontmatter fields?

```
--frontmatter-fields=title,date,categories,tags,coverImage,draft
```

Comma separated list of the frontmatter fields to include in Markdown files. Order is preserved. If a post doesn't have a value for a field, it is left off.

Allowed values:

- A comma separated list with any of the following: `author`, `categories`, `coverImage`, `date`, `draft`, `excerpt`, `id`, `slug`, `tags`, `title`, `type`. You can rename a field by appending `:` and the alias to use. For example, `date:created` will rename `date` to `created`.

### Delay between image file requests?

```
--request-delay=500
```

Time (in milliseconds) to wait between requesting image files. Increasing this might help if you see timeouts or server errors.

Allowed values:

- Any non-negative integer.

### Delay between writing markdown files?

```
--write-delay=25
```

Time (in milliseconds) to wait between saving Markdown files. Increasing this might help if your file system becomes overloaded.

Allowed values:

- Any non-negative integer.

### Timezone to apply to date?

```
--timezone=utc
```

The timezone applied to post dates.

Allowed values:

- Any valid timezone as [specified here](https://moment.github.io/luxon/#/zones?id=specifying-a-zone).

### Include time with frontmatter date?

```
--include-time=false
```

Whether or not time should be included with the date in frontmatter.

Allowed values:

- `true` - Time is included using an ISO 8601-compliant format. For example, `2020-12-25T11:20:35.000Z`.
- `false` - Time is not included. For example, `2020-12-25`.

### Frontmatter date format string?

```
--date-format=""
```

A custom formatting string to apply to frontmatter dates. If set, takes precedence over `--include-time`. An empty string (the default) is ignored, resulting in the basic `<year>-<month>-<day>` format.

Allowed values:

- Any valid custom formatting string. See [this table of tokens](https://moment.github.io/luxon/#/parsing?id=table-of-tokens).

### Wrap frontmatter date in quotes?

```
--quote-date=false
```

Whether or not to put double quotes around the date when writing it to frontmatter.

Allowed values:

- `true` - Adds double quotes. This technically turns the date into a string value.
- `false` - Doesn't add double quotes.

### Use strict SSL?

```
--strict-ssl=true
```

Whether or not to use strict SSL when downloading images.

Allowed values:

- `true` - Use strict SSL. This is the safer option.
- `false` - Don't use strict SSL. This will let you avoid the "self-signed certificate" error when working with a self-signed server. Just make sure you know what you're doing.

## YAML Configuration

For unattended runs, or to keep a complete configuration in source control, use
`--yaml` with a YAML file:

```
npx wordpress-export-to-markdown --yaml config.yaml
```

The file is a flat mapping using the option names without their leading `--`.
YAML booleans, integers, and sequences must use their native YAML types. Paths
are resolved relative to the directory where the command is run, not relative
to the configuration file. The input file must already exist; the output
directory is created as needed.

```yaml
input: export.xml
output: output
post-folders: true
prefix-date: false
date-folders: year-month
save-images: none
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
image-getter: shell
# Required only when image-getter is dir:
# image-dir: /backups/mysite
convert-local-link: false
```

Omitted values use the normal option defaults, except that `wizard` defaults
to `false` in YAML mode. The defaults are `export.xml`, `output`, `true`,
`false`, `none`, `all`, `false`, `title,date,categories,tags,coverImage,draft`,
`500`, `25`, `utc`, `false`, an empty date format, `false`, and `true`,
respectively, in the order shown above. `image-getter` is omitted by default,
which selects the normal Axios downloader, and `image-dir` is omitted unless
the `dir` getter is selected. Set `wizard: true` to prompt only for prompted
values omitted from the file; YAML values always take precedence.

The additional YAML keys are:

- `image-getter`: `bat`, `shell`, or `dir`.
- `image-dir`: a path to the parent directory containing `wp-content`; it is
  required when `image-getter: dir` and forbidden for the other getters.
- `convert-local-link`: `true` converts links to the local blog into relative
  post or page links; `false` preserves their canonical URLs.

`--yaml` cannot be combined with any other runtime option. `--help` remains
available. Unknown keys, duplicate keys, invalid types or values, malformed
or empty YAML, multiple documents, and invalid frontmatter fields are rejected
before conversion and return a nonzero exit status.

## Alternative Image Getters

By default, images are downloaded with Axios during conversion. As this can take a lot of time and also be interrupted by errors, there are also other alternatives so you can perform the downloading later.

Advanced
configurations can select another image getter:

```
npx wordpress-export-to-markdown --wizard=false --save-images=all --image-getter=bat
npx wordpress-export-to-markdown --wizard=false --save-images=scraped --image-getter=shell
npx wordpress-export-to-markdown --wizard=false --save-images=all --image-getter=dir --image-dir="C:\backups\mysite"
```

- `--image-getter=bat` writes `download-images.bat` in the output directory.
- `--image-getter=shell` writes `download-images.sh` in the output directory.
- `--image-getter=dir` copies images from a local WordPress content tree.
- `--image-dir` is required only with `dir`. It is the **parent** of
  `wp-content`, so a URL such as
  `https://example.org/wp-content/uploads/2022/photo.jpg` is read from
  `<image-dir>/wp-content/uploads/2022/photo.jpg`.

The batch and shell modes write Markdown normally but do not make image
requests. Run the generated script after conversion. The scripts can be run
from any working directory, skip files that already exist, use temporary files
until downloads succeed, follow redirects, fail on HTTP errors, and continue
after an individual failure. They report a nonzero status if any operation
fails. `curl` is required on the target machine; Windows batch files also
require Windows PowerShell. The shell script uses `sleep` for fractional
second delays, while the batch file uses PowerShell's millisecond delay.
`request-delay` is applied between sequential requests in generated scripts.
The `strict-ssl=false` option adds curl's insecure TLS flag.

There is also a local directory mode that makes no network requests. It can be used if you have direct file access to the `/wp-content/` of the WordPress site. It maps only absolute HTTP(S)
URLs below `/wp-content/`, preserves the complete path below that directory,
rejects unsafe or malformed paths, prevents symlink/junction escapes, and
continues after missing or unreadable source files. Image files are never
overwritten. When different source URLs have the same filename, later images
receive deterministic suffixes such as `photo-1.jpg`; Markdown references are
updated to match. An explicitly supplied image getter cannot be used with
`save-images=none`; an omitted getter with `save-images=none` remains valid.
The output script is also rejected if a script with the same name already
exists.

With `--image-getter=dir`, valid image URLs outside `/wp-content/` fall back
to Axios downloading. If one of those fallback downloads fails, the failed
request is recorded in `failed_fetches.bat` on Windows or
`failed_fetches.sh` on other platforms. The generated file contains curl
commands for retrying the failed images later and can be inspected or edited
as a normal Windows batch file. Successful fallback downloads are saved
directly and are not included in the retry file.

### Convert local links

Use `--convert-local-link=true` to convert full canonical URLs pointing to
the same blog into relative Markdown links. The blog host is read from the
WordPress export's `<wp:base_blog_url>` value:

```xml
<wp:base_blog_url>https://sukellus.ianleiman.com</wp:base_blog_url>
```

For example, a post link with `data-type="post"` becomes
`[Post title](/posts/post-slug)`, and a page link with `data-type="page"`
becomes `[Page title](/pages/page-slug)`. Links to other hosts and all links
remain unchanged when the option is omitted. The YAML equivalent is:

```yaml
convert-local-link: true
```

### Gutenberg image handling

Use `--gutenberg=clean` to convert Gutenberg `wp:image` blocks into regular
Markdown image links using the caption as the alt text. Use
`--gutenberg=source` to add the original image URL after the cleaned image as
an HTML comment:

```
![Caption](images/photo.jpg)
<!-- source: https://example.com/wp-content/uploads/photo.jpg -->
```

The same setting can be placed in YAML as `gutenberg: clean` or
`gutenberg: source`. If omitted, Gutenberg blocks retain the existing
conversion behavior.

## Export Log Files

Set `logfile: true` in the YAML configuration to write a Markdown log for an
export:

```yaml
logfile: true
logpath: logs
```

The logfile is named `YYYYMMDD_hhmmss.md`. By default it is written to the
current working directory; `logpath` can select another directory. The report
contains the start time, effective configuration, blog host URL, parser
summary, exported post/page/image destinations, errors, and total execution
time. The log is finalized on both successful and failed exports. A configured
`logpath` requires `logfile: true`.

## Validate YAML Configuration

Use `--validate` together with `--yaml` to validate a configuration without
parsing the WordPress export or writing output:

```
npx wordpress-export-to-markdown --validate --yaml config.yaml
```

Validation checks the YAML syntax and structure, option types and values,
frontmatter fields, that the configured input file exists, and that
`image-dir` is a valid directory when it is configured. The effective
validated configuration is printed to the console. Validation errors are
reported on the console and return a nonzero exit status.

`--validate` requires `--yaml` and cannot be combined with other runtime
options. It does not start the wizard; omitted values use the YAML-mode
defaults while validating.

## Local Development

You can install and run this script locally if you want to tinker with it:

1. `git clone` this repo.
2. `cd` into the repo directory.
3. Run `npm install`.

Now instead of running `npx wordpress-export-to-markdown` you can run `node app`. They both take all the same command line arguments in the same way.

### Using pnpm

This repository includes a `pnpm-lock.yaml`, so pnpm is also supported and is
the preferred package manager for reproducing the repository's dependency
versions:

1. Install or enable pnpm with `corepack enable` (or install it from the
   [pnpm website](https://pnpm.io/installation)).
2. Run `pnpm install`.
3. Run the application with `pnpm exec wordpress-export-to-markdown` or
   `pnpm node app.js`.
4. Run the tests with `pnpm test`.

Compared with npm, pnpm uses a shared content-addressable package store and
links packages into each project. This usually reduces disk usage and install
time while keeping installs reproducible through the tracked lockfile. Using
pnpm also ensures local development uses the same package manager that
maintains this repository's lockfile.

## Contributing

Please read the [contribution guidelines](https://github.com/lonekorean/wordpress-export-to-markdown/blob/master/.github/CONTRIBUTING.md).
