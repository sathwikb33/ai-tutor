"use client";

import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { Building2, KeyRound, Sparkles, User as UserIcon } from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label, Textarea } from "@/components/ui/primitives";
import { useAuth } from "@/hooks/use-auth";
import { getErrorMessage } from "@/lib/api";
import { analyticsService, authService } from "@/services/lms";
import type { AIUsageSummary } from "@/types";

export default function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const [fullName, setFullName] = useState(user?.full_name || "");
  const [bio, setBio] = useState(user?.bio || "");
  const [saving, setSaving] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [changingPw, setChangingPw] = useState(false);

  const [usage, setUsage] = useState<AIUsageSummary | null>(null);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name);
      setBio(user.bio || "");
    }
    analyticsService.aiUsage().then(setUsage).catch(() => {});
  }, [user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await authService.updateProfile({ full_name: fullName, bio });
      await refreshUser();
      toast.success("Profile updated!");
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangingPw(true);
    try {
      await authService.changePassword({ current_password: currentPassword, new_password: newPassword });
      setCurrentPassword("");
      setNewPassword("");
      toast.success("Password updated successfully!");
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setChangingPw(false);
    }
  };

  return (
    <DashboardShell>
      <div className="space-y-6 max-w-4xl">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Profile &amp; Settings</h1>
          <p className="text-sm text-slate-500">Manage your account details, security, and AI usage.</p>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          <Card className="md:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><UserIcon className="h-4 w-4 text-indigo-600" /> Personal Details</CardTitle>
              <CardDescription>Update how your name and bio appear across the LMS.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div>
                  <Label>Email</Label>
                  <Input value={user?.email || ""} disabled />
                </div>
                <div>
                  <Label>Full Name</Label>
                  <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
                </div>
                <div>
                  <Label>Bio</Label>
                  <Textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Tell learners or instructors about yourself..." />
                </div>
                <Button type="submit" loading={saving}>Save Changes</Button>
              </form>
            </CardContent>
          </Card>

          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Building2 className="h-4 w-4 text-indigo-600" /> Organization</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p className="font-semibold">{user?.organization_name || "Default Academy"}</p>
                <p className="text-xs text-slate-500">Slug: {user?.organization_slug}</p>
                <Badge variant="indigo" className="capitalize">{user?.role}</Badge>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-indigo-600" /> AI Usage</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-500">Requests</span>
                  <span className="font-semibold">{usage?.total_requests ?? 0}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Total Tokens</span>
                  <span className="font-semibold">{usage?.total_tokens ?? 0}</span>
                </div>
                {usage?.by_operation.map((op) => (
                  <div key={op.operation} className="flex justify-between text-xs text-slate-500 pt-1 border-t border-slate-100 dark:border-slate-800">
                    <span className="capitalize">{op.operation.replace("_", " ")}</span>
                    <span>{op.requests} calls</span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><KeyRound className="h-4 w-4 text-indigo-600" /> Change Password</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleChangePassword} className="grid gap-4 sm:grid-cols-2 items-end">
              <div>
                <Label>Current Password</Label>
                <Input type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
              </div>
              <div>
                <Label>New Password (min 8 chars)</Label>
                <Input type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
              </div>
              <div>
                <Button type="submit" variant="outline" loading={changingPw}>Update Password</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </DashboardShell>
  );
}
