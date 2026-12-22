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
		errors: []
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
		'## Errors',
		...(activeLogger.errors.length > 0 ? activeLogger.errors.map((error) => `- ${error}`) : ['- None']),
		'',
		`Total execution time: ${elapsedMilliseconds} ms`,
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
}

export function logImage(destinationPath) {
	activeLogger?.images.push({
		directory: path.dirname(destinationPath),
		name: path.basename(destinationPath)
	});
}

export function logError(error) {
	activeLogger?.errors.push(error instanceof Error ? error.message : String(error));
}

function formatLogItems(items) {
	return items.length > 0
		? items.map((item) => `- \`${item.directory}\`: \`${item.name}\``)
		: ['- None'];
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
