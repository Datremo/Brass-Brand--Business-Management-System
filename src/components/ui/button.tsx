import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'press inline-flex select-none items-center justify-center gap-2 whitespace-nowrap font-semibold disabled:pointer-events-none disabled:opacity-45',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-white hover:bg-primary-hover',
        secondary: 'border border-hairline-strong bg-card/85 text-ink hover:bg-card',
        soft: 'bg-primary-soft text-primary-ink hover:bg-[#f1dbe0]',
        brass: 'bg-[#e2b04a] text-[#3a1505] hover:bg-[#eabd61]',
        ghost: 'text-ink hover:bg-fill',
        danger: 'bg-cancelled-bg text-cancelled-fg hover:bg-[#fbd5ce]',
        success: 'bg-[#047857] text-white hover:bg-[#065f46]',
      },
      size: {
        md: 'h-12 rounded-[13px] px-5 text-[15px]',
        lg: 'h-12 rounded-[13px] px-5 text-[15.5px] lg:h-14 lg:rounded-[15px] lg:px-6 lg:text-base',
        sm: 'h-10 rounded-xl px-3.5 text-sm',
        icon: 'h-12 w-12 rounded-full',
      },
      block: { true: 'w-full' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant, size, block, type = 'button', ...props },
  ref,
) {
  return <button ref={ref} type={type} className={cn(buttonVariants({ variant, size, block }), className)} {...props} />;
});
