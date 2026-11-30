"use client";

import type { ReactNode } from "react";

import { SidebarLayout } from "@/components/sidebar-layout";
import { PushNotificationBanner } from "@/components/bidan/push-notification-banner";

import { LayoutDashboard, Users, Activity, UserCog } from "lucide-react";

const bidanNavigation = [
  { href: "/bidan/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/bidan/master-warga", label: "Master Warga", icon: Users },
  { href: "/bidan/layanan", label: "Layanan", icon: Activity },
  { href: "/bidan/user", label: "User", icon: UserCog }
];

export default function BidanLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <>
      <SidebarLayout items={bidanNavigation} title="Bidan">
        {children}
      </SidebarLayout>
      <PushNotificationBanner />
    </>
  );
}
