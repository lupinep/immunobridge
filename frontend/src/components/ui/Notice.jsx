import { AlertIcon } from './Icons';

export default function Notice({ children, tone = 'muted', className = '' }) {
  if (!children) return null;
  const colors = tone === 'danger' ? 'text-danger' : tone === 'ochre' ? 'text-ochre' : 'text-muted';
  return (
    <p role="status" className={`flex items-start gap-2 text-[13px] leading-snug ${colors} ${className}`}>
      <AlertIcon className="mt-px shrink-0" />
      <span>{children}</span>
    </p>
  );
}
