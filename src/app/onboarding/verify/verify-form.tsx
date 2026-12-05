"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { registerIdentityDocument } from "@/lib/actions/identity";
import { errorMessage } from "@/lib/format";
import { FileUpload } from "@/components/forms/file-upload";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";

export function VerifyForm({ userId, category, uploaded }: { userId: string; category: "student" | "staff"; uploaded: string[] }) {
  const router = useRouter();
  const [have, setHave] = useState(new Set(uploaded));
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const card = category === "student" ? "student_card" : "staff_card";
  const docs: [string, string][] = [["cnic_front", "CNIC — front"], ["cnic_back", "CNIC — back"], [card, category === "student" ? "BUITEMS student card" : "BUITEMS staff card"]];
  const ready = docs.every(([d]) => have.has(d));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Upload documents</CardTitle>
        <CardDescription>Stored in a private, encrypted bucket. Only verification staff can view them.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {docs.map(([type, label]) => (
          <FileUpload key={type} bucket="identity-documents" userId={userId} prefix={type} label={label} done={have.has(type)}
            onUploaded={async (path) => {
              const err = await registerIdentityDocument(type as "cnic_front", path);
              if (!err) setHave((h) => new Set(h).add(type));
              return err;
            }} />
        ))}
        <form
          className="grid gap-3 pt-3 sm:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const department = String(fd.get("department") ?? "").trim();
            const program = String(fd.get("program") ?? "").trim();
            const semester = fd.get("semester") ? Number(fd.get("semester")) : null;
            if (!department || !program) return setError("Department and program/designation are required");
            if (semester !== null && (semester < 1 || semester > 12)) return setError("Semester must be 1–12");
            start(async () => {
              const { error } = await supabaseBrowser().rpc("submit_identity_verification", {
                p_department: department, p_program_or_designation: program, p_semester: semester,
              });
              if (error) return setError(errorMessage(error));
              router.refresh();
            });
          }}
        >
          <Field label="Department" htmlFor="department"><Input id="department" name="department" required /></Field>
          <Field label={category === "student" ? "Program" : "Designation"} htmlFor="program"><Input id="program" name="program" required /></Field>
          {category === "student" && <Field label="Semester" htmlFor="semester"><Input id="semester" name="semester" type="number" min={1} max={12} /></Field>}
          {error && <p className="text-sm text-red-600 sm:col-span-3" role="alert">{error}</p>}
          <Button className="sm:col-span-3" disabled={!ready || pending}>{pending && <Loader2 className="animate-spin" />}Submit for verification</Button>
        </form>
      </CardContent>
    </Card>
  );
}
