import type { AssetMetadata } from '../api/types';

/** One decimal place, without a redundant `.0`. */
function trimFixed(value: number): string {
	const fixed = value.toFixed(1);
	return fixed.endsWith('.0') ? fixed.slice(0, -2) : fixed;
}

function clean(value: string | null): string | null {
	if (value === null) return null;
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : null;
}

/** `3000 × 4000` for the backend's already orientation-corrected pair. */
export function formatDimensions(
	width: number | null,
	height: number | null
): string | null {
	if (
		width === null ||
		height === null ||
		!Number.isFinite(width) ||
		!Number.isFinite(height) ||
		width <= 0 ||
		height <= 0
	) {
		return null;
	}
	return `${Math.round(width)} × ${Math.round(height)}`;
}

/** `12.2 MP`, or `null` when the backend has no display dimensions yet. */
export function formatMegapixels(
	width: number | null,
	height: number | null
): string | null {
	if (
		width === null ||
		height === null ||
		!Number.isFinite(width) ||
		!Number.isFinite(height) ||
		width <= 0 ||
		height <= 0
	) {
		return null;
	}
	return `${trimFixed((width * height) / 1_000_000)} MP`;
}

/**
 * Joins make and model without repeating a brand the model already carries:
 * `Canon` + `Canon EOS R6` becomes `Canon EOS R6`, while `Apple` + `iPhone 17`
 * becomes `Apple iPhone 17`.
 */
export function combineCamera(
	make: string | null,
	model: string | null
): string | null {
	const brand = clean(make);
	const name = clean(model);
	if (!brand) return name;
	if (!name) return brand;
	const lowerName = name.toLowerCase();
	const lowerBrand = brand.toLowerCase();
	return lowerName === lowerBrand || lowerName.startsWith(`${lowerBrand} `)
		? name
		: `${brand} ${name}`;
}

export function formatFNumber(value: number | null): string | null {
	if (value === null || !Number.isFinite(value) || value <= 0) return null;
	return `f/${trimFixed(value)}`;
}

export function formatExposureTime(value: string | null): string | null {
	const exposure = clean(value);
	if (!exposure) return null;
	return /s$/i.test(exposure) ? exposure : `${exposure} s`;
}

export function formatIso(value: number | null): string | null {
	if (value === null || !Number.isFinite(value) || value <= 0) return null;
	return `ISO ${Math.round(value)}`;
}

export function formatFocalLength(value: number | null): string | null {
	if (value === null || !Number.isFinite(value) || value <= 0) return null;
	return `${trimFixed(value)} mm`;
}

export function formatFlash(value: boolean | null): string | null {
	if (value === null) return null;
	return value ? 'Flash' : 'No flash';
}

/** `19.3919° N, 72.8397° E`; invalid ranges return `null`. */
export function formatCoordinates(
	latitude: number | null,
	longitude: number | null
): string | null {
	if (
		latitude === null ||
		longitude === null ||
		!Number.isFinite(latitude) ||
		!Number.isFinite(longitude) ||
		latitude < -90 ||
		latitude > 90 ||
		longitude < -180 ||
		longitude > 180
	) {
		return null;
	}

	const lat = `${Math.abs(latitude).toFixed(4)}° ${latitude >= 0 ? 'N' : 'S'}`;
	const lon = `${Math.abs(longitude).toFixed(4)}° ${longitude >= 0 ? 'E' : 'W'}`;
	return `${lat}, ${lon}`;
}

export function formatAltitude(value: number | null): string | null {
	if (value === null || !Number.isFinite(value)) return null;
	return `${trimFixed(value)} m`;
}

const TIMEZONE_OFFSET = /^([+-])(\d{2}):(\d{2})$/;

function timezoneMinutes(offset: string | null): number | null {
	const match = offset ? TIMEZONE_OFFSET.exec(offset.trim()) : null;
	if (!match) return null;
	const hours = Number(match[2]);
	const minutes = Number(match[3]);
	if (hours > 23 || minutes > 59) return null;
	const total = hours * 60 + minutes;
	return match[1] === '-' ? -total : total;
}

/**
 * Formats a capture timestamp. When EXIF recorded an offset, the wall-clock
 * time at the capture location is shown in UTC arithmetic and the offset is
 * labelled; otherwise the viewer's local timezone is used.
 */
export function formatCaptureDateTime(
	iso: string | null,
	timezoneOffset: string | null
): string {
	if (!iso) return 'Not reported';
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return 'Not reported';

	const minutes = timezoneMinutes(timezoneOffset);
	if (minutes === null) {
		return date.toLocaleString(undefined, {
			dateStyle: 'long',
			timeStyle: 'short'
		});
	}

	const shifted = new Date(date.getTime() + minutes * 60_000);
	const wallClock = shifted.toLocaleString(undefined, {
		dateStyle: 'long',
		timeStyle: 'short',
		timeZone: 'UTC'
	});
	return `${wallClock} (UTC${timezoneOffset})`;
}

/** At least one camera/exposure field must be present to render the section. */
export function hasCameraExposure(metadata: AssetMetadata | null): boolean {
	if (!metadata) return false;
	return (
		metadata.cameraMake !== null ||
		metadata.cameraModel !== null ||
		metadata.lensModel !== null ||
		metadata.fNumber !== null ||
		metadata.exposureTime !== null ||
		metadata.iso !== null ||
		metadata.focalLength !== null ||
		metadata.flash !== null
	);
}

/** Location is rendered only for a complete coordinate pair. */
export function hasLocation(metadata: AssetMetadata | null): boolean {
	return metadata?.latitude != null && metadata?.longitude != null;
}
