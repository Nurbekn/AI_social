function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

export function OfficeReport({ value }: { value: unknown }) {
  const item = record(value);
  const report = record(item?.evidence) ?? item;
  if (!report || typeof report.generatedAt !== 'string' || !Array.isArray(report.recommendations)) return null;

  const sections = [
    ['Rejalashtirilgan ishlar', report.planned, 'description'],
    ['Bajarilgan ishlar', report.completed, 'description'],
    ['Taqvim', report.jobs, 'kind'],
    ['Yangi imkoniyatlar', report.opportunities, 'topic'],
    ['Qoralamalar', report.drafts, 'topic'],
    ['Kreativ loyihalar', report.assets, 'title'],
    ['Muammolar', report.issues, 'description'],
    ['Provayderlar', report.providers, 'provider'],
    ['Tavsiyalar', report.recommendations, 'recommendation'],
    ['Tajriba takliflari', report.experiments, 'hypothesis'],
  ] as const;

  const measurements = Array.isArray(report.metrics) ? report.metrics.flatMap(value => {
    const item = record(value);
    if (!item || typeof item.topic !== 'string') return [];
    const metrics = [
      ['ko‘rish', item.views], ['reaksiya', item.reactions],
      ['izoh', item.comments], ['ulashish', item.shares],
    ].flatMap(([label, count]) => typeof count === 'number' ? [`${count} ${label}`] : []);
    return metrics.length ? [{ topic: item.topic, platform: item.platform, metrics }] : [];
  }) : [];

  return <div className="office-report">
    {measurements.length > 0 && <section>
      <h3>O‘lchangan post natijalari</h3>
      <ul>{measurements.slice(0, 8).map((item, index) =>
        <li key={index}>{item.topic} · {String(item.platform)} · {item.metrics.join(' · ')}</li>)}</ul>
    </section>}
    {typeof report.approvalCount === 'number' && <p>Tasdiqlash kutilmoqda · {report.approvalCount}</p>}
    {typeof report.feedbackRecords === 'number' && <p>Auditoriya yozuvlari · {report.feedbackRecords}</p>}
    {sections.map(([title, source, field]) => {
      const entries = Array.isArray(source) ? source.slice(0, 8).flatMap((entry: unknown) => {
        if (typeof entry === 'string') return [entry];
        const details = record(entry);
        const label = details?.[field];
        if (typeof label !== 'string') return [];
        const note = details?.detail ?? details?.measurement ?? details?.status;
        return [typeof note === 'string' ? label + ' · ' + note : label];
      }) : [];
      return entries.length > 0 && <section key={title}>
        <h3>{title}</h3>
        <ul>{entries.map((entry, index) => <li key={index}>{entry}</li>)}</ul>
      </section>;
    })}
  </div>;
}
