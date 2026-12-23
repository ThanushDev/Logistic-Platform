export default function Card({
  className = "",
  padded = true,
  children,
  ...props
}) {
  return (
    <div
      className={`rounded-2xl border border-slate-200/60 bg-white shadow-sm ${
        padded ? "p-6" : ""
      } ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}
