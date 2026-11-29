export default function NoAccessPage() {
  return (
    <div className="space-y-3">
      <h1 className="font-display text-[1.75rem] leading-tight font-semibold tracking-tight">No access yet</h1>
      <p className="text-muted-foreground">
        Your account is active but has no role. Ask the person who manages your team to give you one.
      </p>
    </div>
  );
}
