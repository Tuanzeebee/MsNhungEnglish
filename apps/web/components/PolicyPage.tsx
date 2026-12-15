import { SITE } from '@/lib/site';

// Policy page skeleton. The [...] parts must be written by the owner (and checked by a lawyer)
// before notifying Bộ Công Thương. See the bct-compliance skill.
export function PolicyPage({
  title,
  sections,
}: {
  title: string;
  sections: { h: string; p: string[] }[];
}) {
  return (
    <section className="px-4 py-12">
      <article className="mx-auto max-w-[820px]">
        <h1 className="text-[30px] sm:text-[36px] font-extrabold text-brand-ink">{title}</h1>
        <p className="mt-4 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[13px] p-3">
          <b>Bản nháp:</b> các phần trong dấu [...] cần chủ trung tâm điền và luật sư rà soát trước
          khi đăng ký với Bộ Công Thương.
        </p>
        {sections.map((s, i) => (
          <div key={s.h} className="mt-8">
            <h2 className="text-[20px] font-bold text-brand-ink">
              {i + 1}. {s.h}
            </h2>
            {s.p.map((p) => (
              <p key={p} className="mt-3 text-[15px] leading-7 text-body">
                {p}
              </p>
            ))}
          </div>
        ))}
        <div className="mt-10 rounded-lg bg-brand-soft p-5 text-[14px] text-brand-ink space-y-1">
          <p className="font-bold">Liên hệ</p>
          <p>
            {SITE.company} · Mã số thuế: {SITE.taxCode}
          </p>
          <p>Địa chỉ: {SITE.address}</p>
          <p>
            Hotline: {SITE.hotline} · Email: {SITE.email}
          </p>
        </div>
      </article>
    </section>
  );
}
