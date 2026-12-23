import axios from 'axios';
import fs from 'fs';
import http from 'http';
import https from 'https';
import path from 'path';
import * as shared from './shared.js';

const userAgent = 'wordpress-export-to-markdown';

export async function copyImages(payloads) {
	const wpContentRoot = await fs.promises.realpath(path.join(shared.config.imageDir, 'wp-content'));
	let failedCount = 0;
	const failedFetches = [];

	for (const payload of payloads) {
		try {
			const sourcePath = await getLocalSourcePath(payload.item, wpContentRoot);
			await fs.promises.mkdir(path.dirname(payload.destinationPath), { recursive: true });
			await fs.promises.copyFile(sourcePath, payload.destinationPath, fs.constants.COPYFILE_EXCL);
			logPayloadResult(payload);
			shared.logImage(payload.destinationPath);
		} catch (ex) {
			if (ex instanceof ImageOutsideWpContentError) {
				try {
					const data = await loadImageFile(payload.item);
					await fs.promises.mkdir(path.dirname(payload.destinationPath), { recursive: true });
					await fs.promises.writeFile(payload.destinationPath, data, { flag: 'wx' });
					logPayloadResult(payload);
					shared.logImage(payload.destinationPath);
				} catch (fetchError) {
					failedCount++;
					failedFetches.push(payload);
					logPayloadResult(payload, fetchError.message);
				}
			} else {
				failedCount++;
				logPayloadResult(payload, ex.message);
			}
		}
	}

	if (failedFetches.length > 0) {
		await writeFailedFetches(failedFetches);
	}
	logImageCompletion(failedCount);
}

export async function writeDownloadScript(payloads) {
	const outputRoot = path.resolve(shared.config.output);
	const scriptPath = path.join(outputRoot, `download-images.${shared.config.imageGetter === 'bat' ? 'bat' : 'sh'}`);
	if (fs.existsSync(scriptPath)) {
		throw new Error(`Image download script already exists at ${scriptPath}. Move it aside or choose a different output directory.`);
	}

	await fs.promises.mkdir(outputRoot, { recursive: true });
	const script = shared.config.imageGetter === 'bat'
		? buildBatchScript(payloads, outputRoot)
		: buildShellScript(payloads, outputRoot);
	await fs.promises.writeFile(scriptPath, script, { encoding: 'utf8', flag: 'wx' });
	console.log(`Images are pending until you run ${scriptPath}.`);
}

async function writeFailedFetches(payloads) {
	const outputRoot = path.resolve(shared.config.output);
	const extension = process.platform === 'win32' ? 'bat' : 'sh';
	const scriptPath = path.join(outputRoot, `failed_fetches.${extension}`);
	if (fs.existsSync(scriptPath)) {
		throw new Error(`Failed image fetch script already exists at ${scriptPath}. Move it aside before retrying.`);
	}

	await fs.promises.mkdir(outputRoot, { recursive: true });
	const script = extension === 'bat'
		? buildBatchScript(payloads, outputRoot)
		: buildShellScript(payloads, outputRoot);
	await fs.promises.writeFile(scriptPath, script, { encoding: 'utf8', flag: 'wx' });
	console.log(`Failed image fetches were written to ${scriptPath}.`);
}

async function loadImageFile(imageUrl) {
	const url = /%[\da-f]{2}/i.test(imageUrl) ? imageUrl : encodeURI(imageUrl);
	const requestConfig = {
		method: 'get',
		url,
		headers: {
			'User-Agent': 'wordpress-export-to-markdown'
		},
		responseType: 'arraybuffer'
	};

	if (!shared.config.strictSsl) {
		requestConfig.httpAgent = new http.Agent({ rejectUnauthorized: false });
		requestConfig.httpsAgent = new https.Agent({ rejectUnauthorized: false });
	}

	const response = await axios(requestConfig);
	return Buffer.from(response.data, 'binary');
}

class ImageOutsideWpContentError extends Error {}

async function getLocalSourcePath(imageUrl, wpContentRoot) {
	let parsedUrl;
	try {
		parsedUrl = new URL(imageUrl);
	} catch (ex) {
		throw new Error(`Invalid image URL: ${imageUrl}.`);
	}

	const rawPath = imageUrl.match(/^https?:\/\/[^/?#]*(\/[^?#]*)?/i)?.[1] ?? '/';
	if (!['http:', 'https:'].includes(parsedUrl.protocol) || !rawPath.startsWith('/wp-content/')) {
		throw new ImageOutsideWpContentError(`Image URL is outside wp-content: ${imageUrl}.`);
	}

	const rawSegments = rawPath.slice('/wp-content/'.length).split('/');
	if (rawSegments.length === 0 || rawSegments.some((segment) => segment.length === 0)) {
		throw new Error(`Image URL has an invalid wp-content path: ${imageUrl}.`);
	}

	const decodedSegments = rawSegments.map((segment) => {
		if (/^\.{1,2}$/.test(segment) || /%(?:2f|2F|5c|5C|00)/.test(segment)) {
			throw new Error(`Image URL contains an unsafe path: ${imageUrl}.`);
		}
		try {
			const decoded = decodeURIComponent(segment);
			if (!decoded || decoded === '.' || decoded === '..' || decoded.includes('/') || decoded.includes('\\') || decoded.includes('\0')) {
				throw new Error('unsafe path segment');
			}
			return decoded;
		} catch (ex) {
			throw new Error(`Image URL contains an invalid path encoding: ${imageUrl}.`);
		}
	});

	const sourcePath = path.resolve(wpContentRoot, ...decodedSegments);
	const relativeSource = path.relative(wpContentRoot, sourcePath);
	if (relativeSource === '' || relativeSource.startsWith('..' + path.sep) || path.isAbsolute(relativeSource)) {
		throw new Error(`Image URL resolves outside wp-content: ${imageUrl}.`);
	}

	let sourceStat;
	try {
		sourceStat = await fs.promises.stat(sourcePath);
	} catch (ex) {
		throw new Error(`Image source not found at ${sourcePath}.`);
	}
	if (!sourceStat.isFile()) {
		throw new Error(`Image source is not a regular file: ${sourcePath}.`);
	}

	const realSource = await fs.promises.realpath(sourcePath);
	const realRoot = await fs.promises.realpath(wpContentRoot);
	const relativeRealSource = path.relative(realRoot, realSource);
	if (relativeRealSource === '' || relativeRealSource.startsWith('..' + path.sep) || path.isAbsolute(relativeRealSource)) {
		throw new Error(`Image source resolves outside wp-content: ${imageUrl}.`);
	}

	return sourcePath;
}

function buildShellScript(payloads, outputRoot) {
	const lines = [
		'#!/bin/sh',
		'if ! command -v curl >/dev/null 2>&1; then',
		'  echo "curl is required to download images." >&2',
		'  exit 1',
		'fi',
		'failed=0',
		'root=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd) || exit 1',
		''
	];

	payloads.forEach((payload, index) => {
		const destination = toScriptRelativePath(payload.destinationPath, outputRoot);
		const url = getCurlUrl(payload.item);
		lines.push(`download_${index}() {`);
		lines.push(`  url=${shellQuote(url)}`);
		lines.push(`  destination=${shellQuote(destination)}`);
		lines.push(`  target="$root/$destination"`);
		lines.push('  temporary="$target.part.$$"');
		lines.push('  mkdir -p -- "$(dirname -- "$target")" || { echo "Failed to create image directory: $target" >&2; failed=1; return; }');
		lines.push('  if [ -e "$target" ]; then echo "Skipping existing image: $target"; return; fi');
		lines.push('  rm -f -- "$temporary"');
		lines.push(`  if curl --fail --location --silent --show-error --user-agent ${shellQuote(userAgent)} ${shared.config.strictSsl ? '' : '--insecure '}--output "$temporary" "$url"; then`);
		lines.push('    if [ -e "$target" ]; then rm -f -- "$temporary"; echo "Skipping existing image: $target"; return; fi');
		lines.push('    mv -- "$temporary" "$target" || { echo "Failed to install image: $target" >&2; failed=1; return; }');
		lines.push('    echo "Downloaded: $target"');
		lines.push('  else');
		lines.push('    rm -f -- "$temporary"; echo "Failed to download: $url" >&2; failed=1');
		lines.push('  fi');
		lines.push('}');
		lines.push(`download_${index}`);
		if (index < payloads.length - 1 && shared.config.requestDelay > 0) {
			lines.push(`sleep ${Number(shared.config.requestDelay) / 1000}`);
		}
		lines.push('');
	});

	lines.push('exit "$failed"');
	return lines.join('\n') + '\n';
}

function buildBatchScript(payloads, outputRoot) {
	const lines = [
		'@echo off',
		'setlocal DisableDelayedExpansion',
		'where curl.exe >nul 2>nul || (echo curl.exe is required to download images. 1>&2 & exit /b 1)',
		'set "failed=0"',
		''
	];

	payloads.forEach((payload, index) => {
		const destination = toScriptRelativePath(payload.destinationPath, outputRoot).replace(/\//g, '\\');
		const target = `%~dp0${batchEscape(destination)}`;
		const temporary = `${target}.part`;
		const url = batchEscape(getCurlUrl(payload.item));
		const directory = target.slice(0, target.lastIndexOf('\\'));

		lines.push(`if not exist "${directory}" mkdir "${directory}"`);
		lines.push(`if exist "${target}" (`);
		lines.push(`  echo Skipping existing image: ${target}`);
		lines.push(') else (');
		lines.push(`  curl.exe --fail --location --silent --show-error --user-agent "${batchEscape(userAgent)}" ${shared.config.strictSsl ? '' : '--insecure '}--output "${temporary}" "${url}"`);
		lines.push('  if errorlevel 1 (');
		lines.push(`    del /q "${temporary}" >nul 2>nul`);
		lines.push(`    echo Failed to download: ${url} 1>&2`);
		lines.push('    set "failed=1"');
		lines.push('  ) else (');
		lines.push(`    move /y "${temporary}" "${target}" >nul`);
		lines.push(`    echo Downloaded: ${target}`);
		lines.push('  )');
		lines.push(')');
		if (index < payloads.length - 1 && shared.config.requestDelay > 0) {
			lines.push(`powershell.exe -NoProfile -Command "Start-Sleep -Milliseconds ${Number(shared.config.requestDelay)}"`);
		}
		lines.push('');
	});

	lines.push('exit /b %failed%', '');
	return lines.join('\r\n');
}

function toScriptRelativePath(destinationPath, outputRoot) {
	return path.relative(outputRoot, path.resolve(destinationPath)).split(path.sep).join('/');
}

function getCurlUrl(url) {
	return /%[\da-f]{2}/i.test(url) ? url : encodeURI(url);
}

function shellQuote(value) {
	return `'${value.replace(/'/g, `'\"'\"'`)}'`;
}

function batchEscape(value) {
	// Percent signs are expanded by cmd.exe even inside quoted arguments.
	return value.replace(/%/g, '%%');
}

function logImageCompletion(failedCount) {
	if (failedCount === 0) {
		console.log('Done, got them all!');
	} else {
		console.log('Done, but with ' + failedCount + ' failed.');
	}
}

function logPayloadResult(payload, errorMessage) {
	const message = errorMessage ? `✗ [image] ${payload.name} (${errorMessage})` : `✓ [image] ${payload.name}`;
	console.log(message);
	if (errorMessage) {
		shared.logError(`image ${payload.name}: ${errorMessage}`);
	}
}
