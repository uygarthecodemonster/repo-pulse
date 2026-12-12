import { clsx, type ClassValue } from 'clsx';

/** Joins class names, leaving out the ones that are false or missing. */
export function cn(...values: ClassValue[]): string {
  return clsx(values);
}
