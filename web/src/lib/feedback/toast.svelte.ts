import { toast as sonnerToast } from 'svelte-sonner';

export type ToastVariant = 'success' | 'info' | 'error';

export const DEFAULT_TOAST_DURATION_MS = 4500;
export const ACTIONABLE_TOAST_DURATION_MS = 6500;

export interface ToastInput {
	title: string;
	description?: string;
	actionLabel?: string;
	onAction?: () => void | Promise<void>;
	duration?: number;
	variant?: ToastVariant;
}

export interface ToastMessage extends ToastInput {
	id: number;
}

export function resolveToastDuration(
	input: Pick<ToastInput, 'variant' | 'actionLabel' | 'duration'>
): number {
	if (input.variant === 'error') return input.duration ?? 0;
	if (input.duration !== undefined) return input.duration;
	if (input.actionLabel) return ACTIONABLE_TOAST_DURATION_MS;
	return DEFAULT_TOAST_DURATION_MS;
}

// One quiet, app-wide toast at a time. The host lives in the root layout so a
// viewer can hand off an actionable Undo after it navigates back to /photos.
let current = $state<ToastMessage | null>(null);
let nextId = 0;
const sonnerIds = new Map<number, string | number>();

function show(input: ToastInput): number {
	const id = ++nextId;
	current = { ...input, id };

	const resolvedDuration = resolveToastDuration(input);
	const sonnerDuration =
		resolvedDuration <= 0 ? Number.POSITIVE_INFINITY : resolvedDuration;

	const options = {
		description: input.description,
		duration: sonnerDuration,
		action:
			input.actionLabel && input.onAction
				? {
						label: input.actionLabel,
						onClick: () => {
							void input.onAction?.();
						}
					}
				: undefined
	};

	const sonnerId =
		input.variant === 'error'
			? sonnerToast.error(input.title, options)
			: input.variant === 'info'
				? sonnerToast.info(input.title, options)
				: sonnerToast.success(input.title, options);
	sonnerIds.set(id, sonnerId);

	return id;
}

/** Clears only the identified toast so a late close cannot dismiss a newer one. */
function dismiss(id?: number): void {
	if (id === undefined) {
		current = null;
		sonnerIds.clear();
		sonnerToast.dismiss();
		return;
	}
	if (current?.id === id) current = null;
	const sonnerId = sonnerIds.get(id);
	if (sonnerId !== undefined) {
		sonnerIds.delete(id);
		sonnerToast.dismiss(sonnerId);
	}
}

export const toast = {
	get current(): ToastMessage | null {
		return current;
	},
	show,
	dismiss
};
