/** "Developed by" credit, shown in the sidebar and on the unlock screen. */
export function DevCredit({ compact = false }: { compact?: boolean }) {
  const links: Array<{ href: string; label: string }> = [
    { href: 'mailto:akshaybkn@gmail.com', label: '✉ akshaybkn@gmail.com' },
    { href: 'https://wa.me/919929089598', label: 'WhatsApp +91 99290 89598' },
    { href: 'https://www.linkedin.com/in/akshaydaiya/', label: 'LinkedIn' },
    { href: 'https://catool.co.in', label: 'catool.co.in' },
    { href: 'https://theregisteredvaluer.com', label: 'theregisteredvaluer.com' },
  ];
  return (
    <div className={`dev-credit${compact ? ' dev-credit-compact' : ''}`}>
      <div className="dev-credit-label">Developed by</div>
      <div className="dev-credit-name">CA Akshay Daiya</div>
      <div className="dev-credit-links">
        {links.map(l => (
          <a key={l.href} href={l.href} target="_blank" rel="noreferrer" className="dev-credit-link">{l.label}</a>
        ))}
      </div>
    </div>
  );
}
