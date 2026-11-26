import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';

export default defineConfig(({ command }) => ({
	root: 'src/admin',
	base: command === 'build' ? '/v1/admin/assets/' : '/',
	plugins: [preact()],
	build: {
		outDir: '../../dist/admin',
		emptyOutDir: true,
		assetsDir: '',
		cssCodeSplit: false,
		sourcemap: false,
	},
	server: {
		host: '127.0.0.1',
		port: 5173,
		proxy: {
			'/v1': {
				target: 'http://127.0.0.1:8787',
				changeOrigin: false,
			},
		},
	},
}));
