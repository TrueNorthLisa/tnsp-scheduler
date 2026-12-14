import React, { useState, useEffect } from "react";
import Agenda from "./Agenda.jsx";

// -- Management View -----------------------------------------------------------
// One screen for Andrew + Lisa: what's due, what art needs prepping, whether
// blanks are on time, which jobs need Andrew on the floor, and screen load.
// Uses existing job fields. The three new flags (art_ready, art_owner,
// needs_andrew) live inside the existing lisa_checklist JSON column, so no
// database change is needed for this view.

const SCREENS_ON_HAND = 50;

const STAGE_LABELS = {
  new_sale: "New sale", in_progress: "In progress (Lisa)", ready_for_lupe: "Ready for Lupe",
  pre_production: "Pre-production", in_production: "In production", boxing: "Boxing",
  ready_to_ship: "Ready to ship", shipping: "Shipped / picked up",
};
// Order the lists by status: what's on the floor first, then what's coming, then finished work.
const STATUS_ORDER = ["in_production", "pre_production", "ready_for_lupe", "in_progress", "new_sale", "boxing", "ready_to_ship"];
const stageRank = (s) => { const i = STATUS_ORDER.indexOf(s); return i === -1 ? STATUS_ORDER.length : i; };
// Same colours as the job cards elsewhere in the Scheduler
const DEC_COLORS = {
  "Screen Printing": { bg: "#fffbe6", border: "#e8c547", dot: "#c49a2a" },
  "Embroidery":      { bg: "#f3eeff", border: "#b39ddb", dot: "#7c4dbd" },
  "DTF":             { bg: "#e8f4fd", border: "#7eb8f7", dot: "#1a6eb5" },
  "Vinyl":           { bg: "#fce8f0", border: "#f7a8c4", dot: "#c8215a" },
  "Mixed":           { bg: "#fff2e8", border: "#ffb37a", dot: "#e07b20" },
};
const DecoTag = ({ type, big }) => {
  if (!type) return <span style={{ fontSize: big ? 12 : 11, color: C.orange }}>Not set</span>;
  const c = DEC_COLORS[type] || { bg: "#f2f2f2", border: "#ccc", dot: "#666" };
  return <span style={{ display: "inline-flex", alignItems: "center", gap: 5, whiteSpace: "nowrap", fontSize: big ? 12 : 11, fontWeight: 700, padding: "2px 8px", borderRadius: 3, background: c.bg, border: `1px solid ${c.border}`, color: c.dot }}>
    <span style={{ width: 7, height: 7, borderRadius: "50%", background: c.dot }} />{type}</span>;
};
const STAGE_COLORS = {
  new_sale: "#7eb8f7", in_progress: "#e8c547", ready_for_lupe: "#4caf7d", pre_production: "#ff9f43",
  in_production: "#c8392b", boxing: "#a29bfe", ready_to_ship: "#00cec9", shipping: "#2a7a4b",
};

const C = { bg:"#f5f2eb", border:"#e0dbd4", red:"#c8392b", gold:"#c49a2a", text:"#0d0d0d", muted:"#999", sub:"#666", green:"#2a7a4b", orange:"#e07b20", card:"#fff" };
const mono = "'DM Mono','Courier New',monospace";

// ---- date helpers (all dates are local "YYYY-MM-DD") ----
const pad = (n) => String(n).padStart(2, "0");
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s) => (s ? new Date(s + "T00:00:00") : null);
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
const fmt = (s) => (s ? parse(s).toLocaleDateString("en-CA", { month: "short", day: "numeric" }) : "--");
const fmtDay = (s) => (s ? parse(s).toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric" }) : "--");
// previous working day (Mon-Fri) before a date
const prevWorkday = (s) => { let d = addDays(s, -1); while ([0, 6].includes(parse(d).getDay())) d = addDays(d, -1); return d; };
const isWeekend = (s) => [0, 6].includes(parse(s).getDay());
// last day of an N-working-day window starting today (today counts if it's a weekday)
const workdayWindowEnd = (s, n) => { let d = s, left = isWeekend(s) ? n : n - 1; while (left > 0) { d = addDays(d, 1); if (!isWeekend(d)) left--; } return d; };
const WINDOW_DAYS = 10;

const isScreen = (j) => /screen|mixed/i.test(j.decorationType || "");

// Everything the view needs to know about one job, worked out in one place.
export function analyse(j, today) {
  const lc = j.lisaChecklist || {}, pc = j.lupeChecklist || {};
  const runDate = j.decorationDate || (j.dueDate ? addDays(j.dueDate, -2) : null);

  // Art: screen print / mixed jobs, or anything flagged "artwork provided to Andrew"
  const artApplies = isScreen(j) || !!lc.artwork_to_andrew;
  const artDone = !!lc.art_ready || !!pc.screens_burned;
  const artNeeded = artApplies && !artDone;
  const artWaitingOnCustomer = artNeeded && !lc.artwork_received;
  const artNeededBy = artNeeded && runDate ? prevWorkday(runDate) : null;
  const artOwner = lc.art_owner || "Andrew";
  const artLate = !!(artNeededBy && artNeededBy < today);

  // Blanks
  let blanks = "ok", blanksLabel = "Received";
  if (!pc.product_received) {
    if (!lc.product_ordered) { blanks = "not_ordered"; blanksLabel = "Not ordered"; }
    else if (!j.eta) { blanks = "no_eta"; blanksLabel = "Ordered, no ETA"; }
    else if (runDate && j.eta > runDate) { blanks = "late"; blanksLabel = `ETA ${fmt(j.eta)} (late)`; }
    else { blanks = "coming"; blanksLabel = `ETA ${fmt(j.eta)}`; }
  }

  const daysLeft = j.dueDate ? daysBetween(today, j.dueDate) : null;
  return {
    job: j, runDate, daysLeft, overdue: daysLeft !== null && daysLeft < 0,
    artApplies, artNeeded, artWaitingOnCustomer, artNeededBy, artOwner, artLate,
    blanks, blanksLabel, blanksIssue: ["not_ordered", "no_eta", "late"].includes(blanks),
    needsAndrew: lc.needs_andrew === true ? "yes" : lc.needs_andrew === false ? "no" : "unset",
    screens: isScreen(j) ? (j.numScreens || null) : null,
  };
}

function useNarrow() {
  const [n, setN] = useState(typeof window !== "undefined" && window.innerWidth < 760);
  useEffect(() => { const f = () => setN(window.innerWidth < 760); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  return n;
}

const pill = (color, solid) => ({ fontSize: 10, letterSpacing: "1px", textTransform: "uppercase", padding: "2px 7px", borderRadius: 2, display: "inline-block", fontWeight: 700, whiteSpace: "nowrap", background: solid ? color : color + "18", color: solid ? "#fff" : color, border: `1px solid ${color}55` });
const lbl = { fontSize: 10, letterSpacing: "1.5px", textTransform: "uppercase", color: C.muted };

export default function Management({ jobs, onOpenJob, onSaveJob }) {
  const [tab, setTab] = useState("production");
  return (
    <div style={{ background: C.bg, minHeight: "calc(100vh - 60px)", fontFamily: mono }}>
      <div style={{ display: "flex", gap: 0, borderBottom: `1px solid ${C.border}`, background: "#eee9e0" }}>
        {[["production", "Production"], ["agenda", "Lisa + Andrew"]].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} style={{ padding: "10px 18px", background: tab === k ? "#fff" : "transparent", border: "none", borderBottom: tab === k ? `3px solid ${C.red}` : "3px solid transparent", cursor: "pointer", fontFamily: mono, fontSize: 11, letterSpacing: "1.5px", textTransform: "uppercase", color: tab === k ? C.red : C.muted, fontWeight: 700 }}>{l}</button>
        ))}
      </div>
      {tab === "production" ? <Production jobs={jobs} onOpenJob={onOpenJob} onSaveJob={onSaveJob} /> : <Agenda />}
    </div>
  );
}

// ---- Printable "Needs Andrew" sheet ---------------------------------------------
// Opens a clean, landscape page (same approach as the Job Summary) grouped by run
// day, so Lisa can print it or save it as a PDF for Andrew.
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
export function printAndrewSheet(list, unmarked, windowLabel) {
  const byDay = {};
  list.forEach((r) => { const k = r.runDate || "zzzz"; (byDay[k] = byDay[k] || []).push(r); });
  const days = Object.keys(byDay).sort();
  const th = (h, align) => `<th style="padding:6px 8px;text-align:${align || "left"};font-size:9px;letter-spacing:1.5px;text-transform:uppercase;color:#777;border-bottom:1px solid #ccc">${h}</th>`;
  const head = `<tr style="background:#f5f2eb">${th("Done", "center")}${th("Job #")}${th("Customer / product")}${th("Decoration")}${th("Status")}${th("Blanks")}${th("Art")}${th("Screens", "center")}${th("Due")}${th("Waiting on / notes")}</tr>`;
  const row = (r) => {
    const j = r.job, lc = j.lisaChecklist || {};
    const art = !r.artApplies ? "--" : !r.artNeeded ? "Ready" : `${r.artWaitingOnCustomer ? "Waiting on customer" : "Needs prep"}${r.artNeededBy ? ` by ${fmt(r.artNeededBy)}` : ""} (${esc(r.artOwner)})`;
    const artColor = !r.artApplies ? "#bbb" : !r.artNeeded ? "#2a7a4b" : r.artLate ? "#c8392b" : "#e07b20";
    const screens = r.screens ?? (isScreen(j) ? "?" : "--");
    const td = "padding:7px 8px;border-bottom:1px solid #e6e2db;vertical-align:top";
    return `<tr style="page-break-inside:avoid;${j.isRush ? "background:#fef6f5" : ""}">
      <td style="${td};text-align:center"><span style="display:inline-block;width:14px;height:14px;border:1.5px solid #333;border-radius:2px"></span></td>
      <td style="${td};font-weight:700;color:#c49a2a;white-space:nowrap">#${esc(j.jobNum)}${j.isRush ? ` <span style="background:#c8392b;color:#fff;font-size:9px;padding:1px 5px;border-radius:2px">RUSH</span>` : ""}</td>
      <td style="${td}"><div style="font-weight:700">${esc(j.customer || j.company)}</div><div style="font-size:10px;color:#555">${esc(j.product)}${j.qty ? ` · ${esc(j.qty)} u` : ""}</div></td>
      <td style="${td};white-space:nowrap">${esc(j.decorationType || "Not set")}</td>
      <td style="${td};white-space:nowrap">${esc(STAGE_LABELS[j.stage] || j.stage)}</td>
      <td style="${td};white-space:nowrap;color:${r.blanksIssue ? "#c8392b" : "#333"};font-weight:${r.blanksIssue ? 700 : 400}">${esc(r.blanksLabel)}</td>
      <td style="${td};color:${artColor}">${art}</td>
      <td style="${td};text-align:center;font-weight:700">${esc(screens)}</td>
      <td style="${td};white-space:nowrap;color:${r.overdue ? "#c8392b" : "#333"}">${fmt(j.dueDate)}</td>
      <td style="${td};word-wrap:break-word">${esc(lc.waiting_on || "")}<div style="border-bottom:1px solid #ccc;height:16px"></div></td>
    </tr>`;
  };
  const sections = days.map((d) => {
    const rs = byDay[d], scr = rs.reduce((s, r) => s + (r.screens || 0), 0);
    return `<div style="margin-bottom:18px">
      <div style="display:flex;align-items:baseline;gap:12px;border-bottom:2px solid #c8392b;padding-bottom:4px;margin-bottom:4px">
        <div style="font-family:'Bebas Neue',sans-serif;font-size:22px;letter-spacing:1.5px">${d === "zzzz" ? "Not scheduled" : esc(fmtDay(d))}</div>
        <div style="font-size:10px;color:#777;letter-spacing:1px;text-transform:uppercase">${rs.length} job${rs.length > 1 ? "s" : ""}${scr ? ` · ${scr} screens` : ""}${rs.some((r) => d !== "zzzz" && !r.job.decorationDate) ? " · some not on calendar (2 days before due)" : ""}</div>
      </div>
      <table style="width:100%;border-collapse:collapse;table-layout:fixed"><colgroup><col style="width:5%"/><col style="width:9%"/><col style="width:18%"/><col style="width:10%"/><col style="width:10%"/><col style="width:10%"/><col style="width:14%"/><col style="width:6%"/><col style="width:6%"/><col style="width:12%"/></colgroup>${head}${rs.map(row).join("")}</table>
    </div>`;
  }).join("");
  const unmarkedHtml = unmarked.length ? `<div style="margin-top:16px;padding:10px 12px;border:1px dashed #e07b20;page-break-inside:avoid">
      <div style="font-size:10px;letter-spacing:1.5px;text-transform:uppercase;color:#e07b20;font-weight:700;margin-bottom:6px">Not marked yet - do these need you? (circle Yes / No)</div>
      ${unmarked.map((r) => `<div style="font-size:11px;padding:3px 0">${esc(fmtDay(r.runDate))} · <b>#${esc(r.job.jobNum)} ${esc(r.job.customer || r.job.company)}</b> · ${esc(r.job.product)} &nbsp;&nbsp; Yes / No</div>`).join("")}
    </div>` : "";
  const totalScreens = list.reduce((s, r) => s + (r.screens || 0), 0);
  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"/><title>True North - Jobs that need Andrew</title>
<link href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Mono:wght@400;700&display=swap" rel="stylesheet"/>
<style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:'DM Mono',monospace;color:#0d0d0d;font-size:11px;padding:24px 28px}
@media print{body{padding:0}@page{margin:10mm 10mm;size:landscape}.no-print{display:none}thead{display:table-header-group}}</style></head><body>
<div style="display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #0d0d0d;padding-bottom:10px;margin-bottom:16px">
  <div><div style="font-family:'Bebas Neue',sans-serif;font-size:28px;letter-spacing:4px;line-height:1">TRUE <span style="color:#c8392b">NORTH</span></div>
  <div style="font-size:10px;letter-spacing:3px;text-transform:uppercase;color:#777;margin-top:3px">Jobs that need Andrew on the floor</div></div>
  <div style="text-align:right"><div style="font-size:10px;color:#888">Printed ${esc(new Date().toLocaleString("en-CA", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }))} · ${esc(windowLabel)}</div>
  <div style="font-size:14px;font-weight:700;margin-top:3px">${list.length} job${list.length !== 1 ? "s" : ""} · ${days.filter((d) => d !== "zzzz").length} day${days.filter((d) => d !== "zzzz").length !== 1 ? "s" : ""}${totalScreens ? ` · ${totalScreens} screens` : ""}</div></div>
</div>
${sections || `<div style="color:#999;font-size:13px;padding:40px 0;text-align:center">No jobs are marked as needing Andrew.</div>`}
${unmarkedHtml}
<div class="no-print" style="margin-top:22px;text-align:center"><button onclick="window.print()" style="background:#c8392b;color:#fff;border:none;padding:10px 28px;font-family:'DM Mono',monospace;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;cursor:pointer;border-radius:3px">Print / Save as PDF</button>
<span style="margin-left:14px;font-size:11px;color:#999">Landscape is set automatically</span></div>
</body></html>`;
  const w = window.open("", "_blank");
  if (w) { w.document.write(html); w.document.close(); w.focus(); }
  else alert("Your browser blocked the print window - allow pop-ups for this site and try again.");
}

function Production({ jobs, onOpenJob, onSaveJob }) {
  const narrow = useNarrow();
  const [filter, setFilter] = useState("all");
  const today = ymd(new Date());
  const weekEnd = addDays(today, 6);
  const windowEnd = workdayWindowEnd(today, WINDOW_DAYS);

  const open = jobs.filter((j) => j.stage && !["archived", "shipping"].includes(j.stage));
  const all = open.map((j) => analyse(j, today));
  // Sort by decoration (run) date, rush first on the same day
  const byStatus = (a, b) =>
    stageRank(a.job.stage) - stageRank(b.job.stage) ||
    (a.job.decorationDate || "9999").localeCompare(b.job.decorationDate || "9999") ||
    (a.runDate || "9999").localeCompare(b.runDate || "9999") ||
    (a.job.isRush === b.job.isRush ? 0 : a.job.isRush ? -1 : 1);
  // Main view = jobs decorating in the next 10 working days. Everything else goes to its own bucket.
  const rows = all.filter((r) => r.runDate && r.runDate >= today && r.runDate <= windowEnd).sort(byStatus);
  const pastDeco = all.filter((r) => r.runDate && r.runDate < today).sort(byStatus);
  const later = all.filter((r) => !r.runDate || r.runDate > windowEnd).sort(byStatus);

  // ---- summary numbers ----
  const art = rows.filter((r) => r.artNeeded);
  const artEarliest = art.map((r) => r.artNeededBy).filter(Boolean).sort()[0];
  const artLate = art.filter((r) => r.artLate).length;
  const dueWeek = rows.filter((r) => r.job.dueDate && r.job.dueDate >= today && r.job.dueDate <= weekEnd);
  const overdue = rows.filter((r) => r.overdue);
  const thisWeekRuns = rows.filter((r) => r.runDate && r.runDate >= today && r.runDate <= weekEnd && isScreen(r.job) && !(r.job.lupeChecklist || {}).screens_burned);
  const screensWeek = thisWeekRuns.reduce((s, r) => s + (r.screens || 0), 0);
  const screensMissing = thisWeekRuns.filter((r) => !r.screens).length;
  const andrewDays = {};
  rows.filter((r) => r.needsAndrew === "yes" && r.job.decorationDate && r.job.decorationDate >= today && r.job.decorationDate <= weekEnd)
    .forEach((r) => { (andrewDays[r.job.decorationDate] = andrewDays[r.job.decorationDate] || []).push(r); });
  const blanksIssues = rows.filter((r) => r.blanksIssue && !["new_sale"].includes(r.job.stage));
  const unsetAndrew = rows.filter((r) => r.needsAndrew === "unset").length;
  const floorToday = rows.filter((r) => r.job.decorationDate === today);

  const filters = {
    all: ["All open", rows],
    art: ["Art to prep", art],
    andrew: ["Needs Andrew", rows.filter((r) => r.needsAndrew === "yes")],
    blanks: ["Blank issues", blanksIssues],
    week: ["Due this week", [...overdue, ...dueWeek]],
    past: ["Past deco date - clean up", pastDeco],
    later: ["Later / not scheduled", later],
  };
  const shown = filters[filter][1];

  const setFlag = (job, patch) => onSaveJob({ ...job, lisaChecklist: { ...(job.lisaChecklist || {}), ...patch } });
  const archive = (job) => onSaveJob({ ...job, stage: "archived" });

  return (
    <div style={{ padding: narrow ? 10 : 18 }}>
      <div style={{ ...lbl, marginBottom: 8 }}>
        Showing jobs decorating {fmtDay(today)} - {fmtDay(windowEnd)} (next {WINDOW_DAYS} working days)
        {pastDeco.length > 0 && <> · <button onClick={() => setFilter("past")} style={{ ...linkBtn, color: C.red, fontWeight: 700 }}>{pastDeco.length} past their deco date need cleaning up</button></>}
      </div>
      {/* Summary strip */}
      <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr 1fr" : "repeat(5, 1fr)", gap: narrow ? 8 : 10, marginBottom: narrow ? 12 : 16 }}>
        <Tile narrow={narrow} label="Art to prep" value={art.length} tone={artLate ? C.red : art.length ? C.orange : C.green}
          note={artLate ? `${artLate} already late` : art.length ? `Earliest needed ${fmt(artEarliest)}` : "Nothing waiting"} onClick={() => setFilter("art")} />
        <Tile narrow={narrow} label="Due next 7 days" value={dueWeek.length} tone={overdue.length ? C.red : C.text}
          note={overdue.length ? `${overdue.length} overdue` : "None overdue"} onClick={() => setFilter("week")} />
        <Tile narrow={narrow} label="Screens this week" value={`${screensWeek}/${SCREENS_ON_HAND}`} tone={screensWeek > SCREENS_ON_HAND ? C.red : screensWeek > SCREENS_ON_HAND * 0.8 ? C.orange : C.green}
          note={screensMissing ? `${screensMissing} job${screensMissing > 1 ? "s" : ""} missing screen count` : "Scheduled runs, not yet burned"} />
        <Tile narrow={narrow} label="Andrew on the floor" value={Object.keys(andrewDays).length ? Object.keys(andrewDays).sort().map((d) => parse(d).toLocaleDateString("en-CA", { weekday: "short" })).join(", ") : "--"}
          tone={C.text} small note={unsetAndrew ? `${unsetAndrew} job${unsetAndrew > 1 ? "s" : ""} not marked yet` : "All jobs marked"} onClick={() => setFilter("andrew")} />
        <Tile wide={narrow} narrow={narrow} label="Blank issues" value={blanksIssues.length} tone={blanksIssues.length ? C.red : C.green}
          note={blanksIssues.length ? "Late, no ETA or not ordered" : "All on track"} onClick={() => setFilter("blanks")} />
      </div>

      {/* On the floor today */}
      <div style={{ background: "#fff", border: `1px solid ${C.border}`, borderRadius: 4, padding: "10px 14px", marginBottom: 16 }}>
        <div style={{ ...lbl, marginBottom: 6 }}>On the floor today · {fmtDay(today)}</div>
        {floorToday.length === 0 ? <div style={{ fontSize: 12, color: C.muted }}>Nothing scheduled on the production calendar for today.</div> :
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {floorToday.map((r) => (
              <span key={r.job.id} onClick={() => onOpenJob(r.job)} style={{ cursor: "pointer", fontSize: 12, padding: "4px 10px", border: `1px solid ${C.border}`, borderRadius: 3, background: C.bg }}>
                <b>{r.job.company || r.job.customer}</b> · {r.job.decorationType || "?"}{r.needsAndrew === "yes" ? <span style={{ color: C.red }}> · needs Andrew</span> : ""}
              </span>))}
          </div>}
      </div>

      {/* Filters */}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
        {Object.entries(filters).map(([k, [l, list]]) => (
          <button key={k} onClick={() => setFilter(k)} style={{ marginLeft: k === "past" ? (narrow ? 0 : 12) : 0, padding: narrow ? "9px 12px" : "6px 12px", fontFamily: mono, fontSize: 10, letterSpacing: "1px", textTransform: "uppercase", fontWeight: 700, borderRadius: 3, cursor: "pointer", border: `2px solid ${filter === k ? C.text : "#ccc"}`, background: filter === k ? C.text : "transparent", color: filter === k ? "#fff" : C.sub }}>
            {k === "all" ? "Next 10 days" : l} ({list.length})
          </button>))}
        {filter === "andrew" && (
          <button onClick={() => printAndrewSheet(filters.andrew[1], rows.filter((r) => r.needsAndrew === "unset"), `next ${WINDOW_DAYS} working days`)}
            style={{ marginLeft: "auto", padding: narrow ? "9px 14px" : "6px 14px", fontFamily: mono, fontSize: 10, letterSpacing: "1px", textTransform: "uppercase", fontWeight: 700, borderRadius: 3, cursor: "pointer", border: `2px solid ${C.red}`, background: C.red, color: "#fff" }}>
            Print for Andrew
          </button>)}
      </div>

      {shown.length === 0 && <div style={{ padding: 30, textAlign: "center", color: C.muted, fontSize: 12 }}>No jobs here.</div>}

      {narrow ? (
        shown.map((r, i) => (
          <React.Fragment key={r.job.id}>
            {(i === 0 || shown[i - 1].job.stage !== r.job.stage) && <GroupHead stage={r.job.stage} count={shown.filter((x) => x.job.stage === r.job.stage).length} />}
            <JobCardM r={r} onOpen={() => onOpenJob(r.job)} setFlag={setFlag} onArchive={filter === "past" ? () => archive(r.job) : null} />
          </React.Fragment>))
      ) : shown.length > 0 && (
        <div style={{ background: "#fff", border: `1px solid ${C.border}`, borderRadius: 4, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead><tr style={{ background: "#f5f2eb" }}>
              {["Runs / Due", "Job", "Decoration", "Status", "Waiting on", "Blanks", "Art", "Needs Andrew?", "Screens"].map((h) => <th key={h} style={{ ...lbl, textAlign: "left", padding: "8px 10px", borderBottom: `1px solid ${C.border}`, whiteSpace: "nowrap" }}>{h}</th>)}
            </tr></thead>
            <tbody>{shown.map((r, i) => (
              <React.Fragment key={r.job.id}>
                {(i === 0 || shown[i - 1].job.stage !== r.job.stage) && <GroupHead stage={r.job.stage} count={shown.filter((x) => x.job.stage === r.job.stage).length} table />}
                <Row r={r} onOpen={() => onOpenJob(r.job)} setFlag={setFlag} onArchive={filter === "past" ? () => archive(r.job) : null} />
              </React.Fragment>))}</tbody>
          </table>
        </div>
      )}
      <div style={{ fontSize: 10, color: C.muted, marginTop: 10, lineHeight: 1.6 }}>
        Lists are grouped by status, then sorted by decoration date (production calendar; jobs not on the calendar use 2 days before due and sort after calendar dates).
        "Past deco date" holds open jobs whose run date has passed - archive the ones that are done, or reschedule them on the calendar.
        Tiles count only the next {WINDOW_DAYS} working days.<br />
        Art is needed by the working day before the job's production-calendar date (or 2 days before due if it isn't on the calendar).
        A job leaves "Art to prep" when it's marked art-ready or Lupe ticks "Screens burned". Screen counts come from each job's "# Screens".
      </div>
    </div>
  );
}

function Tile({ label, value, note, tone, onClick, small, narrow, wide }) {
  return (
    <div onClick={onClick} style={{ background: "#fff", border: `1px solid ${C.border}`, borderTop: `3px solid ${tone}`, borderRadius: 4, padding: narrow ? "8px 10px" : "10px 12px", cursor: onClick ? "pointer" : "default", gridColumn: wide ? "1 / -1" : undefined }}>
      <div style={{ ...lbl, fontSize: narrow ? 9 : 10, letterSpacing: narrow ? "1px" : "1.5px" }}>{label}</div>
      <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: small ? (narrow ? 20 : 22) : (narrow ? 26 : 32), letterSpacing: 1, color: tone, lineHeight: 1.1, marginTop: 4 }}>{value}</div>
      <div style={{ fontSize: 10, color: C.sub, marginTop: 2 }}>{note}</div>
    </div>
  );
}

function DueCell({ r }) {
  const j = r.job;
  if (!j.dueDate) return <span style={{ color: C.muted }}>No date</span>;
  const tone = r.overdue ? C.red : r.daysLeft <= 2 ? C.orange : C.text;
  return (
    <div style={{ whiteSpace: "nowrap" }}>
      <div style={{ fontWeight: 700, color: tone }}>{fmt(j.dueDate)}</div>
      <div style={{ fontSize: 10, color: tone }}>{r.overdue ? `${-r.daysLeft}d overdue` : r.daysLeft === 0 ? "today" : `${r.daysLeft}d left`}</div>
    </div>
  );
}

function GroupHead({ stage, count, table }) {
  const c = STAGE_COLORS[stage] || "#555";
  const inner = <span style={{ ...lbl, color: c, fontWeight: 700 }}>{STAGE_LABELS[stage] || stage} · {count}</span>;
  return table
    ? <tr><td colSpan={9} style={{ padding: "10px 10px 6px", background: "#faf8f4", borderBottom: `2px solid ${c}` }}>{inner}</td></tr>
    : <div style={{ margin: "12px 0 6px", paddingBottom: 4, borderBottom: `2px solid ${c}` }}>{inner}</div>;
}

// Free-text note on what a job is waiting on. Saved in lisa_checklist.waiting_on
// (no database change). Saves when you click away or press Enter.
function WaitingCell({ j, setFlag, big }) {
  const saved = (j.lisaChecklist || {}).waiting_on || "";
  const [v, setV] = useState(saved);
  useEffect(() => setV(saved), [saved]);
  if (j.stage === "in_production") return <span style={{ color: "#ccc" }}>--</span>;
  const commit = () => { if (v.trim() !== saved) setFlag(j, { waiting_on: v.trim() }); };
  return (
    <textarea value={v} rows={big ? 2 : 2} placeholder="e.g. art approval, blanks, payment..."
      onChange={(e) => setV(e.target.value)} onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.blur(); } }}
      style={{ width: "100%", boxSizing: "border-box", resize: "vertical", fontFamily: mono, fontSize: big ? 14 : 11, padding: big ? "8px" : "4px 6px", border: `1px solid ${v ? C.gold : "#ddd"}`, borderRadius: 2, background: v ? "#fffbe6" : "#fff", color: C.text }} />);
}

function RunCell({ r }) {
  const j = r.job;
  const past = r.runDate && r.runDate < ymd(new Date());
  return (
    <div style={{ whiteSpace: "nowrap" }}>
      <div style={{ fontWeight: 700, color: past ? C.red : C.text }}>{r.runDate ? fmtDay(r.runDate) : "Not scheduled"}</div>
      {!j.decorationDate && r.runDate && <div style={{ fontSize: 9, color: C.muted }}>not on calendar</div>}
      <div style={{ fontSize: 10, color: r.overdue ? C.red : C.sub, marginTop: 2 }}>
        due {fmt(j.dueDate)}{r.overdue ? ` · ${-r.daysLeft}d over` : ""}</div>
    </div>
  );
}

const archiveBtn = (onArchive, big) => onArchive && (
  <button onClick={(e) => { e.stopPropagation(); onArchive(); }} style={{ marginTop: 6, padding: big ? "9px 14px" : "2px 8px", fontFamily: mono, fontSize: big ? 12 : 10, fontWeight: 700, cursor: "pointer", borderRadius: 2, border: `1px solid ${C.sub}`, background: "transparent", color: C.sub }}>Archive</button>);

function ArtCell({ r, setFlag, big }) {
  const tap = big ? { padding: "9px 14px", fontSize: 12, border: `1px solid ${C.green}`, borderRadius: 3, textDecoration: "none" } : {};
  const j = r.job;
  if (!r.artApplies) return <span style={{ color: "#ccc" }}>--</span>;
  if (!r.artNeeded) return (
    <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
      <span style={pill(C.green)}>Ready</span>
      {(j.lisaChecklist || {}).art_ready && <button onClick={() => setFlag(j, { art_ready: false })} style={{ ...linkBtn, ...(big ? { padding: "8px 6px", fontSize: 12 } : {}) }}>undo</button>}
    </span>);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <span style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        {r.artWaitingOnCustomer ? <span style={pill(C.muted)}>Waiting on customer</span> : <span style={pill(C.orange)}>Needs prep</span>}
        {r.artNeededBy && <span style={{ fontSize: 10, color: r.artLate ? C.red : C.sub, fontWeight: r.artLate ? 700 : 400 }}>{r.artLate ? "late, was needed" : "by"} {fmt(r.artNeededBy)}</span>}
      </span>
      <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
        <select value={r.artOwner} onChange={(e) => setFlag(j, { art_owner: e.target.value })} style={{ fontFamily: mono, fontSize: big ? 14 : 10, padding: big ? "8px 6px" : "2px 4px", border: "1px solid #ddd", borderRadius: 2, background: "#fff" }}>
          <option>Andrew</option><option>Lisa</option>
        </select>
        <button onClick={() => setFlag(j, { art_ready: true })} style={{ ...linkBtn, color: C.green, fontWeight: 700, ...tap }}>{big ? "Mark art ready" : "Mark ready"}</button>
      </span>
    </div>
  );
}

function AndrewCell({ r, setFlag, big }) {
  const j = r.job;
  const opt = (v, l, color) => (
    <button onClick={() => setFlag(j, { needs_andrew: v })} style={{ padding: big ? "10px 14px" : "3px 8px", flex: big ? 1 : undefined, fontFamily: mono, fontSize: big ? 12 : 10, fontWeight: 700, cursor: "pointer", borderRadius: 2, border: `1px solid ${color}`, background: (r.needsAndrew === (v ? "yes" : "no")) ? color : "transparent", color: (r.needsAndrew === (v ? "yes" : "no")) ? "#fff" : color }}>{l}</button>);
  return (
    <span style={{ display: big ? "flex" : "inline-flex", gap: big ? 8 : 4, alignItems: "center" }}>
      {opt(true, big ? "Yes, needs Andrew" : "Yes", C.red)}{opt(false, big ? "Team can run it" : "Team OK", C.green)}
      {r.needsAndrew === "unset" && <span style={{ fontSize: 10, color: C.orange }}>?</span>}
    </span>);
}

const blanksColor = (r) => ({ ok: C.green, coming: C.sub, late: C.red, no_eta: C.orange, not_ordered: C.red }[r.blanks]);
const linkBtn = { background: "none", border: "none", padding: 0, fontFamily: mono, fontSize: 10, color: C.sub, cursor: "pointer", textDecoration: "underline" };

function Row({ r, onOpen, setFlag, onArchive }) {
  const j = r.job;
  const td = { padding: "9px 10px", borderBottom: "1px solid #f0ede8", verticalAlign: "top" };
  const sc = STAGE_COLORS[j.stage] || "#555";
  return (
    <tr style={{ background: j.isRush ? "#fef6f5" : "#fff" }}>
      <td style={td}><RunCell r={r} /></td>
      <td style={{ ...td, cursor: "pointer", minWidth: 180 }} onClick={onOpen}>
        <div style={{ fontSize: 10, color: C.gold, fontWeight: 700 }}>#{j.jobNum} {j.isRush && <span style={pill(C.red, true)}>Rush</span>}</div>
        <div style={{ fontWeight: 700 }}>{j.customer || j.company}</div>
        <div style={{ fontSize: 11, color: C.sub }}>{j.product}{j.qty ? ` · ${j.qty} u` : ""}</div>
      </td>
      <td style={td}><DecoTag type={j.decorationType} /></td>
      <td style={td}><span style={pill(sc)}>{STAGE_LABELS[j.stage] || j.stage}</span>
        {archiveBtn(onArchive)}</td>
      <td style={{ ...td, minWidth: 170 }}><WaitingCell j={j} setFlag={setFlag} /></td>
      <td style={{ ...td, color: blanksColor(r), fontWeight: r.blanksIssue ? 700 : 400, whiteSpace: "nowrap" }}>{r.blanksLabel}</td>
      <td style={td}><ArtCell r={r} setFlag={setFlag} /></td>
      <td style={td}><AndrewCell r={r} setFlag={setFlag} /></td>
      <td style={{ ...td, textAlign: "center" }}>{r.screens ?? (isScreen(j) ? <span style={{ color: C.orange }}>?</span> : <span style={{ color: "#ccc" }}>--</span>)}</td>
    </tr>);
}

function JobCardM({ r, onOpen, setFlag, onArchive }) {
  const j = r.job;
  const sc = STAGE_COLORS[j.stage] || "#555";
  return (
    <div style={{ background: "#fff", border: `1px solid ${j.isRush ? C.red : C.border}`, borderLeft: `4px solid ${j.isRush ? C.red : sc}`, borderRadius: 4, padding: 12, marginBottom: 8 }}>
      <div onClick={onOpen} style={{ display: "flex", justifyContent: "space-between", gap: 8, cursor: "pointer" }}>
        <div>
          <div style={{ fontSize: 10, color: C.gold, fontWeight: 700 }}>#{j.jobNum} {j.isRush && <span style={pill(C.red, true)}>Rush</span>}</div>
          <div style={{ fontWeight: 700, fontSize: 14 }}>{j.customer || j.company}</div>
          <div style={{ fontSize: 11, color: C.sub }}>{j.product}{j.qty ? ` · ${j.qty} u` : ""}</div>
          <div style={{ marginTop: 4 }}><DecoTag type={j.decorationType} big /></div>
        </div>
        <div style={{ textAlign: "right" }}><DueCell r={r} /></div>
      </div>
      <div style={{ margin: "8px 0 10px", display: "grid", gap: 4 }}>
        <div><span style={pill(sc)}>{STAGE_LABELS[j.stage] || j.stage}</span>{j.decorationDate && <span style={{ fontSize: 11, color: C.sub }}> · runs {fmtDay(j.decorationDate)}</span>}</div>
        <div style={{ fontSize: 12, color: blanksColor(r), fontWeight: r.blanksIssue ? 700 : 400 }}>Blanks: {r.blanksLabel}</div>
        {j.stage !== "in_production" && <div style={{ marginTop: 4 }}><div style={{ ...lbl, marginBottom: 4 }}>Waiting on</div><WaitingCell j={j} setFlag={setFlag} big /></div>}
        {r.screens != null && <div style={{ fontSize: 12, color: C.sub }}>{r.screens} screens</div>}
      </div>
      {r.artApplies && <div style={{ marginBottom: 10 }}><div style={{ ...lbl, marginBottom: 4 }}>Art</div><ArtCell r={r} setFlag={setFlag} big /></div>}
      <div><div style={{ ...lbl, marginBottom: 4 }}>Needs Andrew on the floor?</div><AndrewCell r={r} setFlag={setFlag} big /></div>
      {archiveBtn(onArchive, true)}
    </div>);
}
