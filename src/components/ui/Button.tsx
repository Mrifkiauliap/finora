'use client';

import * as React from 'react';
import { cn } from '@/lib/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--accent-primary)] text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)] active:brightness-95 font-semibold shadow-xs',
  secondary:
    'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:bg-[var(--bg-elevated-hover)] hover:border-[var(--border-strong)] active:brightness-95 font-medium',
  outline:
    'bg-transparent text-[var(--text-primary)] border border-[var(--border-control)] hover:bg-[var(--bg-elevated)] hover:border-[var(--text-muted)] active:bg-[var(--bg-elevated-hover)] font-medium',
  ghost:
    'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] active:bg-[var(--bg-elevated-hover)] font-medium',
  destructive:
    'bg-[var(--danger-solid)] text-white hover:bg-[#B91C1C] active:bg-[#991B1B] font-semibold shadow-xs',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'min-h-[40px] sm:min-h-0 h-9 px-3.5 sm:px-3 text-xs rounded-lg',
  md: 'min-h-[44px] sm:min-h-0 sm:h-10 px-4 text-sm rounded-[10px]',
  lg: 'h-12 px-5 text-sm rounded-[10px]',
  icon: 'h-11 w-11 sm:h-10 sm:w-10 rounded-[10px] p-0',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', type = 'button', ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center gap-2 whitespace-nowrap transition-[background-color,border-color,color,transform,filter] duration-150 active:scale-[0.985] disabled:pointer-events-none disabled:opacity-50 disabled:active:scale-100 cursor-pointer',
          variantClasses[variant],
          sizeClasses[size],
          className
        )}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';
