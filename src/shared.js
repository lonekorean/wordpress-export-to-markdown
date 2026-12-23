import chalk from 'chalk';
import fs from 'fs';
import path from 'path';

// simple data store, populated via intake, used everywhere
export const config = {};
export const imageFilenames = new Map();
export const imageSourceMarkers = new Map();
let activeLogger;

export function camelCase(str) {
	return str.replace(/-(.)/g, (match) => match[1].toUpperCase());
}

export function getSlugWithFallback(post) {
	return post.slug ? post.slug : 'id-' + post.id;
}

export function logHeading(text) {
	console.log(`\n${chalk.cyan(text + '...')}`);
}

export function startLogger() {
	if (!config.logfile) {
		return;
	}

	const startTime = new Date();
	const directory = path.resolve(config.logpath ?? '.');
	fs.mkdirSync(directory, { recursive: true });
	const filename = formatTimestamp(startTime) + '.md';
	const logfile = path.join(directory, filename);
	try {
		fs.writeFileSync(logfile, '', { flag: 'wx' });
	} catch (ex) {
		ex.exitCode = 1;
		throw ex;
	}
	activeLogger = {
		startTime,
		logfile,
		summary: [],
		posts: [],
		pages: [],
		images: [],
		errors: [],
		categories: new Map(),
		tags: new Map(),
		externalUrls: new Map()
	};
	config.logfilePath = logfile;
}

export function finishLogger() {
	if (!activeLogger) {
		return;
	}

	const elapsedMilliseconds = Date.now() - activeLogger.startTime.getTime();
	const configuration = JSON.stringify(config, null, 2);
	const lines = [
		'# wordpress-export-to-markdown log',
		`- Run: ${activeLogger.startTime.toISOString()}`,
		'## Configuration',
		'```json',
		configuration,
		'```',
		'',
		'## Blog host URL',
		config.baseBlogUrl ?? '',
		'',
		'## Summary',
		...activeLogger.summary,
		'',
		'## Post list',
		...formatLogItems(activeLogger.posts),
		'',
		'## Pages list',
		...formatLogItems(activeLogger.pages),
		'',
		'## Images list',
		...formatLogItems(activeLogger.images),
		'',
		'## Categories list',
		...formatCounts(activeLogger.categories),
		'',
		'## Tags list',
		...formatCounts(activeLogger.tags),
		'',
		'## External URLs list',
		...formatCounts(activeLogger.externalUrls),
		'',
		'## Errors',
		...(activeLogger.errors.length > 0 ? activeLogger.errors.map((error) => `- ${error}`) : ['- None']),
		'',
		'## Total execution time',
		formatExecutionTime(elapsedMilliseconds),
		''
	];
	fs.appendFileSync(activeLogger.logfile, lines.join('\n'));
	activeLogger = undefined;
}

export function logSummary(message) {
	console.log(message);
	activeLogger?.summary.push(message);
}

export function logPost(post, destinationPath) {
	if (!activeLogger) {
		return;
	}
	const list = post.type === 'page' ? activeLogger.pages : activeLogger.posts;
	list.push({
		directory: path.dirname(destinationPath),
		name: path.basename(destinationPath)
	});
	collectCounts(activeLogger.categories, post.categories ?? post.frontmatter?.categories);
	collectCounts(activeLogger.tags, post.tags ?? post.frontmatter?.tags);
	collectExternalUrls(activeLogger.externalUrls, post.data?.childValue('encoded'));
}

export function logImage(destinationPath, postPath) {
	if (!activeLogger) {
		return;
	}
	const directory = path.dirname(destinationPath);
	const name = path.basename(destinationPath);
	let item = activeLogger.images.find((image) => image.directory === directory && image.name === name);
	if (!item) {
		item = { directory, name, references: [] };
		activeLogger.images.push(item);
	}
	if (postPath) {
		const postName = path.basename(postPath);
		if (!item.references.includes(postName)) {
			item.references.push(postName);
		}
	}
}

export function logError(error, context = {}) {
	if (!activeLogger) {
		return;
	}
	const message = error instanceof Error ? error.message : String(error);
	if (context.type === 'image' && context.url) {
		const status = error?.response?.status ?? error?.status;
		const shortMessage = status === 404 ? 'fail-404' : message;
		activeLogger.errors.push(`image ${context.name ?? getFilenameFromUrl(context.url)} at ${context.postPath ?? 'unknown'}, ${shortMessage} from "${context.url}"`);
	} else {
		activeLogger.errors.push(message);
	}
}

function formatLogItems(items) {
	if (items.length === 0) {
		return ['- None'];
	}
	const grouped = new Map();
	items.forEach((item) => {
		if (!grouped.has(item.directory)) {
			grouped.set(item.directory, []);
		}
		grouped.get(item.directory).push(item);
	});
	const lines = [];
	grouped.forEach((directoryItems, directory) => {
		lines.push(directory);
		directoryItems.forEach((item, index) => {
			let line = `- (${index + 1}) ${item.name}`;
			if (item.references?.length > 0) {
				line = `- (${index + 1}) \`${item.name}\``;
				const first = item.references[0];
				const others = item.references.length - 1;
				line += ` at "${first}"${others > 0 ? ` and ${others} others` : ''}`;
			}
			lines.push(line);
		});
	});
	return lines;
}

function formatCounts(counts) {
	return counts.size > 0
		? [...counts.entries()].sort(([first], [second]) => first.localeCompare(second)).map(([value, count]) => `- ${value}, uses: ${count}`)
		: ['- None'];
}

function collectCounts(counts, values) {
	if (!Array.isArray(values)) {
		return;
	}
	values.forEach((value) => counts.set(value, (counts.get(value) ?? 0) + 1));
}

function collectExternalUrls(counts, content = '') {
	const baseHost = config.baseBlogUrl ? new URL(config.baseBlogUrl).hostname : undefined;
	const urls = content.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["']/gi);
	for (const match of urls) {
		try {
			const url = new URL(match[1]);
			if (url.protocol.startsWith('http') && url.hostname !== baseHost) {
				counts.set(url.href, (counts.get(url.href) ?? 0) + 1);
			}
		} catch {
			// Ignore relative and malformed links in the source export.
		}
	}
}

function formatExecutionTime(milliseconds) {
	const seconds = Math.floor(milliseconds / 1000);
	if (seconds < 60) {
		return `Total execution time: ${milliseconds / 1000} seconds`;
	}
	return `Total execution time: ${Math.floor(seconds / 60)} minutes ${seconds % 60} seconds`;
}

function formatTimestamp(date) {
	const parts = [
		date.getFullYear(),
		date.getMonth() + 1,
		date.getDate(),
		date.getHours(),
		date.getMinutes(),
		date.getSeconds()
	].map((part) => String(part).padStart(2, '0'));
	return `${parts[0]}${parts[1]}${parts[2]}_${parts[3]}${parts[4]}${parts[5]}`;
}

export function buildPostPath(post, overrideConfig) {
	const pathConfig = overrideConfig ?? config;

	// start with output folder
	const pathSegments = [pathConfig.output];

	// add folder for post type if exists
	if (post.type) {
		switch (post.type) {
			case 'post':
				pathSegments.push('posts');
				break;
			case 'page':
				pathSegments.push('pages');
				break;
			default:
				pathSegments.push('custom');
				pathSegments.push(post.type);	
		}
	}

	// add drafts folder if this is a draft post
	if (post.isDraft) {
		pathSegments.push('_drafts');
	}

	// add folders for date year/month as appropriate
	if (post.date) {
		if (pathConfig.dateFolders === 'year' || pathConfig.dateFolders === 'year-month') {
			pathSegments.push(post.date.toFormat('yyyy'));
		}

		if (pathConfig.dateFolders === 'year-month') {
			pathSegments.push(post.date.toFormat('LL'));
		}
	}

	// get slug with fallback
	let slug = getSlugWithFallback(post);

	// prepend date to slug as appropriate
	if (pathConfig.prefixDate && post.date) {
		slug = post.date.toFormat('yyyy-LL-dd') + '-' + slug;
	}

	// use slug as folder or filename as specified
	if (pathConfig.postFolders) {
		pathSegments.push(slug, 'index.md');
	} else {
		pathSegments.push(slug + '.md');
	}

	return path.join(...pathSegments);
}

export function getFilenameFromUrl(url) {
	let filename = url.split('/').slice(-1)[0];
	
	// Remove query parameters and hash fragments from filename
	filename = filename.split('?')[0].split('#')[0];
	
	// Replace any other invalid Windows filename characters
	const invalidChars = /[<>:"\/\\|?*]/g;
	filename = filename.replace(invalidChars, '_');
	
	try {
		filename = decodeURIComponent(filename)
	} catch (ex) {
		// filename could not be decoded because of improper encoding with %
		// leave filename as-is and continue
	}
	return filename;
}

export function getImageIdentity(imageUrl) {
	try {
		const url = new URL(imageUrl);
		return `${url.hostname.toLowerCase()}${url.port ? ':' + url.port : ''}${url.pathname}${url.search}`;
	} catch (ex) {
		return imageUrl;
	}
}

export function getImageFilename(imageUrl) {
	return imageFilenames.get(getImageIdentity(imageUrl)) ?? getFilenameFromUrl(imageUrl);
}
