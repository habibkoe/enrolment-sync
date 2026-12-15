import type { ComponentPropsWithoutRef } from 'react';
import styles from './Button.module.css';

type ButtonVariant = 'primary' | 'secondary' | 'text';
type ButtonProps = ComponentPropsWithoutRef<'button'> & { variant: ButtonVariant };
type ButtonLinkProps = ComponentPropsWithoutRef<'a'> & { href: string; variant: ButtonVariant };

function buttonClassName(variant: ButtonVariant, className?: string) {
  return className ? `${styles[variant]} ${className}` : styles[variant];
}

export function Button({ variant, className, type = 'button', ...props }: ButtonProps) {
  return <button {...props} type={type} className={buttonClassName(variant, className)} />;
}

export function ButtonLink({ variant, className, ...props }: ButtonLinkProps) {
  return <a {...props} className={buttonClassName(variant, className)} />;
}
