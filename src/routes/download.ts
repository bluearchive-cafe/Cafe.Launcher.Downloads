import { OpenAPIRoute } from "chanfana";
import { z } from "zod";
import { conditions, errorResponse, parseRange, publicErrors } from "../http";
import {
	IMMUTABLE,
	downloadPath,
	objectKey,
	readJson,
	releaseKey,
	validName,
	validTag,
	type MirrorRelease,
} from "../releases";
import type { AppContext } from "../types";

export class DownloadAsset extends OpenAPIRoute {
	schema = {
		tags: ["Downloads"],
		summary: "Download a verified mirrored asset",
		description:
			"Serves a fully verified file with a SHA-256 ETag. Supports HEAD, single-range requests, If-Range and conditional requests.",
		request: {
			params: z.object({
				tag: z.string().describe("Release tag, for example v1.3.1"),
				file: z.string().describe("Exact published asset name"),
			}),
		},
		responses: {
			...publicErrors,
			"200": {
				description: "Verified asset bytes",
				content: {
					"application/octet-stream": { schema: z.string().openapi({ format: "binary" }) },
					"text/plain": { schema: z.string() },
				},
			},
			"206": { description: "Partial asset bytes for a single byte range" },
			"304": { description: "The client's cached copy is still current" },
			"404": { description: "The release or file is not mirrored yet" },
			"412": { description: "A request precondition did not match" },
			"416": { description: "The requested byte range is not supported" },
		},
	};

	async handle(c: AppContext) {
		const request = c.req.raw;
		const { params: { tag, file: name } } = await this.getValidatedData<typeof this.schema>();
		if (!validTag(tag) || !validName(tag, name)) return errorResponse(404, "Not found");
		const audit = c.get("audit");
		audit.route = "download";
		const release = await readJson<MirrorRelease>(c.env.RELEASES, releaseKey(tag));
		const file = release?.files.find((file) => file.name === name);
		if (!release || !file)
			return errorResponse(404, "Release or file is not mirrored yet");
		audit.tag = tag;
		audit.file = name;
		const etag = `"sha256-${file.sha256}"`;
		const modified = new Date(release.mirroredAt);
		const lastModified = modified.toUTCString();
		const headers = new Headers({
			"Content-Type":
				file.name === "SHA256SUMS" || file.name === "cafe-launcher.rb"
					? "text/plain; charset=utf-8"
					: "application/octet-stream",
			"Content-Disposition": `attachment; filename="${file.name}"`,
			"Cache-Control": c.env.DOWNLOAD_TOKEN ? "private, no-store" : IMMUTABLE,
			"Content-Length": String(file.size),
			"Accept-Ranges": "bytes",
			ETag: etag,
			"Last-Modified": lastModified,
		});
		const precondition = conditions(request, etag, modified);
		if (precondition) {
			headers.delete("Content-Length");
			return new Response(null, { status: precondition, headers });
		}
		const rawRange = request.method === "GET" ? request.headers.get("Range") : null;
		const ifRange = request.headers.get("If-Range");
		const honorRange = !ifRange || ifRange === etag || (!ifRange.includes('"') && Date.parse(ifRange) === Date.parse(lastModified));
		const range = rawRange && honorRange ? parseRange(rawRange, file.size) : null;
		if (range === false)
			return errorResponse(416, "Requested range is not supported", {
				"Content-Range": `bytes */${file.size}`,
			});

		const cacheKey = request.method === "GET" && !rawRange && !c.env.DOWNLOAD_TOKEN
			? new Request(new URL(`${downloadPath(tag, name)}?sha256=${file.sha256}`, request.url))
			: null;
		if (cacheKey) {
			const cached = await caches.default.match(cacheKey).catch(() => {
				console.warn({ event: "cache_read_failed", tag, file: name });
			});
			if (cached) {
				audit.source = "cache";
				// Authorization and rate limiting have already run, even on cache hits.
				return new Response(cached.body, { status: 200, headers });
			}
		}
		const key = objectKey(tag, name);
		const downloaded =
			request.method === "HEAD"
				? null
				: await c.env.RELEASES.get(key, range ? { range } : undefined);
		const object =
			request.method === "HEAD" ? await c.env.RELEASES.head(key) : downloaded;
		if (
			!object ||
			object.customMetadata?.sha256 !== file.sha256 ||
			object.size !== file.size
		) {
			return errorResponse(503, "Mirrored file is unavailable");
		}
		audit.source = "r2";
		if (range) {
			headers.set("Content-Length", String(range.length));
			headers.set(
				"Content-Range",
				`bytes ${range.offset}-${range.offset + range.length - 1}/${file.size}`,
			);
		}
		const body = downloaded?.body ?? null;
		const response = new Response(body, { status: range ? 206 : 200, headers });
		if (cacheKey) {
			// Cache failures must not fail the client's verified R2 download.
			c.executionCtx.waitUntil(
				caches.default.put(cacheKey, response.clone()).catch(() => {
					console.warn({ event: "cache_write_failed", tag, file: name });
				}),
			);
		}
		return response;
	}
}
