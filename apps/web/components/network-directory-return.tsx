"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, type RefObject, type ComponentProps, type ReactNode } from "react";
import { appRoutes } from "@/lib/routes";

type DirectoryVisit = { href: string; top: number; row?: { id: string; offset: number } };
const DirectoryReturn = createContext<{
  visit: DirectoryVisit | null;
  visitedProfile: RefObject<boolean>;
  remember: (visit: DirectoryVisit) => void;
} | null>(null);

export function NetworkDirectoryReturnProvider({ children }: { children: ReactNode }) {
  const [visit, remember] = useState<DirectoryVisit | null>(null);
  const pathname = usePathname();
  const visitedProfile = useRef(false);

  useEffect(() => {
    if (pathname === appRoutes.network.manage) visitedProfile.current = true;
    else if (pathname !== appRoutes.network.directory) {
      visitedProfile.current = false;
      remember(null);
    }
  }, [pathname]);

  return <DirectoryReturn.Provider value={{ visit, remember, visitedProfile }}>{children}</DirectoryReturn.Provider>;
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

// Results, the map and Next's hash scrolling can settle on different frames.
// Keep the original row in place until the user next interacts with the list.
export function RestoreNetworkDirectoryScroll() {
  const pathname = usePathname();
  const context = useContext(DirectoryReturn);
  const visit = context?.visit;
  const visitedProfile = context?.visitedProfile;
  useEffect(() => {
    if (pathname !== appRoutes.network.directory || !visit || !visitedProfile?.current) return;
    const main = document.getElementById("main-content");
    if (!main) return;

    const destination = new URL(visit.href, window.location.origin);
    let frame = 0;
    const listeners = new AbortController();
    const observer = new ResizeObserver(schedule);

    function restore() {
      if (!visit) return;
      if (window.location.href !== destination.href) {
        // A prefetched return to an initially deep-linked page can append its fragment twice.
        if (!destination.hash || window.location.href !== destination.href + destination.hash) return;
        window.history.replaceState(null, "", visit.href);
      }
      const row = visit.row && document.getElementById(visit.row.id);
      const top = row && visit.row ? window.scrollY + row.getBoundingClientRect().top - visit.row.offset : visit.top;
      if (Math.abs(window.scrollY - top) > 1) window.scrollTo({ top, behavior: "instant" });
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(restore);
    }
    function stop() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      listeners.abort();
    }

    observer.observe(main);
    window.addEventListener("scroll", schedule, { passive: true, signal: listeners.signal });
    for (const event of ["pointerdown", "wheel", "touchstart", "keydown"]) {
      window.addEventListener(event, stop, { capture: true, passive: true, signal: listeners.signal });
    }
    schedule();
    return stop;
  }, [pathname, visit, visitedProfile]);
  return null;
}
