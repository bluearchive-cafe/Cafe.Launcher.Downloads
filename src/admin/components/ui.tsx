import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import {
	CheckCircle2, CircleAlert, Info, Loader2, TriangleAlert, type LucideIcon,
} from 'lucide-react';
import type {
	ButtonHTMLAttributes, HTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes,
	TdHTMLAttributes, ThHTMLAttributes,
} from 'react';
import { cn } from '../lib/utils';

const buttonVariants = cva(
	'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-canvas',
	{
		variants: {
			variant: {
				primary: 'bg-ink text-white hover:bg-neutral-800 active:bg-neutral-900',
				secondary: 'border border-line bg-surface text-ink hover:bg-neutral-50',
				ghost: 'text-muted hover:bg-neutral-100 hover:text-ink',
				outline: 'border border-line-strong bg-transparent text-ink hover:bg-neutral-50',
				danger: 'bg-danger text-white hover:bg-red-800',
			},
			size: {
				sm: 'h-8 px-3 text-xs',
				md: 'h-9 px-4',
				lg: 'h-10 px-5',
				icon: 'size-9',
				'icon-sm': 'size-8',
			},
		},
		defaultVariants: {
			variant: 'secondary',
			size: 'md',
		},
	},
);

export interface ButtonProps
	extends ButtonHTMLAttributes<HTMLButtonElement>,
	VariantProps<typeof buttonVariants> {
	asChild?: boolean;
}

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
	const Component = asChild ? Slot : 'button';
	return <Component className={cn(buttonVariants({ variant, size, className }))} {...props} />;
}

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
	return (
		<div
			className={cn('rounded-xl border border-line bg-surface shadow-[0_1px_2px_rgba(0,0,0,0.04)]', className)}
			{...props}
		/>
	);
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
	return <div className={cn('flex flex-wrap items-start justify-between gap-3 p-5', className)} {...props} />;
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
	return <h2 className={cn('text-[15px] font-semibold tracking-tight', className)} {...props} />;
}

export function CardDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
	return <p className={cn('text-xs text-muted', className)} {...props} />;
}

export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
	return <div className={cn('px-5 pb-5', className)} {...props} />;
}

export function CardFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
	return <div className={cn('flex items-center justify-between gap-3 border-t border-line px-5 py-3', className)} {...props} />;
}

const badgeVariants = cva(
	'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4',
	{
		variants: {
			variant: {
				neutral: 'border-line bg-neutral-50 text-muted',
				outline: 'border-line bg-transparent text-muted',
				success: 'border-green-200 bg-green-50 text-success',
				warning: 'border-amber-200 bg-amber-50 text-warning',
				danger: 'border-red-200 bg-red-50 text-danger',
				ink: 'border-ink bg-ink text-white',
			},
		},
		defaultVariants: { variant: 'neutral' },
	},
);

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {
	dot?: boolean;
	pulse?: boolean;
}

export function Badge({ className, variant, dot = false, pulse = false, children, ...props }: BadgeProps) {
	return (
		<span className={cn(badgeVariants({ variant, className }))} {...props}>
			{dot && (
				<span
					className={cn('size-1.5 rounded-full bg-current', pulse && 'animate-pulse')}
					aria-hidden="true"
				/>
			)}
			{children}
		</span>
	);
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
	return (
		<input
			className={cn(
				'h-9 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-subtle focus:border-ink focus:outline-none focus:ring-1 focus:ring-ink disabled:cursor-not-allowed disabled:bg-neutral-50',
				className,
			)}
			{...props}
		/>
	);
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
	return (
		<select
			className={cn(
				'h-9 w-full appearance-none rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink focus:border-ink focus:outline-none focus:ring-1 focus:ring-ink',
				className,
			)}
			{...props}
		>
			{children}
		</select>
	);
}

export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
	return <div className={cn('animate-pulse rounded-lg border border-line bg-neutral-200/60', className)} aria-hidden="true" {...props} />;
}

const alertStyles = {
	info: 'border-line bg-neutral-50 text-ink',
	success: 'border-green-200 bg-green-50 text-green-950',
	warning: 'border-amber-200 bg-amber-50 text-amber-950',
	danger: 'border-red-200 bg-red-50 text-red-950',
};

const alertIcons = {
	info: Info,
	success: CheckCircle2,
	warning: TriangleAlert,
	danger: CircleAlert,
};

export function Alert({
	tone = 'info',
	title,
	children,
	action,
	className,
}: {
	tone?: keyof typeof alertStyles;
	title?: string;
	children?: ReactNode;
	action?: ReactNode;
	className?: string;
}) {
	const Icon = alertIcons[tone];
	return (
		<div
			role={tone === 'danger' ? 'alert' : 'status'}
			className={cn('flex items-start gap-3 rounded-xl border p-3.5', alertStyles[tone], className)}
		>
			<Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
			<div className="min-w-0 flex-1">
				{title && <p className="text-sm font-medium">{title}</p>}
				{children && <div className={cn('text-xs leading-relaxed opacity-80', title && 'mt-0.5')}>{children}</div>}
			</div>
			{action}
		</div>
	);
}

export function EmptyState({
	icon: Icon,
	title,
	description,
	action,
	className,
}: {
	icon: LucideIcon;
	title: string;
	description?: string;
	action?: ReactNode;
	className?: string;
}) {
	return (
		<div className={cn('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
			<div className="mb-3 flex size-10 items-center justify-center rounded-full border border-line bg-neutral-50">
				<Icon className="size-4 text-muted" aria-hidden="true" />
			</div>
			<p className="text-sm font-medium">{title}</p>
			{description && <p className="mt-1 max-w-sm text-xs text-muted">{description}</p>}
			{action && <div className="mt-4">{action}</div>}
		</div>
	);
}

export function Spinner({ className }: { className?: string }) {
	return <Loader2 className={cn('size-4 animate-spin', className)} aria-hidden="true" />;
}

export function SegmentedControl<T extends string>({
	options,
	value,
	onChange,
	label,
	className,
}: {
	options: { value: T; label: string }[];
	value: T;
	onChange: (value: T) => void;
	label: string;
	className?: string;
}) {
	return (
		<div className={cn('inline-flex rounded-lg border border-line bg-neutral-50 p-0.5', className)} role="group" aria-label={label}>
			{options.map((option) => (
				<button
					key={option.value}
					type="button"
					aria-pressed={value === option.value}
					onClick={() => onChange(option.value)}
					className={cn(
						'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
						value === option.value
							? 'bg-surface text-ink shadow-sm'
							: 'text-muted hover:text-ink',
					)}
				>
					{option.label}
				</button>
			))}
		</div>
	);
}

export function Table({ className, ...props }: HTMLAttributes<HTMLTableElement>) {
	return <table className={cn('w-full caption-bottom text-left text-sm', className)} {...props} />;
}

export function TableHeader({ className, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
	return <thead className={cn('[&_tr]:border-b [&_tr]:border-line', className)} {...props} />;
}

export function TableBody({ className, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
	return <tbody className={cn('[&_tr:last-child]:border-0', className)} {...props} />;
}

export function TableRow({ className, ...props }: HTMLAttributes<HTMLTableRowElement>) {
	return <tr className={cn('border-b border-line transition-colors hover:bg-neutral-50/70', className)} {...props} />;
}

export function TableHead({ className, ...props }: ThHTMLAttributes<HTMLTableCellElement>) {
	return <th className={cn('h-9 whitespace-nowrap bg-neutral-50/70 px-3 text-xs font-medium text-muted', className)} {...props} />;
}

export function TableCell({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
	return <td className={cn('px-3 py-2.5 align-middle', className)} {...props} />;
}

export function Separator({ className }: { className?: string }) {
	return <div className={cn('h-px w-full bg-line', className)} aria-hidden="true" />;
}
