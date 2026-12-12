import { Link, Outlet } from 'react-router';

export function Layout() {
  return (
    <div className="layout">
      <header className="layout__header">
        <Link to="/" className="layout__brand">
          HostelHub
        </Link>
      </header>
      <main className="layout__main">
        <Outlet />
      </main>
      <footer className="layout__footer">HostelHub - foundation build</footer>
    </div>
  );
}
