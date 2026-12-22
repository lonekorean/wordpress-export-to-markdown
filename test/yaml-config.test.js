import { execFileSync, spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';

const appPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'app.js');
const temporaryDirectories = [];

afterEach(() => {
	for (const directory of temporaryDirectories.splice(0)) {
		fs.rmSync(directory, { recursive: true, force: true });
	}
});

describe('YAML configuration', () => {
	test('converts using paths relative to the working directory', () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wordpress-yaml-'));
		temporaryDirectories.push(root);
		const workingDirectory = path.join(root, 'working');
		const configDirectory = path.join(root, 'config');
		fs.mkdirSync(workingDirectory);
		fs.mkdirSync(configDirectory);
		fs.writeFileSync(path.join(workingDirectory, 'export.xml'), validXml);
		fs.writeFileSync(path.join(configDirectory, 'config.yaml'), [
			'input: export.xml',
			'output: output',
			'save-images: all',
			'image-getter: shell',
			'convert-local-link: true',
			'wizard: false',
			'frontmatter-fields:',
			'  - title',
			'  - "date:created"',
			'write-delay: 0',
			''
		].join('\n'));

		execFileSync(process.execPath, [appPath, '--yaml', path.join(configDirectory, 'config.yaml')], {
			cwd: workingDirectory,
			encoding: 'utf8'
		});

		const output = fs.readFileSync(path.join(workingDirectory, 'output', 'posts', 'hello-yaml', 'index.md'), 'utf8');
		assert.match(output, /title: "Hello YAML"/);
		assert.match(output, /created: 2020-01-01/);
		assert.match(output, /\[Hello local\]\(\/posts\/local-post\)/);
		assert.ok(fs.existsSync(path.join(workingDirectory, 'output', 'download-images.sh')));
	});

	test('rejects unknown keys and mixed runtime sources', () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wordpress-yaml-'));
		temporaryDirectories.push(root);
		const configPath = path.join(root, 'config.yaml');
		fs.writeFileSync(configPath, 'unknown: true\n');

		const unknownResult = spawnSync(process.execPath, [appPath, '--yaml', configPath], { encoding: 'utf8' });
		assert.notEqual(unknownResult.status, 0);
		assert.match(unknownResult.stderr, /Unknown YAML configuration key/);

		const mixedResult = spawnSync(process.execPath, [appPath, '--yaml', configPath, '--wizard=false'], { encoding: 'utf8' });
		assert.notEqual(mixedResult.status, 0);
		assert.match(mixedResult.stderr, /--yaml cannot be used with runtime options/);
	});
});

const validXml = `<rss version="2.0"><channel><title>Test</title><wp:base_blog_url>https://sukellus.ianleiman.com</wp:base_blog_url><item><title>Hello YAML</title><link>https://example.com/hello</link><pubDate>Wed, 01 Jan 2020 00:00:00 GMT</pubDate><content:encoded><![CDATA[<p><a href="https://sukellus.ianleiman.com/local-post/" data-type="post">Hello local</a></p>]]></content:encoded><wp:post_id>1</wp:post_id><wp:post_name>hello-yaml</wp:post_name><wp:status>publish</wp:status><wp:post_type>post</wp:post_type></item></channel></rss>`;
