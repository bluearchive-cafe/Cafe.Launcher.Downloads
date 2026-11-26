export const publicErrors = {
	'400': { description: 'Query parameters are not supported' },
	'401': { description: 'Download credentials required when DOWNLOAD_TOKEN is configured' },
	'429': { description: 'Too many requests' },
	'503': { description: 'Service temporarily unavailable' },
};

export function json(value: unknown, status = 200): Response {
	return Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
}

export function errorResponse(
	status: number,
	message: string,
	extra: Record<string, string> = {},
): Response {
	return new Response(message, {
		status,
		headers: { "Cache-Control": "no-store", ...extra },
	});
}

export function methodNotAllowed(allow: string): Response {
	return errorResponse(405, 'Method not allowed', { Allow: allow });
}

export function adminError(
	status: number,
	code: string,
	message: string,
	extra: Record<string, string> = {},
	details?: unknown,
): Response {
	return Response.json(
		{ error: { code, message, ...(details === undefined ? {} : { details }) } },
		{ status, headers: { "Cache-Control": "no-store", ...extra } },
	);
}

export function adminMethodNotAllowed(allow: string): Response {
	return adminError(405, 'method_not_allowed', 'Method not allowed', { Allow: allow });
}

/** True for JSON administration routes, excluding the page and its static assets. */
export function isAdminApiPath(path: string): boolean {
	const normalized = path.startsWith('/v1/') ? path.slice(3) : path;
	if (normalized === '/admin' || normalized === '/admin/' || normalized.startsWith('/admin/assets/')) return false;
	return normalized.startsWith('/admin/');
}

export function authorized(request: Request, secret?: string): boolean {
	if (!secret) return false;
	const supplied = request.headers.get("Authorization") ?? "";
	const expected = `Bearer ${secret}`;
	const encoder = new TextEncoder();
	if (supplied.length !== expected.length) return false;
	const suppliedBytes = encoder.encode(supplied);
	const expectedBytes = encoder.encode(expected);
	if (suppliedBytes.byteLength !== expectedBytes.byteLength) return false;
	return crypto.subtle.timingSafeEqual(suppliedBytes, expectedBytes);
}

export function parseRange(
	value: string,
	size: number,
): { offset: number; length: number } | false {
	const match = /^bytes=(\d*)-(\d*)$/.exec(value);
	if (!match || (!match[1] && !match[2])) return false;
	if (!match[1]) {
		const suffix = Number(match[2]);
		if (!Number.isSafeInteger(suffix) || suffix <= 0) return false;
		const length = Math.min(suffix, size);
		return { offset: size - length, length };
	}
	const offset = Number(match[1]);
	const end = match[2] ? Number(match[2]) : size - 1;
	if (
		!Number.isSafeInteger(offset) ||
		!Number.isSafeInteger(end) ||
		offset >= size ||
		end < offset
	)
		return false;
	return { offset, length: Math.min(end, size - 1) - offset + 1 };
}

export function conditions(
	request: Request,
	etag: string,
	modified: Date,
): number | null {
	const matches = (value: string, weak = false) =>
		value.split(",").some((item) => {
			const candidate = item.trim();
			return (
				candidate === "*" ||
				(weak ? candidate.replace(/^W\//, "") : candidate) === etag
			);
		});
	const ifMatch = request.headers.get("If-Match");
	if (ifMatch && !matches(ifMatch)) return 412;
	const unmodified = request.headers.get("If-Unmodified-Since");
	const seconds = Math.floor(modified.getTime() / 1000) * 1000;
	if (!ifMatch && unmodified && Date.parse(unmodified) < seconds) return 412;
	const noneMatch = request.headers.get("If-None-Match");
	if (noneMatch && matches(noneMatch, true)) return 304;
	const since = request.headers.get("If-Modified-Since");
	if (!noneMatch && since && Date.parse(since) >= seconds) return 304;
	return null;
}
