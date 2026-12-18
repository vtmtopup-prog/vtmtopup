"use client";

import { usePathname } from "next/navigation";
import Navbar from "@/components/Navbar";
import BottomNav from "@/components/BottomNav";

export default function AppShell({ children }) {
  const pathname = usePathname();
  const isAdmin = pathname?.startsWith("/admin");
  const isAuthPage = pathname === "/login" || pathname === "/register";

  if (isAdmin) {
    return <>{children}</>;
  }

  return (
    <div className={isAuthPage ? "" : "pb-20"}>
      <Navbar />
      {children}
      <BottomNav />
    </div>
  );
}
