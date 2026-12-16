import Link from "next/link";
import type { ReactNode } from "react";
import { JsonLd } from "./json-ld";
import { absoluteUrl } from "./seo";

export type Crumb = { label: string; href: string };

// Sahifa boshi: "yo'l" (breadcrumbs, JSON-LD bilan), sarlavha, qisqa izoh va o'ng tomonda ixtiyoriy blok
export function PageIntro({
  crumbs,
  crumbsLabel,
  title,
  lead,
  aside,
  children,
}: {
  crumbs: Crumb[];
  crumbsLabel: string;
  title: ReactNode;
  lead?: ReactNode;
  aside?: ReactNode;
  children?: ReactNode;
}) {
  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.label,
      item: absoluteUrl(crumb.href),
    })),
  };
  return (
    <div className="border-b border-line bg-surface">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:py-8">
        {crumbs.length > 1 && (
          <nav aria-label={crumbsLabel} className="mb-3 text-sm text-muted">
            <ol className="flex flex-wrap items-center gap-1.5">
              {crumbs.map((crumb, index) => {
                const last = index === crumbs.length - 1;
                return (
                  <li key={crumb.href} className="flex items-center gap-1.5">
                    {last ? (
                      <span aria-current="page" className="font-medium text-text">
                        {crumb.label}
                      </span>
                    ) : (
                      <>
                        <Link href={crumb.href} className="hover:text-text hover:underline">
                          {crumb.label}
                        </Link>
                        <span aria-hidden="true">/</span>
                      </>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>
        )}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-text sm:text-3xl">{title}</h1>
            {lead && <p className="mt-2 max-w-3xl text-base text-muted">{lead}</p>}
          </div>
          {aside && <div className="shrink-0">{aside}</div>}
        </div>
        {children}
      </div>
      {crumbs.length > 1 && <JsonLd data={breadcrumbLd} />}
    </div>
  );
}

// Sahifa asosiy qismi uchun bir xil kenglik va chekinish
export function PageBody({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto max-w-7xl px-4 py-8 ${className}`}>{children}</div>;
}
