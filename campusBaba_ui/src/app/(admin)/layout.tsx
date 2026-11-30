import { AdminSidebar } from "@/components/layout/AdminSidebar";
import { SubscriptionBanner } from "@/components/layout/SubscriptionBanner";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
    return (
        <SidebarProvider>
            <AdminSidebar />
            <SidebarInset className="flex flex-col min-w-0 bg-background">
                <SubscriptionBanner>{children}</SubscriptionBanner>
            </SidebarInset>
        </SidebarProvider>
    );
}
