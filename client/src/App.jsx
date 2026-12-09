import { Navigate, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./auth.jsx";
import { Loading } from "./components/Feedback.jsx";
import AdminCourseFormPage from "./pages/AdminCourseFormPage.jsx";
import AdminCoursesPage from "./pages/AdminCoursesPage.jsx";
import CatalogPage from "./pages/CatalogPage.jsx";
import CourseDetailPage from "./pages/CourseDetailPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import MyEnrollmentsPage from "./pages/MyEnrollmentsPage.jsx";

function RequireUser({ role, children }) {
  const { user, checking } = useAuth();
  const location = useLocation();
  if (checking) return <Loading label="Verific sesiunea" />;
  if (!user) return <Navigate to="/autentificare" replace state={{ from: location.pathname }} />;
  if (role && user.role !== role) return <Navigate to="/cursuri" replace />;
  return children;
}

function Header() {
  const { user, signOut } = useAuth();
  if (!user) return null;
  return (
    <header className="topbar">
      <NavLink to="/cursuri" className="brand">
        <img src="/seat.svg" alt="" width="24" height="24" />
        Opționale
      </NavLink>
      <nav className="topbar__nav" aria-label="Navigare principală">
        <NavLink to="/cursuri">Cursuri</NavLink>
        {user.role === "student" && <NavLink to="/inscrierile-mele">Înscrierile mele</NavLink>}
        {user.role === "admin" && <NavLink to="/admin/cursuri">Administrare</NavLink>}
      </nav>
      <div className="topbar__user">
        <span className="muted">{user.fullName}</span>
        <button type="button" className="button button--quiet" onClick={signOut}>Ieși din cont</button>
      </div>
    </header>
  );
}

export default function App() {
  return (
    <>
      <Header />
      <main className="page">
        <Routes>
          <Route path="/" element={<Navigate to="/cursuri" replace />} />
          <Route path="/autentificare" element={<LoginPage />} />
          <Route path="/cursuri" element={<RequireUser><CatalogPage /></RequireUser>} />
          <Route path="/cursuri/:courseId" element={<RequireUser><CourseDetailPage /></RequireUser>} />
          <Route path="/inscrierile-mele" element={<RequireUser role="student"><MyEnrollmentsPage /></RequireUser>} />
          <Route path="/admin/cursuri" element={<RequireUser role="admin"><AdminCoursesPage /></RequireUser>} />
          <Route path="/admin/cursuri/nou" element={<RequireUser role="admin"><AdminCourseFormPage /></RequireUser>} />
          <Route path="/admin/cursuri/:courseId" element={<RequireUser role="admin"><AdminCourseFormPage /></RequireUser>} />
          <Route path="*" element={<section className="empty"><h1>Pagina nu există</h1><NavLink to="/cursuri">Mergi la cursuri</NavLink></section>} />
        </Routes>
      </main>
    </>
  );
}
