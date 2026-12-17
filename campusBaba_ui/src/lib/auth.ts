import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";

const ROLE_HOME: Record<string, string> = {
  superadmin: "/admin/dashboard",
  admin: "/admin/dashboard",
  teacher: "/teacher/dashboard",
  student: "/student/dashboard",
  parent: "/parent/dashboard",
  employee: "/admin/dashboard",
};

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        tenantId: { label: "Tenant ID", type: "text" },
      },
      async authorize(credentials, req) {
        if (!credentials?.email || !credentials?.password) {
          throw new Error("Please enter email and password");
        }

        let tenantId = (credentials?.tenantId || "").trim().toLowerCase();
        if (!tenantId && req?.headers?.host) {
          const hostParts = req.headers.host.split(".");
          if (hostParts.length >= 3 && hostParts[0] !== "www") {
            tenantId = hostParts[0].split(":")[0];
          }
        }
        if (!tenantId) {
          tenantId = process.env.NEXT_PUBLIC_TENANT_ID || "demo";
        }

        try {
          const res = await fetch(
            `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api/v1"}/auth/login`,
            {
              method: "POST",
              body: JSON.stringify({
                email: credentials.email,
                password: credentials.password,
              }),
              headers: { 
                "Content-Type": "application/json",
                ...(tenantId && { "x-tenant-id": tenantId })
              },
            },
          );

          const data = await res.json();

          if (!res.ok || !data.success) {
            throw new Error(data.message || "Invalid credentials");
          }

          return {
            id: data.data.user.id,
            email: data.data.user.email,
            role: data.data.user.role,
            referenceId: data.data.user.referenceId,
            name: `${data.data.user.profile.firstName} ${data.data.user.profile.lastName}`,
            image: data.data.user.profile.profileImage,
            accessToken: data.data.token,
            profile: data.data.user.profile,
            tenantId,
          } as any;
        } catch (error: any) {
          throw new Error(error.message || "Authentication failed");
        }
      },
    }),
    // Platform support sessions: the RMS issues a 15-minute tenant token (read-only by default).
    CredentialsProvider({
      id: "support-session",
      name: "Support session",
      credentials: {
        token: { label: "Token", type: "text" },
        tenantId: { label: "Tenant ID", type: "text" },
      },
      async authorize(credentials) {
        const token = String(credentials?.token || "");
        const tenantId = String(credentials?.tenantId || "").trim().toLowerCase();
        if (!token || !tenantId) throw new Error("Support session link is incomplete");
        const res = await fetch(
          `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api/v1"}/auth/me`,
          { headers: { Authorization: `Bearer ${token}`, "x-tenant-id": tenantId } }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success || !data.data?.impersonatedBy) {
          throw new Error(data.message || "Support session is invalid or expired");
        }
        return {
          id: data.data.id,
          email: data.data.email,
          role: data.data.role,
          referenceId: data.data.referenceId,
          name: "Platform support",
          accessToken: token,
          profile: { firstName: "Platform", lastName: "Support" },
          tenantId,
          impersonationMode: data.data.impersonationMode || "read",
        } as any;
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.referenceId = user.referenceId;
        token.accessToken = user.accessToken;
        token.profile = user.profile;
        (token as any).tenantId = (user as any).tenantId;
        (token as any).impersonationMode = (user as any).impersonationMode || null;
      }
      if (trigger === "update" && session) {
        if (session.email) token.email = session.email;
        if (session.name) token.name = session.name;
        if (session.accessToken) token.accessToken = session.accessToken;
        if (session.profile) token.profile = session.profile;
        if ((session as any).tenantId) (token as any).tenantId = (session as any).tenantId;
      }
      return token;
    },
    async session({ session, token }) {
      if (token) {
        session.user.id = token.id as string;
        session.user.role = token.role as string;
        session.user.referenceId = token.referenceId as string;
        session.user.accessToken = token.accessToken as string;
        session.user.profile = token.profile as any;
        (session.user as any).tenantId = (token as any).tenantId as string | undefined;
        (session.user as any).impersonationMode = (token as any).impersonationMode || null;
      }
      return session;
    },
    async redirect({ url, baseUrl, token }: any) {
      // After sign-in, send user straight to their role dashboard
      const role = token?.role as string | undefined;
      if (role && ROLE_HOME[role]) {
        return `${baseUrl}${ROLE_HOME[role]}`;
      }
      // Honor explicit callback URLs that are on the same origin
      if (url.startsWith(baseUrl)) return url;
      if (url.startsWith("/")) return `${baseUrl}${url}`;
      return baseUrl;
    },
  },
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
    maxAge: 7 * 24 * 60 * 60, // 7 days
  },
  secret: process.env.NEXTAUTH_SECRET,
};
