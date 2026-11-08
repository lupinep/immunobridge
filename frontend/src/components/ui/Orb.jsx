export default function Orb({ size = 160, active = false, className = '' }) {
  return (
    <div
      className={`orb shrink-0 ${className}`}
      data-active={active}
      style={{ width: size, height: size }}
      aria-hidden="true"
    />
  );
}
