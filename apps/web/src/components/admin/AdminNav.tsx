"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface NavLink {
  href: string;
  label: string;
  external?: boolean;
}

export function AdminNav({ links, label }: { links: NavLink[]; label: string }) {
  const path = usePathname();
  return (
    <nav className="adm-nav" aria-label={label}>
      {links.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          aria-current={path === l.href ? "page" : undefined}
          {...(l.external && { target: "_blank", rel: "noopener" })}
        >
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
