import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'press inline-flex select-none items-center justify-center gap-2 whitespace-nowrap font-semibold disabled:pointer-events-none disabled:opacity-45',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.18),0_6px_18px_rgb(36_59_120/0.28)] hover:bg-primary-hover',
        secondary: 'border border-hairline-strong bg-card/85 text-ink hover:bg-card',
        soft: 'bg-primary-soft text-primary-ink hover:bg-[#dde3f4]',
        brass: 'bg-brass text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_6px_18px_rgb(183_121_31/0.32)] hover:bg-[#9e6818]',
        ghost: 'text-ink hover:bg-fill',
        danger: 'bg-cancelled-bg text-cancelled-fg hover:bg-[#fecdd3]',
        success: 'bg-[#047857] text-white shadow-[0_4px_14px_rgb(4_120_87/0.28)] hover:bg-[#065f46]',
      },
      size: {
        md: 'h-12 rounded-[14px] px-5 text-[15px]',
        lg: 'h-14 rounded-[16px] px-6 text-base',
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
