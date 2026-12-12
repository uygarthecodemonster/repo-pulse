import * as Radix from '@radix-ui/react-dropdown-menu';
import type { LucideIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { cn } from '../lib/cn';
import { Icon } from './icons';

export interface MenuProps {
  /** The button that opens the menu. */
  trigger: ReactElement;
  align?: 'start' | 'end';
  children: ReactNode;
}

/** A short list of things to do, opened from a button. Arrow keys, typing and Escape work. */
export function Menu({ trigger, align = 'end', children }: MenuProps) {
  return (
    // Not modal: the page behind stays as it is, and nothing is injected into it.
    <Radix.Root modal={false}>
      <Radix.Trigger asChild>{trigger}</Radix.Trigger>
      <Radix.Portal>
        <Radix.Content
          align={align}
          sideOffset={4}
          collisionPadding={8}
          className="z-50 min-w-48 rounded-xl bg-surface p-1 text-base shadow-menu"
        >
          {children}
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}

const ITEM =
  'flex h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-fg outline-none select-none data-[highlighted]:bg-hover';

export interface MenuItemProps {
  icon?: LucideIcon;
  onSelect: () => void;
  children: ReactNode;
}

export function MenuItem({ icon, onSelect, children }: MenuItemProps) {
  return (
    <Radix.Item className={ITEM} onSelect={onSelect}>
      {icon !== undefined && <Icon icon={icon} className="text-muted" />}
      {children}
    </Radix.Item>
  );
}

/** One of a set of choices; the chosen one carries a check mark. */
export function MenuChoice({
  chosen,
  icon,
  onSelect,
  children,
}: MenuItemProps & { chosen: boolean }) {
  return (
    <Radix.CheckboxItem
      className={cn(ITEM, chosen && 'font-medium')}
      checked={chosen}
      onSelect={onSelect}
    >
      {icon !== undefined && <Icon icon={icon} className="text-muted" />}
      <span className="flex-1">{children}</span>
      <Radix.ItemIndicator>
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
          <path
            d="M3.5 8.5l3 3 6-6.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </Radix.ItemIndicator>
    </Radix.CheckboxItem>
  );
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <Radix.Label className="px-2 pt-2 pb-1 text-xs text-muted">{children}</Radix.Label>;
}

export function MenuSeparator() {
  return <Radix.Separator className="mx-1 my-1 h-px bg-line-subtle" />;
}
