import { Input, Select } from "@/components/ui/input";

export interface FilterDef {
  name: string;
  label: string;
  type?: "text" | "select" | "date";
  options?: [string, string][];
}

/** Server-rendered GET filter form. */
export function FilterBar({ filters, values }: { filters: FilterDef[]; values: Record<string, string | undefined> }) {
  return (
    <form method="get" className="mb-4 flex flex-wrap items-end gap-2 rounded-2xl border border-slate-200 bg-white p-3">
      {filters.map((f) => (
        <label key={f.name} className="flex min-w-36 flex-1 flex-col gap-1 text-xs font-medium text-slate-500">
          {f.label}
          {f.type === "select" ? (
            <Select name={f.name} defaultValue={values[f.name] ?? ""}>
              <option value="">All</option>
              {f.options?.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          ) : (
            <Input name={f.name} type={f.type === "date" ? "date" : "search"} defaultValue={values[f.name] ?? ""} />
          )}
        </label>
      ))}
      <button className="h-10 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white">Filter</button>
    </form>
  );
}
