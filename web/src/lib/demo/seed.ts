import type { AssetMetadata } from '#lib/api/types';
import type { AdminUser, SessionInfo } from '#lib/api/types';

import photo_01 from './assets/photo-01.jpg';
import photo_01_thumb from './assets/photo-01-thumb.jpg';
import photo_02 from './assets/photo-02.jpg';
import photo_02_thumb from './assets/photo-02-thumb.jpg';
import photo_03 from './assets/photo-03.jpg';
import photo_03_thumb from './assets/photo-03-thumb.jpg';
import photo_04 from './assets/photo-04.jpg';
import photo_04_thumb from './assets/photo-04-thumb.jpg';
import photo_05 from './assets/photo-05.jpg';
import photo_05_thumb from './assets/photo-05-thumb.jpg';
import photo_06 from './assets/photo-06.jpg';
import photo_06_thumb from './assets/photo-06-thumb.jpg';
import photo_07 from './assets/photo-07.jpg';
import photo_07_thumb from './assets/photo-07-thumb.jpg';
import photo_08 from './assets/photo-08.jpg';
import photo_08_thumb from './assets/photo-08-thumb.jpg';
import photo_09 from './assets/photo-09.jpg';
import photo_09_thumb from './assets/photo-09-thumb.jpg';
import photo_10 from './assets/photo-10.jpg';
import photo_10_thumb from './assets/photo-10-thumb.jpg';
import photo_11 from './assets/photo-11.jpg';
import photo_11_thumb from './assets/photo-11-thumb.jpg';
import photo_12 from './assets/photo-12.jpg';
import photo_12_thumb from './assets/photo-12-thumb.jpg';
import photo_13 from './assets/photo-13.jpg';
import photo_13_thumb from './assets/photo-13-thumb.jpg';
import photo_14 from './assets/photo-14.jpg';
import photo_14_thumb from './assets/photo-14-thumb.jpg';
import photo_15 from './assets/photo-15.jpg';
import photo_15_thumb from './assets/photo-15-thumb.jpg';
import photo_16 from './assets/photo-16.jpg';
import photo_16_thumb from './assets/photo-16-thumb.jpg';
import photo_17 from './assets/photo-17.jpg';
import photo_17_thumb from './assets/photo-17-thumb.jpg';
import photo_18 from './assets/photo-18.jpg';
import photo_18_thumb from './assets/photo-18-thumb.jpg';
import photo_19 from './assets/photo-19.jpg';
import photo_19_thumb from './assets/photo-19-thumb.jpg';
import photo_20 from './assets/photo-20.jpg';
import photo_20_thumb from './assets/photo-20-thumb.jpg';

export interface SeedPhoto {
	seedKey: string;
	id: string;
	filename: string;
	url: string;
	thumbUrl: string;
	width: number;
	height: number;
	size: number;
	takenAt: string;
	created_at: string;
	trashed_at: string | null;
	metadata: AssetMetadata;
}

function meta(
	partial: Omit<AssetMetadata, 'status' | 'extractedAt' | 'orientation'> &
		Partial<Pick<AssetMetadata, 'orientation'>>
): AssetMetadata {
	return { status: 'completed', orientation: 1, extractedAt: null, ...partial };
}

export const SEED_PHOTOS: SeedPhoto[] = [
	{
		seedKey: 'photo-01',
		id: '00000000-0000-4000-8000-000000000101',
		filename: 'IMG_4821.jpg',
		url: photo_01,
		thumbUrl: photo_01_thumb,
		width: 508, height: 508, size: 49997,
		takenAt: '2026-12-08T09:14:00.000Z', created_at: '2026-12-08T09:14:00.000Z',
		trashed_at: null,
		metadata: meta({
			cameraMake: 'Canon', cameraModel: 'EOS R5', lensModel: 'RF 24-105mm f/4L IS USM',
			fNumber: 2.8, exposureTime: '1/250', iso: 100, focalLength: 35,
			flash: false, timezoneOffset: '+01:00', latitude: 46.8182, longitude: 8.2275, altitude: 812
		})
	},
	{
		seedKey: 'photo-02',
		id: '00000000-0000-4000-8000-000000000102',
		filename: 'DSCF1042.jpg',
		url: photo_02,
		thumbUrl: photo_02_thumb,
		width: 500, height: 500, size: 28795,
		takenAt: '2026-12-05T16:42:00.000Z', created_at: '2026-12-05T16:42:00.000Z',
		trashed_at: null,
		metadata: meta({
			cameraMake: 'Fujifilm', cameraModel: 'X100VI', lensModel: '23mm f/2 (fixed)',
			fNumber: 4.0, exposureTime: '1/125', iso: 160, focalLength: 23,
			flash: false, timezoneOffset: '+01:00', latitude: null, longitude: null, altitude: null
		})
	},
	{
		seedKey: 'photo-03',
		id: '00000000-0000-4000-8000-000000000103',
		filename: 'DSC_7730.jpg',
		url: photo_03,
		thumbUrl: photo_03_thumb,
		width: 500, height: 500, size: 39448,
		takenAt: '2026-11-22T11:05:00.000Z', created_at: '2026-11-22T11:05:00.000Z',
		trashed_at: null,
		metadata: meta({
			cameraMake: 'Nikon', cameraModel: 'Z8', lensModel: 'NIKKOR Z 24-120mm f/4 S',
			fNumber: 5.6, exposureTime: '1/320', iso: 200, focalLength: 50,
			flash: false, timezoneOffset: '+01:00', latitude: 47.3769, longitude: 8.5417, altitude: 408
		})
	},
	{
		seedKey: 'photo-04',
		id: '00000000-0000-4000-8000-000000000104',
		filename: 'IMG_5177.jpg',
		url: photo_04,
		thumbUrl: photo_04_thumb,
		width: 508, height: 508, size: 42864,
		takenAt: '2026-10-18T18:23:00.000Z', created_at: '2026-10-18T18:23:00.000Z',
		trashed_at: null,
		metadata: meta({
			cameraMake: 'Apple', cameraModel: 'iPhone 16 Pro', lensModel: 'iPhone 16 Pro back dual camera 24mm',
			fNumber: 1.8, exposureTime: '1/480', iso: 64, focalLength: 24,
			flash: false, timezoneOffset: '+02:00', latitude: null, longitude: null, altitude: null
		})
	},
	{
		seedKey: 'photo-05',
		id: '00000000-0000-4000-8000-000000000105',
		filename: '_DSF2291.jpg',
		url: photo_05,
		thumbUrl: photo_05_thumb,
		width: 500, height: 500, size: 51818,
		takenAt: '2026-09-27T08:31:00.000Z', created_at: '2026-09-27T08:31:00.000Z',
		trashed_at: null,
		metadata: meta({
			cameraMake: 'Fujifilm', cameraModel: 'X-T5', lensModel: 'XF 16-55mm f/2.8 R LM WR',
			fNumber: 8.0, exposureTime: '1/250', iso: 125, focalLength: 16,
			flash: false, timezoneOffset: '+02:00', latitude: 46.2044, longitude: 6.1432, altitude: 430
		})
	},
	{
		seedKey: 'photo-06',
		id: '00000000-0000-4000-8000-000000000106',
		filename: 'IMG_3904.jpg',
		url: photo_06,
		thumbUrl: photo_06_thumb,
		width: 500, height: 500, size: 52549,
		takenAt: '2026-07-19T19:48:00.000Z', created_at: '2026-07-19T19:48:00.000Z',
		trashed_at: null,
		metadata: meta({
			cameraMake: 'Sony', cameraModel: 'A7 IV', lensModel: 'FE 24-70mm f/2.8 GM II',
			fNumber: 2.8, exposureTime: '1/200', iso: 100, focalLength: 24,
			flash: false, timezoneOffset: '+02:00', latitude: null, longitude: null, altitude: null
		})
	},
	{
		seedKey: 'photo-07',
		id: '00000000-0000-4000-8000-000000000107',
		filename: 'DSC_6640.jpg',
		url: photo_07,
		thumbUrl: photo_07_thumb,
		width: 500, height: 500, size: 70087,
		takenAt: '2025-12-20T13:12:00.000Z', created_at: '2025-12-20T13:12:00.000Z',
		trashed_at: '2026-12-01T10:00:00.000Z',
		metadata: meta({
			cameraMake: 'Nikon', cameraModel: 'Z fc', lensModel: 'NIKKOR Z DX 16-50mm f/3.5-6.3 VR',
			fNumber: 4.5, exposureTime: '1/400', iso: 200, focalLength: 35,
			flash: true, timezoneOffset: '+01:00', latitude: null, longitude: null, altitude: null
		})
	},
	{
		seedKey: 'photo-08',
		id: '00000000-0000-4000-8000-000000000108',
		filename: 'DSC_1018.jpg',
		url: photo_08,
		thumbUrl: photo_08_thumb,
		width: 1600, height: 900, size: 119938,
		takenAt: '2026-12-09T06:58:00.000Z', created_at: '2026-12-09T06:58:00.000Z',
		trashed_at: null,
		metadata: meta({
			cameraMake: 'Canon', cameraModel: 'EOS R5', lensModel: 'RF 15-35mm f/2.8L IS USM',
			fNumber: 8.0, exposureTime: '1/125', iso: 100, focalLength: 15,
			flash: false, timezoneOffset: '+01:00', latitude: 46.559, longitude: 8.561, altitude: 2100
		})
	},
	{
		seedKey: 'photo-09',
		id: '00000000-0000-4000-8000-000000000109',
		filename: '_DSC4471.jpg',
		url: photo_09,
		thumbUrl: photo_09_thumb,
		width: 1280, height: 853, size: 193223,
		takenAt: '2026-11-30T15:37:00.000Z', created_at: '2026-11-30T15:37:00.000Z',
		trashed_at: null,
		metadata: meta({
			cameraMake: 'Leica', cameraModel: 'Q3', lensModel: 'Summilux 28mm f/1.7 ASPH.',
			fNumber: 4.0, exposureTime: '1/500', iso: 100, focalLength: 28,
			flash: false, timezoneOffset: '+01:00', latitude: null, longitude: null, altitude: null
		})
	},
	{
		seedKey: 'photo-10',
		id: '00000000-0000-4000-8000-000000000110',
		filename: 'IMG_8826.jpg',
		url: photo_10,
		thumbUrl: photo_10_thumb,
		width: 1400, height: 933, size: 112553,
		takenAt: '2026-10-04T12:20:00.000Z', created_at: '2026-10-04T12:20:00.000Z',
		trashed_at: null,
		metadata: meta({
			cameraMake: 'Apple', cameraModel: 'iPhone 16 Pro', lensModel: 'iPhone 16 Pro back triple camera 13mm',
			fNumber: 2.2, exposureTime: '1/800', iso: 50, focalLength: 13,
			flash: false, timezoneOffset: '+02:00', latitude: 44.0165, longitude: 12.342, altitude: 6
		})
	},
	{
		seedKey: 'photo-11',
		id: '00000000-0000-4000-8000-000000000111',
		filename: 'DSCF3390.jpg',
		url: photo_11,
		thumbUrl: photo_11_thumb,
		width: 1050, height: 1400, size: 74707,
		takenAt: '2026-11-08T14:09:00.000Z', created_at: '2026-11-08T14:09:00.000Z',
		trashed_at: null,
		metadata: meta({
			cameraMake: 'Fujifilm', cameraModel: 'X100VI', lensModel: '23mm f/2 (fixed)',
			fNumber: 2.0, exposureTime: '1/250', iso: 200, focalLength: 23,
			flash: false, timezoneOffset: '+01:00', latitude: 48.8566, longitude: 2.3522, altitude: 35
		})
	},
	{
		seedKey: 'photo-12',
		id: '00000000-0000-4000-8000-000000000112',
		filename: 'IMG_6103.jpg',
		url: photo_12,
		thumbUrl: photo_12_thumb,
		width: 1200, height: 1200, size: 239604,
		takenAt: '2026-12-11T13:26:00.000Z', created_at: '2026-12-11T13:26:00.000Z',
		trashed_at: null,
		metadata: meta({
			cameraMake: 'Apple', cameraModel: 'iPhone 16 Pro', lensModel: 'iPhone 16 Pro back triple camera 48mm',
			fNumber: 1.8, exposureTime: '1/120', iso: 100, focalLength: 48,
			flash: false, timezoneOffset: '+01:00', latitude: null, longitude: null, altitude: null
		})
	},
	{
		seedKey: 'photo-13',
		id: '00000000-0000-4000-8000-000000000113',
		filename: 'DSC_5527.jpg',
		url: photo_13,
		thumbUrl: photo_13_thumb,
		width: 1280, height: 720, size: 106805,
		takenAt: '2026-07-28T22:14:00.000Z', created_at: '2026-07-28T22:14:00.000Z',
		trashed_at: null,
		metadata: meta({
			cameraMake: 'Sony', cameraModel: 'A7 IV', lensModel: 'FE 14mm f/1.8 GM',
			fNumber: 1.8, exposureTime: '8', iso: 1600, focalLength: 14,
			flash: false, timezoneOffset: '+02:00', latitude: 46.8523, longitude: 9.2262, altitude: 1980
		})
	},
	{
		seedKey: 'photo-14',
		id: '00000000-0000-4000-8000-000000000114',
		filename: '_DSF7782.jpg',
		url: photo_14,
		thumbUrl: photo_14_thumb,
		width: 1050, height: 1400, size: 137337,
		takenAt: '2026-09-12T10:44:00.000Z', created_at: '2026-09-12T10:44:00.000Z',
		trashed_at: null,
		metadata: meta({
			cameraMake: 'Fujifilm', cameraModel: 'X-T5', lensModel: 'XF 56mm f/1.2 R WR',
			fNumber: 2.0, exposureTime: '1/640', iso: 160, focalLength: 56,
			flash: false, timezoneOffset: '+02:00', latitude: null, longitude: null, altitude: null
		})
	},
	{
		seedKey: 'photo-15',
		id: '00000000-0000-4000-8000-000000000115',
		filename: 'DSC_2088.jpg',
		url: photo_15,
		thumbUrl: photo_15_thumb,
		width: 1400, height: 933, size: 108851,
		takenAt: '2026-10-26T07:52:00.000Z', created_at: '2026-10-26T07:52:00.000Z',
		trashed_at: null,
		metadata: meta({
			cameraMake: 'Canon', cameraModel: 'EOS R6 Mark II', lensModel: 'RF 24-240mm f/4-6.3 IS USM',
			fNumber: 5.6, exposureTime: '1/320', iso: 100, focalLength: 35,
			flash: false, timezoneOffset: '+02:00', latitude: 46.4908, longitude: 10.02, altitude: 1540
		})
	},
	{
		seedKey: 'photo-16',
		id: '00000000-0000-4000-8000-000000000116',
		filename: 'IMG_7315.jpg',
		url: photo_16,
		thumbUrl: photo_16_thumb,
		width: 1050, height: 1400, size: 86484,
		takenAt: '2026-11-15T17:29:00.000Z', created_at: '2026-11-15T17:29:00.000Z',
		trashed_at: null,
		metadata: meta({
			cameraMake: 'Apple', cameraModel: 'iPhone 16 Pro', lensModel: 'iPhone 16 Pro back dual camera 24mm',
			fNumber: 1.8, exposureTime: '1/250', iso: 100, focalLength: 24,
			flash: false, timezoneOffset: '+01:00', latitude: 45.4642, longitude: 9.19, altitude: 122
		})
	},
	{
		seedKey: 'photo-17',
		id: '00000000-0000-4000-8000-000000000117',
		filename: 'DSCF9014.jpg',
		url: photo_17,
		thumbUrl: photo_17_thumb,
		width: 1400, height: 933, size: 98011,
		takenAt: '2026-09-03T09:37:00.000Z', created_at: '2026-09-03T09:37:00.000Z',
		trashed_at: null,
		metadata: meta({
			cameraMake: 'Fujifilm', cameraModel: 'X100VI', lensModel: '23mm f/2 (fixed)',
			fNumber: 5.6, exposureTime: '1/500', iso: 200, focalLength: 23,
			flash: true, timezoneOffset: '+02:00', latitude: null, longitude: null, altitude: null
		})
	},
	{
		seedKey: 'photo-18',
		id: '00000000-0000-4000-8000-000000000118',
		filename: 'DSC_1190.jpg',
		url: photo_18,
		thumbUrl: photo_18_thumb,
		width: 1400, height: 933, size: 137313,
		takenAt: '2026-07-06T06:15:00.000Z', created_at: '2026-07-06T06:15:00.000Z',
		trashed_at: '2026-11-28T09:30:00.000Z',
		metadata: meta({
			cameraMake: 'Nikon', cameraModel: 'Z8', lensModel: 'NIKKOR Z 100-400mm f/4.5-5.6 S',
			fNumber: 5.6, exposureTime: '1/1000', iso: 320, focalLength: 400,
			flash: false, timezoneOffset: '+02:00', latitude: 46.047, longitude: 8.67, altitude: 980
		})
	},
	{
		seedKey: 'photo-19',
		id: '00000000-0000-4000-8000-000000000119',
		filename: 'IMG_2048.jpg',
		url: photo_19,
		thumbUrl: photo_19_thumb,
		width: 1280, height: 720, size: 166693,
		takenAt: '2025-12-28T16:51:00.000Z', created_at: '2025-12-28T16:51:00.000Z',
		trashed_at: null,
		metadata: meta({
			cameraMake: 'Sony', cameraModel: 'A7 IV', lensModel: 'FE 24-70mm f/2.8 GM II',
			fNumber: 4.0, exposureTime: '1/250', iso: 125, focalLength: 24,
			flash: false, timezoneOffset: '+01:00', latitude: 43.6532, longitude: -79.3832, altitude: 76
		})
	},
	{
		seedKey: 'photo-20',
		id: '00000000-0000-4000-8000-000000000120',
		filename: 'DSCF5519.jpg',
		url: photo_20,
		thumbUrl: photo_20_thumb,
		width: 960, height: 1280, size: 102164,
		takenAt: '2025-12-14T15:03:00.000Z', created_at: '2025-12-14T15:03:00.000Z',
		trashed_at: null,
		metadata: meta({
			cameraMake: 'Leica', cameraModel: 'SL3', lensModel: 'SL 24-90mm f/2.8-4 ASPH.',
			fNumber: 2.8, exposureTime: '1/250', iso: 100, focalLength: 35,
			flash: false, timezoneOffset: '+01:00', latitude: null, longitude: null, altitude: null
		})
	},
];

// `extractedAt` tracks capture time for the seed set; fill it in once.
for (const photo of SEED_PHOTOS) photo.metadata.extractedAt = photo.takenAt;

export const SEED_USERS: AdminUser[] = [
	{
		id: '00000000-0000-4000-8000-000000000001', username: 'demo', role: 'admin',
		status: 'active', passwordChangeRequired: false,
		createdAt: '2026-01-04T09:00:00.000Z', updatedAt: '2026-01-04T09:00:00.000Z'
	},
	{
		id: '00000000-0000-4000-8000-000000000002', username: 'alex', role: 'user',
		status: 'active', passwordChangeRequired: false,
		createdAt: '2026-02-11T09:00:00.000Z', updatedAt: '2026-02-11T09:00:00.000Z'
	}
];

export const SEED_SESSIONS: SessionInfo[] = [
	{
		id: 'demo-session-current', createdAt: '2026-12-12T08:00:00.000Z',
		expiresAt: '2027-01-11T08:00:00.000Z', current: true
	},
	{
		id: 'demo-session-phone', createdAt: '2026-12-10T19:24:00.000Z',
		expiresAt: '2027-01-09T19:24:00.000Z', current: false
	}
];
