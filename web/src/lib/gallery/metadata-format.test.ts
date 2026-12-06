import { describe, expect, it } from 'vitest';

import type { AssetMetadata } from '../api/types';
import {
	combineCamera,
	formatAltitude,
	formatCaptureDateTime,
	formatCoordinates,
	formatDimensions,
	formatExposureTime,
	formatFlash,
	formatFNumber,
	formatFocalLength,
	formatIso,
	formatMegapixels,
	hasCameraExposure,
	hasLocation
} from './metadata-format';

function metadata(overrides: Partial<AssetMetadata> = {}): AssetMetadata {
	return {
		status: 'completed',
		timezoneOffset: null,
		orientation: null,
		cameraMake: null,
		cameraModel: null,
		lensModel: null,
		fNumber: null,
		exposureTime: null,
		iso: null,
		focalLength: null,
		flash: null,
		latitude: null,
		longitude: null,
		altitude: null,
		extractedAt: null,
		...overrides
	};
}

describe('dimensions and megapixels', () => {
	it('formats the backend display dimensions as-is', () => {
		expect(formatDimensions(3000, 4000)).toBe('3000 × 4000');
		expect(formatDimensions(null, 4000)).toBeNull();
		expect(formatDimensions(0, 4000)).toBeNull();
	});

	it('derives a megapixel label only when both dimensions exist', () => {
		expect(formatMegapixels(4032, 3024)).toBe('12.2 MP');
		expect(formatMegapixels(4000, 3000)).toBe('12 MP');
		expect(formatMegapixels(null, 3000)).toBeNull();
	});
});

describe('camera and exposure formatting', () => {
	it('avoids a duplicate brand prefix', () => {
		expect(combineCamera('Canon', 'Canon EOS R6')).toBe('Canon EOS R6');
		expect(combineCamera('canon', 'CANON EOS R6')).toBe('CANON EOS R6');
		expect(combineCamera('Apple', 'iPhone 17')).toBe('Apple iPhone 17');
		expect(combineCamera(null, 'iPhone 17')).toBe('iPhone 17');
		expect(combineCamera('Apple', null)).toBe('Apple');
		expect(combineCamera('Canon', 'Canonical X')).toBe('Canon Canonical X');
		expect(combineCamera('  ', '  ')).toBeNull();
	});

	it('formats the exposure pills', () => {
		expect(formatFNumber(1.8)).toBe('f/1.8');
		expect(formatFNumber(2)).toBe('f/2');
		expect(formatFNumber(null)).toBeNull();
		expect(formatExposureTime('1/250')).toBe('1/250 s');
		expect(formatExposureTime('0.5 s')).toBe('0.5 s');
		expect(formatExposureTime(null)).toBeNull();
		expect(formatIso(100)).toBe('ISO 100');
		expect(formatFocalLength(24)).toBe('24 mm');
		expect(formatFocalLength(35.5)).toBe('35.5 mm');
	});

	it('labels flash only when the backend reported it', () => {
		expect(formatFlash(true)).toBe('Flash');
		expect(formatFlash(false)).toBe('No flash');
		expect(formatFlash(null)).toBeNull();
	});

	it('detects whether the camera section has any content', () => {
		expect(hasCameraExposure(null)).toBe(false);
		expect(hasCameraExposure(metadata())).toBe(false);
		expect(hasCameraExposure(metadata({ lensModel: 'RF24-105mm' }))).toBe(true);
		expect(hasCameraExposure(metadata({ flash: false }))).toBe(true);
	});
});

describe('location formatting', () => {
	it('formats coordinates locally with hemispheres and altitude', () => {
		expect(formatCoordinates(19.3919, 72.8397)).toBe(
			'19.3919° N, 72.8397° E'
		);
		expect(formatCoordinates(-33.8688, -151.2093)).toBe(
			'33.8688° S, 151.2093° W'
		);
		expect(formatCoordinates(null, 72.8)).toBeNull();
		expect(formatCoordinates(91, 0)).toBeNull();
		expect(formatCoordinates(0, 181)).toBeNull();
		expect(formatAltitude(87)).toBe('87 m');
		expect(formatAltitude(87.5)).toBe('87.5 m');
		expect(formatAltitude(null)).toBeNull();
	});

	it('requires a complete coordinate pair', () => {
		expect(hasLocation(null)).toBe(false);
		expect(hasLocation(metadata({ latitude: 19.3 }))).toBe(false);
		expect(
			hasLocation(metadata({ latitude: 19.3, longitude: 72.8 }))
		).toBe(true);
	});
});

describe('capture date formatting', () => {
	it('shows the capture wall clock and offset when EXIF recorded one', () => {
		const formatted = formatCaptureDateTime(
			'2026-09-14T10:00:00.000Z',
			'+02:00'
		);
		expect(formatted).toContain('2026');
		expect(formatted).toContain('(UTC+02:00)');
		expect(formatted).toContain('12:00');
	});

	it('uses the viewer timezone when no offset is present', () => {
		const iso = '2026-09-14T10:00:00.000Z';
		const expected = new Date(iso).toLocaleString(undefined, {
			dateStyle: 'long',
			timeStyle: 'short'
		});
		expect(formatCaptureDateTime(iso, null)).toBe(expected);
	});

	it('reports invalid or missing capture dates honestly', () => {
		expect(formatCaptureDateTime(null, null)).toBe('Not reported');
		expect(formatCaptureDateTime('not-a-date', null)).toBe('Not reported');
	});
});
