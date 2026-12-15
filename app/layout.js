import './style.css';

export const metadata = { title: 'Исследование веб-форм' };

export default function Layout({children}) {
  return <html lang="ru"><body>{children}</body></html>;
}
