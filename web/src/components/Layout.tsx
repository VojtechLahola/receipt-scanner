import { useEffect, useRef } from "react";
import { Navigate, NavLink, Outlet, useLocation } from "react-router";
import { useSession } from "../session";
import { LoadError } from "./Feedback";

const link = ({ isActive }: { isActive: boolean }) => (isActive ? "nav-link is-active" : "nav-link");

export function Layout() {
  const { user, error, retry } = useSession();
  const location = useLocation();
  const main = useRef<HTMLElement>(null);
  const previousPath = useRef(location.pathname);

  useEffect(() => {
    // Move focus to the new screen, so keyboard and screen reader users don't stay on the old link.
    if (previousPath.current !== location.pathname) {
      previousPath.current = location.pathname;
      main.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }, [location.pathname]);

  if (error) return <main className="page"><LoadError message={error} onRetry={retry} /></main>;
  if (user === undefined) return <p className="page quiet" role="status">Loading…</p>;
  if (user === null) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;

  const flash = (location.state as { flash?: string } | null)?.flash;
  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="topbar">
        <div className="topbar-inner">
          <NavLink to="/" end className="brand">Receipt Scanner</NavLink>
          <nav className="nav" aria-label="Main">
            <NavLink to="/" end className={link}>Overview</NavLink>
            <NavLink to="/receipts" className={link}>Receipts</NavLink>
            <NavLink to="/upload" className={link}>Scan</NavLink>
          </nav>
          <div className="account">
            <span className="account-email" title={user.email}>{user.email}</span>
            <NavLink to="/logout">Log out</NavLink>
          </div>
        </div>
      </header>
      <main id="main" className="page" ref={main} tabIndex={-1}>
        <div role="status">{flash && <p className="flash">{flash}</p>}</div>
        <Outlet />
      </main>
    </>
  );
}
