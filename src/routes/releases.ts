import { contentJson, OpenAPIRoute } from "chanfana";
import { z } from "zod";
import { publicErrors } from "../http";
import { CATALOG_KEY, REPOSITORY, downloadPath, readJson, type MirrorRelease } from "../releases";
import type { AppContext } from "../types";

const MirrorFile = z.object({
	name: z.string(),
	size: z.number(),
	sha256: z.string(),
	assetId: z.number().optional(),
	url: z.string(),
});

const MirrorReleaseSchema = z.object({
	tag: z.string(),
	prerelease: z.boolean(),
	publishedAt: z.string(),
	mirroredAt: z.string(),
	files: MirrorFile.array(),
});

export const catalogResponse = contentJson(z.object({
	repository: z.string(),
	releases: MirrorReleaseSchema.array(),
}));

export async function readCatalog(bucket: R2Bucket) {
	const releases = (await readJson<MirrorRelease[]>(bucket, CATALOG_KEY)) ?? [];
	return {
		repository: REPOSITORY,
		releases: releases.map((release) => ({
			...release,
			files: release.files.map((file) => ({
				...file,
				url: downloadPath(release.tag, file.name),
			})),
		})),
	};
}

export class ReleaseCatalog extends OpenAPIRoute {
	schema = {
		tags: ["Releases"],
		summary: "List fully mirrored releases",
		description:
			"Lists only releases whose assets and checksum manifest finished verification. Download URLs are versioned relative paths.",
		responses: {
			...publicErrors,
			"200": {
				description: "Verified release catalog",
				...catalogResponse,
			},
		},
	};

	async handle(c: AppContext) {
		c.get("audit").route = "catalog";
		return readCatalog(c.env.RELEASES);
	}
}
