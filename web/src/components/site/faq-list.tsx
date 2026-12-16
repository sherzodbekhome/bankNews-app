import { JsonLd } from "./json-ld";

export type FaqItem = { question: string; answer: string };

// Savol-javoblar: <details> — JS siz ham ochiladi; FAQPage JSON-LD qidiruvda javoblarni ko'rsatishga yordam beradi
export function FaqList({ title, items }: { title: string; items: FaqItem[] }) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
  return (
    <section aria-labelledby="faq-title" className="rounded-2xl border border-line bg-surface shadow-card">
      <h2 id="faq-title" className="px-5 pt-5 text-base font-bold text-text">
        {title}
      </h2>
      <div className="divide-y divide-line px-5 pb-2">
        {items.map((item) => (
          <details key={item.question} className="group py-1">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-lg py-3 font-semibold text-text marker:hidden">
              {item.question}
              <span aria-hidden="true" className="shrink-0 text-muted transition group-open:rotate-45">
                +
              </span>
            </summary>
            <p className="pb-3 text-sm leading-relaxed text-muted">{item.answer}</p>
          </details>
        ))}
      </div>
      <JsonLd data={jsonLd} />
    </section>
  );
}
