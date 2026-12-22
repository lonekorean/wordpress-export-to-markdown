import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import * as shared from '../src/shared.js';
import { getPostContent } from '../src/translator.js';

const imageUrl = 'https://sukellus.ianleiman.com/wp-content/uploads/sites/2/2022/05/20220508_075950.jpg';
const gutenbergImage = `<!-- wp:image {"id":3357,"sizeSlug":"full","linkDestination":"media"} -->
<figure class="wp-block-image size-full"><a href="${imageUrl}"><img src="${imageUrl}" alt="" class="wp-image-3357"/></a><figcaption>Gulen sukelluskeskus</figcaption></figure>
<!-- /wp:image -->`;

describe('Gutenberg image conversion', () => {
	test('converts an image block to clean Markdown', () => {
		shared.config.saveImages = 'all';
		shared.config.gutenberg = 'clean';

		assert.equal(getPostContent(gutenbergImage), '![Gulen sukelluskeskus](images/20220508_075950.jpg)');
	});

	test('can retain the original image source as a comment', () => {
		shared.config.saveImages = 'all';
		shared.config.gutenberg = 'source';

		assert.equal(
			getPostContent(gutenbergImage),
			`![Gulen sukelluskeskus](images/20220508_075950.jpg)\n<!-- source: ${imageUrl} -->`
		);
	});
});
