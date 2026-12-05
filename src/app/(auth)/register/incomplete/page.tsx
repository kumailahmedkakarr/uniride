export default function Incomplete() {
  return (
    <>
      <h1 className="text-xl font-bold">Registration incomplete</h1>
      <p className="mt-2 text-sm text-slate-600">
        Your sign-in exists but your URS profile was not created (for example, the identity check failed). Please contact the
        URS office, or sign out and register again.
      </p>
      <form action="/auth/signout" method="post" className="mt-4"><button className="text-sm font-semibold text-emerald-700">Sign out</button></form>
    </>
  );
}
