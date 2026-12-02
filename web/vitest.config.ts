import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [svelte({ compilerOptions: { runes: true } })],
	resolve: { conditions: ['browser'] },
	test: {
		// DOM-dependent component tests opt in with a @vitest-environment docblock.
		environment: 'node',
		include: ['src/lib/**/*.test.ts']
	}
});
