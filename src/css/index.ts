import { readFile } from 'node:fs/promises'

function stripComments(jsonString: string): string {
	return jsonString.replace(/\/\*[\s\S]*?\*\//g, '')
}

async function loadSettingsData(configPath: string) {
	const dataContent = await readFile(configPath, 'utf-8')
	const cleanedContent = stripComments(dataContent)
	const data = JSON.parse(cleanedContent)

	return data as {
		current: Record<string, unknown>
		presets: unknown
	}
}

const LIQUID_TAG = /\{\{|\{%/

export async function generateCssVars(lang: 'less' | 'scss', configPath: string) {
	const config = await loadSettingsData(configPath)
	const entries = Object.entries(config.current).filter(
		([, value]) => typeof value === 'string' && !value.includes('://') && value !== ''
	)

	// Shopify admin may persist unrendered Liquid in settings_data.json (e.g. when
	// a color is bound to shop.brand.colors via the brand-color picker). Emitting
	// it verbatim produces invalid SCSS/LESS that crashes the preprocessor with a
	// confusing error pointing at the generated file. Fail fast at codegen time
	// instead, naming each offending key so the user knows where to look.
	const liquidEntries = entries.filter(([, value]) => LIQUID_TAG.test(value as string))
	if (liquidEntries.length > 0) {
		const list = liquidEntries.map(([key, value]) => `  - ${key}: ${value as string}`).join('\n')
		throw new Error(
			`settings_data.json contains unrendered Liquid template values that cannot be resolved at codegen time:\n${list}\n\nLiquid bindings (e.g. {{ shop.brand.colors.primary[0].background }}) only resolve at theme runtime. Either change the affected settings in the Shopify admin to literal values, or move the binding into theme.liquid as a CSS custom property and consume var(--name) downstream.`
		)
	}

	const cssVars = entries
		.filter(([key]) => !key.includes('font'))
		.map(([key, value]) => `${lang === 'less' ? '@' : '$'}${key.replaceAll('_', '-')}: ${value};`)
		.join('\n')

	return cssVars
}
