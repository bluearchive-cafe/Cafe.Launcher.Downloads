import { contentJson, OpenAPIRoute } from "chanfana";
import { catalogResponseSchema } from "../contracts";
import { publicErrors } from "../http";
import { CATALOG_KEY, REPOSITORY, downloadPath, readJson, type MirrorRelease } from "../releases";
import type { AppContext } from "../types";

export const catalogResponse = contentJson(catalogResponseSchema);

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
