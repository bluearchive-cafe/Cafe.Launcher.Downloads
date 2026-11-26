import type { SyncResult } from '../contracts';

export type Tone = '' | 'warn' | 'error';

export interface CatalogFile {
	name: string;
	size: number;
	sha256: string;
	assetId?: number;
	url: string;
}

export interface CatalogRelease {
	tag: string;
	prerelease: boolean;
	publishedAt: string;
	mirroredAt: string;
	files: CatalogFile[];
}

export interface CatalogResponse {
	repository: string;
	releases: CatalogRelease[];
}

export type SyncTrigger = 'manual' | 'scheduled' | 'unknown';

export interface SyncRun extends SyncResult {
	trigger: SyncTrigger;
}

export interface SyncHistory {
	active: boolean;
	limit: number;
	runs: SyncRun[];
}
