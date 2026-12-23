import chalk from 'chalk';
import * as commander from 'commander';
import fs from 'fs';
import * as luxon from 'luxon';
import path from 'path';
import * as YAML from 'yaml';
import * as normalizers from './normalizers.js';
import * as questions from './questions.js';
import * as shared from './shared.js';

// visual formatting for wizard
const promptTheme = {
	prefix: {
		idle: chalk.gray('\n?'),
		done: chalk.green('✓')
	},
	style: {
		description: (text) => chalk.gray('example: ' + text)
	}
};

export class YamlConfigError extends Error {
	constructor(message, cause) {
		super(message, { cause });
		this.name = 'YamlConfigError';
		this.exitCode = 1;
	}
}

export async function getConfig() {
	// check command line for any config options
	const commandLineQuestions = questions.load();
	const { answers: commandLineAnswers, yamlFilename, explicitlySet, validate } = getCommandLineAnswers(commandLineQuestions);

	if (yamlFilename) {
		const yamlAnswers = await getYamlAnswers(yamlFilename, commandLineQuestions, validate);
		validateImageConfiguration(yamlAnswers, new Set(Object.keys(yamlAnswers).filter((key) => key === 'imageGetter' || key === 'imageDir')));
		validateLogConfiguration(yamlAnswers);
		Object.assign(shared.config, yamlAnswers);
		if (validate) {
			console.log('\nValidated configuration:');
			console.log(JSON.stringify(shared.config, null, 2));
			return true;
		}
		return;
	}

	if (validate) {
		commander.program.error('error: --validate requires --yaml <filename>.');
	}

	let wizardAnswers;
	if (commandLineAnswers.wizard) {
		shared.logHeading('Starting wizard');

		// run wizard for questions with prompts that were not answered via the command line
		const wizardQuestions = questions.load().filter((question) => {
			return question.prompt && !(shared.camelCase(question.name) in commandLineAnswers);
		});
		wizardAnswers = await getWizardAnswers(wizardQuestions, commandLineAnswers);
	} else {
		shared.logHeading('Skipping wizard');
	}

	const effectiveAnswers = { ...commandLineAnswers, ...wizardAnswers };
	validateImageConfiguration(effectiveAnswers, explicitlySet);
	validateLogConfiguration(effectiveAnswers);
	Object.assign(shared.config, effectiveAnswers);
}

function getCommandLineAnswers(questions) {
	// show errors in red
	commander.program.configureOutput({
		outputError: (str, write) => write(chalk.red(str))
	});
	
	questions.forEach((question) => {
		const option = new commander.Option('--' + question.name + ' <' + question.type + '>', question.description);
		option.default(question.default);

		if (!question.description) {
			option.hideHelp();
		}

		if (question.choices && question.type !== 'boolean') {
			// let commander handle non-boolean multiple choice validation
			option.choices(question.choices.map((choice) => choice.value));
		} else {
			option.argParser((value) => normalize(value, question.type, (errorMessage) => {
				throw new commander.InvalidArgumentError(errorMessage);
			}));
		}

		commander.program.addOption(option);
	});
	commander.program.addOption(new commander.Option('--yaml <filename>', 'Load runtime configuration from a YAML file'));
	commander.program.addOption(new commander.Option('--validate', 'Validate the YAML configuration and exit'));

	const commandLineArguments = process.argv.slice(2);
	const yamlRequested = commandLineArguments.some((argument) => argument === '--yaml' || argument.startsWith('--yaml='));
	const helpRequested = commandLineArguments.includes('--help') || commandLineArguments.includes('-h');
	const explicitlySetRuntimeOptions = commandLineArguments
		.filter((argument) => argument.startsWith('--'))
		.filter((argument) => !(argument === '--yaml' || argument.startsWith('--yaml=')) && !['--help', '--validate'].includes(argument));
	if (yamlRequested && !helpRequested && explicitlySetRuntimeOptions.length > 0) {
		commander.program.error(`error: --yaml cannot be used with runtime options: ${explicitlySetRuntimeOptions.map((argument) => argument.split('=')[0]).join(', ')}`);
	}

	const answers = commander.program.parse().opts();
	const yamlFilename = answers.yaml;
	const validate = answers.validate === true;
	delete answers.yaml;
	delete answers.validate;

	if (yamlFilename) {
		const explicitlySet = questions
			.filter((question) => commander.program.getOptionValueSource(shared.camelCase(question.name)) === 'cli')
			.map((question) => '--' + question.name);
		if (explicitlySet.length > 0) {
			commander.program.error(`error: --yaml cannot be used with runtime options: ${explicitlySet.join(', ')}`);
		}
		return { answers, yamlFilename, explicitlySet: new Set(), validate };
	}

	// do some post-processing on the answers
	for (const [key, value] of Object.entries(answers)) {
		// the "wizard" answer and any user-provided (not defaulted) answers are left alone
		if (key === 'wizard' || commander.program.getOptionValueSource(key) !== 'default') {
			continue;
		}

		const question = questions.find((question) => shared.camelCase(question.name) === key);
		if (answers.wizard && question.prompt) {
			// remove this default answer, allowing the wizard to ask about it later
			delete answers[key];
		} else {
			// normalize and validate default answer
			answers[key] = normalize(value, question.type, (errorMessage) => {
				// this is formatted to match how commander displays other errors
				commander.program.error(`error: option '--${question.name} <${question.type}>' argument '${value}' is invalid. ${errorMessage}`);
			});
		}
	}

	return {
		answers,
		yamlFilename,
		validate,
		explicitlySet: new Set(questions
			.filter((question) => commander.program.getOptionValueSource(shared.camelCase(question.name)) === 'cli')
			.map((question) => shared.camelCase(question.name)))
	};
}

export async function getWizardAnswers(questions, commandLineAnswers) {
	const answers = {};
	for (const question of questions) {
		let answerKey = shared.camelCase(question.name);
		let normalizedAnswer; // holds normalized answer value potentially returned during validation

		const promptConfig = {
			theme: promptTheme,
			message: question.description + '?',
			default: question.default,
		};

		if (question.choices) {
			promptConfig.choices = question.choices;
			promptConfig.loop = false;

			if (question.isPathQuestion) {
				promptConfig.choices.forEach((choice) => {
					// show example path if this choice is selected
					choice.description = buildSamplePostPath({
						...commandLineAnswers,		// with command line answers
						...answers,					// and wizard answers so far
						output: path.sep,			// and a simplified output folder
						[answerKey]: choice.value	// and this choice selected
					});
				});
			}
		} else {
			promptConfig.validate = (value) => {
				let validationErrorMessage;
				normalizedAnswer = normalize(value, question.type, (errorMessage) => {
					validationErrorMessage = errorMessage;
				});
				return validationErrorMessage ?? true;
			}
		}

		const answer = await question.prompt(promptConfig).catch((ex) => {
			// exit gracefully if user hits ctrl + c during wizard
			if (ex instanceof Error && ex.name === 'ExitPromptError') {
				console.log('\nUser quit wizard early.');
				process.exit(0);
			} else {
				throw ex;
			}
		});

		answers[answerKey] = normalizedAnswer ?? answer;
	}

	return answers;
}

async function getYamlAnswers(filename, questionDefinitions, skipWizard = false) {
	let contents;
	try {
		contents = await fs.promises.readFile(path.resolve(filename), 'utf8');
	} catch (ex) {
		throw new YamlConfigError(`Unable to read YAML configuration file "${filename}". ${ex.message}`, ex);
	}

	let document;
	try {
		document = YAML.parseDocument(contents, { uniqueKeys: true });
		if (document.errors.length > 0) {
			throw document.errors[0];
		}
		if (!YAML.isMap(document.contents)) {
			throw new Error('The YAML document must contain a mapping.');
		}
		if (document.contents.items.some((item) => item.key?.type !== 'PLAIN')) {
			throw new Error('Configuration keys must be plain strings.');
		}
	} catch (ex) {
		throw new YamlConfigError(`Invalid YAML configuration file "${filename}". ${ex.message}`, ex);
	}

	const source = document.toJS({ mapAsMap: false });
	const definitionsByName = new Map(questionDefinitions.map((question) => [question.name, question]));
	const unknownKeys = Object.keys(source).filter((key) => !definitionsByName.has(key));
	if (unknownKeys.length > 0) {
		throw new YamlConfigError(`Unknown YAML configuration key${unknownKeys.length === 1 ? '' : 's'}: ${unknownKeys.join(', ')}.`);
	}

	const yamlAnswers = {};
	for (const question of questionDefinitions) {
		if (!Object.prototype.hasOwnProperty.call(source, question.name)) {
			continue;
		}

		try {
			yamlAnswers[shared.camelCase(question.name)] = normalizeYamlValue(source[question.name], question);
		} catch (ex) {
			throw new YamlConfigError(`Invalid value for YAML key "${question.name}". ${ex.message}`, ex);
		}
	}

	if (!Object.prototype.hasOwnProperty.call(yamlAnswers, 'wizard')) {
		yamlAnswers.wizard = false;
	}

	const wizardQuestions = !skipWizard && yamlAnswers.wizard
		? questionDefinitions.filter((question) => question.prompt && !(shared.camelCase(question.name) in yamlAnswers))
		: [];
	let wizardAnswers = {};
	if (yamlAnswers.wizard) {
		if (skipWizard) {
			console.log('\nSkipping wizard during validation...');
		} else {
			shared.logHeading('Starting wizard');
			wizardAnswers = await getWizardAnswers(wizardQuestions, yamlAnswers);
		}
	} else {
		shared.logHeading('Skipping wizard');
	}

	const effectiveAnswers = { ...yamlAnswers, ...wizardAnswers };
	for (const question of questionDefinitions) {
		const key = shared.camelCase(question.name);
		if (key in effectiveAnswers) {
			continue;
		}

		let value = question.default;
		if (key === 'wizard') {
			value = false;
		}
		if (value === undefined) {
			continue;
		}
		effectiveAnswers[key] = normalize(value, question.type, (errorMessage) => {
			throw new Error(errorMessage);
		});
	}

	return effectiveAnswers;
}

function validateImageConfiguration(config, explicitlySet) {
	const getter = config.imageGetter;
	const imageDir = config.imageDir;
	const getterWasExplicit = explicitlySet.has('imageGetter');

	if (getterWasExplicit && config.saveImages === 'none') {
		throw new YamlConfigError('An explicitly supplied image-getter cannot be used when save-images is none.');
	}

	if (getter !== undefined && !['bat', 'shell', 'dir'].includes(getter)) {
		throw new YamlConfigError(`Unknown image-getter "${getter}". Choose bat, shell, or dir.`);
	}

	if (getter === 'dir') {
		if (typeof imageDir !== 'string' || imageDir.trim().length === 0) {
			throw new YamlConfigError('image-dir is required and must be a non-empty directory when image-getter is dir.');
		}

		const resolvedImageDir = path.resolve(imageDir);
		let imageDirStat;
		try {
			imageDirStat = fs.statSync(resolvedImageDir);
		} catch (ex) {
			throw new YamlConfigError(`Image directory not found at ${resolvedImageDir}.`, ex);
		}
		if (!imageDirStat.isDirectory()) {
			throw new YamlConfigError(`Image directory is not a directory: ${resolvedImageDir}.`);
		}

		const wpContentPath = path.join(resolvedImageDir, 'wp-content');
		let wpContentStat;
		try {
			wpContentStat = fs.statSync(wpContentPath);
		} catch (ex) {
			throw new YamlConfigError(`wp-content directory not found at ${wpContentPath}.`, ex);
		}
		if (!wpContentStat.isDirectory()) {
			throw new YamlConfigError(`wp-content path is not a directory: ${wpContentPath}.`);
		}
		config.imageDir = resolvedImageDir;
	} else if (imageDir !== undefined) {
		throw new YamlConfigError('image-dir can only be used with image-getter=dir.');
	}
}

function validateLogConfiguration(config) {
	if (config.logpath !== undefined && !config.logfile) {
		throw new YamlConfigError('logpath can only be used when logfile is true.');
	}
	if (config.logfile && config.logpath !== undefined) {
		const resolvedLogPath = path.resolve(config.logpath);
		try {
			if (fs.existsSync(resolvedLogPath) && !fs.statSync(resolvedLogPath).isDirectory()) {
				throw new Error('not a directory');
			}
		} catch (ex) {
			throw new YamlConfigError(`Log path is not a directory: ${resolvedLogPath}.`, ex);
		}
		config.logpath = resolvedLogPath;
	}
}

function normalizeYamlValue(value, question) {
	if (question.type === 'boolean' && typeof value !== 'boolean') {
		throw new Error('Must be a YAML boolean.');
	}
	if (question.type === 'integer' && (!Number.isInteger(value) || value < 0)) {
		throw new Error('Must be a non-negative YAML integer.');
	}
	if ((question.type === 'string' || question.type === 'file-path' || question.type === 'folder-path') && typeof value !== 'string') {
		throw new Error('Must be a YAML string.');
	}
	if (question.type === 'list') {
		if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
			throw new Error('Must be a YAML sequence of strings.');
		}
		validateFrontmatterFields(value);
		return value;
	}
	if (question.choices && !question.choices.some((choice) => choice.value === value)) {
		throw new Error(`Must be one of: ${question.choices.map((choice) => choice.value).join(', ')}.`);
	}

	return normalize(value, question.type, (errorMessage) => {
		throw new Error(errorMessage);
	});
}

function validateFrontmatterFields(fields) {
	const validFields = new Set(['author', 'categories', 'coverImage', 'date', 'draft', 'excerpt', 'id', 'slug', 'tags', 'title', 'type']);
	for (const field of fields) {
		const [name, alias, ...extra] = field.split(':');
		if (!validFields.has(name) || extra.length > 0 || (alias !== undefined && alias.length === 0)) {
			throw new Error(`Invalid frontmatter field "${field}".`);
		}
	}
}

function normalize(value, type, onError) {
	const normalizer = normalizers[shared.camelCase(type)];
	if (!normalizer) {
		return value;
	}

	try {
		return normalizer(value);
	} catch (ex) {
		onError(ex.message);
	}
}

export function buildSamplePostPath(overrideConfig) {
	const samplePost = {
		date: luxon.DateTime.now(),
		slug: 'my-post'
	};

	return shared.buildPostPath(samplePost, overrideConfig);
}
