import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth.jsx";

export default function LoginPage() {
  const { user, signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ email: "", password: "", fullName: "" });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={location.state?.from ?? "/cursuri"} replace />;

  const update = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "login") await signIn("/auth/login", { email: form.email, password: form.password });
      else await signIn("/auth/register", form);
      navigate(location.state?.from ?? "/cursuri", { replace: true });
    } catch (caught) {
      setError(caught);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="auth">
      <div className="auth__intro">
        <img src="/seat.svg" alt="" width="56" height="56" />
        <h1>Alege-ți opționalele înainte să se ocupe locurile.</h1>
        <p>Fiecare curs are un număr fix de locuri. Când un curs e plin, intri pe lista de așteptare și primești locul automat dacă cineva renunță.</p>
      </div>
      <form className="auth__form" onSubmit={handleSubmit} noValidate>
        <div className="segmented" role="tablist" aria-label="Tip de acces">
          <button type="button" role="tab" aria-selected={mode === "login"} onClick={() => setMode("login")}>Intră în cont</button>
          <button type="button" role="tab" aria-selected={mode === "register"} onClick={() => setMode("register")}>Cont nou de student</button>
        </div>
        {mode === "register" && (
          <label className="field">
            Nume complet
            <input value={form.fullName} onChange={update("fullName")} autoComplete="name" required />
          </label>
        )}
        <label className="field">
          Email
          <input type="email" value={form.email} onChange={update("email")} autoComplete="email" required />
        </label>
        <label className="field">
          Parolă
          <input type="password" value={form.password} onChange={update("password")} autoComplete={mode === "login" ? "current-password" : "new-password"} required />
          {mode === "register" && <small className="muted">Cel puțin 8 caractere.</small>}
        </label>
        {error && <p className="notice notice--error" role="alert">{error.message}</p>}
        <button className="button" type="submit" disabled={busy}>
          {busy ? "Se trimite…" : mode === "login" ? "Intră în cont" : "Creează contul"}
        </button>
        <p className="hint">Conturi demo: <code>student@apple.test</code> / <code>Student123!</code> și <code>admin@apple.test</code> / <code>Admin123!</code></p>
      </form>
    </section>
  );
}
