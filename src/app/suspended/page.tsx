import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { humanize } from "@/lib/format";

export default async function Suspended() {
  const s = await getSession();
  if (!s?.profile) redirect("/login");
  if (s.profile.account_status === "active") redirect("/dashboard");
  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center">
      <h1 className="text-2xl font-bold">Account {humanize(s.profile.account_status)}</h1>
      <p className="mt-3 text-slate-600">{s.profile.suspension_reason ?? "Your account is not active."}</p>
      <p className="mt-3 text-sm text-slate-500">If you believe this is a mistake, contact the URS office at your campus with your CMS / employee ID. Outstanding balances and history are kept and reviewed on appeal.</p>
      <form action="/auth/signout" method="post" className="mt-6"><button className="text-sm font-semibold text-emerald-700">Sign out</button></form>
    </div>
  );
}
