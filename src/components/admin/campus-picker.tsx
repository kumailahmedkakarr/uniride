import { Select } from "@/components/ui/input";

/** GET form: works without JavaScript. */
export function CampusPicker({ campuses, value, allowAll, extra }: {
  campuses: { id: string; name: string }[]; value: string | null; allowAll: boolean; extra?: Record<string, string>;
}) {
  return (
    <form method="get" className="flex items-center gap-2">
      {extra && Object.entries(extra).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <Select name="campus" defaultValue={value ?? ""} className="w-48" aria-label="Campus">
        {allowAll && <option value="">All campuses</option>}
        {campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </Select>
      <button className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium hover:bg-slate-50">Apply</button>
    </form>
  );
}
