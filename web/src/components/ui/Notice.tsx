import type { ComponentPropsWithRef } from 'react';
import styles from './Notice.module.css';

type NoticeProps = ComponentPropsWithRef<'div'> & { tone: 'error' | 'warning' };

export function Notice({ tone, className, role = tone === 'error' ? 'alert' : undefined, ...props }: NoticeProps) {
  const noticeClasses = className ? `${styles.notice} ${styles[tone]} ${className}` : `${styles.notice} ${styles[tone]}`;
  return <div {...props} className={noticeClasses} role={role} />;
}
