/**
 * Synchronous media URL registry for the interactive demo.
 *
 * Production code paths call `getDemoMediaUrl` only behind the build-time
 * demo flag, so this module carries no seed data and no asset URLs of its
 * own; entries are populated by the demo store during `ensureDemoReady()`.
 */
export interface DemoMediaEntry {
	thumbUrl: string;
	originalUrl: string;
}

const registry = new Map<string, DemoMediaEntry>();

export function registerDemoMedia(id: string, entry: DemoMediaEntry): void {
	const previous = registry.get(id);
	if (
		previous &&
		(previous.thumbUrl !== entry.thumbUrl ||
			previous.originalUrl !== entry.originalUrl)
	) {
		revoke(previous);
	}
	registry.set(id, entry);
}

export function getDemoMediaUrl(
	id: string,
	kind: 'thumb' | 'original'
): string | undefined {
	const entry = registry.get(id);
	if (!entry) return undefined;
	return kind === 'thumb' ? entry.thumbUrl : entry.originalUrl;
}

export function getDemoMediaEntry(id: string): DemoMediaEntry | undefined {
	return registry.get(id);
}

function revoke(entry: DemoMediaEntry): void {
	for (const url of [entry.thumbUrl, entry.originalUrl]) {
		if (url.startsWith('blob:')) {
			try {
				URL.revokeObjectURL(url);
			} catch {
				// Revocation is best-effort; dropping the entry is enough.
			}
		}
	}
}

export function unregisterDemoMedia(id: string): void {
	const entry = registry.get(id);
	if (!entry) return;
	registry.delete(id);
	revoke(entry);
}

export function clearDemoMedia(): void {
	for (const entry of registry.values()) revoke(entry);
	registry.clear();
}

/** Exposed for tests and diagnostics only. */
export const demoMediaRegistry: ReadonlyMap<string, DemoMediaEntry> = registry;
