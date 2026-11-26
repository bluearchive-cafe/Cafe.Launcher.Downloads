import { app } from './app';
import { synchronize } from './sync';

export default {
	fetch: app.fetch,

	async scheduled(_controller, env, _ctx) {
		await synchronize(env, 'scheduled');
	},
} satisfies ExportedHandler<Env>;
