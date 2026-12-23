import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

const fieldBase =
  'block w-full rounded-[13px] border border-hairline-strong bg-card/90 px-3.5 text-[16px] text-ink placeholder:text-muted/70 outline-none transition-[border-color,box-shadow] focus:border-primary focus:shadow-[0_0_0_4px_rgb(107_18_38/0.14)] disabled:bg-fill disabled:text-muted';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...props },
  ref,
) {
  return <input ref={ref} className={cn(fieldBase, 'h-12', className)} {...props} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, ...props },
  ref,
) {
  return <textarea ref={ref} className={cn(fieldBase, 'min-h-24 py-3 leading-relaxed', className)} {...props} />;
});

export function Field({
  label,
  hint,
  error,
  children,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  className?: string;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {label}
      </label>
      {children(id)}
      {error ? (
        <p className="text-sm text-danger">{error}</p>
      ) : hint ? (
        <p className="text-[13px] text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

/** Whole-rupee money input. Value is in PAISE; the user types rupees.
 *  type="text" + inputMode="numeric" + pattern="[0-9]*" → large numeric keypad on Android & iOS,
 *  no scroll-wheel edits, no "e", no locale commas (never type="number"). */
export const MoneyInput = forwardRef<
  HTMLInputElement,
  Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
    valuePaise: number;
    onChangePaise: (paise: number) => void;
  }
>(function MoneyInput({ valuePaise, onChangePaise, className, ...props }, ref) {
  const rupees = Math.floor(valuePaise / 100);
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[16px] text-muted">₹</span>
      <input
        ref={ref}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        enterKeyHint="done"
        className={cn(fieldBase, 'num h-12 pl-8 text-right text-[17px] font-semibold', className)}
        value={rupees === 0 ? '' : String(rupees)}
        placeholder="0"
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, '').slice(0, 9);
          onChangePaise(digits ? Number(digits) * 100 : 0);
        }}
        {...props}
      />
    </div>
  );
});
