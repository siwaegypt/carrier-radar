import React, { useMemo, useState } from 'react';
import { Callout, Closing, Facts, FileCard, Group, Header } from '@instinct/files';
import { ROWS, Carrier } from './data';

const STATES = Array.from(new Set(ROWS.map((r) => r.state))).sort();

const FLAGS: { id: string; label: string }[] = [
    { id: 'site', label: 'عندهم موقع' },
    { id: 'nosite', label: 'بدون موقع' },
    { id: 'free', label: 'إيميل مجاني' },
    { id: 'avail', label: 'دومين متاح' },
    { id: 'dupe', label: 'اسم مكرر' },
    { id: 'blocked', label: 'الفهرسة ممنوعة' },
];

function fmtDate(v: string) {
    if (!v || v.length !== 8) return v;
    return `${v.slice(6, 8)}/${v.slice(4, 6)}/${v.slice(0, 4)}`;
}

const KIND_LABEL: Record<string, string> = {
    'legal:full': 'الاسم كامل',
    'legal:core': 'بدون كلمات الوصف',
    'legal:hyphen': 'بشرطة',
    'legal:core+llc': 'الاسم + llc',
    'legal:first2': 'أول كلمتين',
    'legal:core-first2': 'أول كلمتين مختصر',
    'legal:acronym': 'المختصر',
    'dba:full': 'اسم الشهرة',
    'dba:core': 'شهرة بدون وصف',
    'dba:hyphen': 'شهرة بشرطة',
    'dba:core+llc': 'شهرة + llc',
    'existing:dehyphen': 'النضيف بدون شرطة',
    'existing:deprefix': 'بدون بريفكس',
    'existing:desuffix': 'بدون لاحقة',
    'existing:detrail': 'بدون أرقام',
    'existing:email': 'دومين الإيميل',
};

const REASON: Record<string, string> = {
    'no blocking signal': 'مسموح، مفيش إشارة منع',
    'meta robots noindex': 'noindex في الصفحة',
    'x-robots-tag noindex': 'noindex في الهيدر',
    'robots.txt disallow /': 'robots.txt مانع الكل',
};

function fmtPhone(v: string) {
    const d = (v || '').replace(/\D/g, '');
    if (d.length !== 10) return v;
    return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

function matches(c: Carrier, flags: string[]) {
    return flags.every((f) => {
        if (f === 'site') return !!c.site;
        if (f === 'nosite') return !c.site;
        if (f === 'free') return c.emailKind === 'free';
        if (f === 'avail') return c.avail.length > 0;
        if (f === 'dupe') return c.dupeCount > 0;
        if (f === 'blocked') return !!c.site && c.site.index === 'blocked';
        return true;
    });
}

function Card({ c }: { c: Carrier }) {
    const own = c.emailKind === 'own';
    return <article className="cr-card">
        <div className="cr-head">
            <h3 className="cr-name">{c.name}</h3>
            <span className="cr-dot">USDOT {c.dot}</span>
        </div>
        {c.dba ? <p className="cr-dba">DBA {c.dba}</p> : null}
        <p className="cr-meta">
            {c.city}, {c.state} · {c.pu || '?'} شاحنة · {c.drv || '?'} سائق · سُجّل {fmtDate(c.add)}
        </p>
        <div className="cr-contacts">
            <a className="cr-tel" href={`tel:${c.phone}`} dir="ltr">{fmtPhone(c.phone)}</a>
            <a className="cr-mail" href={`mailto:${c.email}`} dir="ltr">{c.email}</a>
            <span className={own ? 'cr-badge cr-badge-own' : 'cr-badge cr-badge-free'}>{own ? 'دومين خاص' : 'إيميل مجاني'}</span>
        </div>
        <div className="cr-row">
            <span className="cr-label">الموقع</span>
            {c.site
                ? <>
                    <a className="cr-site" href={`https://${c.site.domain}`} target="_blank" rel="noreferrer" dir="ltr">{c.site.domain}</a>
                    <span className={c.site.index === 'allowed' ? 'cr-badge cr-badge-ok' : 'cr-badge cr-badge-bad'}>
                        {c.site.index === 'allowed' ? 'الفهرسة مسموحة' : 'الفهرسة ممنوعة'}
                    </span>
                    <span className="cr-note">{REASON[c.site.reason] || c.site.reason} · {c.site.words} كلمة · خريطة الموقع {c.site.sitemap} صفحة</span>
                </>
                : <span className="cr-note">لا يوجد موقع بالاسم</span>}
        </div>
        <div className="cr-row">
            <span className="cr-label">.com متاح</span>
            {c.avail.length
                ? c.avail.map((d) => <span key={d.d} className="cr-chip-ok"><span className="cr-kind">{KIND_LABEL[d.k] || d.k}</span><b dir="ltr">{d.d}</b></span>)
                : <span className="cr-note">لا اسم متاح من المجرَّب</span>}
        </div>
        {c.taken.length ? <div className="cr-row">
            <span className="cr-label">محجوز</span>
            {c.taken.map((d) => <span key={d} className="cr-chip-no" dir="ltr">{d}</span>)}
        </div> : null}
        {c.dupeCount ? <div className="cr-row">
            <span className="cr-label">اسم مشابه</span>
            <span className="cr-note">{c.dupeCount} ناقل في FMCSA، منها {c.dupes.map((x) => `${x.n} (${x.c} ${x.s})`).join(' · ')}</span>
        </div> : null}
    </article>;
}

export function App() {
    const [state, setState] = useState<string>('all');
    const [flags, setFlags] = useState<string[]>([]);

    const shown = useMemo(
        () => ROWS.filter((r) => (state === 'all' || r.state === state) && matches(r, flags)),
        [state, flags],
    );

    const toggle = (id: string) =>
        setFlags((cur) => (cur.includes(id) ? cur.filter((f) => f !== id) : [...cur, id]));

    const withSite = ROWS.filter((r) => r.site).length;
    const freeMail = ROWS.filter((r) => r.emailKind === 'free').length;
    const withAvail = ROWS.filter((r) => r.avail.length > 0).length;
    const withDupe = ROWS.filter((r) => r.dupeCount > 0).length;

    return <FileCard>
        <Header
            title="أحدث 40 ناقل مسجّل"
            fact={`${ROWS.length} ناقل · 2-7 ديسمبر 2026`}
            intro="كل صف رقم USDOT جديد من ملف FMCSA، مع قنوات التواصل، والموقع وفحص الفهرسة، وتوفر الدومين، وتكرار الاسم داخل القاعدة. كل الأرقام من فحص فعلي، مش تقديرات."
        />
        <Group label="الملخص">
            <Facts items={[
                { label: 'ناقلين في الدفعة', value: String(ROWS.length) },
                { label: 'عندهم موقع شغال', value: `${withSite}` },
                { label: 'إيميل مجاني', value: `${freeMail}` },
                { label: 'فيه دومين .com متاح', value: `${withAvail}` },
                { label: 'اسمهم متكرر', value: `${withDupe}` },
            ]} />
        </Group>
        <Group label="الفلترة" heading>
            <div className="cr-filters">
                <div className="cr-chips" role="group" aria-label="الولاية">
                    <button type="button" className={state === 'all' ? 'cr-chip cr-chip-on' : 'cr-chip'} onClick={() => setState('all')}>كل الولايات</button>
                    {STATES.map((s) => <button key={s} type="button" className={state === s ? 'cr-chip cr-chip-on' : 'cr-chip'} onClick={() => setState(s)}>{s}</button>)}
                </div>
                <div className="cr-chips" role="group" aria-label="الخصائص">
                    {FLAGS.map((f) => <button key={f.id} type="button" className={flags.includes(f.id) ? 'cr-chip cr-chip-on' : 'cr-chip'} onClick={() => toggle(f.id)}>{f.label}</button>)}
                </div>
                <p className="cr-count">
                    ظاهر {shown.length} من {ROWS.length}
                    {(flags.length || state !== 'all') ? <button type="button" className="cr-reset" onClick={() => { setFlags([]); setState('all'); }}>مسح الفلتر</button> : null}
                </p>
            </div>
        </Group>
        <Group label="الناقلون" heading>
            {shown.length ? <div className="cr-list">{shown.map((c) => <Card key={c.dot} c={c} />)}</div>
                : <Callout title="مفيش نتائج" tone="warning">جرّب تشيل فلتر أو تغيّر الولاية.</Callout>}
        </Group>
        <Callout title="الخرائط: مش داخلة" tone="warning">
            OpenStreetMap رجّع صفر نتيجة من 40 ناقل، فتغطيته هنا مش مفيدة. جوجل وفيس بوك محتاجين مفتاح مدفوع، فمش بنعرضهم.
        </Callout>
        <Closing>
            البيانات من ملف FMCSA (تحديث 9 ديسمبر 06:56 UTC). الدومين من RDAP الرسمي. الفهرسة من robots.txt ووسم الصفحة نفسها، مش من جوجل.
        </Closing>
    </FileCard>;
}
