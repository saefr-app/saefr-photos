import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

const svelteKitAppStubs = {
	name: 'sveltekit-app-stubs',
	resolveId(id: string) {
		if (id === '$app/state' || id === '$app/navigation' || id === '$app/env') {
			return `\0${id}`;
		}
	},
	load(id: string) {
		if (id === '\0$app/state') {
			return 'export const page = { url: new URL("http://localhost/"), params: {} };';
		}
		if (id === '\0$app/navigation') {
			return 'export const goto = async () => {};';
		}
		if (id === '\0$app/env') {
			return 'export const browser = true;';
		}
	}
};

export default defineConfig({
	plugins: [
		svelteKitAppStubs,
		svelte({
			compilerOptions: {
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			}
		})
	],
	resolve: { conditions: ['browser'] },
	test: {
		// DOM-dependent component tests opt in with a @vitest-environment docblock.
		environment: 'node',
		include: ['src/lib/**/*.test.ts']
	}
});
