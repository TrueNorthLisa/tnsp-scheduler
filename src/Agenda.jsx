import React, { useState, useEffect, useCallback } from "react";

// -- Lisa + Andrew Agenda --------------------------------------------------------
// Private topics for the weekly Tuesday 3:30pm call (financials, cash flow, staff,
// equipment...). Unlike the rest of the Scheduler, this needs a login: the
// agenda_items table only answers to Lisa's and Andrew's accounts (Supabase
// row-level security, see supabase/agenda_setup.sql). Staff can't read it.

const SB_URL = (import.meta.env.VITE_SUPABASE_URL || "").replace(/\/rest\/v1\/?$/, "").replace(/\/+$/, "");
const SB_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const LISA_EMAIL = "lisa@truenorthscreenprinting.ca";
const MEETING_DAY = 2;            // Tuesday
const MEETING_TIME = [15, 30];    // 3:30pm
const CATEGORIES = ["Financials", "Cash flow", "Staff", "Equipment", "Customers", "Other"];
const SESSION_KEY = "tnsp_mgmt_session";

const C = { bg: "#f5f2eb", border: "#e0dbd4", red: "#c8392b", gold: "#c49a2a", text: "#0d0d0d", muted: "#999", sub: "#666", green: "#2a7a4b", orange: "#e07b20" };
const mono = "'DM Mono','Courier New',monospace";
const lbl = { fontSize: 10, letterSpacing: "1.5px", textTransform: "uppercase", color: C.muted, display: "block", marginBottom: 4 };
const inp = { background: "#fff", border: "1px solid #ddd", borderBottom: "2px solid #ccc", padding: "8px 10px", fontSize: 13, fontFamily: mono, width: "100%", boxSizing: "border-box", borderRadius: 3, outline: "none" };
const btn = (bg, fg = "#fff") => ({ padding: "8px 14px", background: bg, color: fg, border: `1px solid ${bg === "transparent" ? "#ccc" : bg}`, borderRadius: 3, cursor: "pointer", fontSize: 10, letterSpacing: "1px", textTransform: "uppercase", fontFamily: mono, fontWeight: 700 });

// ---- session storage (wrapped: storage can be unavailable) ----
const loadSession = () => { try { return JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch { return null; } };
const saveSession = (s) => { try { s ? localStorage.setItem(SESSION_KEY, JSON.stringify(s)) : localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ } };

async function authCall(grant, body) {
  const r = await fetch(`${SB_URL}/auth/v1/token?grant_type=${grant}`, { method: "POST", headers: { apikey: SB_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error_description || d.msg || d.message || "Sign-in failed");
  return { access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Date.now() + (d.expires_in || 3600) * 1000, email: (d.user?.email || "").toLowerCase() };
}

function nextMeeting(now = new Date()) {
  const d = new Date(now);
  d.setHours(MEETING_TIME[0], MEETING_TIME[1], 0, 0);
  let add = (MEETING_DAY - d.getDay() + 7) % 7;
  if (add === 0 && now.getTime() > d.getTime() + 30 * 60000) add = 7;
  d.setDate(d.getDate() + add);
  return d;
}
const fmtDate = (s) => (s ? new Date(s + (s.length === 10 ? "T00:00:00" : "")).toLocaleDateString("en-CA", { month: "short", day: "numeric" }) : "");
const who = (email) => (email || "").toLowerCase() === LISA_EMAIL ? "Lisa" : email ? "Andrew" : "";

export default function Agenda() {
  const [session, setSession] = useState(loadSession);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showLog, setShowLog] = useState(false);
  const [logSearch, setLogSearch] = useState("");

  const logout = () => { saveSession(null); setSession(null); setItems([]); };

  // Returns a valid access token, refreshing it when close to expiry.
  const token = useCallback(async () => {
    let s = session;
    if (!s) throw new Error("Not signed in");
    if (s.expires_at - Date.now() < 60000) {
      try { s = await authCall("refresh_token", { refresh_token: s.refresh_token }); saveSession(s); setSession(s); }
      catch { logout(); throw new Error("Session expired, sign in again"); }
    }
    return s.access_token;
  }, [session]);

  const api = useCallback(async (method, query = "", body) => {
    const t = await token();
    const r = await fetch(`${SB_URL}/rest/v1/agenda_items${query}`, {
      method, headers: { apikey: SB_KEY, Authorization: `Bearer ${t}`, "Content-Type": "application/json", Prefer: "return=representation" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await r.text();
    const data = text ? JSON.parse(text) : null;
    if (!r.ok) {
      if (r.status === 404 || data?.code === "42P01" || data?.code === "PGRST205") throw new Error("SETUP");
      throw new Error(data?.message || `Request failed (${r.status})`);
    }
    return data;
  }, [token]);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setItems((await api("GET", "?select=*&order=created_at.desc")) || []); }
    catch (e) { setError(e.message); }
    setLoading(false);
  }, [api]);

  useEffect(() => { if (session) load(); }, [session?.access_token]); // eslint-disable-line

  if (!session) return <Login onLogin={(s) => { saveSession(s); setSession(s); }} />;

  const add = async (item) => { try { const [row] = await api("POST", "", { ...item, raised_by: session.email }); setItems((p) => [row, ...p]); } catch (e) { setError(e.message); } };
  const update = async (id, patch) => {
    try { const [row] = await api("PATCH", `?id=eq.${id}`, { ...patch, updated_at: new Date().toISOString() }); setItems((p) => p.map((i) => (i.id === id ? row : i))); }
    catch (e) { setError(e.message); }
  };
  const remove = async (id) => { if (!confirm("Delete this topic?")) return; try { await api("DELETE", `?id=eq.${id}`); setItems((p) => p.filter((i) => i.id !== id)); } catch (e) { setError(e.message); } };

  const openItems = items.filter((i) => i.status !== "decided").sort((a, b) => {
    if (a.decide_by && b.decide_by) return a.decide_by.localeCompare(b.decide_by);
    if (a.decide_by) return -1; if (b.decide_by) return 1;
    return (a.created_at || "").localeCompare(b.created_at || "");
  });
  const decided = items.filter((i) => i.status === "decided").sort((a, b) => (b.decided_at || "").localeCompare(a.decided_at || ""))
    .filter((i) => !logSearch || `${i.title} ${i.decision} ${i.action_items} ${i.category}`.toLowerCase().includes(logSearch.toLowerCase()));
  const meeting = nextMeeting();
  const noPrep = openItems.filter((i) => !(i.prep_notes || "").trim()).length;

  return (
    <div style={{ padding: 16, maxWidth: 900, fontFamily: mono }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
        <div style={{ background: "#0d0d0d", color: "#f5f2eb", borderRadius: 4, padding: "12px 16px", borderLeft: `4px solid ${C.red}`, flex: "1 1 320px" }}>
          <div style={{ ...lbl, color: "#aaa" }}>Next call</div>
          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 26, letterSpacing: 2 }}>
            {meeting.toLocaleDateString("en-CA", { weekday: "long", month: "short", day: "numeric" })} · 3:30pm
          </div>
          <div style={{ fontSize: 11, color: "#ccc" }}>
            {openItems.length} topic{openItems.length !== 1 ? "s" : ""} on the agenda{noPrep ? <span style={{ color: "#ffb37a" }}> · {noPrep} without prep notes</span> : ""}
          </div>
        </div>
        <div style={{ textAlign: "right", fontSize: 11, color: C.sub }}>
          Signed in as {who(session.email)}<br />
          <button onClick={load} style={{ ...btn("transparent", C.sub), marginTop: 6, marginRight: 6 }}>Refresh</button>
          <button onClick={logout} style={{ ...btn("transparent", C.sub), marginTop: 6 }}>Sign out</button>
        </div>
      </div>

      {error === "SETUP" ? <SetupNote /> : error && <div style={{ background: "#fef0ee", border: `1px solid ${C.red}55`, color: C.red, padding: 10, borderRadius: 4, fontSize: 12, marginBottom: 12 }}>{error}</div>}
      {loading && <div style={{ color: C.muted, fontSize: 12, marginBottom: 10 }}>Loading...</div>}

      {error !== "SETUP" && <>
        <NewItem onAdd={add} />
        <div style={{ ...lbl, margin: "18px 0 8px" }}>On the agenda ({openItems.length})</div>
        {openItems.length === 0 && !loading && <div style={{ fontSize: 12, color: C.muted, padding: "10px 0" }}>Nothing on the agenda yet. Add a topic above.</div>}
        {openItems.map((i) => <ItemCard key={i.id} item={i} onUpdate={update} onDelete={remove} />)}

        <div style={{ marginTop: 22, borderTop: `1px solid ${C.border}`, paddingTop: 14 }}>
          <button onClick={() => setShowLog((v) => !v)} style={btn("transparent", C.text)}>{showLog ? "Hide" : "Show"} decisions log ({items.filter((i) => i.status === "decided").length})</button>
          {showLog && <div style={{ marginTop: 12 }}>
            <input style={{ ...inp, maxWidth: 360, marginBottom: 10 }} placeholder="Search decisions..." value={logSearch} onChange={(e) => setLogSearch(e.target.value)} />
            {decided.map((i) => (
              <div key={i.id} style={{ background: "#fff", border: `1px solid ${C.border}`, borderLeft: `4px solid ${C.green}`, borderRadius: 4, padding: "10px 14px", marginBottom: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <b style={{ fontSize: 13 }}>{i.title}</b>
                  <span style={{ fontSize: 10, color: C.muted }}>{i.category} · decided {fmtDate((i.decided_at || "").slice(0, 10))}</span>
                </div>
                {i.decision && <div style={{ fontSize: 12, marginTop: 6 }}><span style={{ color: C.green, fontWeight: 700 }}>Decision:</span> {i.decision}</div>}
                {i.action_items && <div style={{ fontSize: 12, marginTop: 4, whiteSpace: "pre-wrap" }}><span style={{ color: C.sub, fontWeight: 700 }}>Actions:</span> {i.action_items}</div>}
                <button onClick={() => update(i.id, { status: "open", decided_at: null })} style={{ background: "none", border: "none", padding: 0, marginTop: 6, fontFamily: mono, fontSize: 10, color: C.sub, cursor: "pointer", textDecoration: "underline" }}>Reopen</button>
              </div>))}
          </div>}
        </div>
      </>}
    </div>
  );
}

function Login({ onLogin }) {
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr("");
    try { onLogin(await authCall("password", { email: email.trim(), password: pw })); }
    catch (e2) { setErr(e2.message); }
    setBusy(false);
  };
  return (
    <form onSubmit={submit} style={{ maxWidth: 360, margin: "40px auto", background: "#fff", border: `1px solid ${C.border}`, borderTop: `3px solid ${C.red}`, borderRadius: 4, padding: 20, fontFamily: mono }}>
      <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 22, letterSpacing: 3, marginBottom: 4 }}>LISA + ANDREW ONLY</div>
      <div style={{ fontSize: 11, color: C.sub, marginBottom: 16 }}>Private agenda for the Tuesday 3:30pm call. Sign in to see it.</div>
      <label style={lbl}>Email</label>
      <input style={{ ...inp, marginBottom: 12 }} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
      <label style={lbl}>Password</label>
      <input style={{ ...inp, marginBottom: 14 }} type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
      {err && <div style={{ color: C.red, fontSize: 11, marginBottom: 10 }}>{err}</div>}
      <button disabled={busy || !email || !pw} style={{ ...btn(C.red), width: "100%", padding: 12 }}>{busy ? "Signing in..." : "Sign in"}</button>
    </form>
  );
}

function NewItem({ onAdd }) {
  const blank = { title: "", category: "Financials", decide_by: "", prep_notes: "" };
  const [f, setF] = useState(blank);
  const [open, setOpen] = useState(false);
  if (!open) return <button onClick={() => setOpen(true)} style={btn(C.red)}>+ Add topic</button>;
  const save = () => { if (!f.title.trim()) return; onAdd({ ...f, title: f.title.trim(), decide_by: f.decide_by || null }); setF(blank); setOpen(false); };
  return (
    <div style={{ background: "#fff", border: `1px solid ${C.border}`, borderRadius: 4, padding: 14 }}>
      <label style={lbl}>Topic</label>
      <input style={{ ...inp, marginBottom: 10 }} placeholder="e.g. Q1 cash flow, Fionn's raise, new press quote" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
        <div><label style={lbl}>Category</label><select style={inp} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></div>
        <div><label style={lbl}>Decide by (optional)</label><input style={inp} type="date" value={f.decide_by} onChange={(e) => setF({ ...f, decide_by: e.target.value })} /></div>
      </div>
      <label style={lbl}>Prep notes (numbers, links, background)</label>
      <textarea style={{ ...inp, minHeight: 70, resize: "vertical", marginBottom: 10 }} value={f.prep_notes} onChange={(e) => setF({ ...f, prep_notes: e.target.value })} />
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={save} disabled={!f.title.trim()} style={btn(C.green)}>Add to agenda</button>
        <button onClick={() => { setF(blank); setOpen(false); }} style={btn("transparent", C.sub)}>Cancel</button>
      </div>
    </div>
  );
}

function ItemCard({ item, onUpdate, onDelete }) {
  const [prep, setPrep] = useState(item.prep_notes || "");
  const [qs, setQs] = useState(item.questions || "");
  const [deciding, setDeciding] = useState(false);
  const [decision, setDecision] = useState("");
  const [actions, setActions] = useState("");
  useEffect(() => { setPrep(item.prep_notes || ""); setQs(item.questions || ""); }, [item.prep_notes, item.questions]);
  const dirty = prep !== (item.prep_notes || "") || qs !== (item.questions || "");
  const n = new Date();
  const today = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
  const urgent = item.decide_by && item.decide_by <= today;
  return (
    <div style={{ background: "#fff", border: `1px solid ${C.border}`, borderLeft: `4px solid ${urgent ? C.red : C.gold}`, borderRadius: 4, padding: "12px 14px", marginBottom: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700 }}>{item.title}</div>
          <div style={{ fontSize: 10, color: C.muted, marginTop: 2 }}>
            {item.category} · raised by {who(item.raised_by)}{item.decide_by && <span style={{ color: urgent ? C.red : C.sub, fontWeight: 700 }}> · decide by {fmtDate(item.decide_by)}</span>}
          </div>
        </div>
        {!(item.prep_notes || "").trim() && <span style={{ fontSize: 10, color: C.orange, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase" }}>No prep notes yet</span>}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 10 }}>
        <div><label style={lbl}>Prep notes</label><textarea style={{ ...inp, minHeight: 64, resize: "vertical", fontSize: 12 }} value={prep} onChange={(e) => setPrep(e.target.value)} /></div>
        <div><label style={lbl}>Questions before the call</label><textarea style={{ ...inp, minHeight: 64, resize: "vertical", fontSize: 12 }} value={qs} onChange={(e) => setQs(e.target.value)} /></div>
      </div>
      {deciding ? (
        <div style={{ marginTop: 10, background: "#edf7f1", border: `1px solid ${C.green}44`, borderRadius: 4, padding: 10 }}>
          <label style={lbl}>Decision</label>
          <input style={{ ...inp, marginBottom: 8 }} value={decision} onChange={(e) => setDecision(e.target.value)} placeholder="What did you agree?" />
          <label style={lbl}>Action items (who does what)</label>
          <textarea style={{ ...inp, minHeight: 50, marginBottom: 8, fontSize: 12 }} value={actions} onChange={(e) => setActions(e.target.value)} placeholder="Lisa: ... / Andrew: ..." />
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={() => onUpdate(item.id, { status: "decided", decision, action_items: actions, prep_notes: prep, questions: qs, decided_at: new Date().toISOString() })} style={btn(C.green)}>Save decision</button>
            <button onClick={() => setDeciding(false)} style={btn("transparent", C.sub)}>Cancel</button>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
          {dirty && <button onClick={() => onUpdate(item.id, { prep_notes: prep, questions: qs })} style={btn(C.red)}>Save notes</button>}
          <button onClick={() => setDeciding(true)} style={btn("transparent", C.green)}>Mark decided</button>
          <button onClick={() => onDelete(item.id)} style={{ ...btn("transparent", C.muted), marginLeft: "auto" }}>Delete</button>
        </div>
      )}
    </div>
  );
}

function SetupNote() {
  return (
    <div style={{ background: "#fff8e6", border: `1px solid ${C.gold}`, borderRadius: 4, padding: 14, fontSize: 12, lineHeight: 1.6 }}>
      <b>The agenda table isn't set up yet.</b> Run <code>supabase/agenda_setup.sql</code> in the Supabase SQL editor
      (it creates the private <code>agenda_items</code> table), then press Refresh.
    </div>
  );
}
