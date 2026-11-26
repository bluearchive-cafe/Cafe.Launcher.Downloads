import { useEffect, useState } from 'preact/hooks';
import { parseRoute, routeHash, type Route } from './routeState';

export * from './routeState';

export function useRoute(): [Route, (next: Route, replace?: boolean) => void] {
	const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));

	useEffect(() => {
		const normalized = routeHash(parseRoute(window.location.hash));
		if (window.location.hash !== normalized) window.history.replaceState(null, '', normalized);
		const onHashChange = () => setRoute(parseRoute(window.location.hash));
		window.addEventListener('hashchange', onHashChange);
		return () => window.removeEventListener('hashchange', onHashChange);
	}, []);

	function navigate(next: Route, replace = false) {
		const hash = routeHash(next);
		if (replace) {
			window.history.replaceState(null, '', hash);
			setRoute(next);
			return;
		}
		if (window.location.hash === hash) {
			setRoute(next);
			return;
		}
		window.location.hash = hash;
	}

	return [route, navigate];
}
