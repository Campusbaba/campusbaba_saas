"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Lock, Mail, ArrowRight, Sun, Moon, KeyRound } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { loginSuperAdmin } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [needsOtp, setNeedsOtp] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // The session is an httpOnly cookie set by the API; nothing is stored in the browser.
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const result = await loginSuperAdmin(email, password, needsOtp ? otp : undefined);
      if (result.success) {
        router.push(result.data.restricted ? "/account/security" : "/dashboard");
      }
    } catch (err: any) {
      const code = err.response?.data?.code;
      if (code === "MFA_REQUIRED") {
        setNeedsOtp(true);
        setError("");
      } else {
        setError(err.response?.data?.message || "Invalid credentials");
        if (code === "MFA_INVALID") setOtp("");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-background text-foreground flex flex-col justify-between p-6">
      {/* Top Bar */}
      <header className="flex items-center justify-between max-w-6xl w-full mx-auto">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-md bg-primary text-primary-foreground flex items-center justify-center font-mono text-xs font-bold">
            CB
          </div>
          <div>
            <span className="text-sm font-semibold tracking-tight">
              CampusBaba
            </span>
            <Badge
              variant="outline"
              className="ml-2 text-[10px] font-mono uppercase"
            >
              RMS Control Plane
            </Badge>
          </div>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          className="h-8 px-2.5 text-xs font-mono"
        >
          {theme === "dark" ? (
            <>
              <Sun className="h-3.5 w-3.5 mr-1.5" />
              White Theme
            </>
          ) : (
            <>
              <Moon className="h-3.5 w-3.5 mr-1.5" />
              Black Theme
            </>
          )}
        </Button>
      </header>

      {/* Main Login Card */}
      <main className="flex-1 flex items-center justify-center py-8">
        <Card className="w-full max-w-[400px] border-border bg-card shadow-none">
          <CardHeader className="space-y-1.5 pb-4">
            <CardTitle className="text-xl font-semibold tracking-tight">
              SuperAdmin Authentication
            </CardTitle>
            <CardDescription className="text-xs text-muted-foreground">
              Enter your root platform credentials to access the multi-tenant
              governance & BI console.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <form onSubmit={handleLogin} className="space-y-4">
              {error && (
                <div className="border border-destructive/40 bg-destructive/10 text-destructive px-3 py-2 rounded-md text-xs font-mono">
                  {error}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="email" className="text-xs">
                  Email Address
                </Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    id="email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="username"
                    placeholder="you@campusbaba.com"
                    className="pl-9 h-9 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password" className="text-xs">
                  Password
                </Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    id="password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    placeholder="••••••••••••"
                    className="pl-9 h-9 text-xs font-mono"
                  />
                </div>
              </div>

              {needsOtp && (
                <div className="space-y-1.5">
                  <Label htmlFor="otp" className="text-xs">
                    Authenticator code
                  </Label>
                  <div className="relative">
                    <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      id="otp"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      autoFocus
                      required
                      maxLength={6}
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                      placeholder="6-digit code"
                      className="pl-9 h-9 text-xs font-mono tracking-[0.3em]"
                    />
                  </div>
                </div>
              )}

              <Button
                type="submit"
                disabled={loading}
                className="w-full h-9 text-xs font-medium"
              >
                {loading ? (
                  "Authenticating..."
                ) : (
                  <>
                    Sign In to Console
                    <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
                  </>
                )}
              </Button>
            </form>

          </CardContent>

          <CardFooter className="border-t border-border/60 pt-4 flex items-center justify-between text-[11px] text-muted-foreground">
            <span>PostgreSQL 16 + RLS</span>
            <span className="font-mono">v2.0 Monochrome</span>
          </CardFooter>
        </Card>
      </main>

      <footer className="text-center text-[11px] text-muted-foreground font-mono">
        CampusBaba SaaS Infrastructure &middot; Zero-Code Governance Plane
      </footer>
    </div>
  );
}
