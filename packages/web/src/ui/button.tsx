import type { LucideIcon } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '../lib/cn';
import { Icon } from './icons';

/*
 * Buttons. A primary button is filled with the text colour, so that no
 * button competes with a state colour, and there is one per area at most.
 */
export type ButtonVariant = 'primary' | 'default' | 'quiet';

const BASE =
  'inline-flex flex-none cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-md border text-sm font-medium transition-colors duration-100 disabled:cursor-default disabled:opacity-60';

const VARIANT: Record<ButtonVariant, string> = {
  primary: 'h-8 border-fg bg-fg px-3 text-bg hover:opacity-85',
  default: 'h-7 border-line bg-surface px-2 text-fg hover:border-line-strong hover:bg-hover',
  quiet: 'h-7 border-transparent px-2 text-muted hover:bg-hover hover:text-fg',
};

/** The classes of a button, for an element that is one in all but its tag. */
export function buttonClass(variant: ButtonVariant = 'default', className?: string): string {
  return cn(BASE, VARIANT[variant], className);
}

interface Content {
  variant?: ButtonVariant;
  icon?: LucideIcon;
  children?: ReactNode;
}

function content({ icon, children }: Content) {
  return (
    <>
      {icon !== undefined && <Icon icon={icon} size={14} />}
      {children}
    </>
  );
}

export type ButtonProps = Content & ComponentProps<'button'>;

export function Button({
  variant,
  icon,
  children,
  className,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button type={type} className={buttonClass(variant, className)} {...props}>
      {content({ icon, children })}
    </button>
  );
}

export type LinkButtonProps = Content & ComponentProps<'a'>;

/** A link that looks like a button: for an action that opens another page or program. */
export function LinkButton({ variant, icon, children, className, ...props }: LinkButtonProps) {
  return (
    <a className={buttonClass(variant, className)} {...props}>
      {content({ icon, children })}
    </a>
  );
}

export interface IconButtonProps extends ComponentProps<'button'> {
  icon: LucideIcon;
  /** What the button does. It has no visible text, so this is its name. */
  label: string;
}

/** A button that is only an icon. Its hit area is 32px, whatever the size of the icon. */
export function IconButton({ icon, label, className, type = 'button', ...props }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'grid size-8 flex-none cursor-pointer place-items-center rounded-md text-muted transition-colors duration-100 hover:bg-hover hover:text-fg',
        className,
      )}
      {...props}
    >
      <Icon icon={icon} />
    </button>
  );
}
