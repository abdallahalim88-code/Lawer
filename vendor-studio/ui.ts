export function renderVendorStudioHtml(): string {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="theme-color" content="#08101c" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <meta name="apple-mobile-web-app-title" content="مطور سند" />
  <meta name="mobile-web-app-capable" content="yes" />
  <link rel="manifest" href="/manifest.webmanifest" />
  <link rel="apple-touch-icon" href="/icon-192.png" />
  <link rel="icon" type="image/png" href="/icon-192.png" />
  <link rel="icon" type="image/svg+xml" href="/icon.svg" />
  <title>لوحة المطور ومالك النظام | Sanad Vendor Studio</title>
  <style>
    :root, :root[data-theme="obsidian-dark"] {
      color-scheme: dark;
      --bg: #08101c;
      --bg-glow: #12243e;
      --surface: #101b2d;
      --surface-2: #16253d;
      --input-bg: #08101c;
      --code-bg: #050b14;
      --border: #253858;
      --border-strong: #38517c;
      --gold: #d4a84f;
      --gold-dim: rgba(212, 168, 79, 0.16);
      --gold-ink: #091220;
      --ink: #eef3fa;
      --muted: #97a9c4;
      --success: #34d399;
      --success-bg: rgba(16, 185, 129, 0.15);
      --danger: #f87171;
      --danger-bg: rgba(239, 68, 68, 0.15);
      --warn: #fbbf24;
      --warn-bg: rgba(245, 158, 11, 0.15);
      --blue: #60a5fa;
      --th-bg: rgba(0, 0, 0, 0.18);
      --chip-bg: rgba(8, 16, 28, 0.65);
      --radius: 12px;
      --shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
    }
    :root[data-theme="classic-navy"] {
      color-scheme: light;
      --bg: #f1f4f8;
      --bg-glow: #dde6f2;
      --surface: #ffffff;
      --surface-2: #e8eef6;
      --input-bg: #f8fafc;
      --code-bg: #0f2440;
      --border: #cbd6e4;
      --border-strong: #9fb2c9;
      --gold: #9a7028;
      --gold-dim: rgba(168, 130, 68, 0.16);
      --gold-ink: #ffffff;
      --ink: #11243d;
      --muted: #4c6078;
      --success: #0e6240;
      --success-bg: #e5f6ee;
      --danger: #a12525;
      --danger-bg: #fdecec;
      --warn: #8f560b;
      --warn-bg: #fdf3df;
      --blue: #1d4ed8;
      --th-bg: #edf2f8;
      --chip-bg: #eef3f9;
      --shadow: 0 8px 24px rgba(17, 36, 61, 0.08);
    }
    :root[data-theme="emerald-court"] {
      color-scheme: light;
      --bg: #e9f3ee;
      --bg-glow: #cfe5da;
      --surface: #ffffff;
      --surface-2: #e1efe8;
      --input-bg: #f4faf7;
      --code-bg: #0c2f24;
      --border: #bed8cb;
      --border-strong: #8fb8a3;
      --gold: #0f5f46;
      --gold-dim: rgba(15, 95, 70, 0.14);
      --gold-ink: #ffffff;
      --ink: #0b2c22;
      --muted: #396253;
      --success: #0f6342;
      --success-bg: #e1f5ec;
      --danger: #a12525;
      --danger-bg: #fdecec;
      --warn: #8d5c0b;
      --warn-bg: #fdf4e0;
      --blue: #0e6246;
      --th-bg: #e5f1eb;
      --chip-bg: #e8f3ed;
      --shadow: 0 8px 24px rgba(15, 59, 46, 0.09);
    }
    :root[data-theme="burgundy-royal"] {
      color-scheme: light;
      --bg: #f5eaee;
      --bg-glow: #e9d1da;
      --surface: #ffffff;
      --surface-2: #f1dfe6;
      --input-bg: #fcf6f8;
      --code-bg: #360d1a;
      --border: #dec4ce;
      --border-strong: #c298a7;
      --gold: #7c223c;
      --gold-dim: rgba(124, 34, 60, 0.13);
      --gold-ink: #ffffff;
      --ink: #380f1c;
      --muted: #6f4250;
      --success: #116241;
      --success-bg: #e5f6ee;
      --danger: #9f1f2b;
      --danger-bg: #fce9ec;
      --warn: #8e5a12;
      --warn-bg: #fcf2df;
      --blue: #6e223a;
      --th-bg: #f3e4ea;
      --chip-bg: #f5eaee;
      --shadow: 0 8px 24px rgba(74, 20, 36, 0.09);
    }
    :root[data-theme="slate-modern"] {
      color-scheme: light;
      --bg: #eaf0f7;
      --bg-glow: #d4e2f3;
      --surface: #ffffff;
      --surface-2: #e2ebf7;
      --input-bg: #f6f9fd;
      --code-bg: #0f172a;
      --border: #c6d5e7;
      --border-strong: #9cb4d1;
      --gold: #1d4ed8;
      --gold-dim: rgba(29, 78, 216, 0.12);
      --gold-ink: #ffffff;
      --ink: #0f172a;
      --muted: #475569;
      --success: #0e6240;
      --success-bg: #e5f6ee;
      --danger: #a12525;
      --danger-bg: #fdecec;
      --warn: #925408;
      --warn-bg: #fef3c7;
      --blue: #2563eb;
      --th-bg: #e9f0f9;
      --chip-bg: #edf3fb;
      --shadow: 0 8px 24px rgba(15, 23, 42, 0.08);
    }
    :root[data-theme="sand-ivory"] {
      color-scheme: light;
      --bg: #f5ecde;
      --bg-glow: #e8d8bd;
      --surface: #fffdf9;
      --surface-2: #efe3cf;
      --input-bg: #faf4ea;
      --code-bg: #2c1d13;
      --border: #dccab0;
      --border-strong: #c0a47d;
      --gold: #8c5920;
      --gold-dim: rgba(161, 104, 38, 0.14);
      --gold-ink: #ffffff;
      --ink: #2f1f14;
      --muted: #6e523d;
      --success: #146342;
      --success-bg: #e6f5ed;
      --danger: #9f2222;
      --danger-bg: #fceaea;
      --warn: #8c5309;
      --warn-bg: #fdf1d9;
      --blue: #704926;
      --th-bg: #f1e6d5;
      --chip-bg: #f5ebdc;
      --shadow: 0 8px 24px rgba(60, 42, 30, 0.09);
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: radial-gradient(circle at top right, var(--bg-glow) 0%, var(--bg) 55%);
      color: var(--ink);
      font-family: 'Segoe UI', Tahoma, Arial, sans-serif;
      line-height: 1.55;
      min-height: 100vh;
      transition: background 0.2s ease, color 0.2s ease;
    }
    button, input, select, textarea { font-family: inherit; font-size: 0.92rem; }
    .hidden { display: none !important; }
    .wrap { max-width: 1600px; margin: 0 auto; padding: 16px; }
    .vendor-shell { display: grid; grid-template-columns: 230px minmax(0, 1fr); gap: 16px; min-height: calc(100vh - 32px); }
    .vendor-sidebar {
      position: sticky;
      top: 16px;
      align-self: start;
      height: calc(100vh - 32px);
      background: linear-gradient(180deg, var(--surface) 0%, color-mix(in srgb, var(--surface) 82%, var(--bg) 18%) 100%);
      border: 1px solid var(--border);
      border-radius: 18px;
      padding: 14px 10px;
      box-shadow: var(--shadow);
      display: flex;
      flex-direction: column;
    }
    .sidebar-brand { display: flex; align-items: center; gap: 10px; padding: 4px 8px 16px; border-bottom: 1px solid var(--border); }
    .sidebar-brand strong { display: block; font-size: 0.92rem; }
    .sidebar-brand small { display: block; color: var(--muted); font-size: 0.72rem; margin-top: 2px; }
    .sidebar-nav { display: flex; flex-direction: column; gap: 5px; padding-top: 12px; }
    .sidebar-btn {
      width: 100%;
      border: 0;
      background: transparent;
      color: var(--muted);
      border-radius: 10px;
      padding: 10px 12px;
      display: flex;
      align-items: center;
      gap: 9px;
      cursor: pointer;
      font-weight: 700;
      text-align: start;
      transition: 0.15s ease;
    }
    .sidebar-btn svg { width: 18px; height: 18px; flex: 0 0 18px; }
    .sidebar-btn:hover { color: var(--ink); background: var(--surface-2); }
    .sidebar-btn.active { color: var(--gold); background: var(--gold-dim); box-shadow: inset 3px 0 0 var(--gold); }
    .sidebar-footer { margin-top: auto; border-top: 1px solid var(--border); padding: 12px 8px 2px; }
    .sidebar-user { display: flex; align-items: center; gap: 8px; }
    .sidebar-user-avatar { width: 34px; height: 34px; border-radius: 10px; display:grid; place-items:center; background:var(--gold-dim); color:var(--gold); font-weight:900; }
    .sidebar-user strong { display:block; font-size:.78rem; }
    .sidebar-user small { color:var(--muted); font-size:.68rem; }
    .vendor-main { min-width: 0; }
    .tabs { display:none; }
    .login-shell {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }
    .login-card {
      width: 100%;
      max-width: 420px;
      background: var(--surface);
      border: 1px solid var(--border-strong);
      border-radius: 18px;
      padding: 28px 24px;
      box-shadow: var(--shadow);
      text-align: center;
    }
    .brand-shield {
      width: 62px;
      height: 62px;
      margin: 0 auto 12px;
      border-radius: 16px;
      background: linear-gradient(145deg, #f1d58a 0%, #c99a43 48%, #8a601d 100%);
      color: #0b1424;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 900;
      font-size: 1.5rem;
      box-shadow: 0 10px 26px rgba(212, 168, 79, 0.32), inset 0 1px 0 rgba(255,255,255,.5);
      overflow: hidden;
    }
    .brand-shield svg { width: 72%; height: 72%; filter: drop-shadow(0 2px 2px rgba(0,0,0,.16)); }
    .login-card h1 { margin: 0 0 6px; font-size: 1.25rem; }
    .login-card p { margin: 0 0 20px; color: var(--muted); font-size: 0.86rem; }
    .topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
      padding: 14px 18px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      margin-bottom: 14px;
      box-shadow: var(--shadow);
    }
    .topbar-brand { display: flex; align-items: center; gap: 12px; }
    .topbar-brand h1 { margin: 0; font-size: 1.08rem; color: var(--ink); }
    .topbar-brand small { display: block; color: var(--gold); font-size: 0.78rem; }
    .mobile-banner {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      background: linear-gradient(90deg, rgba(212, 168, 79, 0.14), rgba(96, 165, 250, 0.12));
      border: 1px solid rgba(212, 168, 79, 0.35);
      border-radius: var(--radius);
      padding: 12px 14px;
      margin-bottom: 14px;
      font-size: 0.84rem;
    }
    .url-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: var(--chip-bg);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 5px 10px;
      direction: ltr;
      font-family: Consolas, monospace;
      font-size: 0.8rem;
      color: var(--gold);
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 10px;
      margin-bottom: 14px;
    }
    .kpi-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 12px 14px;
    }
    .kpi-card span { display: block; font-size: 0.78rem; color: var(--muted); }
    .kpi-card strong { display: block; font-size: 1.35rem; margin-top: 2px; color: var(--ink); }
    .kpi-card.gold strong { color: var(--gold); }
    .kpi-card.green strong { color: var(--success); }
    .kpi-card.warn strong { color: var(--warn); }
    .kpi-card.red strong { color: var(--danger); }
    .dashboard-head { display:flex; align-items:flex-end; justify-content:space-between; gap:12px; margin-bottom:14px; }
    .dashboard-card { background:transparent; border:0; padding:0; margin-bottom:14px; }
    .dashboard-head h2 { margin:0; font-size:1.28rem; }
    .dashboard-head p { margin:4px 0 0; color:var(--muted); font-size:.82rem; }
    .dashboard-grid { display:grid; grid-template-columns:minmax(0,1.7fr) minmax(280px,.8fr); gap:12px; }
    .insight-card { background:var(--surface); border:1px solid var(--border); border-radius:16px; padding:16px; box-shadow:var(--shadow); }
    .insight-card h3 { margin:0 0 12px; font-size:.92rem; }
    .action-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px; }
    .action-card {
      border:1px solid var(--border);
      background:linear-gradient(145deg,var(--surface),var(--surface-2));
      border-radius:14px;
      padding:14px;
      color:var(--ink);
      text-align:start;
      cursor:pointer;
      min-height:112px;
      display:flex;
      flex-direction:column;
      justify-content:space-between;
    }
    .action-card:hover { border-color:var(--gold); transform:translateY(-1px); }
    .action-card-icon { width:38px;height:38px;border-radius:11px;display:grid;place-items:center;background:var(--gold-dim);color:var(--gold);font-size:1.05rem; }
    .action-card strong { font-size:.86rem; }
    .action-card span { color:var(--muted);font-size:.72rem;margin-top:4px; }
    .health-row { display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px solid var(--border);font-size:.82rem; }
    .health-row:last-child { border-bottom:0; }
    .health-row strong { font-size:.9rem; }
    .tabs {
      display: flex;
      gap: 8px;
      overflow-x: auto;
      padding-bottom: 6px;
      margin-bottom: 14px;
    }
    .tab-btn {
      white-space: nowrap;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--muted);
      padding: 10px 16px;
      border-radius: 10px;
      cursor: pointer;
      font-weight: 700;
      transition: all 0.15s ease;
    }
    .tab-btn:hover { color: var(--ink); border-color: var(--gold); }
    .tab-btn.active {
      background: var(--gold-dim);
      border-color: var(--gold);
      color: var(--gold);
    }
    .sidebar-btn.tab-btn {
      border: 0;
      background: transparent;
      color: var(--muted);
      padding: 10px 12px;
      border-radius: 10px;
      box-shadow: none;
      width: 100%;
      text-align: start;
    }
    .sidebar-btn.tab-btn:hover { border-color: transparent; background: var(--surface-2); color: var(--ink); }
    .sidebar-btn.tab-btn.active { background: var(--gold-dim); border:0; color:var(--gold); box-shadow: inset 3px 0 0 var(--gold); }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 18px;
      margin-bottom: 14px;
      box-shadow: var(--shadow);
    }
    .card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px;
      margin-bottom: 14px;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--border);
    }
    .card-header h2 { margin: 0; font-size: 1.04rem; }
    .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 12px; }
    .grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; }
    .field { display: flex; flex-direction: column; gap: 5px; text-align: start; }
    .field.full { grid-column: 1 / -1; }
    .field label { font-size: 0.82rem; font-weight: 600; color: var(--muted); }
    .field input, .field select, .field textarea {
      width: 100%;
      background: var(--input-bg);
      color: var(--ink);
      border: 1px solid var(--border-strong);
      border-radius: 9px;
      padding: 9px 11px;
      outline: none;
    }
    .field input:focus, .field select:focus, .field textarea:focus {
      border-color: var(--gold);
      box-shadow: 0 0 0 2px rgba(212, 168, 79, 0.2);
    }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      border-radius: 9px;
      padding: 9px 14px;
      border: 1px solid transparent;
      font-weight: 700;
      cursor: pointer;
      transition: opacity 0.15s, transform 0.1s;
    }
    .btn:active { transform: scale(0.98); }
    .btn:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn-sm { padding: 6px 10px; font-size: 0.8rem; }
    .btn-gold { background: var(--gold); color: var(--gold-ink); }
    .btn-secondary { background: var(--surface-2); border-color: var(--border-strong); color: var(--ink); }
    .btn-success { background: var(--success-bg); border-color: rgba(52, 211, 153, 0.45); color: var(--success); }
    .btn-danger { background: var(--danger-bg); border-color: rgba(248, 113, 113, 0.45); color: var(--danger); }
    .btn-warn { background: var(--warn-bg); border-color: rgba(251, 191, 36, 0.45); color: var(--warn); }
    .row-actions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .duration-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
    .chip {
      border: 1px solid var(--border-strong);
      background: var(--bg);
      color: var(--muted);
      border-radius: 999px;
      padding: 5px 12px;
      font-size: 0.8rem;
      cursor: pointer;
      font-weight: 600;
    }
    .chip.active { background: var(--gold-dim); color: var(--gold); border-color: var(--gold); }
    .alert {
      padding: 10px 14px;
      border-radius: 10px;
      font-size: 0.86rem;
      margin-bottom: 12px;
      border: 1px solid transparent;
    }
    .alert-ok { background: var(--success-bg); border-color: rgba(52, 211, 153, 0.4); color: var(--success); }
    .alert-err { background: var(--danger-bg); border-color: rgba(248, 113, 113, 0.4); color: var(--danger); }
    .serial-box {
      background: var(--code-bg);
      color: #eef3fa;
      border: 1px dashed var(--gold);
      border-radius: 12px;
      padding: 14px;
      margin-top: 14px;
    }
    .serial-box .b-plan {
      background: rgba(212, 168, 79, 0.22);
      color: #f4d284;
    }
    .serial-box .serial-ok-heading { color: #6ee7b7; }
    .serial-box .serial-err-text { color: #fca5a5; }
    .serial-box .b-active { background: rgba(16, 185, 129, 0.22); color: #6ee7b7; }
    .serial-box .b-expired, .serial-box .b-suspended { background: rgba(239, 68, 68, 0.22); color: #fca5a5; }
    .serial-box code {
      display: block;
      direction: ltr;
      word-break: break-all;
      font-family: Consolas, monospace;
      color: #f4d284;
      font-size: 0.86rem;
      margin: 8px 0 12px;
      background: rgba(255,255,255,0.06);
      padding: 10px;
      border-radius: 8px;
    }
    .table-wrap { overflow-x: auto; }
    .table-toolbar { display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:0 0 10px; }
    .table-pagination { display:flex;align-items:center;justify-content:space-between;gap:10px;padding-top:12px;color:var(--muted);font-size:.8rem; }
    table { width: 100%; border-collapse: collapse; font-size: 0.84rem; min-width: 720px; }
    th, td { padding: 10px 8px; border-bottom: 1px solid var(--border); text-align: start; vertical-align: middle; }
    th { color: var(--muted); font-weight: 700; background: var(--th-bg); }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 0.74rem;
      font-weight: 700;
    }
    .b-active { background: var(--success-bg); color: var(--success); }
    .b-trial { background: var(--warn-bg); color: var(--warn); }
    .b-suspended, .b-expired { background: var(--danger-bg); color: var(--danger); }
    .b-plan { background: var(--gold-dim); color: var(--gold); }
    .theme-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(185px, 1fr)); gap: 8px; }
    .theme-card {
      display: flex;
      align-items: center;
      gap: 8px;
      border: 1px solid var(--border-strong);
      background: var(--bg);
      color: var(--ink);
      border-radius: 10px;
      padding: 8px 10px;
      cursor: pointer;
      text-align: start;
    }
    .theme-card.active { border-color: var(--gold); background: var(--gold-dim); }
    .dots { display: inline-flex; }
    .dot { width: 15px; height: 15px; border-radius: 50%; border: 2px solid var(--bg); margin-inline-start: -4px; }
    .dot:first-child { margin-inline-start: 0; }
    .log-box {
      background: #050b14;
      color: #b7e4c7;
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 12px;
      direction: ltr;
      font-family: Consolas, monospace;
      font-size: 0.78rem;
      white-space: pre-wrap;
      max-height: 240px;
      overflow-y: auto;
    }
    .modal-bg {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.7);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 14px;
      z-index: 200;
    }
    .modal-box {
      width: 100%;
      max-width: 560px;
      max-height: 90vh;
      overflow-y: auto;
      background: var(--surface);
      border: 1px solid var(--border-strong);
      border-radius: 16px;
      padding: 18px;
      box-shadow: var(--shadow);
    }
    .toast {
      position: fixed;
      bottom: 18px;
      left: 18px;
      right: 18px;
      max-width: 380px;
      margin: 0 auto;
      background: #162a47;
      border: 1px solid var(--gold);
      color: #fff;
      padding: 10px 14px;
      border-radius: 10px;
      text-align: center;
      font-weight: 700;
      z-index: 300;
      box-shadow: var(--shadow);
    }
    .vendor-bottom-nav { display: none; }
    @media (max-width: 720px) {
      .wrap { padding: 10px 10px 84px; }
      .vendor-shell { display:block; min-height:auto; }
      .vendor-sidebar { display:none; }
      .dashboard-grid { grid-template-columns:1fr; }
      .action-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
      .card { padding: 14px; }
      .topbar { padding: 12px; }
      .table-pagination { position:sticky;bottom:64px;background:var(--surface);padding:10px;border-radius:10px;border:1px solid var(--border); }
      .vendor-bottom-nav {
        position: fixed;
        bottom: 0;
        left: 0;
        right: 0;
        z-index: 150;
        display: grid;
        grid-template-columns: repeat(6, minmax(0, 1fr));
        background: var(--surface);
        border-top: 1px solid var(--border-strong);
        box-shadow: 0 -6px 20px rgba(0, 0, 0, 0.16);
        padding: 6px 4px calc(6px + env(safe-area-inset-bottom, 0px));
      }
      .vendor-bottom-btn {
        border: none;
        background: transparent;
        color: var(--muted);
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 2px;
        padding: 6px 2px;
        border-radius: 8px;
        font-size: 0.7rem;
        font-weight: 700;
        cursor: pointer;
      }
      .vendor-bottom-btn .ico { font-size: 1.08rem; line-height: 1; }
      .vendor-bottom-btn.active {
        color: var(--gold);
        background: var(--gold-dim);
      }
    }
  </style>
</head>
<body>
  <div id="login-view" class="login-shell">
    <form class="login-card" id="login-form">
      <div class="brand-shield" aria-label="شعار سند">
        <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <path d="M32 8L52 15V29C52 42 44 51 32 56C20 51 12 42 12 29V15L32 8Z" fill="#111827" opacity=".96"/>
          <path d="M32 15V49M20 20H44M16 24L23 38H18C16 34 16 29 16 24ZM48 24L41 38H46C48 34 48 29 48 24Z" stroke="#F7D98B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
          <circle cx="32" cy="17" r="2.5" fill="#F7D98B"/>
          <path d="M20 38H26M38 38H44" stroke="#F7D98B" stroke-width="2.2" stroke-linecap="round"/>
        </svg>
      </div>
      <h1>لوحة المطور ومالك النظام</h1>
      <p>Sanad Vendor Studio — أداة خاصة منفصلة لتوليد السيريال وإدارة المشتركين والتحكم من الموبايل والكمبيوتر</p>
      <div id="login-error" class="alert alert-err hidden"></div>
      <div class="field" style="margin-bottom:12px;">
        <label for="login-user">اسم مستخدم المالك</label>
        <input id="login-user" type="text" dir="ltr" placeholder="owner" required autocomplete="username" />
      </div>
      <div class="field" style="margin-bottom:16px;">
        <label for="login-pass">كلمة المرور</label>
        <input id="login-pass" type="password" dir="ltr" placeholder="••••••••" required autocomplete="current-password" />
      </div>
      <button type="submit" class="btn btn-gold" style="width:100%;">دخول لوحة المالك</button>
    </form>
  </div>

  <div id="app-view" class="wrap hidden">
    <div class="vendor-shell">
      <aside class="vendor-sidebar" aria-label="القائمة الرئيسية">
        <div class="sidebar-brand">
          <div class="brand-shield" style="width:42px;height:42px;margin:0;border-radius:12px;">
            <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <path d="M32 8L52 15V29C52 42 44 51 32 56C20 51 12 42 12 29V15L32 8Z" fill="#111827" opacity=".96"/>
              <path d="M32 15V49M20 20H44M16 24L23 38H18C16 34 16 29 16 24ZM48 24L41 38H46C48 34 48 29 48 24Z" stroke="#F7D98B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
              <circle cx="32" cy="17" r="2.5" fill="#F7D98B"/>
              <path d="M20 38H26M38 38H44" stroke="#F7D98B" stroke-width="2.2" stroke-linecap="round"/>
            </svg>
          </div>
          <div><strong>Sanad Studio</strong><small>لوحة المالك</small></div>
        </div>
        <nav class="sidebar-nav">
          <button type="button" class="sidebar-btn tab-btn active" data-tab="dashboard"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="5" rx="2"/><rect x="13" y="10" width="8" height="11" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/></svg><span>نظرة عامة</span></button>
          <button type="button" class="sidebar-btn tab-btn" data-tab="keygen"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="8" cy="15" r="4"/><path d="m11 12 9-9 2 2-2 2 2 2-3 3-2-2-3 3"/></svg><span>توليد الترخيص</span></button>
          <button type="button" class="sidebar-btn tab-btn" data-tab="subscribers"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 5.2a3.5 3.5 0 0 1 0 6.6M18 14a5.5 5.5 0 0 1 3.5 5"/></svg><span>المشتركون</span></button>
          <button type="button" class="sidebar-btn tab-btn" data-tab="verify"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3 20 6v5c0 5-3.4 8.2-8 10-4.6-1.8-8-5-8-10V6l8-3Z"/><path d="m8.5 12 2.2 2.2 4.8-5"/></svg><span>فحص السيريال</span></button>
          <button type="button" class="sidebar-btn tab-btn" data-tab="core"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 21v-7m0-4V3m8 18v-9m0-4V3m8 18v-5m0-4V3M2 14h4m4-6h4m4 6h4"/></svg><span>إعدادات النظام</span></button>
          <button type="button" class="sidebar-btn tab-btn" data-tab="security"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v3"/></svg><span>الأمان والحساب</span></button>
        </nav>
        <div class="sidebar-footer">
          <div class="sidebar-user"><div class="sidebar-user-avatar">س</div><div><strong id="owner-name-label">المالك</strong><small>حساب مدير النظام</small></div></div>
        </div>
      </aside>
      <main class="vendor-main">
    <header class="topbar">
      <div class="topbar-brand">
        <div>
          <h1>لوحة المالك والتنفيذ</h1>
          <small>Sanad Vendor Studio</small>
        </div>
      </div>
      <div class="row-actions">
        <select id="vendor-theme-select" aria-label="تغيير ثيم لوحة المطور" style="background:var(--surface-2);color:var(--ink);border:1px solid var(--border-strong);border-radius:8px;padding:6px 10px;font-weight:700;font-size:0.82rem;cursor:pointer;">
          <option value="obsidian-dark">🌙 الوضع الليلي</option>
          <option value="classic-navy">🏛️ الكحلي الملكي</option>
          <option value="emerald-court">⚖️ الأخضر القضائي</option>
          <option value="burgundy-royal">👑 العنابي الملكي</option>
          <option value="slate-modern">💼 الرمادي الدبلوماسي</option>
          <option value="sand-ivory">📜 العاجي الدافئ</option>
        </select>
        <button type="button" class="btn btn-gold btn-sm" id="btn-install-vendor">📲 تثبيت كتطبيق</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-refresh">تحديث</button>
        <button type="button" class="btn btn-danger btn-sm" id="btn-logout">خروج</button>
      </div>
    </header>

    <div class="mobile-banner">
      <div>
        <strong style="color:var(--gold);">📱 الوصول والتحكم من الموبايل:</strong>
        <span style="color:var(--muted);">افتح الرابط التالي من هاتفك على نفس الشبكة أو عبر رابط Cloudflare الأونلاين</span>
      </div>
      <div class="row-actions">
        <span class="url-chip" id="lan-url-chip">http://...</span>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-copy-lan">نسخ رابط الشبكة</button>
        <span class="url-chip hidden" id="tunnel-url-chip">https://...</span>
        <button type="button" class="btn btn-gold btn-sm hidden" id="btn-copy-tunnel">نسخ الرابط الأونلاين</button>
        <button type="button" class="btn btn-warn btn-sm" id="btn-show-vendor-qr">📱 عرض QR للموبايل</button>
      </div>
    </div>

    <div class="kpi-grid" id="kpi-grid">
      <div class="kpi-card"><span>إجمالي المشتركين</span><strong id="st-total">0</strong></div>
      <div class="kpi-card green"><span>اشتراك PRO نشط</span><strong id="st-active">0</strong></div>
      <div class="kpi-card warn"><span>تجريبي TRIAL</span><strong id="st-trial">0</strong></div>
      <div class="kpi-card warn"><span>قارب على الانتهاء (≤15 يوم)</span><strong id="st-expiring">0</strong></div>
      <div class="kpi-card red"><span>موقوف / منتهي</span><strong id="st-inactive">0</strong></div>
      <div class="kpi-card gold"><span>إجمالي التراخيص / الإيراد</span><strong id="st-revenue">0</strong></div>
    </div>

    <section id="tab-dashboard" class="dashboard-card">
      <div class="dashboard-head">
        <div><h2>نظرة عامة اليوم</h2><p>ملخص سريع لحالة الاشتراكات والتراخيص وإتاحة التشغيل</p></div>
        <button type="button" class="btn btn-secondary btn-sm" data-jump-tab="subscribers">عرض كل المشتركين</button>
      </div>
      <div class="dashboard-grid">
        <div class="insight-card">
          <h3>إجراءات سريعة</h3>
          <div class="action-grid">
            <button type="button" class="action-card" data-jump-tab="keygen"><span class="action-card-icon">⌁</span><div><strong>توليد ترخيص جديد</strong><span>عميل واحد + باقة مخصصة</span></div></button>
            <button type="button" class="action-card" data-jump-tab="subscribers"><span class="action-card-icon">◉</span><div><strong>متابعة المشتركين</strong><span>بحث وتجديد وتعطيل</span></div></button>
            <button type="button" class="action-card" data-jump-tab="verify"><span class="action-card-icon">✓</span><div><strong>فحص مفتاح التفعيل</strong><span>التحقق من التوقيع والمدة</span></div></button>
          </div>
        </div>
        <div class="insight-card">
          <h3>حالة النظام</h3>
          <div class="health-row"><span>القاعدة المحلية</span><strong id="health-db" class="b-active">متصلة</strong></div>
          <div class="health-row"><span>الوصول من الموبايل</span><strong id="health-mobile">جاهز</strong></div>
          <div class="health-row"><span>اشتراكات تحتاج متابعة</span><strong id="health-expiring">0</strong></div>
          <div class="health-row"><span>إجمالي التراخيص الصادرة</span><strong id="health-issued">0</strong></div>
        </div>
      </div>
    </section>

    <nav class="tabs" role="tablist" aria-label="أقسام لوحة المطور">
      <button type="button" class="tab-btn active" data-tab="dashboard">▦ نظرة عامة</button>
      <button type="button" class="tab-btn" data-tab="keygen">🔑 توليد السيريال وتفعيل اشتراك</button>
      <button type="button" class="tab-btn" data-tab="subscribers">👥 سجل المشتركين والاشتراكات</button>
      <button type="button" class="tab-btn" data-tab="verify">🛡️ فحص سيريال</button>
      <button type="button" class="tab-btn" data-tab="core">⚙️ أساس النظام والثيم وبناء النسخة</button>
      <button type="button" class="tab-btn" data-tab="security">🔒 الأمان والحساب</button>
    </nav>

    <!-- Tab 1: Keygen -->
    <section id="tab-keygen" class="card hidden">
      <div class="card-header">
        <h2>توليد مفتاح ترخيص (Serial Key) وتسجيل المشترك</h2>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-use-local-mid">قراءة كود هذا الجهاز تلقائياً</button>
      </div>
      <div id="kg-alert" class="alert hidden"></div>
      <form id="keygen-form" class="grid-2">
        <div class="field">
          <label for="kg-office">اسم المكتب / العميل *</label>
          <input id="kg-office" type="text" placeholder="مثال: مكتب النخبة للمحاماة" required />
        </div>
        <div class="field">
          <label for="kg-contact">اسم المستشار / المسؤول</label>
          <input id="kg-contact" type="text" placeholder="أ. ..." />
        </div>
        <div class="field">
          <label for="kg-phone">رقم الهاتف / واتساب</label>
          <input id="kg-phone" type="text" dir="ltr" placeholder="01000000000" />
        </div>
        <div class="field">
          <label for="kg-machine">كود الجهاز (Machine ID) *</label>
          <input id="kg-machine" type="text" dir="ltr" placeholder="XXXX-XXXX-XXXX-XXXX" required style="font-family:Consolas,monospace;" />
        </div>
        <div class="field">
          <label for="kg-plan">نوع الباقة</label>
          <select id="kg-plan">
            <option value="PRO">PRO — النسخة الكاملة غير محدودة</option>
            <option value="TRIAL">TRIAL — تجريبية محدودة</option>
          </select>
        </div>
        <div class="field">
          <label for="kg-price">المبلغ المدفوع (ج.م)</label>
          <input id="kg-price" type="number" min="0" step="1" value="0" />
        </div>
        <div class="field full">
          <label>مدة الاشتراك</label>
          <div class="duration-chips" id="duration-chips">
            <button type="button" class="chip" data-days="7">7 أيام</button>
            <button type="button" class="chip" data-days="30">شهر (30 يوم)</button>
            <button type="button" class="chip" data-days="90">3 شهور</button>
            <button type="button" class="chip" data-days="180">6 شهور</button>
            <button type="button" class="chip active" data-days="365">سنة (365 يوم)</button>
            <button type="button" class="chip" data-days="730">سنتان</button>
            <button type="button" class="chip" data-days="lifetime">مدى الحياة ∞</button>
            <button type="button" class="chip" data-days="custom">مدة مخصصة</button>
          </div>
          <input id="kg-custom-days" type="number" min="1" max="36500" placeholder="أدخل عدد الأيام" class="hidden" style="max-width:200px;margin-top:8px;" />
        </div>
        <div class="field full">
          <div style="padding:12px;border:1px solid var(--border-strong);border-radius:10px;background:rgba(212,168,79,0.06);">
            <strong style="color:var(--gold);display:block;margin-bottom:8px;font-size:0.88rem;">🎛️ حدود الأجهزة والمستخدمين وحماية قطع الإنترنت لهذا المشترك</strong>
            <div class="grid-3">
              <div class="field">
                <label for="kg-max-users">أقصى عدد مستخدمين (اتركه فارغ = ∞)</label>
                <input id="kg-max-users" type="number" min="1" placeholder="غير محدود" />
              </div>
              <div class="field">
                <label for="kg-max-desktop">أجهزة الكمبيوتر (PC)</label>
                <input id="kg-max-desktop" type="number" min="0" placeholder="غير محدود" />
              </div>
              <div class="field">
                <label for="kg-max-mobile">أجهزة الموبايل (0 = ممنوع)</label>
                <input id="kg-max-mobile" type="number" min="0" placeholder="غير محدود" />
              </div>
              <div class="field">
                <label for="kg-offline-days">أقصى مدة بدون إنترنت (أيام، 0 = أونلاين فقط)</label>
                <input id="kg-offline-days" type="number" min="0" placeholder="بدون قيد" />
              </div>
              <div class="field" style="grid-column: span 2;">
                <label for="kg-check-url">رابط سيرفر التحقق الأونلاين (لإيقاف التطبيق عن بُعد)</label>
                <div style="display:flex;gap:6px;">
                  <input id="kg-check-url" type="text" dir="ltr" placeholder="https://vendor.yourdomain.com" />
                  <button type="button" class="btn btn-secondary btn-sm" id="btn-fill-check-url" style="white-space:nowrap;">استخدام رابط النفق</button>
                </div>
                <div id="kg-check-url-hint" style="font-size:0.74rem;color:var(--muted);margin-top:4px;"></div>
              </div>
            </div>
          </div>
        </div>
        <div class="field full">
          <label for="kg-notes">ملاحظات داخلية (اختياري)</label>
          <textarea id="kg-notes" rows="2" placeholder="رقم الإيصال، تفاصيل الاتفاق..."></textarea>
        </div>
        <div class="field full">
          <button type="submit" class="btn btn-gold">🚀 توليد السيريال وحفظ الاشتراك الآن</button>
        </div>
      </form>

      <div id="kg-result" class="serial-box hidden">
        <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;align-items:center;">
          <strong class="serial-ok-heading">✅ تم توليد السيريال وتحديث سجل المشترك بنجاح</strong>
          <span class="badge b-plan" id="kg-res-meta">PRO</span>
        </div>
        <code id="kg-res-key"></code>
        <div class="row-actions">
          <button type="button" class="btn btn-gold btn-sm" id="btn-copy-serial">📋 نسخ السيريال</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-copy-wa">💬 نسخ رسالة واتساب للعميل</button>
          <a id="btn-open-wa" class="btn btn-success btn-sm hidden" target="_blank" rel="noopener">إرسال عبر واتساب</a>
          <button type="button" class="btn btn-warn btn-sm" id="btn-activate-local">⚡ تفعيل النسخة المحلية على هذا الجهاز</button>
        </div>
      </div>
    </section>

    <!-- Tab 2: Subscribers CRM -->
    <section id="tab-subscribers" class="card hidden">
      <div class="card-header">
        <h2>إدارة المشتركين وتجديد الاشتراكات</h2>
        <div class="row-actions">
          <input id="sub-search" type="search" placeholder="بحث بالاسم / الهاتف / Machine ID..." style="background:var(--bg);color:var(--ink);border:1px solid var(--border-strong);border-radius:8px;padding:7px 10px;" />
          <select id="sub-status-filter" style="background:var(--bg);color:var(--ink);border:1px solid var(--border-strong);border-radius:8px;padding:7px 10px;">
            <option value="all">كل الحالات</option>
            <option value="online">🟢 المتصلون الآن</option>
            <option value="active">نشط (PRO)</option>
            <option value="trial">تجريبي (TRIAL)</option>
            <option value="suspended">موقوف</option>
            <option value="expired">منتهي</option>
          </select>
          <select id="sub-plan-filter" aria-label="تصفية حسب الباقة" style="background:var(--bg);color:var(--ink);border:1px solid var(--border-strong);border-radius:8px;padding:7px 10px;">
            <option value="all">كل الباقات</option>
            <option value="PRO">PRO</option>
            <option value="TRIAL">TRIAL</option>
          </select>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-export-subs">تصدير CSV</button>
        </div>
      </div>
      <div class="table-toolbar">
        <span id="sub-results-label">—</span>
        <label>عدد الصفوف
          <select id="sub-page-size" style="margin-inline-start:6px;background:var(--bg);color:var(--ink);border:1px solid var(--border-strong);border-radius:8px;padding:5px 8px;">
            <option value="10">10</option><option value="25">25</option><option value="50">50</option>
          </select>
        </label>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>المكتب / العميل</th>
              <th>الهاتف</th>
              <th>كود الجهاز (Machine ID)</th>
              <th>الباقة والانتهاء</th>
              <th>الحصص وحالة الاتصال</th>
              <th>الحالة</th>
              <th>المدفوع</th>
              <th>إجراءات المالك</th>
            </tr>
          </thead>
          <tbody id="sub-tbody">
            <tr><td colspan="8" style="text-align:center;color:var(--muted);">جارٍ تحميل المشتركين...</td></tr>
          </tbody>
        </table>
      </div>
      <div class="table-pagination">
        <span id="sub-page-label">صفحة 1 من 1</span>
        <div class="row-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="sub-page-prev">السابق</button>
          <button type="button" class="btn btn-secondary btn-sm" id="sub-page-next">التالي</button>
        </div>
      </div>
    </section>

    <!-- Tab 3: Verify Key -->
    <section id="tab-verify" class="card hidden">
      <div class="card-header"><h2>فحص وتدقيق أي مفتاح سيريال (Ed25519)</h2></div>
      <form id="verify-form" class="field">
        <label for="verify-input">ألصق مفتاح السيريال (ELG1....)</label>
        <textarea id="verify-input" dir="ltr" rows="3" placeholder="ELG1.xxx.yyy" style="font-family:Consolas,monospace;"></textarea>
        <div style="margin-top:10px;">
          <button type="submit" class="btn btn-gold">فحص التوقيع والتفاصيل</button>
        </div>
      </form>
      <div id="verify-result" class="serial-box hidden"></div>
    </section>

    <!-- Tab 4: System Core Defaults & Build Client -->
    <section id="tab-core" class="card hidden">
      <div class="card-header">
        <div>
          <h2>تعديل أساس النظام والثيم الافتراضي وبناء نسخة العملاء</h2>
          <small style="color:var(--muted);">التعديلات تُحفظ في <code>shared/system-defaults.ts</code> وتُطبّق تلقائياً عند بناء نسخة العميل.</small>
        </div>
        <button type="button" class="btn btn-gold btn-sm" id="btn-build-client">📦 بناء وتحديث نسخة العميل</button>
      </div>
      <div id="core-alert" class="alert hidden"></div>
      <form id="core-form" class="grid-2">
        <div class="field">
          <label for="c-productName">اسم البرنامج الرئيسي</label>
          <input id="c-productName" type="text" required />
        </div>
        <div class="field">
          <label for="c-productShortTitle">العنوان المختصر</label>
          <input id="c-productShortTitle" type="text" />
        </div>
        <div class="field">
          <label for="c-productSubtitle">الوصف الفرعي للمنتج</label>
          <input id="c-productSubtitle" type="text" />
        </div>
        <div class="field">
          <label for="c-productVersion">رقم الإصدار</label>
          <input id="c-productVersion" type="text" dir="ltr" />
        </div>
        <div class="field">
          <label for="c-devName">اسم المبرمج / الدعم الفني</label>
          <input id="c-devName" type="text" required />
        </div>
        <div class="field">
          <label for="c-devPhone">رقم هاتف المبرمج (للترقية)</label>
          <input id="c-devPhone" type="text" dir="ltr" />
        </div>
        <div class="field">
          <label for="c-officeName">اسم المكتب الافتراضي للنسخة الجديدة</label>
          <input id="c-officeName" type="text" />
        </div>
        <div class="field">
          <label for="c-counselor">اسم المستشار الافتراضي</label>
          <input id="c-counselor" type="text" />
        </div>
        <div class="field">
          <label for="c-officeSubtitle">الوصف الفرعي للمكتب الافتراضي</label>
          <input id="c-officeSubtitle" type="text" />
        </div>
        <div class="field">
          <label for="c-officeAddress">عنوان المكتب الافتراضي</label>
          <input id="c-officeAddress" type="text" />
        </div>
        <div class="field full">
          <label>الثيم الافتراضي للنظام الجديد</label>
          <div class="theme-grid" id="core-themes-grid"></div>
        </div>
        <div class="field full">
          <label>حدود الباقة التجريبية (TRIAL)</label>
          <div class="grid-3">
            <div class="field"><label for="t-cases">القضايا</label><input id="t-cases" type="number" min="1" /></div>
            <div class="field"><label for="t-clients">العملاء</label><input id="t-clients" type="number" min="1" /></div>
            <div class="field"><label for="t-poas">التوكيلات</label><input id="t-poas" type="number" min="1" /></div>
            <div class="field"><label for="t-works">الأعمال الإدارية</label><input id="t-works" type="number" min="1" /></div>
            <div class="field"><label for="t-users">المستخدمين</label><input id="t-users" type="number" min="1" /></div>
          </div>
        </div>
        <div class="field">
          <label for="c-caseTypes">أنواع القضايا العامة (سطر لكل نوع)</label>
          <textarea id="c-caseTypes" rows="6"></textarea>
        </div>
        <div class="field">
          <label for="c-personalTypes">أنواع قضايا الأحوال الشخصية (سطر لكل نوع)</label>
          <textarea id="c-personalTypes" rows="4"></textarea>
          <label for="c-degrees" style="margin-top:8px;">درجات التقاضي ومواعيد الطعن (مثال: مستأنف عادي=60)</label>
          <textarea id="c-degrees" rows="5"></textarea>
        </div>
        <div class="field">
          <label for="c-poaTypes">أنواع التوكيلات (سطر لكل نوع)</label>
          <textarea id="c-poaTypes" rows="4"></textarea>
        </div>
        <div class="field">
          <label for="c-workTypes">أنواع الأعمال الإدارية (سطر لكل نوع)</label>
          <textarea id="c-workTypes" rows="4"></textarea>
        </div>
        <div class="field">
          <label for="c-docCats">تصنيفات المستندات (سطر لكل تصنيف)</label>
          <textarea id="c-docCats" rows="4"></textarea>
        </div>
        <div class="field">
          <label for="c-payMethods">طرق الدفع (سطر لكل طريقة)</label>
          <textarea id="c-payMethods" rows="4"></textarea>
        </div>
        <div class="field full">
          <button type="submit" class="btn btn-gold">💾 حفظ تعديلات أساس النظام</button>
        </div>
      </form>
      <div id="build-log-wrap" class="hidden" style="margin-top:14px;">
        <label style="font-size:0.84rem;color:var(--gold);display:block;margin-bottom:6px;" id="build-status-label">حالة البناء...</label>
        <div id="build-log" class="log-box"></div>
      </div>
    </section>

    <!-- Tab 5: Security -->
    <section id="tab-security" class="card hidden">
      <div class="card-header"><h2>أمان حساب المالك</h2></div>
      <div id="sec-alert" class="alert hidden"></div>
      <form id="pass-form" class="grid-2" style="max-width:560px;">
        <div class="field full">
          <label for="sec-cur">كلمة المرور الحالية</label>
          <input id="sec-cur" type="password" dir="ltr" required />
        </div>
        <div class="field">
          <label for="sec-new">كلمة المرور الجديدة</label>
          <input id="sec-new" type="password" dir="ltr" required minlength="6" />
        </div>
        <div class="field">
          <label for="sec-conf">تأكيد كلمة المرور الجديدة</label>
          <input id="sec-conf" type="password" dir="ltr" required minlength="6" />
        </div>
        <div class="field full">
          <button type="submit" class="btn btn-gold">تحديث كلمة مرور لوحة المالك</button>
        </div>
      </form>
    </section>
      </main>
    </div>
  </div>

  <!-- Edit Subscriber Modal -->
  <div id="edit-modal" class="modal-bg hidden">
    <div class="modal-box">
      <div class="card-header">
        <h2>تعديل بيانات المشترك / كود الجهاز</h2>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-close-modal">إغلاق</button>
      </div>
      <form id="edit-sub-form" class="grid-2">
        <input type="hidden" id="ed-id" />
        <div class="field"><label>اسم المكتب</label><input id="ed-office" required /></div>
        <div class="field"><label>اسم المسؤول</label><input id="ed-contact" /></div>
        <div class="field"><label>الهاتف</label><input id="ed-phone" dir="ltr" /></div>
        <div class="field"><label>كود الجهاز (Machine ID)</label><input id="ed-machine" dir="ltr" required /></div>
        <div class="field"><label>الباقة</label><select id="ed-plan"><option value="PRO">PRO</option><option value="TRIAL">TRIAL</option></select></div>
        <div class="field"><label>الحالة</label><select id="ed-status"><option value="active">نشط</option><option value="trial">تجريبي</option><option value="suspended">موقوف</option><option value="expired">منتهي</option></select></div>
        <div class="field"><label>تاريخ الانتهاء</label><input id="ed-expires" type="date" dir="ltr" /></div>
        <div class="field"><label>إجمالي المدفوع (ج.م)</label><input id="ed-price" type="number" min="0" /></div>
        <div class="field"><label>أقصى عدد مستخدمين</label><input id="ed-max-users" type="number" min="1" placeholder="غير محدود" /></div>
        <div class="field"><label>أجهزة الكمبيوتر (PC)</label><input id="ed-max-desktop" type="number" min="0" placeholder="غير محدود" /></div>
        <div class="field"><label>أجهزة الموبايل (0 = ممنوع)</label><input id="ed-max-mobile" type="number" min="0" placeholder="غير محدود" /></div>
        <div class="field"><label>أقصى مدة بدون إنترنت (أيام)</label><input id="ed-offline-days" type="number" min="0" placeholder="بدون قيد" /></div>
        <div class="field full"><label>رابط سيرفر التحقق الأونلاين</label><input id="ed-check-url" type="text" dir="ltr" placeholder="https://vendor.yourdomain.com" /></div>
        <div class="field full"><label>ملاحظات</label><textarea id="ed-notes" rows="2"></textarea></div>
        <div class="field full row-actions">
          <button type="submit" class="btn btn-gold">حفظ التعديلات</button>
          <button type="button" class="btn btn-secondary" id="btn-cancel-modal">إلغاء</button>
        </div>
      </form>
    </div>
  </div>

  <!-- Mobile QR Modal -->
  <div id="qr-modal" class="modal-bg hidden">
    <div class="modal-box" style="text-align:center;">
      <div class="card-header">
        <h2>📱 مسح QR لفتح لوحة المطور من الموبايل</h2>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-close-qr">إغلاق</button>
      </div>
      <div id="qr-modal-body" class="grid-2" style="margin-top:8px;"></div>
    </div>
  </div>

  <!-- Install App Guide Modal -->
  <div id="install-modal" class="modal-bg hidden">
    <div class="modal-box">
      <div class="card-header">
        <h2>📲 تثبيت لوحة المطور كتطبيق على الموبايل</h2>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-close-install">إغلاق</button>
      </div>
      <div style="font-size:0.9rem;line-height:1.75;">
        <p style="margin-top:0;"><strong>على أندرويد (Chrome):</strong> افتح رابط لوحة المطور من Chrome ← اضغط <strong>⋮</strong> ← اختر <strong>«تثبيت التطبيق» (Install App)</strong> أو <strong>«إضافة إلى الشاشة الرئيسية»</strong>.</p>
        <p><strong>على آيفون (Safari):</strong> افتح الرابط من Safari ← اضغط زر <strong>المشاركة</strong> أسفل الشاشة ← اختر <strong>«إضافة إلى الشاشة الرئيسية»</strong> ← <strong>إضافة</strong>.</p>
        <div class="alert alert-ok" style="margin-bottom:0;">ستظهر اللوحة بأيقونة المفتاح الذهبي <strong>مطور سند</strong> على شاشة هاتفك بوضع ملء الشاشة وشريط تنقل سفلي سريع.</div>
      </div>
    </div>
  </div>

  <!-- Mobile Bottom Navigation Bar -->
  <nav id="vendor-bottom-nav" class="vendor-bottom-nav hidden" aria-label="تنقل لوحة المطور للموبايل">
    <button type="button" class="vendor-bottom-btn active" data-tab="dashboard"><span class="ico">▦</span><span>الرئيسية</span></button>
    <button type="button" class="vendor-bottom-btn" data-tab="keygen"><span class="ico">🔑</span><span>السيريال</span></button>
    <button type="button" class="vendor-bottom-btn" data-tab="subscribers"><span class="ico">👥</span><span>المشتركين</span></button>
    <button type="button" class="vendor-bottom-btn" data-tab="verify"><span class="ico">🛡️</span><span>فحص</span></button>
    <button type="button" class="vendor-bottom-btn" data-tab="core"><span class="ico">⚙️</span><span>النظام</span></button>
    <button type="button" class="vendor-bottom-btn" data-tab="security"><span class="ico">🔒</span><span>الأمان</span></button>
  </nav>

  <div id="toast" class="toast hidden"></div>

  <script>
    const $ = (id) => document.getElementById(id);

    const THEMES = [
      { id: 'obsidian-dark', name: 'الوضع الليلي', c1: '#0f172a', c2: '#d4a84f', c3: '#08101c', bar: '#08101c' },
      { id: 'classic-navy', name: 'الكحلي الملكي', c1: '#11243d', c2: '#a88244', c3: '#f6f5f0', bar: '#11243d' },
      { id: 'emerald-court', name: 'الأخضر القضائي', c1: '#0f3b2e', c2: '#c49a3c', c3: '#f3f7f4', bar: '#0f3b2e' },
      { id: 'burgundy-royal', name: 'العنابي الملكي', c1: '#4a1424', c2: '#c59246', c3: '#faf5f6', bar: '#4a1424' },
      { id: 'slate-modern', name: 'الرمادي الدبلوماسي', c1: '#1e293b', c2: '#2563eb', c3: '#f1f5f9', bar: '#1e293b' },
      { id: 'sand-ivory', name: 'العاجي الدافئ', c1: '#3c2a1e', c2: '#b47b38', c3: '#faf6ef', bar: '#3c2a1e' }
    ];

    function applyVendorTheme(themeId, persist = true) {
      const matched = THEMES.find((t) => t.id === themeId) || THEMES[0];
      document.documentElement.setAttribute('data-theme', matched.id);
      const sel = $('vendor-theme-select');
      if (sel) sel.value = matched.id;
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', matched.bar);
      if (persist) {
        try { localStorage.setItem('sanad_vendor_theme', matched.id); } catch {}
      }
      return matched;
    }

    try {
      const savedVendorTheme = localStorage.getItem('sanad_vendor_theme');
      applyVendorTheme(savedVendorTheme || 'obsidian-dark', false);
    } catch {
      applyVendorTheme('obsidian-dark', false);
    }

    let state = {
      overview: null,
      subscribers: [],
      selectedDuration: '365',
      lastGenerated: null,
      coreThemeId: 'classic-navy',
      buildPollTimer: null,
      refreshReqId: 0,
      subscriberPage: 1,
      subscriberPageSize: 10
    };

    function toast(msg) {
      const el = $('toast');
      el.textContent = msg;
      el.classList.remove('hidden');
      clearTimeout(toast._t);
      toast._t = setTimeout(() => el.classList.add('hidden'), 2800);
    }

    async function api(url, opts = {}) {
      const res = await fetch(url, {
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
        ...opts
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401 && !url.includes('/auth/login')) {
          showLogin();
        }
        throw new Error(data.error || 'حدث خطأ أثناء تنفيذ العملية');
      }
      return data;
    }

    function showLogin() {
      $('login-view').classList.remove('hidden');
      $('app-view').classList.add('hidden');
      const bn = $('vendor-bottom-nav'); if (bn) bn.classList.add('hidden');
    }

    function showApp(user) {
      $('owner-name-label').textContent = user.fullName || user.username;
      $('login-view').classList.add('hidden');
      $('app-view').classList.remove('hidden');
      const bn = $('vendor-bottom-nav'); if (bn) bn.classList.remove('hidden');
      refreshAll();
    }

    function copyText(txt, okMsg) {
      if (!txt) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(() => toast(okMsg)).catch(() => fallbackCopy(txt, okMsg));
      } else {
        fallbackCopy(txt, okMsg);
      }
    }

    function fallbackCopy(txt, okMsg) {
      const ta = document.createElement('textarea');
      ta.value = txt;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); toast(okMsg); } catch {}
      ta.remove();
    }

    function parseOptNum(id) {
      const v = $(id).value.trim();
      if (v === '') return null;
      const n = Number(v);
      return Number.isFinite(n) ? Math.floor(n) : null;
    }

    function buildWhatsAppText(subOrLic) {
      const office = subOrLic.officeName || '';
      const plan = subOrLic.plan || 'PRO';
      const exp = subOrLic.expiresAt === '9999-12-31' ? 'مدى الحياة' : (subOrLic.expiresAt || '');
      const key = subOrLic.serialKey || subOrLic.lastSerialKey || '';
      const quotaLines = [];
      if (subOrLic.maxUsers != null) quotaLines.push('المستخدمون: ' + subOrLic.maxUsers);
      if (subOrLic.maxDesktopDevices != null) quotaLines.push('الكمبيوتر: ' + subOrLic.maxDesktopDevices);
      if (subOrLic.maxMobileDevices != null) quotaLines.push('الموبايل: ' + (subOrLic.maxMobileDevices === 0 ? 'غير مفعّل' : subOrLic.maxMobileDevices));
      if (subOrLic.maxOfflineDays != null) quotaLines.push('التحقق الأونلاين كل: ' + (subOrLic.maxOfflineDays === 0 ? 'اتصال دائم' : (subOrLic.maxOfflineDays + ' يوم')));
      return 'أهلاً بحضرتك 🌟\\nتم تفعيل اشتراك برنامج سند سيستم (Sanad System)\\n' +
        (office ? 'المكتب: ' + office + '\\n' : '') +
        'الباقة: ' + plan + '\\n' +
        'الصلاحية حتى: ' + exp + '\\n' +
        (quotaLines.length ? quotaLines.join(' | ') + '\\n' : '') + '\\n' +
        'مفتاح التفعيل (Serial Key):\\n' + key + '\\n\\n' +
        'مع تحيات م. عبدالله علي محمد | الدعم الفني: 01030318154';
    }

    function normalizeWaPhone(phone) {
      const d = String(phone || '').replace(/\\D/g, '');
      if (!d) return '';
      if (d.startsWith('01') && d.length === 11) return '2' + d;
      return d;
    }

    function escapeHtml(s) {
      return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    async function refreshAll() {
      const reqId = ++state.refreshReqId;
      try {
        const [ov, subs] = await Promise.all([
          api('/api/vendor/overview'),
          api('/api/vendor/subscribers?' + new URLSearchParams({
            search: $('sub-search').value.trim(),
            status: $('sub-status-filter').value,
            plan: $('sub-plan-filter').value
          }).toString())
        ]);
        if (reqId !== state.refreshReqId) return;
        state.overview = ov;
        state.subscribers = subs;
        $('btn-build-client').disabled = ov.canEditCore === false;
        $('st-total').textContent = ov.stats.totalSubscribers;
        $('st-active').textContent = ov.stats.activeSubscribers;
        $('st-trial').textContent = ov.stats.trialSubscribers;
        $('st-expiring').textContent = ov.stats.expiringSoonSubscribers;
        $('st-inactive').textContent = ov.stats.suspendedSubscribers + ov.stats.expiredSubscribers;
        $('st-revenue').textContent = ov.stats.totalLicensesIssued + ' / ' + ov.stats.totalRevenue.toLocaleString('ar-EG') + ' ج.م';
        if ($('health-expiring')) $('health-expiring').textContent = ov.stats.expiringSoonSubscribers + ov.stats.expiredSubscribers;
        if ($('health-issued')) $('health-issued').textContent = ov.stats.totalLicensesIssued;
        if ($('health-mobile')) $('health-mobile').textContent = ov.tunnelUrl ? 'متصل أونلاين' : 'شبكة داخلية';
        $('lan-url-chip').textContent = ov.lanUrl;
        if (ov.tunnelUrl) {
          $('tunnel-url-chip').textContent = ov.tunnelUrl;
          $('tunnel-url-chip').classList.remove('hidden');
          $('btn-copy-tunnel').classList.remove('hidden');
          const checkInput = $('kg-check-url');
          if (checkInput && !checkInput.value.trim()) {
            checkInput.value = ov.tunnelUrl;
          }
          const hint = $('kg-check-url-hint');
          if (hint) {
            hint.textContent = '✓ مرتبط تلقائيًا برابط النفق النشط حاليًا (يُفضّل استخدام دومين ثابت للعملاء الدائمين).';
            hint.style.color = 'var(--success, #16a34a)';
          }
        } else {
          $('tunnel-url-chip').classList.add('hidden');
          $('btn-copy-tunnel').classList.add('hidden');
          const hint = $('kg-check-url-hint');
          if (hint) {
            hint.textContent = 'شغّل رابط النفق الأونلاين للربط التلقائي، أو أدخل رابط دومين ثابت للوحة المطور.';
            hint.style.color = 'var(--muted)';
          }
        }
        renderSubscribers();
      } catch (e) {
        toast(e.message);
      }
    }

    function renderSubscribers() {
      const tb = $('sub-tbody');
      const pageSize = state.subscriberPageSize;
      const totalPages = Math.max(1, Math.ceil(state.subscribers.length / pageSize));
      state.subscriberPage = Math.min(state.subscriberPage, totalPages);
      const start = (state.subscriberPage - 1) * pageSize;
      const pageItems = state.subscribers.slice(start, start + pageSize);
      $('sub-results-label').textContent = state.subscribers.length
        ? 'عرض ' + (start + 1) + '–' + Math.min(start + pageSize, state.subscribers.length) + ' من ' + state.subscribers.length + ' مشترك'
        : 'لا توجد نتائج';
      $('sub-page-label').textContent = 'صفحة ' + state.subscriberPage + ' من ' + totalPages;
      $('sub-page-prev').disabled = state.subscriberPage <= 1;
      $('sub-page-next').disabled = state.subscriberPage >= totalPages;
      if (!state.subscribers.length) {
        tb.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--muted);padding:20px;">لا يوجد مشتركون مطابقون حالياً. قم بتوليد أول سيريال من تبويب (توليد السيريال).</td></tr>';
        return;
      }
      const statusLabels = { active: 'نشط', trial: 'تجريبي', suspended: 'موقوف', expired: 'منتهي' };
      tb.innerHTML = pageItems.map((s) => {
        const exp = s.expiresAt === '9999-12-31' ? 'مدى الحياة' : s.expiresAt;
        const rem = s.daysRemaining === null ? '' : (s.daysRemaining < 0 ? ' (منتهي)' : ' (' + s.daysRemaining + ' يوم)');
        const toggleLabel = s.status === 'suspended' ? 'تفعيل' : 'إيقاف';
        const toggleCls = s.status === 'suspended' ? 'btn-success' : 'btn-warn';
        const quotas = [
          '👤 ' + (s.maxUsers == null ? '∞' : s.maxUsers),
          '💻 ' + (s.maxDesktopDevices == null ? '∞' : s.maxDesktopDevices),
          '📱 ' + (s.maxMobileDevices == null ? '∞' : (s.maxMobileDevices === 0 ? '✗' : s.maxMobileDevices))
        ].join(' · ');
        const offlineBadge = s.maxOfflineDays != null
          ? '<div style="font-size:0.72rem;color:var(--gold);">🌐 ' + (s.maxOfflineDays === 0 ? 'أونلاين فقط' : ('كل ' + s.maxOfflineDays + ' يوم')) + '</div>'
          : '';
        const lastSeen = s.lastCheckinAt
          ? '<div style="font-size:0.72rem;margin-top:3px;">' +
              (s.isOnline
                ? '<span style="color:#15803d;font-weight:700;">● متصل الآن</span>'
                : '<span style="color:var(--muted);">آخر اتصال: ' + escapeHtml(s.lastCheckinAt.slice(0, 16).replace('T', ' ')) + '</span>') +
              (s.lastCheckinIp ? ' <span dir="ltr" style="color:var(--muted);font-family:Consolas,monospace;">(' + escapeHtml(s.lastCheckinIp) + ')</span>' : '') +
            '</div>'
          : '<div style="font-size:0.7rem;color:var(--muted);margin-top:3px;">لم يتصل أونلاين بعد</div>';
        const liveUsage = (s.lastActiveUsers != null || s.lastDesktopSessions != null || s.lastMobileSessions != null)
          ? '<div style="font-size:0.72rem;color:var(--gold);margin-top:2px;">المتصل فعلياً: ' +
              '👤 ' + (s.lastActiveUsers ?? 0) + ' · 💻 ' + (s.lastDesktopSessions ?? 0) + ' · 📱 ' + (s.lastMobileSessions ?? 0) +
            '</div>'
          : '';
        const officeSub = s.lastOfficeName && s.lastOfficeName !== s.officeName
          ? '<div style="font-size:0.72rem;color:var(--gold);">اسم المكتب الفعلي: ' + escapeHtml(s.lastOfficeName) + '</div>'
          : '';
        return '<tr>' +
          '<td><strong>' + escapeHtml(s.officeName) + '</strong>' + officeSub + '<div style="font-size:0.76rem;color:var(--muted);">' + escapeHtml(s.contactName || '—') + '</div></td>' +
          '<td dir="ltr">' + escapeHtml(s.phone || '—') + '</td>' +
          '<td><code dir="ltr" style="color:var(--gold);font-family:Consolas,monospace;">' + escapeHtml(s.machineId) + '</code></td>' +
          '<td><span class="badge b-plan">' + escapeHtml(s.plan) + '</span><div style="font-size:0.76rem;color:var(--muted);">' + escapeHtml(exp + rem) + '</div></td>' +
          '<td><div style="font-size:0.78rem;white-space:nowrap;">' + quotas + '</div>' + offlineBadge + liveUsage + lastSeen + '</td>' +
          '<td><span class="badge b-' + escapeHtml(s.status) + '">' + (statusLabels[s.status] || s.status) + '</span></td>' +
          '<td>' + Number(s.pricePaid || 0).toLocaleString('ar-EG') + ' ' + escapeHtml(s.currency || 'ج.م') + '</td>' +
          '<td><div class="row-actions">' +
            '<button class="btn btn-gold btn-sm" data-act="renew-365" data-id="' + escapeHtml(s.id) + '">تجديد سنة</button>' +
            '<button class="btn btn-secondary btn-sm" data-act="renew-30" data-id="' + escapeHtml(s.id) + '">+30 يوم</button>' +
            '<button class="btn btn-secondary btn-sm" data-act="copy-wa" data-id="' + escapeHtml(s.id) + '">واتساب</button>' +
            '<button class="btn ' + toggleCls + ' btn-sm" data-act="toggle" data-id="' + escapeHtml(s.id) + '">' + toggleLabel + '</button>' +
            '<button class="btn btn-secondary btn-sm" data-act="edit" data-id="' + escapeHtml(s.id) + '">تعديل</button>' +
            '<button class="btn btn-danger btn-sm" data-act="del" data-id="' + escapeHtml(s.id) + '">حذف</button>' +
          '</div></td></tr>';
      }).join('');
    }

    function exportSubscribersCsv() {
      const columns = [
        ['اسم المكتب', 'officeName'],
        ['اسم المسؤول', 'contactName'],
        ['الهاتف', 'phone'],
        ['البريد الإلكتروني', 'email'],
        ['معرف الجهاز', 'machineId'],
        ['الباقة', 'plan'],
        ['الحالة', 'status'],
        ['تاريخ الانتهاء', 'expiresAt'],
        ['المبلغ المدفوع', 'pricePaid'],
        ['العملة', 'currency'],
        ['آخر اتصال', 'lastCheckinAt']
      ];
      const escapeCsv = (value) => {
        let text = String(value ?? '');
        if (/^[\s]*[=+\-@]/.test(text)) text = "'" + text;
        return '"' + text.replace(/"/g, '""') + '"';
      };
      const csv = [
        columns.map(([label]) => escapeCsv(label)).join(','),
        ...state.subscribers.map((subscriber) =>
          columns.map(([, key]) => escapeCsv(subscriber[key])).join(',')
        )
      ].join('\\r\\n');
      const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'sanad-subscribers-' + new Date().toISOString().slice(0, 10) + '.csv';
      link.click();
      URL.revokeObjectURL(url);
      toast('تم تصدير قائمة المشتركين الحالية إلى CSV');
    }

    function renderCoreThemes() {
      $('core-themes-grid').innerHTML = THEMES.map((t) =>
        '<button type="button" class="theme-card ' + (state.coreThemeId === t.id ? 'active' : '') + '" data-theme-id="' + t.id + '">' +
        '<span class="dots"><span class="dot" style="background:' + t.c1 + '"></span><span class="dot" style="background:' + t.c2 + '"></span><span class="dot" style="background:' + t.c3 + '"></span></span>' +
        '<span style="font-size:0.82rem;font-weight:700;">' + t.name + '</span></button>'
      ).join('');
    }

    async function loadCoreDefaults() {
      const alertEl = $('core-alert');
      alertEl.classList.add('hidden');
      try {
        const d = await api('/api/vendor/system-core');
        $('c-productName').value = d.productName || '';
        $('c-productShortTitle').value = d.productShortTitle || '';
        $('c-productSubtitle').value = d.productSubtitle || '';
        $('c-productVersion').value = d.productVersion || '';
        $('c-devName').value = d.developerName || '';
        $('c-devPhone').value = d.developerPhone || '';
        $('c-officeName').value = d.defaultOfficeName || '';
        $('c-counselor').value = d.defaultCounselorName || '';
        $('c-officeSubtitle').value = d.defaultOfficeSubtitle || '';
        $('c-officeAddress').value = d.defaultOfficeAddress || '';
        state.coreThemeId = d.defaultThemeId || 'classic-navy';
        renderCoreThemes();
        $('t-cases').value = d.trialLimits?.cases ?? 10;
        $('t-clients').value = d.trialLimits?.clients ?? 10;
        $('t-poas').value = d.trialLimits?.poas ?? 10;
        $('t-works').value = d.trialLimits?.adminWorks ?? 10;
        $('t-users').value = d.trialLimits?.users ?? 1;
        $('c-caseTypes').value = (d.caseTypes || []).join('\\n');
        $('c-personalTypes').value = (d.personalStatusCaseTypes || []).join('\\n');
        $('c-degrees').value = (d.litigationDegrees || []).map((deg) => deg + '=' + (d.appealDefaultDays?.[deg] ?? 40)).join('\\n');
        $('c-poaTypes').value = (d.poaTypes || []).join('\\n');
        $('c-workTypes').value = (d.adminWorkTypes || []).join('\\n');
        $('c-docCats').value = (d.docCategories || []).join('\\n');
        $('c-payMethods').value = (d.paymentMethods || []).join('\\n');
      } catch (e) {
        alertEl.className = 'alert alert-err';
        alertEl.textContent = e.message;
        alertEl.classList.remove('hidden');
      }
    }

    // Event bindings
    $('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('login-error').classList.add('hidden');
      try {
        const res = await api('/api/vendor/auth/login', {
          method: 'POST',
          body: JSON.stringify({ username: $('login-user').value.trim(), password: $('login-pass').value })
        });
        showApp(res.user);
      } catch (err) {
        $('login-error').textContent = err.message;
        $('login-error').classList.remove('hidden');
      }
    });

    $('btn-logout').addEventListener('click', async () => {
      try { await api('/api/vendor/auth/logout', { method: 'POST' }); } catch {}
      showLogin();
    });
    $('btn-refresh').addEventListener('click', refreshAll);
    $('btn-copy-lan').addEventListener('click', () => copyText($('lan-url-chip').textContent, 'تم نسخ رابط الشبكة للموبايل'));
    $('btn-copy-tunnel').addEventListener('click', () => copyText($('tunnel-url-chip').textContent, 'تم نسخ الرابط الأونلاين للموبايل'));
    $('btn-close-qr').addEventListener('click', () => $('qr-modal').classList.add('hidden'));
    $('btn-show-vendor-qr').addEventListener('click', async () => {
      try {
        const res = await api('/api/vendor/qr');
        const body = $('qr-modal-body');
        body.innerHTML =
          '<div style="padding:12px;border:1px solid var(--border);border-radius:12px;background:var(--bg);">' +
            '<strong style="color:var(--gold);display:block;margin-bottom:6px;">🌐 الرابط الأونلاين (من خارج البيت)</strong>' +
            (res.tunnelQr
              ? '<img src="' + res.tunnelQr + '" style="width:190px;height:190px;border-radius:10px;background:#fff;padding:6px;" /><div dir="ltr" style="font-size:0.74rem;word-break:break-all;margin-top:6px;color:var(--muted);">' + escapeHtml(res.tunnelUrl) + '</div>'
              : '<p style="font-size:0.82rem;color:var(--muted);">فعّل "رابط التحكم من الموبايل أونلاين (Cloudflare Tunnel)" من أيقونة المفتاح الذهبي بجانب الساعة ليظهر QR الأونلاين هنا.</p>') +
          '</div>' +
          '<div style="padding:12px;border:1px solid var(--border);border-radius:12px;background:var(--bg);">' +
            '<strong style="color:var(--blue);display:block;margin-bottom:6px;">📶 واي فاي المنزل (LAN)</strong>' +
            '<img src="' + res.lanQr + '" style="width:190px;height:190px;border-radius:10px;background:#fff;padding:6px;" />' +
            '<div dir="ltr" style="font-size:0.74rem;word-break:break-all;margin-top:6px;color:var(--muted);">' + escapeHtml(res.lanUrl) + '</div>' +
          '</div>';
        $('qr-modal').classList.remove('hidden');
      } catch (err) {
        toast(err.message);
      }
    });
    $('btn-fill-check-url').addEventListener('click', () => {
      const t = state.overview?.tunnelUrl;
      if (t) {
        $('kg-check-url').value = t;
        toast('تم تعبئة رابط التحقق الأونلاين من النفق الحالي');
      } else {
        toast('شغّل رابط Cloudflare Tunnel أو أدخل رابط استضافة لوحة المطور الدائم');
      }
    });

    function switchVendorTab(tab) {
      document.querySelectorAll('.tab-btn, .vendor-bottom-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.tab === tab);
      });
      const kpis = $('kpi-grid');
      if (kpis) kpis.classList.toggle('hidden', tab !== 'dashboard');
      ['dashboard', 'keygen', 'subscribers', 'verify', 'core', 'security'].forEach((t) => {
        if (t === 'dashboard') {
          const el = $('tab-dashboard');
          if (el) el.classList.toggle('hidden', t !== tab);
          return;
        }
        $('tab-' + t).classList.toggle('hidden', t !== tab);
      });
      if (tab === 'core') {
        loadCoreDefaults();
        pollBuildStatus();
      }
      if (tab === 'subscribers') refreshAll();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    document.querySelectorAll('.tab-btn, .vendor-bottom-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchVendorTab(btn.dataset.tab));
    });
    document.querySelectorAll('[data-jump-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchVendorTab(btn.dataset.jumpTab));
    });

    $('vendor-theme-select').addEventListener('change', (e) => {
      const m = applyVendorTheme(e.target.value, true);
      toast('تم تطبيق ثيم: ' + m.name);
    });

    let deferredVendorPrompt = null;
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredVendorPrompt = e;
    });
    window.addEventListener('appinstalled', () => {
      deferredVendorPrompt = null;
      const ib = $('btn-install-vendor');
      if (ib) ib.classList.add('hidden');
      toast('تم تثبيت تطبيق مطور سند بنجاح');
    });
    if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) {
      const ib = $('btn-install-vendor');
      if (ib) ib.classList.add('hidden');
    }
    $('btn-install-vendor').addEventListener('click', async () => {
      if (deferredVendorPrompt) {
        deferredVendorPrompt.prompt();
        const choice = await deferredVendorPrompt.userChoice.catch(() => ({ outcome: 'dismissed' }));
        deferredVendorPrompt = null;
        if (choice.outcome === 'accepted') toast('جارٍ تثبيت تطبيق مطور سند...');
        return;
      }
      $('install-modal').classList.remove('hidden');
    });
    $('btn-close-install').addEventListener('click', () => $('install-modal').classList.add('hidden'));

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch(() => undefined);
      });
    }

    document.querySelectorAll('#duration-chips .chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('#duration-chips .chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        state.selectedDuration = chip.dataset.days;
        $('kg-custom-days').classList.toggle('hidden', state.selectedDuration !== 'custom');
      });
    });

    $('btn-use-local-mid').addEventListener('click', () => {
      if (state.overview?.localMachineId) {
        $('kg-machine').value = state.overview.localMachineId;
        toast('تم وضع كود هذا الجهاز: ' + state.overview.localMachineId);
      }
    });

    $('keygen-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const alertEl = $('kg-alert');
      alertEl.classList.add('hidden');
      try {
        const isLife = state.selectedDuration === 'lifetime';
        const days = isLife ? undefined : Number(state.selectedDuration === 'custom' ? $('kg-custom-days').value : state.selectedDuration);
        const res = await api('/api/vendor/licenses/generate', {
          method: 'POST',
          body: JSON.stringify({
            officeName: $('kg-office').value.trim(),
            contactName: $('kg-contact').value.trim(),
            phone: $('kg-phone').value.trim(),
            machineId: $('kg-machine').value.trim(),
            plan: $('kg-plan').value,
            days,
            lifetime: isLife,
            pricePaid: Number($('kg-price').value || 0),
            maxUsers: parseOptNum('kg-max-users'),
            maxDesktopDevices: parseOptNum('kg-max-desktop'),
            maxMobileDevices: parseOptNum('kg-max-mobile'),
            maxOfflineDays: parseOptNum('kg-offline-days'),
            onlineCheckUrl: $('kg-check-url').value.trim(),
            notes: $('kg-notes').value.trim()
          })
        });
        state.lastGenerated = res;
        $('kg-res-key').textContent = res.license.serialKey;
        const expText = res.license.expiresAt === '9999-12-31' ? 'مدى الحياة' : res.license.expiresAt;
        $('kg-res-meta').textContent = res.license.plan + ' • ينتهي: ' + expText;
        $('kg-result').classList.remove('hidden');
        const waPhone = normalizeWaPhone(res.subscriber.phone);
        if (waPhone) {
          $('btn-open-wa').href = 'https://wa.me/' + waPhone + '?text=' + encodeURIComponent(buildWhatsAppText({ ...res.subscriber, serialKey: res.license.serialKey, expiresAt: res.license.expiresAt }));
          $('btn-open-wa').classList.remove('hidden');
        } else {
          $('btn-open-wa').classList.add('hidden');
        }
        toast('تم توليد السيريال بنجاح');
        refreshAll();
      } catch (err) {
        alertEl.className = 'alert alert-err';
        alertEl.textContent = err.message;
        alertEl.classList.remove('hidden');
      }
    });

    $('btn-copy-serial').addEventListener('click', () => copyText(state.lastGenerated?.license?.serialKey || '', 'تم نسخ السيريال'));
    $('btn-copy-wa').addEventListener('click', () => {
      if (!state.lastGenerated) return;
      copyText(buildWhatsAppText({ ...state.lastGenerated.subscriber, serialKey: state.lastGenerated.license.serialKey, expiresAt: state.lastGenerated.license.expiresAt }), 'تم نسخ رسالة الواتساب جاهزة');
    });
    $('btn-activate-local').addEventListener('click', async () => {
      if (!state.lastGenerated) return;
      try {
        const res = await api('/api/vendor/licenses/activate-local', {
          method: 'POST',
          body: JSON.stringify({ serialKey: state.lastGenerated.license.serialKey })
        });
        toast('تم تفعيل النسخة المحلية بنجاح: ' + res.plan);
      } catch (err) {
        toast(err.message);
      }
    });

    let subSearchTimer = null;
    $('sub-search').addEventListener('input', () => {
      clearTimeout(subSearchTimer);
      state.subscriberPage = 1;
      subSearchTimer = setTimeout(refreshAll, 220);
    });
    $('sub-status-filter').addEventListener('change', () => {
      state.subscriberPage = 1;
      refreshAll();
    });
    $('sub-plan-filter').addEventListener('change', () => {
      state.subscriberPage = 1;
      refreshAll();
    });
    $('sub-page-size').addEventListener('change', () => {
      state.subscriberPageSize = Number($('sub-page-size').value);
      state.subscriberPage = 1;
      renderSubscribers();
    });
    $('sub-page-prev').addEventListener('click', () => {
      if (state.subscriberPage > 1) {
        state.subscriberPage -= 1;
        renderSubscribers();
      }
    });
    $('sub-page-next').addEventListener('click', () => {
      if (state.subscriberPage < Math.ceil(state.subscribers.length / state.subscriberPageSize)) {
        state.subscriberPage += 1;
        renderSubscribers();
      }
    });
    $('btn-export-subs').addEventListener('click', exportSubscribersCsv);

    $('sub-tbody').addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const id = btn.dataset.id;
      const act = btn.dataset.act;
      const sub = state.subscribers.find((x) => x.id === id);
      if (!sub) return;
      try {
        if (act === 'renew-365' || act === 'renew-30') {
          const days = act === 'renew-365' ? 365 : 30;
          const res = await api('/api/vendor/licenses/generate', {
            method: 'POST',
            body: JSON.stringify({ subscriberId: sub.id, machineId: sub.machineId, plan: 'PRO', days, officeName: sub.officeName })
          });
          copyText(res.license.serialKey, 'تم التجديد لمدة ' + days + ' يوم ونسخ السيريال!');
          refreshAll();
        } else if (act === 'copy-wa') {
          copyText(buildWhatsAppText(sub), 'تم نسخ رسالة واتساب للمشترك');
        } else if (act === 'toggle') {
          const nextStatus = sub.status === 'suspended' ? (sub.plan === 'TRIAL' ? 'trial' : 'active') : 'suspended';
          await api('/api/vendor/subscribers/' + encodeURIComponent(id) + '/status', { method: 'POST', body: JSON.stringify({ status: nextStatus }) });
          toast(nextStatus === 'suspended' ? 'تم إيقاف المشترك' : 'تم تفعيل المشترك');
          refreshAll();
        } else if (act === 'edit') {
          $('ed-id').value = sub.id;
          $('ed-office').value = sub.officeName;
          $('ed-contact').value = sub.contactName;
          $('ed-phone').value = sub.phone;
          $('ed-machine').value = sub.machineId;
          $('ed-plan').value = sub.plan;
          $('ed-status').value = sub.status;
          $('ed-expires').value = sub.expiresAt === '9999-12-31' ? '' : sub.expiresAt;
          $('ed-price').value = sub.pricePaid;
          $('ed-max-users').value = sub.maxUsers == null ? '' : sub.maxUsers;
          $('ed-max-desktop').value = sub.maxDesktopDevices == null ? '' : sub.maxDesktopDevices;
          $('ed-max-mobile').value = sub.maxMobileDevices == null ? '' : sub.maxMobileDevices;
          $('ed-offline-days').value = sub.maxOfflineDays == null ? '' : sub.maxOfflineDays;
          $('ed-check-url').value = sub.onlineCheckUrl || '';
          $('ed-notes').value = sub.notes;
          $('edit-modal').classList.remove('hidden');
        } else if (act === 'del') {
          if (!confirm('حذف المشترك "' + sub.officeName + '"؟')) return;
          await api('/api/vendor/subscribers/' + encodeURIComponent(id), { method: 'DELETE' });
          toast('تم حذف المشترك');
          refreshAll();
        }
      } catch (err) {
        toast(err.message);
      }
    });

    const closeModal = () => $('edit-modal').classList.add('hidden');
    $('btn-close-modal').addEventListener('click', closeModal);
    $('btn-cancel-modal').addEventListener('click', closeModal);
    $('edit-sub-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/vendor/subscribers/' + encodeURIComponent($('ed-id').value), {
          method: 'PUT',
          body: JSON.stringify({
            officeName: $('ed-office').value.trim(),
            contactName: $('ed-contact').value.trim(),
            phone: $('ed-phone').value.trim(),
            machineId: $('ed-machine').value.trim(),
            plan: $('ed-plan').value,
            status: $('ed-status').value,
            expiresAt: $('ed-expires').value || '9999-12-31',
            pricePaid: Number($('ed-price').value || 0),
            maxUsers: parseOptNum('ed-max-users'),
            maxDesktopDevices: parseOptNum('ed-max-desktop'),
            maxMobileDevices: parseOptNum('ed-max-mobile'),
            maxOfflineDays: parseOptNum('ed-offline-days'),
            onlineCheckUrl: $('ed-check-url').value.trim(),
            notes: $('ed-notes').value.trim()
          })
        });
        closeModal();
        toast('تم تحديث بيانات المشترك');
        refreshAll();
      } catch (err) {
        toast(err.message);
      }
    });

    $('verify-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const box = $('verify-result');
      box.classList.remove('hidden');
      try {
        const res = await api('/api/vendor/licenses/verify', {
          method: 'POST',
          body: JSON.stringify({ serialKey: $('verify-input').value.trim() })
        });
        const badge = res.signatureValid
          ? (res.expired ? '<span class="badge b-expired">توقيع صحيح لكنه منتهي</span>' : '<span class="badge b-active">مفتاح أصلي وصالح ✓</span>')
          : '<span class="badge b-suspended">مفتاح غير صالح أو مزوّر ✗</span>';
        box.innerHTML = badge +
          '<div class="grid-2" style="margin-top:10px;font-size:0.86rem;">' +
          '<div><strong>كود الجهاز:</strong> <code dir="ltr" style="display:inline;padding:2px 6px;">' + escapeHtml(res.machineId || '—') + '</code></div>' +
          '<div><strong>الباقة:</strong> ' + escapeHtml(res.plan || '—') + '</div>' +
          '<div><strong>تاريخ الإصدار:</strong> ' + escapeHtml(res.issuedAt || '—') + '</div>' +
          '<div><strong>تاريخ الانتهاء:</strong> ' + escapeHtml(res.expiresAt === '9999-12-31' ? 'مدى الحياة' : (res.expiresAt || '—')) + '</div>' +
          '<div><strong>حد المستخدمين:</strong> ' + escapeHtml(res.maxUsers == null ? 'غير محدود' : String(res.maxUsers)) + '</div>' +
          '<div><strong>الكمبيوتر / الموبايل:</strong> ' + escapeHtml((res.maxDesktopDevices == null ? '∞' : String(res.maxDesktopDevices)) + ' PC / ' + (res.maxMobileDevices == null ? '∞' : (res.maxMobileDevices === 0 ? 'ممنوع' : String(res.maxMobileDevices))) + ' موبايل') + '</div>' +
          '<div><strong>حد العمل بدون نت:</strong> ' + escapeHtml(res.maxOfflineDays == null ? 'غير مقيد' : (res.maxOfflineDays === 0 ? 'اتصال دائم' : (res.maxOfflineDays + ' يوم'))) + '</div>' +
          '<div><strong>رابط التحقق الأونلاين:</strong> <span dir="ltr">' + escapeHtml(res.onlineCheckUrl || '—') + '</span></div>' +
          '</div>' + (res.error ? '<p class="serial-err-text" style="margin:8px 0 0;">' + escapeHtml(res.error) + '</p>' : '');
      } catch (err) {
        box.innerHTML = '<span class="serial-err-text">' + escapeHtml(err.message) + '</span>';
      }
    });

    $('core-themes-grid').addEventListener('click', (e) => {
      const card = e.target.closest('.theme-card');
      if (!card) return;
      state.coreThemeId = card.dataset.themeId;
      const matched = applyVendorTheme(state.coreThemeId, true);
      renderCoreThemes();
      toast('تم تطبيق ومعاينة ثيم "' + matched.name + '" — اضغط حفظ لتعيينه افتراضياً للعملاء الجدد');
    });

    const splitLines = (v) => String(v || '').split(/\\r?\\n/).map((x) => x.trim()).filter(Boolean);

    $('core-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const alertEl = $('core-alert');
      alertEl.classList.add('hidden');
      const degLines = splitLines($('c-degrees').value);
      const litigationDegrees = [];
      const appealDefaultDays = {};
      for (const line of degLines) {
        const [namePart, daysPart] = line.split('=');
        const name = (namePart || '').trim();
        if (!name) continue;
        litigationDegrees.push(name);
        const days = Number((daysPart ?? '40').trim());
        appealDefaultDays[name] = Number.isFinite(days) && days >= 0 ? Math.round(days) : 40;
      }
      try {
        await api('/api/vendor/system-core', {
          method: 'PUT',
          body: JSON.stringify({
            productName: $('c-productName').value.trim(),
            productShortTitle: $('c-productShortTitle').value.trim(),
            productSubtitle: $('c-productSubtitle').value.trim(),
            productVersion: $('c-productVersion').value.trim(),
            developerName: $('c-devName').value.trim(),
            developerPhone: $('c-devPhone').value.trim(),
            defaultThemeId: state.coreThemeId,
            defaultOfficeName: $('c-officeName').value.trim(),
            defaultCounselorName: $('c-counselor').value.trim(),
            defaultOfficeSubtitle: $('c-officeSubtitle').value.trim(),
            defaultOfficeAddress: $('c-officeAddress').value.trim(),
            trialLimits: {
              cases: Number($('t-cases').value || 10),
              clients: Number($('t-clients').value || 10),
              poas: Number($('t-poas').value || 10),
              adminWorks: Number($('t-works').value || 10),
              users: Number($('t-users').value || 1)
            },
            caseTypes: splitLines($('c-caseTypes').value),
            personalStatusCaseTypes: splitLines($('c-personalTypes').value),
            litigationDegrees,
            appealDefaultDays,
            poaTypes: splitLines($('c-poaTypes').value),
            adminWorkTypes: splitLines($('c-workTypes').value),
            docCategories: splitLines($('c-docCats').value),
            paymentMethods: splitLines($('c-payMethods').value)
          })
        });
        alertEl.className = 'alert alert-ok';
        alertEl.textContent = 'تم حفظ تعديلات أساس النظام بنجاح! اضغط (بناء وتحديث نسخة العميل) لإصدار نسخة محدثة.';
        alertEl.classList.remove('hidden');
      } catch (err) {
        alertEl.className = 'alert alert-err';
        alertEl.textContent = err.message;
        alertEl.classList.remove('hidden');
      }
    });

    async function pollBuildStatus() {
      try {
        const s = await api('/api/vendor/build-client/status');
        $('build-log-wrap').classList.remove('hidden');
        $('build-status-label').textContent = s.running
          ? '⏳ جارٍ بناء وتحديث نسخة العميل...'
          : (s.lastExitCode === 0 ? '✅ اكتمل بناء نسخة العميل بنجاح!' : '⚠️ توقف البناء (كود ' + s.lastExitCode + ')');
        $('build-log').textContent = s.logs || '';
        $('btn-build-client').disabled = s.running;
        if (!s.running && state.buildPollTimer) {
          clearInterval(state.buildPollTimer);
          state.buildPollTimer = null;
        }
      } catch {}
    }

    $('btn-build-client').addEventListener('click', async () => {
      try {
        await api('/api/vendor/build-client', { method: 'POST' });
        toast('بدأ بناء نسخة العميل...');
        pollBuildStatus();
        if (!state.buildPollTimer) state.buildPollTimer = setInterval(pollBuildStatus, 1500);
      } catch (err) {
        toast(err.message);
      }
    });

    $('pass-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const alertEl = $('sec-alert');
      alertEl.classList.add('hidden');
      if ($('sec-new').value !== $('sec-conf').value) {
        alertEl.className = 'alert alert-err';
        alertEl.textContent = 'تأكيد كلمة المرور غير متطابق';
        alertEl.classList.remove('hidden');
        return;
      }
      try {
        await api('/api/vendor/auth/change-password', {
          method: 'POST',
          body: JSON.stringify({ currentPassword: $('sec-cur').value, newPassword: $('sec-new').value })
        });
        $('pass-form').reset();
        alertEl.className = 'alert alert-ok';
        alertEl.textContent = 'تم تحديث كلمة مرور لوحة المالك بنجاح';
        alertEl.classList.remove('hidden');
      } catch (err) {
        alertEl.className = 'alert alert-err';
        alertEl.textContent = err.message;
        alertEl.classList.remove('hidden');
      }
    });

    (async function boot() {
      try {
        const me = await api('/api/vendor/auth/me');
        if (me.authenticated && me.user) {
          showApp(me.user);
        } else {
          showLogin();
        }
      } catch {
        showLogin();
      }
    })();
  </script>
</body>
</html>`;
}
