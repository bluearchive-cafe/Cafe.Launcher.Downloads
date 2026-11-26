import { useEffect, useState } from 'preact/hooks';

export function Filters({ tag, file, tags, onSubmit, onReset }: {
	tag?: string;
	file?: string;
	tags: string[];
	onSubmit: (tag?: string, file?: string) => void;
	onReset: () => void;
}) {
	const [tagValue, setTagValue] = useState(tag ?? '');
	const [fileValue, setFileValue] = useState(file ?? '');

	useEffect(() => setTagValue(tag ?? ''), [tag]);
	useEffect(() => setFileValue(file ?? ''), [file]);

	function submit(event: Event) {
		event.preventDefault();
		onSubmit(tagValue.trim() || undefined, fileValue.trim() || undefined);
	}

	return (
		<form id="filters" class="filters" onSubmit={submit}>
			<label>
				文件名
				<input
					placeholder="文件名关键词"
					maxLength={200}
					value={fileValue}
					onInput={(event) => setFileValue((event.currentTarget as HTMLInputElement).value)}
				/>
			</label>
			<label>
				发布版本
				<input
					list="tag-options"
					placeholder="全部版本"
					maxLength={100}
					value={tagValue}
					onInput={(event) => setTagValue((event.currentTarget as HTMLInputElement).value)}
				/>
				<datalist id="tag-options">
					{tags.map((value) => <option key={value} value={value} />)}
				</datalist>
			</label>
			<button type="submit">查询</button>
			<button type="button" hidden={!tag && !file} onClick={onReset}>清除筛选</button>
		</form>
	);
}
