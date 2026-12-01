"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { appRoutes } from "@/lib/routes";

type DirectoryVisit = { href: string; top: number; row?: { id: string; offset: number } };
const DirectoryReturn = createContext<{
  visit: DirectoryVisit | null;
  remember: (visit: DirectoryVisit) => void;
} | null>(null);

export function NetworkDirectoryReturnProvider({ children }: { children: ReactNode }) {
  const [visit, remember] = useState<DirectoryVisit | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    if (pathname !== appRoutes.network.manage && pathname !== appRoutes.network.directory) remember(null);
  }, [pathname]);

  return <DirectoryReturn.Provider value={{ visit, remember }}>{children}</DirectoryReturn.Provider>;
}

export function NetworkWorkspaceLink({ href, ...props }: Omit<ComponentProps<typeof Link>, "href" | "onNavigate"> & { href: string }) {
  const pathname = usePathname();
  const context = useContext(DirectoryReturn);
  const returnVisit = pathname === appRoutes.network.manage && href === appRoutes.network.directory
    ? context?.visit : null;

  return <Link {...props} href={returnVisit?.href ?? href} scroll={returnVisit ? false : props.scroll}
    onNavigate={() => {
      if (pathname === appRoutes.network.directory && href === appRoutes.network.manage) {
        const { pathname, search, hash } = window.location;
        const headerBottom = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
        const row = Array.from(document.querySelectorAll<HTMLElement>('article[id^="directory-company-"]'))
          .find(element => {
            const rect = element.getBoundingClientRect();
            return rect.bottom > headerBottom && rect.top < window.innerHeight;
          });
        context?.remember({
          href: pathname + search + hash,
          top: window.scrollY,
          row: row && { id: row.id, offset: row.getBoundingClientRect().top },
        });
      }
    }} />;
}

// The directory and its loading fallback share a URL. Restore after the results
// mount, including on browser Back, rather than scrolling the loading screen.
export function RestoreNetworkDirectoryScroll() {
  const visit = useContext(DirectoryReturn)?.visit;
  useEffect(() => {
    const { pathname, search, hash } = window.location;
    if (!visit || visit.href !== pathname + search + hash) return;
    const frame = requestAnimationFrame(() => {
      const row = visit.row && document.getElementById(visit.row.id);
      const top = row && visit.row ? window.scrollY + row.getBoundingClientRect().top - visit.row.offset : visit.top;
      window.scrollTo({ top, behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [visit]);
  return null;
}
