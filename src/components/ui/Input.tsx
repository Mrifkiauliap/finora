'use client';

import * as React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';

const fieldFocusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--bg-surface)]';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, hasError, ...props }, ref) => {
    return (
      <input
        ref={ref}
        aria-invalid={hasError || undefined}
        className={cn(
          'w-full h-11 sm:h-10 px-3.5 rounded-lg text-sm bg-[var(--bg-canvas)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border transition-[border-color,box-shadow,background-color] duration-150 disabled:opacity-50 disabled:cursor-not-allowed',
          fieldFocusRing,
          hasError
            ? 'border-[var(--status-danger)] focus-visible:ring-[var(--status-danger)]'
            : 'border-[var(--border-control)] hover:border-[var(--text-muted)] focus:border-[var(--accent-primary)] focus-visible:ring-[var(--accent-primary)]',
          className
        )}
        {...props}
      />
    );
  }
);
Input.displayName = 'Input';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  hasError?: boolean;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, hasError, ...props }, ref) => {
    return (
      <textarea
        ref={ref}
        aria-invalid={hasError || undefined}
        className={cn(
          'w-full px-3.5 py-2.5 rounded-lg text-sm bg-[var(--bg-canvas)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border transition-[border-color,box-shadow,background-color] duration-150 disabled:opacity-50 disabled:cursor-not-allowed',
          fieldFocusRing,
          hasError
            ? 'border-[var(--status-danger)] focus-visible:ring-[var(--status-danger)]'
            : 'border-[var(--border-control)] hover:border-[var(--text-muted)] focus:border-[var(--accent-primary)] focus-visible:ring-[var(--accent-primary)]',
          className
        )}
        {...props}
      />
    );
  }
);
Textarea.displayName = 'Textarea';

export interface NativeSelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  hasError?: boolean;
}

export const NativeSelect = React.forwardRef<HTMLSelectElement, NativeSelectProps>(
  ({ className, hasError, children, ...props }, ref) => {
    return (
      <div className={cn('relative inline-flex w-full items-center', className)}>
        <select
          ref={ref}
          aria-invalid={hasError || undefined}
          className={cn(
            'w-full h-11 sm:h-10 pl-3 pr-9 rounded-lg text-sm bg-[var(--bg-canvas)] text-[var(--text-primary)] border appearance-none transition-[border-color,box-shadow,background-color] duration-150 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer',
            fieldFocusRing,
            hasError
              ? 'border-[var(--status-danger)] focus-visible:ring-[var(--status-danger)]'
              : 'border-[var(--border-control)] hover:border-[var(--text-muted)] focus:border-[var(--accent-primary)] focus-visible:ring-[var(--accent-primary)]'
          )}
          {...props}
        >
          {children}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute right-2.5 w-4 h-4 text-[var(--text-secondary)]"
          strokeWidth={1.75}
        />
      </div>
    );
  }
);
NativeSelect.displayName = 'NativeSelect';
