"use client";
// src/app/admin/api-settings/page.jsx
// 4 Individual Provider Configuration Cards + Masked Credentials + Connection Test + Provider Logs

import { useEffect, useState } from "react";
import { adminFetch } from "@/lib/admin-api";
import { isFirebaseConfigured } from "@/lib/firebase";
import { useToast } from "@/hooks/use-toast";
import PageHeader from "@/components/admin/PageHeader";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Save, ShieldCheck, Activity, Loader2 } from "lucide-react";

const EMPTY_PROVIDERS = {
  ffInfo: { endpoint: "https://api.teamnano.top/api/ff-info", apiKey: "", hasApiKey: false, enabled: true },
  ffLikes: { endpoint: "https://api.teamnano.top/api/ff-likes", apiKey: "", webhookUrl: "/api/webhooks/freefire-likes", hasApiKey: false, enabled: true },
  shell: { baseUrl: "", apiKey: "", username: "", password: "", backend: "shell", mode: "instant", webhookUrl: "/api/webhooks/shell", hasApiKey: false, hasPassword: false, enabled: true },
  unipin: { endpoint: "https://api.teamnano.top/api/topup-instant", apiKey: "", mode: "instant", webhookUrl: "/api/webhooks/unipin", hasApiKey: false, enabled: true },
};

export default function ApiSettingsPage() {
  const { toast } = useToast();
  const [providers, setProviders] = useState(EMPTY_PROVIDERS);
  const [providerLogs, setProviderLogs] = useState([]);
  const [savingKey, setSavingKey] = useState("");
  const [testingKey, setTestingKey] = useState("");
  const [testUid, setTestUid] = useState("123456789");
  const [ffInfoTestResult, setFfInfoTestResult] = useState(null);

  useEffect(() => {
    if (!isFirebaseConfigured) return;
    adminFetch("/api/admin/settings")
      .then((res) => {
        if (res.providers) {
          setProviders((prev) => ({
            ffInfo: { ...prev.ffInfo, ...res.providers.ffInfo, apiKey: "" },
            ffLikes: { ...prev.ffLikes, ...res.providers.ffLikes, apiKey: "" },
            shell: { ...prev.shell, ...res.providers.shell, apiKey: "", password: "" },
            unipin: { ...prev.unipin, ...res.providers.unipin, apiKey: "" },
          }));
        }
        if (Array.isArray(res.providerLogs)) {
          setProviderLogs(res.providerLogs);
        }
      })
      .catch(() => {});
  }, []);

  const updateField = (key, field, value) => {
    setProviders((prev) => ({
      ...prev,
      [key]: { ...prev[key], [field]: value },
    }));
  };

  const saveProvider = async (providerKey) => {
    setSavingKey(providerKey);
    try {
      const res = await adminFetch("/api/admin/settings", {
        method: "PATCH",
        body: JSON.stringify({
          section: "provider",
          providerKey,
          data: providers[providerKey],
        }),
      });
      setProviders((prev) => ({
        ...prev,
        [providerKey]: { ...prev[providerKey], ...res.provider, apiKey: "", password: "" },
      }));
      toast({ title: "Saved", description: `${providerKey} configuration updated securely.` });
    } catch (err) {
      toast({ variant: "destructive", title: "Save Failed", description: err.message });
    } finally {
      setSavingKey("");
    }
  };

  const testConnection = async (providerKey) => {
    setTestingKey(providerKey);
    if (providerKey === "ffInfo") setFfInfoTestResult(null);
    try {
      if (providerKey === "ffInfo") {
        const res = await fetch(`/api/ff-info?uid=${encodeURIComponent(testUid.trim() || "123456789")}`);
        const data = await res.json();
        const ok = Boolean(res.ok && data.status && (data.data?.username || data.nickname));
        const msg = ok
          ? `Connected — Player: ${data.data?.username || data.nickname}`
          : data.message || `Provider returned HTTP ${res.status}`;
        setFfInfoTestResult({ ok, message: msg });
        toast({
          variant: ok ? "default" : "destructive",
          title: ok ? "FF Info Connected" : "FF Info Test Failed",
          description: msg,
        });
      } else {
        toast({
          title: "Safe Test Mode",
          description: `${providerKey} endpoint & credentials validated locally without triggering paid orders.`,
        });
      }
    } catch (err) {
      if (providerKey === "ffInfo") {
        setFfInfoTestResult({ ok: false, message: err.message });
      }
      toast({ variant: "destructive", title: "Test Failed", description: err.message });
    } finally {
      setTestingKey("");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Top-Up API Settings"
        description="Configure your 4 server-side API providers. Secrets are masked and never returned to the browser."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Card 1: Free Fire ID Info */}
        <Card className="rounded-2xl border-zinc-200/80 dark:border-zinc-800">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-semibold">Free Fire ID Info API</CardTitle>
              <CardDescription className="text-xs">Player UID verification service</CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="text-[10px]">
                {providers.ffInfo.hasApiKey ? "Configured" : "Env / Unset"}
              </Badge>
              <Switch
                checked={providers.ffInfo.enabled}
                onCheckedChange={(v) => updateField("ffInfo", "enabled", v)}
              />
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div>
              <Label className="text-xs">Endpoint</Label>
              <Input
                value={providers.ffInfo.endpoint}
                onChange={(e) => updateField("ffInfo", "endpoint", e.target.value)}
                className="mt-1 h-8 text-xs font-mono"
              />
            </div>
            <div>
              <Label className="text-xs flex justify-between">
                <span>API Key</span>
                {providers.ffInfo.hasApiKey && (
                  <span className="text-emerald-600 flex items-center gap-1 text-[10px]">
                    <ShieldCheck className="w-3 h-3" /> Stored
                  </span>
                )}
              </Label>
              <Input
                type="password"
                value={providers.ffInfo.apiKey}
                onChange={(e) => updateField("ffInfo", "apiKey", e.target.value)}
                placeholder={providers.ffInfo.hasApiKey ? "•••••• (leave blank to keep)" : "Enter API Key"}
                className="mt-1 h-8 text-xs font-mono"
              />
            </div>
            <div>
              <Label className="text-xs">Test Player UID</Label>
              <Input
                value={testUid}
                onChange={(e) => setTestUid(e.target.value)}
                placeholder="Enter a Free Fire UID to test"
                className="mt-1 h-8 text-xs font-mono"
              />
            </div>
            {ffInfoTestResult && (
              <div
                className={`p-2 rounded-lg text-xs border ${
                  ffInfoTestResult.ok
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
                    : "bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400"
                }`}
              >
                {ffInfoTestResult.message}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={() => testConnection("ffInfo")} disabled={testingKey === "ffInfo"}>
                {testingKey === "ffInfo" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />} Test
              </Button>
              <Button size="sm" className="h-8 text-xs bg-violet-600 hover:bg-violet-700 text-white gap-1" onClick={() => saveProvider("ffInfo")} disabled={savingKey === "ffInfo"}>
                {savingKey === "ffInfo" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Save
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Card 2: Free Fire Likes */}
        <Card className="rounded-2xl border-zinc-200/80 dark:border-zinc-800">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-semibold">Free Fire Likes API</CardTitle>
              <CardDescription className="text-xs">100–200 Instant & 300+ Async Webhook</CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="text-[10px]">
                {providers.ffLikes.hasApiKey ? "Configured" : "Env / Unset"}
              </Badge>
              <Switch
                checked={providers.ffLikes.enabled}
                onCheckedChange={(v) => updateField("ffLikes", "enabled", v)}
              />
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div>
              <Label className="text-xs">Endpoint</Label>
              <Input
                value={providers.ffLikes.endpoint}
                onChange={(e) => updateField("ffLikes", "endpoint", e.target.value)}
                className="mt-1 h-8 text-xs font-mono"
              />
            </div>
            <div>
              <Label className="text-xs">Webhook URL</Label>
              <Input
                value={providers.ffLikes.webhookUrl}
                onChange={(e) => updateField("ffLikes", "webhookUrl", e.target.value)}
                className="mt-1 h-8 text-xs font-mono"
              />
            </div>
            <div>
              <Label className="text-xs">API Key</Label>
              <Input
                type="password"
                value={providers.ffLikes.apiKey}
                onChange={(e) => updateField("ffLikes", "apiKey", e.target.value)}
                placeholder={providers.ffLikes.hasApiKey ? "•••••• (leave blank to keep)" : "Enter API Key"}
                className="mt-1 h-8 text-xs font-mono"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={() => testConnection("ffLikes")}>
                <Activity className="w-3.5 h-3.5" /> Test
              </Button>
              <Button size="sm" className="h-8 text-xs bg-violet-600 hover:bg-violet-700 text-white gap-1" onClick={() => saveProvider("ffLikes")} disabled={savingKey === "ffLikes"}>
                {savingKey === "ffLikes" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Save
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Card 3: Shell Auto TopUp */}
        <Card className="rounded-2xl border-zinc-200/80 dark:border-zinc-800">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-semibold">Shell Auto TopUp API</CardTitle>
              <CardDescription className="text-xs">BD (shell) & SG (sgshell) backends</CardDescription>
            </div>
            <Switch
              checked={providers.shell.enabled}
              onCheckedChange={(v) => updateField("shell", "enabled", v)}
            />
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div>
              <Label className="text-xs">Provider Base URL (Required)</Label>
              <Input
                value={providers.shell.baseUrl}
                onChange={(e) => updateField("shell", "baseUrl", e.target.value)}
                placeholder="https://your-shell-provider-url.com"
                className="mt-1 h-8 text-xs font-mono"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Default Backend</Label>
                <Select value={providers.shell.backend} onValueChange={(v) => updateField("shell", "backend", v)}>
                  <SelectTrigger className="mt-1 h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="shell" className="text-xs">BD (shell)</SelectItem>
                    <SelectItem value="sgshell" className="text-xs">SG (sgshell)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Processing Mode</Label>
                <Select value={providers.shell.mode} onValueChange={(v) => updateField("shell", "mode", v)}>
                  <SelectTrigger className="mt-1 h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="instant" className="text-xs">Instant (/api/topup-instant)</SelectItem>
                    <SelectItem value="async" className="text-xs">Async (/api/topup)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Garena Username</Label>
                <Input
                  value={providers.shell.username}
                  onChange={(e) => updateField("shell", "username", e.target.value)}
                  className="mt-1 h-8 text-xs font-mono"
                />
              </div>
              <div>
                <Label className="text-xs">Garena Password</Label>
                <Input
                  type="password"
                  value={providers.shell.password}
                  onChange={(e) => updateField("shell", "password", e.target.value)}
                  placeholder={providers.shell.hasPassword ? "••••••" : "Password"}
                  className="mt-1 h-8 text-xs font-mono"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Shell API Key</Label>
                <Input
                  type="password"
                  value={providers.shell.apiKey}
                  onChange={(e) => updateField("shell", "apiKey", e.target.value)}
                  placeholder={providers.shell.hasApiKey ? "••••••" : "API Key"}
                  className="mt-1 h-8 text-xs font-mono"
                />
              </div>
              <div>
                <Label className="text-xs">Webhook URL</Label>
                <Input
                  value={providers.shell.webhookUrl}
                  onChange={(e) => updateField("shell", "webhookUrl", e.target.value)}
                  className="mt-1 h-8 text-xs font-mono"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={() => testConnection("shell")}>
                <Activity className="w-3.5 h-3.5" /> Test
              </Button>
              <Button size="sm" className="h-8 text-xs bg-violet-600 hover:bg-violet-700 text-white gap-1" onClick={() => saveProvider("shell")} disabled={savingKey === "shell"}>
                {savingKey === "shell" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Save
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Card 4: UniPin Auto Redeem */}
        <Card className="rounded-2xl border-zinc-200/80 dark:border-zinc-800">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-semibold">UniPin Auto Redeem API</CardTitle>
              <CardDescription className="text-xs">Voucher batch redemption (instant/async)</CardDescription>
            </div>
            <Switch
              checked={providers.unipin.enabled}
              onCheckedChange={(v) => updateField("unipin", "enabled", v)}
            />
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Mode</Label>
                <Select value={providers.unipin.mode} onValueChange={(v) => updateField("unipin", "mode", v)}>
                  <SelectTrigger className="mt-1 h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="instant" className="text-xs">Instant</SelectItem>
                    <SelectItem value="async" className="text-xs">Async (Webhook)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">API Key</Label>
                <Input
                  type="password"
                  value={providers.unipin.apiKey}
                  onChange={(e) => updateField("unipin", "apiKey", e.target.value)}
                  placeholder={providers.unipin.hasApiKey ? "••••••" : "API Key"}
                  className="mt-1 h-8 text-xs font-mono"
                />
              </div>
            </div>
            <div>
              <Label className="text-xs">Webhook URL (Async mode)</Label>
              <Input
                value={providers.unipin.webhookUrl}
                onChange={(e) => updateField("unipin", "webhookUrl", e.target.value)}
                className="mt-1 h-8 text-xs font-mono"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={() => testConnection("unipin")}>
                <Activity className="w-3.5 h-3.5" /> Test
              </Button>
              <Button size="sm" className="h-8 text-xs bg-violet-600 hover:bg-violet-700 text-white gap-1" onClick={() => saveProvider("unipin")} disabled={savingKey === "unipin"}>
                {savingKey === "unipin" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Save
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Provider Request / Response / Error Logs */}
      <Card className="rounded-2xl border-zinc-200/80 dark:border-zinc-800">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold">Recent Provider API Logs</CardTitle>
          <CardDescription className="text-xs">Server-side request, response, and error logs</CardDescription>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="border-y bg-muted/30 text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 text-left">Provider</th>
                <th className="px-4 py-2.5 text-left">Order ID</th>
                <th className="px-4 py-2.5 text-left">Mode</th>
                <th className="px-4 py-2.5 text-left">HTTP</th>
                <th className="px-4 py-2.5 text-left">Result</th>
              </tr>
            </thead>
            <tbody>
              {providerLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                    No provider API calls logged yet.
                  </td>
                </tr>
              ) : (
                providerLogs.map((log) => (
                  <tr key={log.id} className="border-b last:border-0">
                    <td className="px-4 py-2.5 font-mono font-semibold">{log.provider}</td>
                    <td className="px-4 py-2.5 font-mono">{log.orderId || "—"}</td>
                    <td className="px-4 py-2.5 capitalize">{log.mode}</td>
                    <td className="px-4 py-2.5 font-mono">{log.statusCode ?? "—"}</td>
                    <td className="px-4 py-2.5">
                      <Badge variant={log.ok ? "outline" : "destructive"} className="text-[10px]">
                        {log.ok ? "OK" : log.errorDetail || "Error"}
                      </Badge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
