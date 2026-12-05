// Bo'lim almashganda darhol ko'rinadi, ma'lumot kelguncha.
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Yuklanmoqda" className="animate-pulse">
      <div className="mb-4 h-8 w-44 rounded-lg bg-slate-200/70" />
      <div className="mb-3 h-32 rounded-[1.5rem] bg-brand/15" />
      <div className="mb-4 grid grid-cols-2 gap-3">
        <div className="h-20 rounded-2xl bg-slate-200/60" />
        <div className="h-20 rounded-2xl bg-slate-200/60" />
      </div>
      <div className="space-y-2">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-16 rounded-2xl bg-white shadow-sm ring-1 ring-line" />
        ))}
      </div>
    </div>
  );
}
