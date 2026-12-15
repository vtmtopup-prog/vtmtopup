"use client";
// src/app/admin/admins/page.jsx
// Admin Staff & Role-Based Access Control (RBAC)

import { useEffect, useState } from "react";
import { subscribeToAdmins, addAdminStaff, deleteAdminStaff } from "@/lib/admin-firebase";
import { adminFetch } from "@/lib/admin-api";
import { isFirebaseConfigured } from "@/lib/firebase";
import { useToast } from "@/hooks/use-toast";
import PageHeader from "@/components/admin/PageHeader";
import StatusBadge from "@/components/admin/StatusBadge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, ShieldCheck, Trash2, Pencil, Loader2 } from "lucide-react";

const ROLES = ["Super Admin", "Admin", "Order Manager", "Product Manager", "Finance Manager", "Support Staff"];

const ALL_PERMISSIONS = [
  { id: "dashboard.view", label: "View Dashboard" },
  { id: "orders.read", label: "View Orders" },
  { id: "orders.write", label: "Manage Orders" },
  { id: "products.read", label: "View Catalog" },
  { id: "products.write", label: "Manage Catalog & Stock" },
  { id: "customers.read", label: "View Customers" },
  { id: "customers.write", label: "Manage Customers" },
  { id: "staff.manage", label: "Manage Staff & RBAC" },
  { id: "settings.manage", label: "Site & Payment Settings" },
  { id: "api.manage", label: "Top-Up API Settings" },
  { id: "logs.read", label: "View Audit Logs" },
];

const ROLE_DEFAULTS = {
  "Super Admin": ALL_PERMISSIONS.map((p) => p.id),
  Admin: ["dashboard.view", "orders.read", "orders.write", "products.read", "products.write", "customers.read", "customers.write", "settings.manage", "logs.read"],
  "Order Manager": ["dashboard.view", "orders.read", "orders.write", "customers.read"],
  "Product Manager": ["dashboard.view", "products.read", "products.write"],
  "Finance Manager": ["dashboard.view", "orders.read", "customers.read", "settings.manage", "logs.read"],
  "Support Staff": ["dashboard.view", "orders.read", "customers.read", "logs.read"],
};

export default function AdminsPage() {
  const { toast } = useToast();
  const [staff, setStaff] = useState([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("Order Manager");
  const [permissions, setPermissions] = useState(ROLE_DEFAULTS["Order Manager"]);
  const [status, setStatus] = useState("Active");

  useEffect(() => {
    if (!isFirebaseConfigured) return;
    const unsub = subscribeToAdmins((items) => setStaff(items));
    return () => unsub?.();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setName("");
    setEmail("");
    setRole("Order Manager");
    setPermissions(ROLE_DEFAULTS["Order Manager"]);
    setStatus("Active");
    setDialogOpen(true);
  };

  const openEdit = (member) => {
    setEditing(member);
    setName(member.name || "");
    setEmail(member.email || "");
    const r = member.role || "Support Staff";
    setRole(r);
    setPermissions(Array.isArray(member.permissions) && member.permissions.length > 0 ? member.permissions : ROLE_DEFAULTS[r] || []);
    setStatus(member.status || "Active");
    setDialogOpen(true);
  };

  const handleRoleChange = (nextRole) => {
    setRole(nextRole);
    setPermissions(ROLE_DEFAULTS[nextRole] || []);
  };

  const togglePerm = (permId) => {
    setPermissions((prev) =>
      prev.includes(permId) ? prev.filter((p) => p !== permId) : [...prev, permId]
    );
  };

  const handleSave = async () => {
    if (!name.trim() || (!editing && !email.trim())) {
      toast({ variant: "destructive", title: "Validation Error", description: "Name and email are required." });
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await adminFetch("/api/admin/staff", {
          method: "PATCH",
          body: JSON.stringify({ id: editing.id, name, role, permissions, status }),
        });
        toast({ title: "Staff Updated", description: `${name} updated.` });
      } else {
        try {
          await adminFetch("/api/admin/staff", {
            method: "POST",
            body: JSON.stringify({ name, email, role, permissions }),
          });
        } catch {
          await addAdminStaff({ name, email, role, permissions });
        }
        toast({ title: "Staff Added", description: `${email} added as ${role}.` });
      }
      setDialogOpen(false);
    } catch (err) {
      toast({ variant: "destructive", title: "Save Failed", description: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (member) => {
    try {
      try {
        await adminFetch(`/api/admin/staff?id=${encodeURIComponent(member.id)}`, { method: "DELETE" });
      } catch {
        await deleteAdminStaff(member.id);
      }
      toast({ title: "Staff Removed", description: `${member.email} removed.` });
    } catch (err) {
      toast({ variant: "destructive", title: "Delete Failed", description: err.message });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <PageHeader
          title="Admin Staff & RBAC"
          description="Manage administrator accounts, roles, and granular module permissions."
        />
        <Button onClick={openCreate} size="sm" className="bg-violet-600 hover:bg-violet-700 text-white gap-1.5 rounded-xl">
          <Plus className="w-4 h-4" /> Add Staff Member
        </Button>
      </div>

      <Card className="rounded-2xl border-zinc-200/80 dark:border-zinc-800">
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-muted/30">
              <tr>
                {["Name", "Email", "Role", "Permissions", "Status", "Actions"].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {staff.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-sm text-muted-foreground">
                    <ShieldCheck className="w-8 h-8 mx-auto mb-2 opacity-30" />
                    No admin staff configured yet. Add your first Super Admin.
                  </td>
                </tr>
              ) : (
                staff.map((m) => (
                  <tr key={m.id} className="border-b border-border/50 last:border-0 hover:bg-muted/30">
                    <td className="px-4 py-3 font-semibold text-xs">{m.name}</td>
                    <td className="px-4 py-3 text-xs font-mono text-muted-foreground">{m.email}</td>
                    <td className="px-4 py-3 text-xs font-semibold text-violet-600 dark:text-violet-400">{m.role}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {Array.isArray(m.permissions) ? `${m.permissions.length} permissions` : "Role default"}
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={m.status || "Active"} /></td>
                    <td className="px-4 py-3 flex items-center gap-1.5">
                      <Button size="sm" variant="outline" className="h-7 px-2 text-xs gap-1" onClick={() => openEdit(m)}>
                        <Pencil className="w-3 h-3" /> Edit
                      </Button>
                      <Button size="sm" variant="destructive" className="h-7 px-2 text-xs" onClick={() => handleDelete(m)}>
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">{editing ? "Edit Staff Member" : "Add Staff Member"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div>
              <Label className="text-xs">Full Name</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} className="mt-1 h-9 text-xs" />
            </div>
            <div>
              <Label className="text-xs">Email Address</Label>
              <Input value={email} onChange={(e) => setEmail(e.target.value)} disabled={!!editing} className="mt-1 h-9 text-xs" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Role</Label>
                <Select value={role} onValueChange={handleRoleChange}>
                  <SelectTrigger className="mt-1 h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ROLES.map((r) => <SelectItem key={r} value={r} className="text-xs">{r}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {editing && (
                <div>
                  <Label className="text-xs">Account Status</Label>
                  <Select value={status} onValueChange={setStatus}>
                    <SelectTrigger className="mt-1 h-9 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Active" className="text-xs">Active</SelectItem>
                      <SelectItem value="Inactive" className="text-xs">Inactive</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            <div className="space-y-2 pt-2">
              <Label className="text-xs">Granular Permissions</Label>
              <div className="grid grid-cols-2 gap-2 border rounded-xl p-3 max-h-48 overflow-y-auto">
                {ALL_PERMISSIONS.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 cursor-pointer">
                    <Checkbox checked={permissions.includes(p.id)} onCheckedChange={() => togglePerm(p.id)} />
                    <span className="text-[11px]">{p.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button size="sm" disabled={saving} onClick={handleSave} className="bg-violet-600 hover:bg-violet-700 text-white">
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />}
              Save Staff
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
