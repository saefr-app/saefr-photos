import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig, loadEnv, type Plugin } from 'vite';

/**
 * Demo builds only: emit a Cloudflare Pages `_redirects` file so SPA deep
 * links (`/photos`, `/trash`, `/settings/appearance`) resolve to the shell.
 * The plugin is only registered when `VITE_DEMO_MODE=true`, so production
 * Docker builds never ship this file.
 */
/**
 * Rewrites the demo flag module to a literal boolean for this build, so
 * Rolldown can prove every `if (DEMO_MODE)` branch dead in production and
 * drop the dynamically imported demo handler, sidebar card, and sample images
 * entirely. The source module keeps the canonical `import.meta.env` check
 * (used by Vitest, which has its own config).
 */
function demoFlagPlugin(demoMode: boolean): Plugin {
	return {
		name: 'saefr-demo-flag',
		transform(code, id) {
			if (!/demo[/\\]flag\.ts($|\?)/.test(id)) return null;
			void code;
			return {
				code: `export const DEMO_MODE = ${demoMode ? 'true' : 'false'};\n`,
				map: null
			};
		}
	};
}

/**
 * Production builds only: replace the dynamically imported demo entry
 * points with inert stubs so the demo handler, sidebar card, and sample images
 * never enter the module graph at all. (Rolldown otherwise emits orphan
 * chunks for dynamic imports whose guarding branch is folded away later.)
 */
function demoStubPlugin(demoMode: boolean): Plugin {
	return {
		name: 'saefr-demo-stub',
		enforce: 'pre',
		resolveId(id) {
			if (demoMode) return null;
			if (id === '#lib/demo/handler') return '\0saefr-demo-handler-stub';
			if (id.endsWith('/demo/DemoSidebarCard.svelte'))
				return '\0saefr-demo-card-stub';
			return null;
		},
		load(id) {
			if (id === '\0saefr-demo-handler-stub') {
				return [
					'const unavailable = () => { throw new Error("Unavailable"); };',
					'export const handleRequest = unavailable;',
					'export const handleRequestDetailed = unavailable;',
					'export const handleRequestForm = unavailable;',
					'export const handleRequestBlob = unavailable;',
					'export const handleUpload = unavailable;',
					'export const parseImageDimensions = () => null;'
				].join('\n');
			}
			if (id === '\0saefr-demo-card-stub') {
				return 'export default function DemoSidebarCardStub() { return null; }\n';
			}
			return null;
		}
	};
}

function demoRedirectsPlugin(): Plugin {
	return {
		name: 'saefr-demo-redirects',
		apply: 'build',
		generateBundle() {
			this.emitFile({
				type: 'asset',
				fileName: '_redirects',
				source: '/* /index.html 200\n'
			});
		}
	};
}

export default defineConfig(({ mode }) => {
	// `VITE_PORT` / `VITE_API_TARGET` let SSH or custom setups move either side
	// without editing this file; the defaults match the Alpha-1 topology.
	const env = loadEnv(mode, '.', '');
	const port = Number(env.VITE_PORT || 5173);
	const apiTarget = env.VITE_API_TARGET || 'http://127.0.0.1:3000';
	const demoMode = env.VITE_DEMO_MODE === 'true';

	return {
		plugins: [
			demoFlagPlugin(demoMode),
			demoStubPlugin(demoMode),
			...(demoMode ? [demoRedirectsPlugin()] : []),
			tailwindcss(),
			sveltekit({
				compilerOptions: {
					// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
					runes: ({ filename }) =>
						filename.split(/[/\\]/).includes('node_modules') ? undefined : true
				},

				// The browser-only app is served as static files. The fallback
				// lets SvelteKit's client router handle deep links without SSR.
				adapter: adapter({ fallback: 'index.html' })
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
