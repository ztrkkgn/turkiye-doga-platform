import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Sayfa bulunamadı',
};

export default function NotFound() {
  return (
    <article className="method-page not-found-page">
      <header>
        <span className="eyebrow">404 / KAYIT BULUNAMADI</span>
        <h1>Aradığınız sayfa <br/><em>bulunamadı.</em></h1>
        <p className="method-lead">
          Bağlantı değişmiş olabilir veya bu bölge için ayrı bir olay sayfası henüz yayımlanmamış olabilir.
          Türkiye haritasından ve kaynaklı olay arşivinden mevcut tüm kayıtlara ulaşabilirsiniz.
        </p>
      </header>
      <div className="not-found-actions">
        <Link className="primary-link" href="/">Türkiye haritasına dön <span>→</span></Link>
        <Link className="text-link" href="/#olaylar">Olay arşivini incele ↓</Link>
        <Link className="text-link" href="/metodoloji/">Yöntem ve kaynaklar ↗</Link>
      </div>
    </article>
  );
}
