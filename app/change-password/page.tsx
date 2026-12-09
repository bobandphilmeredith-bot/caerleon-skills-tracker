"use client";

import { useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabaseClient";

export default function ChangePasswordPage() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (newPassword !== confirmation) { setMessage("The new passwords do not match."); return; }
    if (currentPassword === newPassword) { setMessage("Choose a password different from your temporary password."); return; }
    setSaving(true);
    setMessage("");
    try {
      const session = await supabase?.auth.getSession();
      const token = session?.data.session?.access_token;
      if (!token) { setMessage("Please sign in with your temporary password first."); return; }
      const response = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ currentPassword, newPassword })
      });
      const result = await response.json();
      if (!response.ok) { setMessage(result.error ?? "Could not change your password."); return; }
      setCurrentPassword(""); setNewPassword(""); setConfirmation("");
      await supabase?.auth.signOut({ scope: "local" });
      await fetch("/api/auth/session", { method: "DELETE" });
      window.location.replace("/login?password_reset=success");
    } catch { setMessage("Could not connect. Please try again."); }
    finally { setSaving(false); }
  }

  return (
    <section className="mx-auto max-w-lg rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
      <h1 className="text-2xl font-bold">Choose your own password</h1>
      <p className="mt-3 text-gray-600">Your administrator set a temporary password. Replace it before continuing to Skills Tracker. Use at least 8 characters.</p>
      <form onSubmit={submit} className="mt-5 space-y-4">
        <label className="block font-semibold">Temporary password<input required type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="focus-ring mt-1 block w-full rounded-md border p-3" /></label>
        <label className="block font-semibold">New password<input required type="password" minLength={8} maxLength={128} autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="focus-ring mt-1 block w-full rounded-md border p-3" /></label>
        <label className="block font-semibold">Confirm new password<input required type="password" minLength={8} maxLength={128} autoComplete="new-password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} className="focus-ring mt-1 block w-full rounded-md border p-3" /></label>
        {message && <p role="alert" className="text-sm font-semibold text-red-700">{message}</p>}
        <button disabled={saving} className="focus-ring btn btn-primary" type="submit">{saving ? "Saving..." : "Save password and sign in"}</button>
        <button type="button" disabled={saving} className="ml-4 text-sm underline" onClick={async () => { await supabase?.auth.signOut({ scope: "local" }); await fetch("/api/auth/session", { method: "DELETE" }); window.location.replace("/login"); }}>Sign out</button>
      </form>
    </section>
  );
}
