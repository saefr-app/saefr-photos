export const DAY_MS = 86_400_000;

export interface TrashRetentionDisplay {
	/** True when automatic expiry is disabled for this account. */
	disabled: boolean;
	/** Whole days left before automatic deletion; null when disabled. */
	remainingDays: number | null;
	/** ISO timestamp of automatic deletion; null when disabled or invalid. */
	expiresAt: string | null;
	/** Short label for tiles and lists. */
	label: string;
	/** Longer description suitable for a tooltip or details row. */
	detail: string;
}

function formatExpiry(expiryMs: number): string {
	try {
		return new Intl.DateTimeFormat(undefined, {
			dateStyle: 'medium',
			timeStyle: 'short'
		}).format(new Date(expiryMs));
	} catch {
		return new Date(expiryMs).toISOString();
	}
}

/**
 * Derives the Trash remaining-days indicator from the item's Trash time and
 * the account's effective retention days. A retention of 0 disables automatic
 * deletion; invalid timestamps degrade to a safe disabled display.
 */
export function trashRetentionDisplay(
	trashedAt: string,
	retentionDays: number,
	nowMs: number = Date.now()
): TrashRetentionDisplay {
	if (!Number.isFinite(retentionDays) || retentionDays <= 0) {
		return {
			disabled: true,
			remainingDays: null,
			expiresAt: null,
			label: 'Auto-delete off',
			detail: 'Automatic Trash deletion is off for this account.'
		};
	}
	const trashedMs = Date.parse(trashedAt);
	if (!Number.isFinite(trashedMs)) {
		return {
			disabled: true,
			remainingDays: null,
			expiresAt: null,
			label: 'Auto-delete off',
			detail: 'Automatic Trash deletion is unavailable for this item.'
		};
	}
	const expiryMs = trashedMs + retentionDays * DAY_MS;
	const remainingDays = Math.max(0, Math.ceil((expiryMs - nowMs) / DAY_MS));
	const expiresAt = new Date(expiryMs).toISOString();
	const label =
		remainingDays === 0
			? 'Deletes today'
			: remainingDays === 1
				? '1 day left'
				: `${remainingDays} days left`;
	const detail =
		remainingDays === 0
			? 'Scheduled for automatic deletion today.'
			: `Automatically deletes on ${formatExpiry(expiryMs)}.`;
	return {
		disabled: false,
		remainingDays,
		expiresAt,
		label,
		detail
	};
}
