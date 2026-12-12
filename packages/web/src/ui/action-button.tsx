import type { Action } from '@repo-pulse/shared';
import { runAction } from '../lib/actions';
import { buttonClass, type ButtonVariant } from './button';
import { ACTION_ICON, Icon } from './icons';

export interface ActionButtonProps {
  action: Action;
  variant?: ButtonVariant;
  /** On a phone a row's button is its icon alone; the label stays for screen readers. */
  compact?: boolean;
}

/**
 * A verb and its object. A link is a real link, so it can be opened in a
 * new tab or copied; a command to copy is a button.
 */
export function ActionButton({ action, variant = 'default', compact = false }: ActionButtonProps) {
  const content = (
    <>
      <Icon
        icon={ACTION_ICON[action.method]}
        size={14}
        className={variant === 'primary' ? undefined : 'text-muted'}
      />
      <span className={compact ? 'max-sm:sr-only' : undefined}>{action.label}</span>
    </>
  );
  const className = buttonClass(variant, compact ? 'max-sm:size-8 max-sm:px-0' : undefined);

  if (action.method === 'copy') {
    return (
      <button
        type="button"
        className={className}
        onClick={() => {
          runAction(action);
        }}
      >
        {content}
      </button>
    );
  }
  return (
    <a
      className={className}
      href={action.target}
      {...(action.method === 'link' && { target: '_blank', rel: 'noopener noreferrer' })}
    >
      {content}
    </a>
  );
}
