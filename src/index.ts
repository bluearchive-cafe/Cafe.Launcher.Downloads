import { app } from './app';
import { cleanupStatistics } from './statistics';
import { synchronize } from './sync';

export default {
	fetch: app.fetch,

	async scheduled(_controller, env, ctx) {
		await synchronize(env, 'scheduled');
		ctx.waitUntil(cleanupStatistics(env).catch(() => {
			console.error({ event: 'statistics_cleanup_failed' });
		}));
	},
} satisfies ExportedHandler<Env>;
