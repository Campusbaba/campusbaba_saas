"use client";
import {
    CircleCheckIcon,
    InfoIcon,
    Loader2Icon,
    OctagonXIcon,
    TriangleAlertIcon,
} from "lucide-react";
import { useTheme } from "next-themes";
import { isDarkTheme } from "@/lib/themes";
import { Toaster as Sonner, type ToasterProps } from "sonner";

export function CustomToast(props: ToasterProps) {
    const { theme } = useTheme();

    return (
        <Sonner
            theme={isDarkTheme(theme) ? "dark" : "light"}
            className="toaster group"
            icons={{
                success: <CircleCheckIcon className="size-4" />,
                info: <InfoIcon className="size-4" />,
                warning: <TriangleAlertIcon className="size-4" />,
                error: <OctagonXIcon className="size-4" />,
                loading: <Loader2Icon className="size-4 animate-spin" />,
            }}
            toastOptions={{
                classNames: {
                    toast: "rounded-lg border shadow-md text-sm font-medium px-4 py-3 flex items-center gap-3",
                    success: "bg-white text-foreground border-border",
                    info: "bg-white text-foreground border-border",
                    warning: "bg-white text-warning border-warning/30",
                    error: "!bg-danger !text-white !border-danger",
                    loading: "bg-white text-foreground border-border",
                    icon: "shrink-0",
                },
            }}
            style={
                {
                    "--border-radius": "var(--radius)",
                } as React.CSSProperties
            }
            {...props}
        />
    );
}
