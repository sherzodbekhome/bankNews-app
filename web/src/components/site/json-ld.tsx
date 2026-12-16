// Qidiruv tizimlari uchun tuzilgan ma'lumot (schema.org). "<" belgisi qochiriladi — matndagi
// bank nomi yoki savol ichida </script> bo'lsa ham sahifaga skript kirib qolmaydi (Next.js JSON-LD qo'llanmasi).
export function JsonLd({ data }: { data: Record<string, unknown> | Record<string, unknown>[] }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
