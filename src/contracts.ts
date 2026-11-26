import { z } from 'zod';
import { validTag } from './tags';
import { isValidTimeZone } from './time';

export const statsTableSchema = z.enum(['files', 'requests']);
export type StatsTable = z.infer<typeof statsTableSchema>;

export const statsOrderSchema = z.enum(['asc', 'desc']);
export type StatsOrder = z.infer<typeof statsOrderSchema>;

export const statsSortSchema = z.enum([
	'day', 'requests', 'declaredResponseBytes', 'handlerMs', 'status', 'tag', 'file',
	'route', 'method', 'source', 'downloads',
]);
export type StatsSort = z.infer<typeof statsSortSchema>;

export const statsQuerySchema = z.strictObject({
	days: z.string().regex(/^(?:[1-9]|[1-8][0-9]|90)$/).optional()
		.describe('Number of local calendar days including today (1–90, defaults to 30)'),
	tz: z.string().max(64).refine(isValidTimeZone).optional()
		.describe('IANA time zone for local days (defaults to UTC)'),
	tag: z.string().max(100).refine(validTag).optional().describe('Exact release tag'),
	file: z.string().trim().min(1).max(200).regex(/^[\x20-\x7e]+$/).optional()
		.describe('Case-insensitive substring of the asset name'),
	table: statsTableSchema.optional().describe('Which table to page: files or requests (defaults to files)'),
	limit: z.string().regex(/^(?:[1-9]|[1-9]\d|1\d\d|200)$/).optional()
		.describe('Page size (1–200, defaults to 20)'),
	offset: z.string().regex(/^(?:0|[1-9]\d{0,5})$/).optional()
		.describe('Zero-based row offset (defaults to 0)'),
	sort: statsSortSchema.optional().describe('Sort field; the allowed set depends on table'),
	order: statsOrderSchema.optional().describe('Sort direction (defaults to desc)'),
});
export type StatsQuery = z.infer<typeof statsQuerySchema>;

const countersSchema = z.object({
	requests: z.number().int(),
	declaredResponseBytes: z.number().int(),
	rejectedOrFailedRequests: z.number().int(),
});

const summarySchema = countersSchema.extend({
	averageHandlerMs: z.number().int(),
});

const dailyRowSchema = countersSchema.extend({
	day: z.iso.date(),
	downloads: z.number().int(),
	handlerMs: z.number().int(),
});

const fileRowSchema = z.object({
	tag: z.string(),
	file: z.string(),
	downloads: z.number().int(),
	declaredResponseBytes: z.number().int(),
});
export type FileStatisticRow = z.infer<typeof fileRowSchema>;

const requestRowSchema = z.object({
	day: z.iso.date(),
	route: z.string(),
	tag: z.string(),
	file: z.string(),
	method: z.string(),
	source: z.string(),
	status: z.number().int(),
	requests: z.number().int(),
	declaredResponseBytes: z.number().int(),
	handlerMs: z.number().int(),
});
export type RequestStatisticRow = z.infer<typeof requestRowSchema>;

const paginationShape = {
	total: z.number().int(),
	limit: z.number().int(),
	offset: z.number().int(),
	sort: z.string(),
	order: statsOrderSchema,
};

const fileRowsSchema = z.object({ ...paginationShape, items: fileRowSchema.array() });
const requestRowsSchema = z.object({ ...paginationShape, items: requestRowSchema.array() });

const statsBaseShape = {
	window: z.string(),
	timeZone: z.string(),
	period: z.object({
		from: z.iso.date(),
		through: z.iso.date(),
		days: z.number().int(),
	}),
	dataSince: z.iso.date().nullable(),
	filters: z.object({
		tag: z.string().nullable(),
		file: z.string().nullable(),
	}),
	byteMetric: z.string(),
	downloadMetric: z.string(),
	summary: summarySchema,
	downloads: z.number().int(),
	daily: dailyRowSchema.array(),
};

export const statsResponseSchema = z.discriminatedUnion('table', [
	z.object({ ...statsBaseShape, table: z.literal('files'), rows: fileRowsSchema }),
	z.object({ ...statsBaseShape, table: z.literal('requests'), rows: requestRowsSchema }),
]);
export type StatsResponse = z.infer<typeof statsResponseSchema>;

export const syncResultSchema = z.object({
	startedAt: z.string(),
	finishedAt: z.string(),
	uploaded: z.number().int(),
	uploadedBytes: z.number().int(),
	ready: z.array(z.string()),
	pending: z.array(z.string()),
	errors: z.array(z.object({ tag: z.string(), message: z.string() })),
	locked: z.boolean(),
	metadataSource: z.string(),
});
export type SyncResult = z.infer<typeof syncResultSchema>;

export const syncTriggerSchema = z.enum(['manual', 'scheduled', 'unknown']);
export type SyncTrigger = z.infer<typeof syncTriggerSchema>;

export const syncRunSchema = syncResultSchema.extend({ trigger: syncTriggerSchema });
export type SyncRun = z.infer<typeof syncRunSchema>;

export const syncHistorySchema = z.object({
	active: z.boolean(),
	limit: z.number().int(),
	runs: syncRunSchema.array(),
});
export type SyncHistory = z.infer<typeof syncHistorySchema>;

export const catalogFileSchema = z.object({
	name: z.string(),
	size: z.number(),
	sha256: z.string(),
	assetId: z.number().optional(),
	url: z.string(),
});
export type CatalogFile = z.infer<typeof catalogFileSchema>;

export const catalogReleaseSchema = z.object({
	tag: z.string(),
	prerelease: z.boolean(),
	publishedAt: z.string(),
	mirroredAt: z.string(),
	files: catalogFileSchema.array(),
});
export type CatalogRelease = z.infer<typeof catalogReleaseSchema>;

export const catalogResponseSchema = z.object({
	repository: z.string(),
	releases: catalogReleaseSchema.array(),
});
export type CatalogResponse = z.infer<typeof catalogResponseSchema>;

export const adminErrorSchema = z.object({
	error: z.object({
		code: z.string(),
		message: z.string(),
		details: z.unknown().optional(),
	}),
});
export type AdminErrorBody = z.infer<typeof adminErrorSchema>;
