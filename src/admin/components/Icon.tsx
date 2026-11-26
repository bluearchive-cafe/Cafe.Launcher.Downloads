export function Icon({ svg, className = '' }: { svg: string; className?: string }) {
	return <span class={`icon ${className}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />;
}
