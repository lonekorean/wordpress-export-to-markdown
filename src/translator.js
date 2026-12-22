import turndownPluginGfm from '@guyplusplus/turndown-plugin-gfm';
import turndown from 'turndown';
import * as shared from './shared.js';

// init single reusable turndown service object upon import
const turndownService = initTurndownService();

function initTurndownService() {
	const turndownService = new turndown({
		headingStyle: 'atx',
		bulletListMarker: '-',
		codeBlockStyle: 'fenced'
	});

	turndownService.use(turndownPluginGfm.tables);

	turndownService.remove(['style']); // <style> contents get dumped as plain text, would rather remove

	// preserve embedded tweets
	turndownService.addRule('tweet', {
		filter: (node) => node.nodeName === 'BLOCKQUOTE' && node.getAttribute('class') === 'twitter-tweet',
		replacement: (content, node) => '\n\n' + node.outerHTML
	});

	// preserve embedded codepens
	turndownService.addRule('codepen', {
		filter: (node) => {
			// codepen embed snippets have changed over the years
			// but this series of checks should find the commonalities
			return (
				['P', 'DIV'].includes(node.nodeName) &&
				node.attributes['data-slug-hash'] &&
				node.getAttribute('class') === 'codepen'
			);
		},
		replacement: (content, node) => '\n\n' + node.outerHTML
	});

	// <div> within <a> can cause extra whitespace that wreck markdown links, so this removes them
	turndownService.addRule('div', {
		filter: (node) => {
			return node.nodeName === 'DIV' && node.closest('a') !== null;
		},
		replacement: (content) => content
	});

	// preserve embedded scripts (for tweets, codepens, gists, etc.)
	turndownService.addRule('script', {
		filter: 'script',
		replacement: (content, node) => {
			let before = '\n\n';
			if (node.previousSibling && node.previousSibling.nodeName !== '#text') {
				// keep twitter and codepen <script> tags snug with the element above them
				before = '\n';
			}
			const html = node.outerHTML.replace('async=""', 'async');
			return before + html + '\n\n';
		}
	});

	// iframe boolean attributes do not need to be set to empty string
	turndownService.addRule('iframe', {
		filter: 'iframe',
		replacement: (content, node) => {
			const html = node.outerHTML
				.replace('allowfullscreen=""', 'allowfullscreen')
				.replace('allowpaymentrequest=""', 'allowpaymentrequest');
			return '\n\n' + html + '\n\n';
		}
	});

	// preserve <figure> when it contains a <figcaption>
	turndownService.addRule('figure', {
		filter: 'figure',
		replacement: (content, node) => {
			if (node.querySelector('figcaption')) {
				// extra newlines are necessary for markdown and HTML to render correctly together
				const result = '\n\n<figure>\n\n' + content + '\n\n</figure>\n\n';
				return result.replace('\n\n\n\n', '\n\n'); // collapse quadruple newlines
			} else {
				// does not contain <figcaption>, do not preserve
				return '\n' + content + '\n';
			}
		}
	});

	// preserve <figcaption>
	turndownService.addRule('figcaption', {
		filter: 'figcaption',
		replacement: (content) => {
			// extra newlines are necessary for markdown and HTML to render correctly together
			return '\n\n<figcaption>\n\n' + content + '\n\n</figcaption>\n\n';
		}
	});

	// convert <pre> into a code block with language when appropriate
	turndownService.addRule('pre', {
		filter: (node) => {
			// a <pre> with <code> inside will already render nicely, so don't interfere
			return node.nodeName === 'PRE' && !node.querySelector('code');
		},
		replacement: (content, node) => {
			const language = node.getAttribute('data-wetm-language') ?? '';
			return '\n\n```' + language + '\n' + node.textContent + '\n```\n\n';
		}
	});

	return turndownService;
}

export function getPostContent(content) {
	// insert an empty div element between double line breaks
	// this nifty trick causes turndown to keep adjacent paragraphs separated
	// without mucking up content inside of other elements (like <code> blocks)
	content = content.replace(/(\r?\n){2}/g, '\n<div></div>\n');

	const gutenbergReplacements = [];
	if (shared.config.gutenberg) {
		content = convertGutenbergImages(content, gutenbergReplacements);
	}

	if (shared.config.convertLocalLink) {
		content = convertLocalLinks(content);
	}

	if (shared.config.saveImages === 'scraped' || shared.config.saveImages === 'all') {
		// writeImageFile() will save all content images to a relative /images
		// folder so update references in post content to match
		content = content.replace(/(<img\b[^>]*\bsrc=["'])([^"']+)(["'])/gi, (match, prefix, imageUrl, quote) => {
			return prefix + getImageReference(imageUrl) + quote;
		});
	}

	// preserve "more" separator, max one per post, optionally with custom label
	// by escaping angle brackets (will be unescaped during turndown conversion)
	content = content.replace(/<(!--more( .*)?--)>/, '&lt;$1&gt;');

	// some WordPress plugins specify a code language in an HTML comment above a
	// <pre> block, save it to a data attribute so the "pre" rule can use it
	content = content.replace(/(<!-- wp:.+? \{"language":"(.+?)"\} -->\r?\n<pre )/g, '$1data-wetm-language="$2" ');

	// use turndown to convert HTML to Markdown
	content = turndownService.turndown(content);

	// clean up extra spaces in list items
	content = content.replace(/(-|\d+\.) +/g, '$1 ');

	// collapse excessive newlines (can happen with a lot of <div>)
	content = content.replace(/(\r?\n){3,}/g, '\n\n');

	gutenbergReplacements.forEach(({ marker, markdown }) => {
		content = content.replace(marker, markdown);
	});

	return content;
}

function convertGutenbergImages(content, replacements) {
	return content.replace(/<!--\s*wp:image\b[\s\S]*?-->\s*([\s\S]*?)\s*<!--\s*\/wp:image\s*-->/gi, (block, blockContent) => {
		const imageMatch = blockContent.match(/<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/i);
		if (!imageMatch) {
			return block;
		}

		const imageUrl = imageMatch[1];
		const linkMatch = blockContent.match(/<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>/i);
		const sourceUrl = linkMatch?.[1] ?? imageUrl;
		const captionMatch = blockContent.match(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i);
		const altMatch = imageMatch[0].match(/\balt=["']([^"']*)["']/i);
		const captionHtml = captionMatch?.[1] ?? altMatch?.[1] ?? '';
		const caption = turndownService.turndown(captionHtml).trim();
		const imagePath = shared.config.saveImages === 'scraped' || shared.config.saveImages === 'all'
			? getImageReference(imageUrl)
			: imageUrl;
		const marker = `WETMGutenbergImage${replacements.length}`;
		const sourceComment = shared.config.gutenberg === 'source'
			? `\n<!-- source: ${sourceUrl} -->`
			: '';

		replacements.push({
			marker,
			markdown: `![${escapeMarkdownText(caption)}](${escapeMarkdownUrl(imagePath)})${sourceComment}`
		});
		return `\n\n${marker}\n\n`;
	});
}

function getImageReference(imageUrl) {
	if (!shared.config.imageGetter) {
		return 'images/' + shared.getFilenameFromUrl(imageUrl);
	}

	const marker = `WETMImageSource${shared.imageSourceMarkers.size}`;
	shared.imageSourceMarkers.set(marker, imageUrl);
	return marker;
}

function escapeMarkdownText(value) {
	return value.replace(/([\\[\]])/g, '\\$1');
}

function escapeMarkdownUrl(value) {
	return value.replace(/[()\\\s]/g, (character) => {
		if (character === ' ') {
			return '%20';
		}
		return '\\' + character;
	});
}

function convertLocalLinks(content) {
	return content.replace(/<a\b([^>]*?)\bhref=(["'])(.*?)\2([^>]*)>/gi, (tag, beforeHref, quote, href, afterHref) => {
		const relativeHref = getLocalRelativeHref(href, beforeHref + afterHref);
		if (!relativeHref) {
			return tag;
		}

		return `<a${beforeHref}href=${quote}${relativeHref}${quote}${afterHref}>`;
	});
}

function getLocalRelativeHref(href, attributes) {
	if (!/^https?:\/\//i.test(href) || !shared.config.baseBlogUrl) {
		return undefined;
	}

	let baseUrl;
	let linkUrl;
	try {
		baseUrl = new URL(shared.config.baseBlogUrl);
		linkUrl = new URL(href);
	} catch (ex) {
		return undefined;
	}

	if (!['http:', 'https:'].includes(linkUrl.protocol) ||
		linkUrl.hostname.toLowerCase() !== baseUrl.hostname.toLowerCase() ||
		linkUrl.port !== baseUrl.port) {
		return undefined;
	}

	const pathSegments = linkUrl.pathname.split('/').filter(Boolean);
	const typeMatch = attributes.match(/\bdata-type=(["'])(post|page)\1/i);
	const type = typeMatch?.[2].toLowerCase();
	let pathname;
	if (type && pathSegments.length > 0) {
		pathname = `/${type}s/${pathSegments[pathSegments.length - 1]}`;
	} else {
		pathname = '/' + pathSegments.join('/');
	}

	return pathname + linkUrl.search + linkUrl.hash;
}
