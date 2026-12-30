export type Role = 'admin' | 'user';

export interface TrashRetentionSettings {
	/** Effective days before automatic deletion; 0 disables auto-expiry. */
	trashRetentionDays: number;
	/** Deployment-wide default used when the account has no override. */
	trashRetentionDefaultDays: number;
	/** Per-account override; null inherits the deployment default. */
	trashRetentionOverrideDays: number | null;
}

export interface AuthenticatedUser extends TrashRetentionSettings {
	id: string;
	username: string;
	role: Role;
	passwordChangeRequired: boolean;
}

export interface SessionIdentity {
	id: string;
	expiresAt: string;
}

export interface MeResponse extends AuthenticatedUser {
	session: SessionIdentity;
	csrfToken: string;
	assetsAvailable: boolean;
}

export interface LoginResponse {
	user: AuthenticatedUser;
	session: SessionIdentity;
	csrfToken: string;
}

export interface SessionInfo {
	id: string;
	createdAt: string;
	expiresAt: string;
	current: boolean;
}

export type UserStatus = 'active' | 'disabled';

/**
 * Public administrator-facing user record. It deliberately excludes any
 * credential material and mirrors the fields the backend returns.
 */
export interface AdminUser {
	id: string;
	username: string;
	role: Role;
	status: UserStatus;
	passwordChangeRequired: boolean;
	createdAt: string;
	updatedAt: string;
}

/**
 * The backend's paged envelope for `GET /api/v1/users`. There is no total
 * count; callers page with `limit`/`offset`.
 */
export interface AdminUserPage {
	items: AdminUser[];
	limit: number;
	offset: number;
}

/** Formats the backend accepts and reports for stored photos. */
export type AssetMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

/** `GET /api/v1/assets/:id` body (no lifecycle version). */
export interface Asset {
	id: string;
	filename: string;
	mime_type: AssetMimeType;
	size: number;
	created_at: string;
	/** EXIF capture time, or `null` until extraction completes. */
	takenAt: string | null;
	/** Orientation-corrected display width, or `null` when unavailable. */
	width: number | null;
	/** Orientation-corrected display height, or `null` when unavailable. */
	height: number | null;
}

/**
 * Sanitized EXIF summary returned only by the detail endpoint. All keys are
 * camelCase and nullable; raw error codes and EXIF storage dimensions are
 * never exposed by the backend.
 */
export interface AssetMetadata {
	status: 'pending' | 'completed' | 'failed';
	timezoneOffset: string | null;
	orientation: number | null;
	cameraMake: string | null;
	cameraModel: string | null;
	lensModel: string | null;
	fNumber: number | null;
	exposureTime: string | null;
	iso: number | null;
	focalLength: number | null;
	flash: boolean | null;
	latitude: number | null;
	longitude: number | null;
	altitude: number | null;
	extractedAt: string | null;
}

/**
 * `GET /api/v1/assets/:assetId` body for an owned active or trashed asset. The
 * lifecycle version for this response is carried only in the strong `ETag`
 * header, not in the body.
 */
export interface AssetDetail extends Asset {
	trashed_at: string | null;
	metadata: AssetMetadata | null;
}

/** Page item: the metadata response plus its current lifecycle version. */
export interface AssetPageItem extends Asset {
	lifecycle_version: string;
}

/** `GET /api/v1/assets` body. `next_cursor` is opaque and server-owned. */
export interface AssetPage {
	items: AssetPageItem[];
	/** Owner-scoped collection total, independent of the loaded page. */
	total: number;
	next_cursor: string | null;
}

/** `GET /api/v1/assets/trash` item: an active-page item plus its Trash time. */
export interface TrashPageItem extends AssetPageItem {
	trashed_at: string;
}

/** `GET /api/v1/assets/trash` body. */
export interface TrashPage {
	items: TrashPageItem[];
	total: number;
	next_cursor: string | null;
}

/** `POST /:id/trash` and `POST /:id/restore` body. */
export interface LifecycleTransition {
	id: string;
	state: 'active' | 'trashed';
	trashed_at: string | null;
	lifecycle_version: string;
}

/** Owner-scoped permanent-deletion receipt. Never contains storage internals. */
export interface DeletionReceipt {
	asset_id: string;
	status: 'pending' | 'completed';
	requested_at: string;
	completed_at: string | null;
	last_error_code: string | null;
}

/** `GET /api/v1/assets/deletions` body. Pending receipts only. */
export interface DeletionPage {
	items: DeletionReceipt[];
	next_cursor: string | null;
}

/** Transport metadata that lifecycle callers need but normal JSON calls ignore. */
export interface ResponseMeta {
	status: number;
	/** Strong ETag only when the server supplied one. */
	etag: string | null;
	location: string | null;
}

export interface DetailedResponse<T> extends ResponseMeta {
	data: T;
}

/** Result of a Trash/Restore mutation, including the fresh version for Undo. */
export interface LifecycleMutationResult {
	transition: LifecycleTransition;
	etag: string | null;
	status: number;
}

/** Result of `DELETE /api/v1/assets/:id` (200 completed or 202 pending). */
export interface DeletionAttempt {
	receipt: DeletionReceipt | null;
	status: number;
	location: string | null;
	etag: string | null;
}

/**
 * Result of a bulk Trash, Restore, or permanent-delete request. Only IDs the
 * owner actually changed are returned, in request order.
 */
export interface BulkAssetResult {
	affectedIds: string[];
	requestedCount: number;
	affectedCount: number;
}

/** Sanitized error envelope documented by the backend. */
export interface ApiErrorEnvelope {
	statusCode: number;
	message: string;
	error: string;
}

export type ApiErrorKind = 'http' | 'network' | 'unavailable';

export interface ApiError {
	/** HTTP status, or 0 for a network failure. */
	status: number;
	/** Safe, client-authored copy. Never raw backend text. */
	message: string;
	kind: ApiErrorKind;
	retryAfterSeconds?: number;
}
