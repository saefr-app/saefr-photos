import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-auto';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
	// `VITE_PORT` / `VITE_API_TARGET` let SSH or custom setups move either side
	// without editing this file; the defaults match the Alpha-1 topology.
	const env = loadEnv(mode, '.', '');
	const port = Number(env.VITE_PORT || 5173);
	const apiTarget = env.VITE_API_TARGET || 'http://127.0.0.1:3000';

	return {
		plugins: [
			tailwindcss(),
			sveltekit({
				compilerOptions: {
					// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
					runes: ({ filename }) =>
						filename.split(/[/\\]/).includes('node_modules') ? undefined : true
				},

				// adapter-auto only supports some environments, see https://svelte.dev/docs/kit/adapter-auto for a list.
				// If your environment is not supported, or you settled on a specific environment, switch out the adapter.
				// See https://svelte.dev/docs/kit/adapters for more information about adapters.
				adapter: adapter()
			})
		],
		server: {
			port,
			strictPort: true,
			proxy: {
				'/api': {
					target: apiTarget,
					changeOrigin: false
				}
			}
		}
	};
});
