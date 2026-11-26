import type { Context } from "hono";

export interface Audit {
	route: string;
	tag: string;
	file: string;
	source: string;
}

export type AppEnv = {
	Bindings: Env;
	Variables: { audit: Audit; downloadAsset?: { tag: string; file: string } };
};
export type AppContext = Context<AppEnv>;
