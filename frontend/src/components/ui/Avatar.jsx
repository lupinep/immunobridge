import { initials } from '../../lib/format';

export default function Avatar({ name, size = 44, className = '' }) {
  return (
    <span
      className={`brand-fill inline-flex items-center justify-center rounded-full font-semibold shrink-0 ${className}`}
      style={{ width: size, height: size, fontSize: size * 0.36 }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}
