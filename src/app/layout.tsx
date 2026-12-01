import './style.css';
export const metadata = {title: 'Amor', description: 'Задачи и планы', icons: {icon: [{url:'/brand/favicon.svg',type:'image/svg+xml'}, {url:'/brand/favicon.ico'}]}};
export default function Layout({children}: {children: React.ReactNode}) {
  return <html lang="ru"><body>{children}</body></html>;
}
