import './style.css';

export const metadata = { title: 'Анкета и задания' };

export default function Layout({children}) {
  return <html lang="ru"><body>{children}</body></html>;
}
