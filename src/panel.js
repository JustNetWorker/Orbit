(()=>{
'use strict'
if(window.OrbitVE||location.protocol!=='https:'||window.parent===window||parent.location.origin!==location.origin||parent.location.pathname!=='/pve2/js/orbit-public.html'||location.pathname!=='/'||new URLSearchParams(location.search).has('console'))return
const icons={"activity": "<svg\n  class=\"lucide lucide-activity\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2\" />\n</svg>", "columns-2": "<svg\n  class=\"lucide lucide-columns-2\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" />\n  <path d=\"M12 3v18\" />\n</svg>", "component": "<svg\n  class=\"lucide lucide-component\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M15.536 11.293a1 1 0 0 0 0 1.414l2.376 2.377a1 1 0 0 0 1.414 0l2.377-2.377a1 1 0 0 0 0-1.414l-2.377-2.377a1 1 0 0 0-1.414 0z\" />\n  <path d=\"M2.297 11.293a1 1 0 0 0 0 1.414l2.377 2.377a1 1 0 0 0 1.414 0l2.377-2.377a1 1 0 0 0 0-1.414L6.088 8.916a1 1 0 0 0-1.414 0z\" />\n  <path d=\"M8.916 17.912a1 1 0 0 0 0 1.415l2.377 2.376a1 1 0 0 0 1.414 0l2.377-2.376a1 1 0 0 0 0-1.415l-2.377-2.376a1 1 0 0 0-1.414 0z\" />\n  <path d=\"M8.916 4.674a1 1 0 0 0 0 1.414l2.377 2.376a1 1 0 0 0 1.414 0l2.377-2.376a1 1 0 0 0 0-1.414l-2.377-2.377a1 1 0 0 0-1.414 0z\" />\n</svg>", "external-link": "<svg\n  class=\"lucide lucide-external-link\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M15 3h6v6\" />\n  <path d=\"M10 14 21 3\" />\n  <path d=\"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6\" />\n</svg>", "hard-drive": "<svg\n  class=\"lucide lucide-hard-drive\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M10 16h.01\" />\n  <path d=\"M2.212 11.577a2 2 0 0 0-.212.896V18a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5.527a2 2 0 0 0-.212-.896L18.55 5.11A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z\" />\n  <path d=\"M21.946 12.013H2.054\" />\n  <path d=\"M6 16h.01\" />\n</svg>", "home": "<svg\n  class=\"lucide lucide-home\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8\" />\n  <path d=\"M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\" />\n</svg>", "layers": "<svg\n  class=\"lucide lucide-layers\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z\" />\n  <path d=\"M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12\" />\n  <path d=\"M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17\" />\n</svg>", "layout-grid": "<svg\n  class=\"lucide lucide-layout-grid\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <rect width=\"7\" height=\"7\" x=\"3\" y=\"3\" rx=\"1\" />\n  <rect width=\"7\" height=\"7\" x=\"14\" y=\"3\" rx=\"1\" />\n  <rect width=\"7\" height=\"7\" x=\"14\" y=\"14\" rx=\"1\" />\n  <rect width=\"7\" height=\"7\" x=\"3\" y=\"14\" rx=\"1\" />\n</svg>", "maximize-2": "<svg\n  class=\"lucide lucide-maximize-2\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M15 3h6v6\" />\n  <path d=\"m21 3-7 7\" />\n  <path d=\"m3 21 7-7\" />\n  <path d=\"M9 21H3v-6\" />\n</svg>", "minimize-2": "<svg\n  class=\"lucide lucide-minimize-2\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"m14 10 7-7\" />\n  <path d=\"M20 10h-6V4\" />\n  <path d=\"m3 21 7-7\" />\n  <path d=\"M4 14h6v6\" />\n</svg>", "minus": "<svg\n  class=\"lucide lucide-minus\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M5 12h14\" />\n</svg>", "monitor": "<svg\n  class=\"lucide lucide-monitor\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <rect width=\"20\" height=\"14\" x=\"2\" y=\"3\" rx=\"2\" />\n  <line x1=\"8\" x2=\"16\" y1=\"21\" y2=\"21\" />\n  <line x1=\"12\" x2=\"12\" y1=\"17\" y2=\"21\" />\n</svg>", "moon": "<svg\n  class=\"lucide lucide-moon\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401\" />\n</svg>", "orbit": "<svg\n  class=\"lucide lucide-orbit\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M20.341 6.484A10 10 0 0 1 10.266 21.85\" />\n  <path d=\"M3.659 17.516A10 10 0 0 1 13.74 2.152\" />\n  <circle cx=\"12\" cy=\"12\" r=\"3\" />\n  <circle cx=\"19\" cy=\"5\" r=\"2\" />\n  <circle cx=\"5\" cy=\"19\" r=\"2\" />\n</svg>", "pencil": "<svg\n  class=\"lucide lucide-pencil\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z\" />\n  <path d=\"m15 5 4 4\" />\n</svg>", "plus": "<svg\n  class=\"lucide lucide-plus\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M5 12h14\" />\n  <path d=\"M12 5v14\" />\n</svg>", "refresh-cw": "<svg\n  class=\"lucide lucide-refresh-cw\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8\" />\n  <path d=\"M21 3v5h-5\" />\n  <path d=\"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16\" />\n  <path d=\"M8 16H3v5\" />\n</svg>", "scale": "<svg\n  class=\"lucide lucide-scale\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M12 3v18\" />\n  <path d=\"m19 8 3 8a5 5 0 0 1-6 0zV7\" />\n  <path d=\"M3 7h1a17 17 0 0 0 8-2 17 17 0 0 0 8 2h1\" />\n  <path d=\"m5 8 3 8a5 5 0 0 1-6 0zV7\" />\n  <path d=\"M7 21h10\" />\n</svg>", "search": "<svg\n  class=\"lucide lucide-search\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"m21 21-4.34-4.34\" />\n  <circle cx=\"11\" cy=\"11\" r=\"8\" />\n</svg>", "section": "<svg\n  class=\"lucide lucide-section\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M16 5a4 3 0 0 0-8 0c0 4 8 3 8 7a4 3 0 0 1-8 0\" />\n  <path d=\"M8 19a4 3 0 0 0 8 0c0-4-8-3-8-7a4 3 0 0 1 8 0\" />\n</svg>", "server": "<svg\n  class=\"lucide lucide-server\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <rect width=\"20\" height=\"8\" x=\"2\" y=\"2\" rx=\"2\" ry=\"2\" />\n  <rect width=\"20\" height=\"8\" x=\"2\" y=\"14\" rx=\"2\" ry=\"2\" />\n  <line x1=\"6\" x2=\"6.01\" y1=\"6\" y2=\"6\" />\n  <line x1=\"6\" x2=\"6.01\" y1=\"18\" y2=\"18\" />\n</svg>", "shell": "<svg\n  class=\"lucide lucide-shell\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M14 11a2 2 0 1 1-4 0 4 4 0 0 1 8 0 6 6 0 0 1-12 0 8 8 0 0 1 16 0 10 10 0 1 1-20 0 11.93 11.93 0 0 1 2.42-7.22 2 2 0 1 1 3.16 2.44\" />\n</svg>", "square-terminal": "<svg\n  class=\"lucide lucide-square-terminal\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"m7 11 2-2-2-2\" />\n  <path d=\"M11 13h4\" />\n  <rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" ry=\"2\" />\n</svg>", "summary": "<svg\n  class=\"lucide lucide-summary\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M15 4H7\" />\n  <path d=\"m18 16 3 3-3 3\" />\n  <path d=\"M3 4v13a2 2 0 0 0 2 2h16\" />\n  <path d=\"M7 14h7\" />\n  <path d=\"M7 9h12\" />\n</svg>", "sun": "<svg\n  class=\"lucide lucide-sun\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <circle cx=\"12\" cy=\"12\" r=\"4\" />\n  <path d=\"M12 2v2\" />\n  <path d=\"M12 20v2\" />\n  <path d=\"m4.93 4.93 1.41 1.41\" />\n  <path d=\"m17.66 17.66 1.41 1.41\" />\n  <path d=\"M2 12h2\" />\n  <path d=\"M20 12h2\" />\n  <path d=\"m6.34 17.66-1.41 1.41\" />\n  <path d=\"m19.07 4.93-1.41 1.41\" />\n</svg>", "terminal": "<svg\n  class=\"lucide lucide-terminal\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M12 19h8\" />\n  <path d=\"m4 17 6-6-6-6\" />\n</svg>", "type": "<svg\n  class=\"lucide lucide-type\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M12 4v16\" />\n  <path d=\"M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2\" />\n  <path d=\"M9 20h6\" />\n</svg>", "x": "<svg\n  class=\"lucide lucide-x\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M18 6 6 18\" />\n  <path d=\"m6 6 12 12\" />\n</svg>"}
const ico=k=>icons[k]||''
const style=document.createElement('style')
style.id='orbit-ve-theme'
style.textContent="html.orb{\n --ob-canvas:#ebeff5;--ob-side:#f5f8fc;--ob-pane:#fff;--ob-pane2:#f6f8fc;--ob-hover:#e8f1ff;--ob-line:#dae1ec;--ob-stroke:#cbd5e3;--ob-control:#eef2f8;--ob-input:#fdfefe;--ob-selected:#dbeaff;--ob-text:#192236;--ob-sub:#52637d;--ob-fade:#697a91;--ob-accent:#086bdd;--ob-tint:#136bdb;--ob-ok:#058858;--ob-bad:#c33444;--ob-glass:#ffffffdc;\n --ob-font:-apple-system,BlinkMacSystemFont,\"Helvetica Neue\",\"Segoe UI\",sans-serif\n}\nhtml.orb.orb-dark{\n --ob-canvas:#0d121b;--ob-side:#141d2a;--ob-pane:#18212e;--ob-pane2:#161e2b;--ob-hover:#25364d;--ob-line:#283548;--ob-stroke:#36475e;--ob-control:#233044;--ob-input:#111a27;--ob-selected:#213f64;--ob-text:#e5edf9;--ob-sub:#bccbe0;--ob-fade:#95a7c0;--ob-accent:#6aadff;--ob-tint:#2879ee;--ob-ok:#48cf94;--ob-bad:#ff757b;--ob-glass:#142030e8\n}\nhtml.orb,html.orb body.x-body{background:var(--ob-canvas)!important;color:var(--ob-text)!important}\n.orb .x-component,.orb .x-body,.orb .x-window,.orb .x-panel,.orb .x-form-item-label,.orb .x-form-cb-label,.orb .x-form-text,.orb .x-btn-inner,.orb .x-column-header,.orb .x-column-header-text,.orb .x-menu-item-text,.orb .x-tab-inner,.orb .x-treelist-item-text,.orb .x-grid-item,.orb .x-toolbar-text,.orb .x-panel-header-title,.orb .x-window-header-title,.orb .x-title-text,.orb .x-tree-node-text,.orb .x-form-display-field,.orb .x-boundlist-item{font-family:var(--ob-font)!important;-webkit-font-smoothing:antialiased}\n.orb .x-panel-body,.orb .x-grid-body,.orb .x-panel-body-default,.orb .x-window-body,.orb .x-boundlist,.orb .x-window-body-default,.orb .x-form-trigger-wrap,.orb .x-boundlist-item,.orb .x-form-display-field,.orb .x-menu-body,.orb .x-menu-item-text,.orb .x-form-cb-label,.orb .x-form-item-label,.orb .x-toolbar-text,.orb .x-fieldset-header-text,.orb .x-tab-inner,.orb .x-window-header-title,.orb .x-panel-header-title{color:var(--ob-text)!important}\n.orb .x-panel-body,.orb .x-grid-body,.orb .x-panel-body-default,.orb .x-grid-view,.orb .x-window-body,.orb .x-window-body-default,.orb .x-menu-body,.orb .x-boundlist,.orb .x-boundlist-item,.orb .x-form-trigger-wrap{background-color:var(--ob-pane)!important;border-color:var(--ob-line)!important}\n.orb .x-splitter,.orb .x-border-layout-ct,.orb .x-splitter-horizontal,.orb .x-splitter-vertical{background-color:var(--ob-canvas)!important}\n.orb .x-splitter:hover{background-color:var(--ob-selected)!important;border-radius:4px}\n.orb .x-toolbar,.orb .x-panel-header,.orb .x-window-header,.orb .x-tab-bar,.orb .x-toolbar-footer,.orb .x-toolbar-default,.orb .x-column-header,.orb .x-grid-header-ct,.orb .x-grid-group-hd,.orb .x-grid-header-ct-default,.orb .x-panel-header-default,.orb .x-tab-bar-default,.orb .x-form-trigger,.orb .x-panel-default-framed,.orb .x-tip,.orb .x-accordion-hd,.orb .x-panel-default-framed-mc,.orb .x-panel-body-default-framed{\n background-color:var(--ob-pane2)!important;background-image:none!important;box-shadow:none!important;border-color:var(--ob-line)!important;color:var(--ob-sub)!important\n}\n.orb .x-toolbar .x-form-trigger,.orb .x-form-trigger,.orb .x-form-text,.orb .x-form-text-default,.orb .x-form-textarea{background-color:var(--ob-input)!important;color:var(--ob-text)!important}\n.orb .x-form-text::placeholder{color:var(--ob-fade)!important}.orb .x-form-trigger-wrap,.orb .x-fieldset{border-radius:8px!important;border-color:var(--ob-stroke)!important;overflow:hidden}\n.orb .x-fieldset{overflow:visible}\n.orb .x-form-focus,.orb .x-form-trigger-wrap-focus{border-color:var(--ob-accent)!important}\n.orb .x-form-trigger-wrap-invalid{border-color:var(--ob-bad)!important}\n.orb .x-grid-item,.orb .x-grid-item .x-grid-cell,.orb .x-grid-rowbody{background:var(--ob-pane)!important;color:var(--ob-text);border-color:var(--ob-line)!important}\n.orb .x-grid-item-alt .x-grid-cell{background:var(--ob-pane2)!important}\n.orb .x-grid-item-over .x-grid-cell,.orb .x-boundlist-item-over,.orb .x-menu-item-active,.orb .x-menu-item-active .x-menu-item-link,.orb .x-column-header-over{background:var(--ob-hover)!important}\n.orb .x-grid-item-selected .x-grid-cell,.orb .x-grid-item-selected .x-grid-cell-first,.orb .x-boundlist-selected,.orb .x-grid-cell-selected{background:var(--ob-selected)!important;color:var(--ob-text)!important}\n.orb .x-grid-cell-inner,.orb .x-grid-cell-inner-treecolumn,.orb .x-column-header-text{font-size:13px;font-variant-numeric:tabular-nums}\n.orb .x-column-header-text{font-weight:550;font-size:12px;color:var(--ob-fade)}\n.orb .x-column-header-sort-ASC,.orb .x-column-header-sort-DESC{background:var(--ob-selected)!important}\n.orb .x-grid-item-focused .x-grid-cell-inner:before{border-color:transparent!important}\n.orb .x-grid-cell-inner a,.orb .x-panel-body a:not(.x-btn,.x-tab),.orb .x-window-body a:not(.x-btn,.x-tab){color:var(--ob-accent)}\n.orb .x-grid-row .x-grid-cell .x-progress,.orb .x-progress,.orb .x-progress-default{border-radius:7px;overflow:hidden;background:var(--ob-control)!important;border-color:var(--ob-stroke)!important}\n.orb .x-progress-bar:not(.critical,.warning,.x-progress-bar-critical,.x-progress-bar-warning){background-color:var(--ob-tint)!important}\n.orb .x-progress-text-back{color:var(--ob-sub)!important}.orb .x-progress-text-front{color:white!important}\n.orb .x-menu,.orb .x-window,.orb .x-boundlist{border-radius:13px!important;border-color:var(--ob-stroke)!important;overflow:hidden;box-shadow:0 12px 40px #0002!important;background:var(--ob-pane)!important}\n.orb .x-mask{background:#050a14!important;opacity:.38!important}\n.orb .x-window-header{border-radius:12px 12px 0 0!important}\n.orb .x-window-header-title,.orb .x-panel-header-title{font-weight:600;letter-spacing:-.25px}\n.orb .x-toolbar-separator{border-color:var(--ob-stroke)!important}\n.orb .x-btn:not(.x-btn-disabled),.orb .x-btn.x-btn-disabled,.orb .x-btn-default-small{background:var(--ob-control)!important;border-color:var(--ob-stroke)!important;border-radius:7px!important;box-shadow:none!important}\n.orb .x-btn .x-btn-inner,.orb .x-btn .x-btn-icon-el{color:var(--ob-text)!important;text-shadow:none!important}\n.orb .x-btn.x-btn-over:not(.x-btn-disabled),.orb .x-btn.x-btn-pressed{background:var(--ob-selected)!important;border-color:var(--ob-accent)!important}\n.orb .x-tab{background:transparent!important;box-shadow:none!important;border:0!important;border-radius:7px!important}\n.orb .x-tab.x-tab-active,.orb .x-tab:hover{background:var(--ob-selected)!important}\n.orb .x-tab.x-tab-active .x-tab-inner{color:var(--ob-accent)!important;font-weight:600}\n.orb .x-tab-bar-strip{background:var(--ob-line)!important;border-color:transparent!important}\n.orb .x-treelist,.orb .x-treelist-pve-nav,.orb .pve-toolbar-bg,.orb .x-toolbar.pve-toolbar-bg,.orb .x-treelist-root-container{background:var(--ob-side)!important}\n.orb .x-treelist .x-treelist-row{margin:1px 5px;border-radius:8px;background:transparent!important}\n.orb .x-treelist .x-treelist-row:hover,.orb .x-treelist .x-treelist-item-over>.x-treelist-row{background:var(--ob-hover)!important}\n.orb .x-treelist .x-treelist-item-selected>.x-treelist-row{background:var(--ob-selected)!important}\n.orb .x-treelist .x-treelist-item-text{font-size:13px!important;color:var(--ob-sub)!important}\n.orb .x-treelist .x-treelist-item-icon,.orb .x-treelist .x-treelist-item-expander{color:var(--ob-fade)!important}\n.orb .x-treelist .x-treelist-item-selected>.x-treelist-row .x-treelist-item-text,.orb .x-treelist .x-treelist-item-selected>.x-treelist-row .x-treelist-item-icon{color:var(--ob-accent)!important;font-weight:600}\n.orb .x-treelist .x-treelist-row:before{display:none!important}\n.orb-ready .ob-top,.orb-ready .ob-top .x-plain-body{background:transparent!important}\n.orb-ready .ob-top .x-btn,.orb-ready .ob-top .x-form-trigger-wrap{border-radius:9px!important}\n.orb-ready .ob-top .x-btn:not(.x-btn-disabled).ob-create{background:linear-gradient(150deg,#358fff,#1368dd)!important;border-color:#1d73ed!important}\n.orb-ready .ob-top .ob-create .x-btn-inner,.orb-ready .ob-top .ob-create .x-btn-icon-el{color:#fff!important}\n.orb-ready .ob-top .ob-create-alt .x-btn-inner,.orb-ready .ob-top .ob-create-alt .x-btn-icon-el{color:var(--ob-accent)!important}\n.orb-ready .ob-top .x-btn:not(.x-btn-disabled)#userinfo{background:var(--ob-pane)!important;border-color:var(--ob-stroke)!important}\n.orb-ready .ob-top .x-btn .x-btn-inner{font-weight:500;letter-spacing:-.12px}\n.orb-ready .ob-top .x-form-trigger-wrap{border:1px solid var(--ob-stroke)!important}\n.orb-ready .ob-west,.orb-ready .ob-core,.orb-ready .ob-log{border-radius:14px;overflow:hidden;background:var(--ob-pane);box-shadow:0 0 0 1px var(--ob-line)}\n.orb-ready .ob-west,.orb-ready .ob-west .x-tree-panel .x-grid-cell,.orb-ready .ob-west .x-tree-panel .x-grid-view,.orb-ready .ob-west .x-tree-panel .x-panel-body{background:var(--ob-side)!important}\n.orb-ready .ob-west .x-grid-cell-inner-treecolumn{padding-top:5px!important;padding-bottom:5px!important;font-weight:450}\n.orb-ready .ob-west .x-grid-item-over .x-grid-cell{background:var(--ob-hover)!important}\n.orb-ready .ob-west .x-grid-item-selected .x-grid-cell{background:var(--ob-selected)!important;color:var(--ob-accent)!important}\n.orb-ready .ob-west .x-grid-item-selected .x-tree-node-text{font-weight:620}\n.orb-ready.orb-overlay .ob-west .x-grid-item-selected .x-grid-cell{background:var(--ob-side)!important;color:var(--ob-text)!important}\n.orb-ready .ob-west .x-tree-icon{color:var(--ob-fade)}\n.orb-ready .ob-west .x-tree-icon .fa-play,.orb-ready .ob-west .x-tree-icon .fa-check-circle{color:var(--ob-ok)!important}\n.orb-ready .ob-west .x-tree-icon .fa-play:after{color:var(--ob-ok)!important}\n.orb-ready .ob-log .x-grid-cell-inner,.orb-ready .ob-log .x-tab-inner{font-size:12px}\n.orb-ready .ob-log .x-tab-inner{font-weight:500}\n.orb-ready .ob-log .x-tab-bar{border:0!important}\n.orb .x-form-invalid-under,.orb .x-form-error-msg{color:var(--ob-bad)!important}\n.orb .x-grid-item .x-grid-cell.x-grid-cell-invalid,.orb .x-grid-item.pve-invalid-row .x-grid-cell{color:var(--ob-bad)!important}\n.orb .ob-mount,.orb .ob-note{font:13px var(--ob-font)!important;color:var(--ob-text)}\n.ob-mount button:focus-visible,.ob-shell button:focus-visible{outline:2px solid #4398ff;outline-offset:-1px}\n.ob-mount button.ob-brand{height:44px;padding:0 8px;display:flex;align-items:center;gap:8px;letter-spacing:-.1px}\n.ob-brand strong{letter-spacing:-1px;font-weight:700;font-size:23px}\n.ob-brand svg{width:29px!important;height:29px!important;stroke-width:2.4!important;color:var(--ob-accent)}\n.ob-brand span{background:var(--ob-control);padding:4px 7px;border-radius:6px;color:var(--ob-fade);font-weight:550;font-size:11px;white-space:nowrap}\n.ob-actions{height:38px;display:flex;align-items:center;justify-content:flex-end;gap:6px;padding-right:6px}\n.ob-actions button{background:var(--ob-control)!important;border:1px solid var(--ob-line)!important;border-radius:9px;height:29px;padding:0 9px;font-weight:550!important}\n.ob-actions #orb-shell{background:#1b2b42!important;color:#ebf4ff!important;border-color:#334766!important;gap:6px}\n.ob-actions #orb-shell:hover,.ob-actions #orb-shell.ob-open{background:#166fee!important}\n.ob-actions #orb-shell svg{width:16px;height:16px}\n.ob-session-count:not(:empty){border-radius:5px;padding:1px 5px;font:11px var(--ob-font);color:#bfcee4;background:#355073}\n.ob-has-session .ob-session-count:not(:empty){background:#2c635c;color:#b1fae0}\n.ob-actions #orb-theme{padding:0 6px}\n#orb-nav{height:103px;box-sizing:border-box;padding:8px;display:flex;flex-direction:column;justify-content:space-between}\n.ob-nav-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}\n.ob-nav-grid button{flex-direction:column;gap:4px;height:49px;font-size:11.5px!important;color:var(--ob-sub);border-radius:10px;font-weight:550!important}\n.ob-nav-grid button:hover,#orb-theme:hover,.ob-quick button:hover{background:var(--ob-hover)!important}\n.ob-nav-grid button.is-current{background:var(--ob-selected);color:var(--ob-accent)}\n.ob-nav-grid svg{width:19px;height:19px;stroke-width:1.9}\n.ob-quick{display:flex;justify-content:space-between;align-items:center;border-top:1px solid var(--ob-line);padding:7px 0 0}\n.ob-quick button{height:25px;gap:7px;font:11px var(--ob-font)!important;padding:1px 4px;color:var(--ob-sub);font-variant-numeric:tabular-nums;white-space:nowrap;border-radius:6px}\n.ob-quick #orb-host{font-size:12px!important;color:var(--ob-text);max-width:45%;overflow:hidden}\n#orb-host b{font-weight:600;overflow:hidden;text-overflow:ellipsis}\n#orb-host svg{width:14px;height:14px;color:var(--ob-accent)}.ob-hot{color:var(--ob-bad);font-weight:600}\n.ob-desk{position:fixed;z-index:9;border:0;border-radius:14px;box-shadow:0 0 0 1px var(--ob-line);background:var(--ob-pane)}\n.ob-desk.ob-wide{border-radius:0;z-index:9000}\n.ob-note{position:fixed;bottom:22px;left:50%;transform:translateX(-50%);z-index:9001;background:var(--ob-glass);border:1px solid var(--ob-stroke);box-shadow:0 6px 26px #0003;border-radius:14px;padding:12px 20px;backdrop-filter:blur(15px)}\n@media(max-width:1010px){#orb-version{display:none}}\n.orb .x-grid-item .x-grid-cell.x-grid-row-loading{filter:none!important;position:relative}\n.orb .x-grid-cell.x-grid-row-loading .x-grid-cell-inner:empty:after,.orb .x-grid-row-loading:after{content:\"\";position:absolute;top:50%;left:10px;height:7px;width:7px;margin-top:-3px;border-radius:100%;background:var(--ob-ok)}\n.orb .x-grid-row-loading:before{content:\"Выполняется\";position:absolute;top:50%;left:26px;transform:translateY(-50%);color:var(--ob-ok);font-size:11.5px;font-weight:500}\n.orb .x-tree-icon,.orb .x-tree-elbow,.orb .x-tree-elbow-end{vertical-align:middle}\n.orb .x-treelist-item,.orb .x-treelist-pve-nav .x-treelist-item{background-color:var(--ob-side)!important}\n.orb .x-treelist-item-text{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.orb .ob-nav-grid{grid-template-columns:1fr 1.32fr .92fr;gap:2px}\n.orb .ob-nav-grid button{padding:0 2px}\n.orb .orb-node-monitor.x-btn,.orb .orb-node-monitor.x-btn .x-btn-inner,.orb .orb-node-monitor.x-btn .x-btn-icon-el{color:var(--ob-accent)!important}\n.orb .orb-node-monitor.x-btn{background:var(--ob-selected)!important;border-color:transparent!important}\n.orb .x-treelist .x-treelist-row{margin-right:3px}\n.orb .x-treelist .x-treelist-item-text{font-size:12.5px!important}\n.orb .x-treelist .x-treelist-item-selected>.x-treelist-row .x-treelist-item-icon{font-weight:normal}\n.ob-web-brand{display:flex;align-items:center;height:44px;gap:6px}\n.ob-web-brand .ob-brand{padding:0 6px 0 7px!important}\n.ob-web-brand #orb-standard,#orb-return{display:inline-flex;align-items:center;justify-content:center;gap:6px;cursor:pointer;border-radius:9px;font:550 12px -apple-system,BlinkMacSystemFont,\"Segoe UI\",sans-serif}\n.ob-web-brand #orb-standard{height:29px;padding:0 10px;color:var(--ob-sub);border:1px solid var(--ob-stroke)!important;background:var(--ob-control)!important}\n.ob-web-brand #orb-standard:hover,.ob-web-brand .ob-direct:hover{background:var(--ob-selected)!important;color:var(--ob-accent)}\n.ob-web-brand .ob-direct{height:29px;width:25px;display:inline-flex;align-items:center;justify-content:center;color:var(--ob-fade);border-radius:8px}\n.ob-web-brand .ob-direct svg{width:15px;height:15px;stroke-width:1.9}\n#orb-return{margin:2px 3px;height:26px;padding:0 9px;color:white;background:#096ddc;border:1px solid #0967d2;box-shadow:0 1px 3px #0001}\n#orb-return:hover{background:#005abb}\n#orb-return svg{width:15px;height:15px}\n#orb-return:focus-visible,#orb-standard:focus-visible{outline:2px solid #3595ff;outline-offset:1px}\n@media(max-width:1029px){.ob-web-brand .ob-direct{display:none}.ob-web-brand .ob-brand{gap:4px;padding-right:2px!important}.ob-web-brand .ob-brand strong{font-size:20px}.ob-web-brand #orb-standard{padding:0 7px}}\n\n.ob-shell{font:13px -apple-system,BlinkMacSystemFont,\"Segoe UI\",sans-serif;position:fixed;display:flex;flex-direction:column;z-index:11;background:#0b0f17;color:#e3eaf6;overflow:hidden;border:1px solid #293247;border-radius:15px;box-shadow:0 6px 24px #0308170c;isolation:isolate}\n.ob-shell.is-max{z-index:9000;border-radius:0}\n.ob-shell [hidden],.ob-shell[hidden],.ob-desk[hidden],.ob-note[hidden]{display:none!important}\n.ob-shell button,.ob-mount button{font:inherit;border:0;background:none;color:inherit;cursor:pointer;appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:7px;line-height:1.15;transition:background .12s}\n.ob-shell svg,.ob-mount svg{width:17px;height:17px;stroke-width:1.8;flex:none}\n.sh-head,.sh-row,.sh-tools,.sh-title,.sh-bottom,.sh-font,.sh-tab,.sh-tabs,.sh-frames{display:flex;align-items:center}\n.sh-head{padding:10px 15px;gap:9px;min-height:53px;background:linear-gradient(100deg,#19253a,#151d2b);border-bottom:1px solid #ffffff0d}\n.sh-symbol{display:grid;place-items:center;color:#72baff}\n.sh-symbol svg{height:21px;width:21px}\n.sh-title{gap:12px;flex-wrap:wrap}\n.sh-title strong{font-size:15px;font-weight:600;letter-spacing:-.3px}.sh-title small{font-size:12px;color:#b1c1d9;letter-spacing:.2px}\n.sh-tools{margin-left:auto;gap:5px}\n.ob-shell .ob-icon{width:31px;height:31px;border-radius:8px;color:#bfcce0;padding:0}\n.ob-shell .ob-icon:hover,.ob-shell button.sh-on,.sh-tab button:hover{background:#92bbff20;color:white}\n.sh-row{padding:5px 8px;gap:6px;min-height:42px;background:#111928;border-bottom:1px solid #ffffff0c}\n.sh-tabs{gap:4px;overflow-x:auto;scrollbar-width:thin}\n.sh-tab{border-radius:8px;gap:1px;background:#ffffff04;padding:2px 6px 2px 2px;color:#a6b6d0}\n.sh-tab.is-active{background:#2b3d58;color:#f8fbff}\n.sh-tab .sh-choose{height:28px;max-width:215px;min-width:80px;text-overflow:ellipsis;white-space:nowrap;overflow:hidden;border-radius:6px;padding:0 7px;font-size:12px}\n.sh-choose svg{display:none}.sh-cap{text-overflow:ellipsis;overflow:hidden}\n.sh-tab .sh-close,.sh-tab .sh-rename{height:21px;width:21px;padding:0;border-radius:5px}\n.sh-tab .sh-rename{opacity:.5}.sh-tab:not(.is-active) .sh-rename{display:none}\n.sh-close svg,.sh-rename svg{height:13px;width:13px}\n.sh-led,#sh-state:before{content:'';display:inline-block;width:7px;height:7px;border-radius:50%;background:#ffbf62;flex:none}\n.sh-tab[data-state=live] .sh-led,#sh-state[data-state=live]:before{background:#48d6a0}\n.sh-tab[data-state=closed] .sh-led,#sh-state[data-state=closed]:before{background:#ff807d}\n.sh-edit{background:#172537;border:1px solid #58abff;color:white;font:inherit;width:128px;padding:3px;border-radius:5px}\n.sh-frames{align-items:stretch;width:100%;flex:1;min-height:0;gap:2px;background:#1a293e}\n.sh-pane{background:#0b0f17;min-width:0;flex:1;display:flex;flex-direction:column;min-height:0;padding:10px;overflow:hidden}\n.sh-pane .sh-pane-title{display:none}.is-split .sh-pane .sh-pane-title{display:block;color:#a7b6cc;text-align:left;padding:3px 4px 8px;font-size:12px}.is-split .sh-pane.is-active{box-shadow:inset 0 2px #4f9eff}.is-split .is-active .sh-pane-title{color:#77b2ff}\n.sh-frame{flex:1;border:0;min-height:0;width:100%;background:#0b0f17}\n.sh-bottom{padding:4px 12px;min-height:34px;background:#121b2b;color:#9daec6;font-size:11.5px;justify-content:space-between;font-variant-numeric:tabular-nums}\n.sh-bottom .ob-icon{height:23px;width:24px}.sh-bottom svg{height:13px;width:13px}.sh-bottom .sh-reset{width:46px;font-size:12px}\n#sh-state{display:flex;align-items:center;gap:7px}\n@media(max-width:1100px){#sh-hint{display:none}}\n.sh-info{flex:0 0 202px;max-width:28%;padding:14px;background:#131c2a;box-sizing:border-box;overflow:auto;scrollbar-width:thin}\n.sh-info-title,.sh-read{display:flex;justify-content:space-between;align-items:center}\n.sh-info-title{font-size:13px;font-weight:600;letter-spacing:-.2px;margin-bottom:8px}\n.sh-info-title .ob-icon{width:24px;height:24px}.sh-info-title .ob-icon svg{width:14px}\n.sh-read{color:#aabbd4;font-size:12px;padding:8px 0;gap:4px;font-variant-numeric:tabular-nums}\n.sh-read b{font-weight:550;color:#edf4ff}\n.sh-gauge{height:5px;border-radius:8px;background:#24344b;margin-bottom:9px;overflow:hidden}\n.sh-gauge div{height:100%;border-radius:8px}\n.sh-info button#sh-hw,.sh-info button#sh-show-monitor{background:#233650;color:#9aceff;padding:8px;font-size:12px;width:100%;margin-top:10px;border-radius:8px}\n.sh-info button#sh-show-monitor{background:transparent;color:#9abdde;border:1px solid #293850}\n.sh-info .sh-note{font-size:11px;line-height:1.55;color:#93a9c5;margin:10px 0 3px}\n.sh-info button#sh-hw:hover,.sh-info button#sh-show-monitor:hover{background:#335277;color:white}\n.ob-shell button:disabled{opacity:.42;cursor:default}\n.sh-pane{box-sizing:border-box}\n@media(max-width:1020px){.sh-info{flex-basis:174px;padding:10px}.sh-read{font-size:11px}.sh-info-title{font-size:12px}}\n"
const $=q=>document.querySelector(q)
const elem=(tag,cls,parent)=>{const a=document.createElement(tag);a.className=cls;if(parent)parent.appendChild(a);return a}
const text=(el,v)=>{if(el&&el.textContent!==String(v))el.textContent=v}
const deskHTML=/* ORBIT_DESK_HTML */
let ws,west,north,south,content,tree,headerParts,orig,brand,tools,nav,desk,themeLink
let session='',screen='native',styleMode=true,dark=matchMedia('(prefers-color-scheme: dark)').matches
let pendingLayout=0,navChoice=0,fullDesk=false,started=false,version='',lastPage=0,loaded=false
let switchBack,webLast=null,orbitSizes=null
let sessionGeneration=0,metrics={},panelHook=null,lastDetail=null
let appearance=matchMedia('(prefers-color-scheme: dark)')
const hasAccess=()=>!!(window.Proxmox?.UserName&&Proxmox.Utils?.authOK?.())
const rootEl=document.documentElement
const setVisible=(el,yes)=>{if(el)el.hidden=!yes}
function announce(msg){
 const toast=$('#orb-note')
 if(!toast)return
 text(toast,msg);toast.hidden=false;clearTimeout(toast.hide)
 toast.hide=setTimeout(()=>toast.hidden=true,3700)
}
function control(icon,label,fn,cls='ob-icon'){
 const el=elem('button',cls)
 el.type='button';el.setAttribute('aria-label',label);el.title=label
 el.innerHTML=ico(icon);el.addEventListener('click',fn);return el
}
function component(target,index,items){
 return target.insert(index,{xtype:'component',...items})
}
function tag(){
 const v=window.PVE?.VersionInfo?.version||$('#versioninfo')?.innerText.match(/\d+\.\d+(?:\.\d+)?/)?.[0]||''
 if(v&&version!==v){version=v;if($('#orb-brand'))$('#orb-brand').title='Обзор Orbit · Proxmox VE '+v}
}
function hostName(){
 return '__ORBIT_NODE__'
}
function getNode(){
 let d=window.PVE?.curSelectedNode?.data
 if(d?.node&&/^[\w.-]+$/.test(d.node))return d.node
 return hostName()
}
function holdLayout(fn){
 Ext.suspendLayouts()
 try{fn()}finally{Ext.resumeLayouts(true)}
 align()
}
function colorTheme(){
 rootEl.classList.toggle('orb-dark',dark)
 rootEl.classList.toggle('orb-light',!dark)
 if(themeLink)themeLink.media=styleMode?(dark?'all':'not all'):orig.media
 const btn=$('#orb-theme')
 if(btn){btn.innerHTML=ico(dark?'sun':'moon');btn.title=dark?'Светлая тема':'Тёмная тема';btn.setAttribute('aria-label',btn.title)}
 try{desk?.contentWindow?.orbitTheme?.(dark)}catch{}
}
function switchView(){
 if(!session)return
 if(styleMode){
  webLast={kind:screen,under:shellBack,page:navChoice,id:window.PVE?.curSelectedNode?.data?.id}
  setMode(false)
 }else{
  setMode(true)
  if(webLast&&webLast.id===window.PVE?.curSelectedNode?.data?.id){
   if(webLast.kind==='desk')openPage(webLast.page)
   if(webLast.kind==='shell'&&shells.size){
    if(webLast.under==='desk')openPage(webLast.page)
    shellToggle()
   }
  }else if(!webLast)openPage(0)
 }
}
function setMode(on){
 if(!ws)return
 styleMode=!!on
 const enabled=styleMode&&!!session
 rootEl.classList.toggle('orb',styleMode)
 rootEl.classList.toggle('orb-ready',enabled)
 if(!enabled&&styleMode===false&&session){
  orbitSizes={west:west.getWidth(),south:south.getHeight()}
 }
 if(!enabled){screen='native';fullDesk=false;hideShell(false)}
 holdLayout(()=>{
   for(const c of [brand,tools,nav])c.setVisible(enabled)
   switchBack.setVisible(!!session&&!styleMode)
   if(!enabled&&orbitSizes){
    west.setWidth(orig.west);south.setHeight(orig.south)
   }else if(enabled&&orbitSizes){
    west.setWidth(orbitSizes.west);south.setHeight(orbitSizes.south)
   }
   for(let j=0;j<2;j++)headerParts[j].setVisible(!enabled)
   north.setHeight(enabled?55:orig.height)
   if(panelHook&&!panelHook.destroyed)panelHook.setVisible(enabled)
   if(session)compactHeader()
   else {headerParts[5].setVisible(!orig.noHelp);headerParts[3].setVisible(true)}
 })
 colorTheme()
 align()
}
function compactHeader(){
 if(!session)return
 const w=innerWidth
 if(!styleMode){
  headerParts[5].setVisible(!orig.noHelp&&w>=1210)
  headerParts[3].setVisible(w>=1020)
  return
 }
 const hideHelp=w<1310,hideSearch=w<1010
 headerParts[5].setVisible(!hideHelp)
 headerParts[3].setVisible(!hideSearch)
 if(brand.getWidth()!==(w<1030?176:238))brand.setWidth(w<1030?176:238)
}
function installHeader(){
 headerParts=[...north.items.items]
 const nativeLogo=headerParts[0]
 if(!nativeLogo||!headerParts[5]||headerParts[1]?.id!=='versioninfo')throw Error('Unsupported header')
 themeLink=$('link[rel="stylesheet"][href*="theme-proxmox-dark"]')
 orig={height:north.getHeight(),media:themeLink?.media||'',noHelp:headerParts[5].hidden,west:west.getWidth(),south:south.getHeight()}
 north.addCls('ob-top');west.addCls('ob-west');south.addCls('ob-log');content.addCls('ob-core')
 headerParts[6]?.addCls('ob-create');headerParts[7]?.addCls('ob-create-alt')
 brand=component(north,0,{hidden:true,width:238,height:44,cls:'ob-mount',html:'<div class="ob-web-brand"><button type="button" class="ob-brand"  id="orb-brand" title="Открыть обзор Orbit">'+ico('layers')+'<strong>Orbit</strong></button><button type="button" id="orb-standard" aria-label="Перейти в обычный Proxmox" title="Штатный вид Proxmox · Alt+Shift+P">Proxmox</button><a href="/" class="ob-direct" title="Открыть штатную панель в отдельной вкладке" aria-label="Открыть Proxmox отдельно" target="_blank" rel="noopener noreferrer">'+ico('external-link')+'</a></div>'})
 switchBack=component(north,north.items.indexOf(headerParts[3]),{hidden:true,width:86,height:30,html:'<button type="button" id="orb-return" title="Вернуться в Orbit · Alt+Shift+P">'+ico('layers')+'Orbit</button>'})
 tools=component(north,north.items.indexOf(headerParts[5]),{hidden:true,width:156,height:38,cls:'ob-mount',html:'<div class="ob-actions"><button title="Сменить тему" id="orb-theme"></button><button id="orb-shell" title="Shell узла · Alt+Shift+J">'+ico('square-terminal')+'Shell<span class="ob-session-count"></span></button></div>'})
 nav=component(west,0,{hidden:true,height:108,cls:'ob-mount',html:`<nav id="orb-nav" class="ob-shortcuts" aria-label="Orbit"><div class="ob-nav-grid"><button data-mode="0" title="Сводка и список машин">${ico('layout-grid')}Обзор</button><button data-mode="1" title="Показатели оборудования">${ico('activity')}Мониторинг</button><button data-mode="2" title="Хранилища и свободное место">${ico('hard-drive')}Диски</button></div><div class="ob-quick"><button id="orb-host" title="Открыть сводку узла">${ico('server')}<b></b></button><button id="orb-meters" title="Открыть мониторинг"><span>CPU —</span><span>GPU —</span></button></div></nav>`})
}
function wireHeader(){
 $('#orb-brand').onclick=()=>openPage(0)
 $('#orb-standard').onclick=switchView
 $('#orb-return').onclick=switchView
 $('#orb-theme').onclick=()=>{dark=!dark;colorTheme()}
 $('#orb-shell').onclick=()=>shellToggle()
 $('#orb-host').onclick=()=>nativeSelect('node/'+hostName(),'summary')
 $('#orb-meters').onclick=()=>showHistory(null)
 for(let b of document.querySelectorAll('#orb-nav [data-mode]'))b.onclick=()=>openPage(Number(b.dataset.mode))
 text($('#orb-host b'),hostName())
 tag()
}
function frameAPI(){return desk?.contentWindow}
function openPage(j){
 earlyInteraction=true
 if(!session||!desk)return
 if(!styleMode)setMode(true)
 if(j!==navChoice||screen!=='desk')fullDesk=false
 navChoice=lastPage=j
 screen='desk'
 hideShell(false)
 align()
 if(loaded)frameAPI().orbitPage?.(j)
}
function nativeSelect(id,tab){
 toNative()
 if(!session||!ws)return
 let node=tree.store.getRootNode().findChild('id',id,true)
 if(!node&&id!=='root'){announce('Объект не найден в выбранном виде дерева');return}
 ws.selectById(id)
 if(tab)setTimeout(()=>{
   if(PVE.curSelectedNode?.data?.id===id)content.getLayout().getActiveItem()?.selectById?.(tab)
 },90)
}
function toNative(){
 screen='native';fullDesk=false
 hideShell(false);align()
}
function lay(el,x,y,w,h){
 if(!el)return
 Object.assign(el.style,{left:Math.round(x)+'px',top:Math.round(y)+'px',width:Math.max(1,Math.floor(w))+'px',height:Math.max(1,Math.floor(h))+'px'})
}
function align(){
 cancelAnimationFrame(pendingLayout)
 pendingLayout=requestAnimationFrame(()=>{
  if(!content?.el?.dom)return
  const c=content.el.dom.getBoundingClientRect()
  let show=!!session&&styleMode
  let dash=show&&screen==='desk'
  let sh=show&&!!shellView
  let hideCenter=dash||sh
  content.el.dom.inert=hideCenter
  content.el.dom.style.visibility=hideCenter?'hidden':''
  rootEl.classList.toggle('orb-overlay',hideCenter)
  setVisible(desk,dash)
  if(dash)lay(desk,fullDesk?0:c.x,fullDesk?0:c.y,fullDesk?innerWidth:c.width,fullDesk?innerHeight:c.height)
  if(desk)desk.classList.toggle('ob-wide',fullDesk)
  for(const el of document.querySelectorAll('#orb-nav [data-mode]'))el.classList.toggle('is-current',dash&&Number(el.dataset.mode)===navChoice)
  layoutShell(c,sh)
  updateShellButton()
 })
}
function makeDesk(){
 let localGeneration=++sessionGeneration
 const page=desk=elem('iframe','ob-desk')
 page.title='Orbit · Панель узла'
 page.hidden=true;page.allowFullscreen=true
 page.addEventListener('load',()=>{
  if(localGeneration!==sessionGeneration)return
  loaded=true
  page.contentWindow.addEventListener('keydown',browserKeys,true)
  page.contentWindow.orbitTheme?.(dark)
  page.contentWindow.orbitPage?.(navChoice)
  align()
 })
 page.srcdoc=deskHTML
 document.body.appendChild(page)
}
function refreshMeter(values){
 if(!session||!$('#orb-meters'))return
 if(values===null){
  const [a,b]=$('#orb-meters').children
  text(a,'Нет данных');text(b,'')
  a.classList.remove('ob-hot')
  return
 }
 let [a,b]=$('#orb-meters').children
 let [cpu,gpu,load,ram]=values
 text(a,'CPU '+(cpu!=null?cpu+'°':load!=null?Math.round(load*100)+'%':'—'))
 text(b,gpu!=null?'GPU '+gpu+'°':'RAM '+(ram!=null?Math.round(ram*100)+'%':'—'))
 for(let [el,v] of [[a,cpu],[b,gpu]])el.classList.toggle('ob-hot',v!=null&&v>=85)
}
function begin(){
 session=Proxmox.UserName
 navChoice=lastPage=0
 loaded=false
 setMode(styleMode)
 wireHeader()
 colorTheme()
 makeDesk()
 let first=++begin.count
 if(styleMode){
  holdLayout(()=>{
   if(south.getHeight()>=195)south.setHeight(innerHeight<760?114:146)
   if(west.getWidth()===300)west.setWidth(innerWidth<1200?236:264)
  })
 }
 let attempts=0
 const init=()=>{
  if(!session||first!==begin.count)return
  let n=tree.store.getRootNode().findChild('id','node/'+hostName(),true)
  if(!n&&attempts++<24){setTimeout(init,250);return}
  if(n&&!n.isExpanded()&&styleMode)n.expand()
  if(styleMode&&!earlyInteraction&&!shellView)openPage(0)
 }
 init()
}
begin.count=0
function end(){
 webLast=null;orbitSizes=null
 session='';metrics={};sessionGeneration++;screen='native';loaded=false;fullDesk=false;earlyInteraction=false
 killAll()
 try{frameAPI()?.orbitExit?.()}catch{}
 desk?.remove();desk=null
 setMode(styleMode)
}
let earlyInteraction=false
function installNodeLink(){
 const cfg=content?.getLayout?.().getActiveItem?.()
 if(lastDetail===cfg&&panelHook&&!panelHook.destroyed){
    if(!!panelHook.hidden===styleMode)panelHook.setVisible(styleMode)
    return
 }
 const resource=cfg?.pveSelNode?.data
 const guest=['PVE.qemu.Config','pveLXCConfig'].includes(cfg?.xtype)&&!resource?.template&&Number.isInteger(Number(resource?.vmid))
 const host=resource?.id==='node/__ORBIT_NODE__'&&cfg?.xtype==='PVE.node.Config'
 if(!cfg?.rendered||(!host&&!guest))return
 const menu=cfg.down('#menu')?.up('toolbar')
 if(!menu)return
 lastDetail=cfg
 panelHook=menu.insert(0,{xtype:'button',itemId:'orbitNodeMon',text:'Мониторинг Orbit',iconCls:'fa fa-fw fa-line-chart',cls:'orb-node-monitor',height:30,margin:'4 5 3 5',textAlign:'left',hidden:!styleMode,handler:()=>showHistory(guest?Number(resource.vmid):null)})
}
function heartbeat(){
 if(ws?.destroyed)return
 let name=hasAccess()?Proxmox.UserName:''
 if(session&&session!==name)end()
 if(name&&!session)begin()
 if(session){
  installNodeLink()
  tag()
  const b=$('#orb-shell')
  if(b)b.title='Shell · '+getNode()+'  Alt+Shift+J'
 }
}
function showHistory(id){
 openPage(1)
 frameAPI()?.orbitHistory?.(id)
}
function doAction(cmd){
 if(!ws||!session)return
 if(cmd==='theme'){dark=!dark;colorTheme();return}
 if(cmd==='stock'){setMode(false);return}
 if(cmd==='switchMode'){switchView();return}
 if(!styleMode)setMode(true)
 if(cmd==='home')openPage(0)
 if(cmd==='monitor')showHistory(null)
 if(cmd==='guests')showHistory(0)
 if(cmd==='search'){
  if(screen!=='desk'||shellView||navChoice!==0)openPage(0)
  requestAnimationFrame(()=>frameAPI()?.orbitFind?.())
 }
 if(cmd==='closeShell'&&shellView)closeShell(shellNow())
 if(cmd==='splitShell'&&shellView)toggleSplit()
 if(cmd==='sensorInfo'&&shellView)toggleInfo()
 
 if(cmd==='larger'&&shellView)fontSize(1)
 if(cmd==='smaller'&&shellView)fontSize(-1)
 if(cmd==='nextTab'&&shellView){
   let ids=Array.from(shells.keys())
   chooseShell(ids[(ids.indexOf(activeShell)+1)%ids.length])
 }
 if(cmd==='shell')shellToggle()
 if(cmd==='newShell')addShell(getNode())
 if(cmd==='fullShell'&&shellView)toggleMax()
 if(cmd==='resume')screen==='native'&&!shellView?openPage(lastPage):toNative()
}
function browserKeys(e){
 if(!session||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.repeat)return
 if(e.target.closest?.('input,textarea,select,[contenteditable=true]'))return
 const command=({KeyP:'switchMode',KeyO:'home',KeyM:'monitor',KeyV:'guests',KeyJ:'shell',KeyK:'search'})[e.code]
 if(command){e.preventDefault();e.stopPropagation();doAction(command)}
}
function init(){
 ws=window.Ext?.ComponentQuery?.query('pveStdWorkspace')?.[0]
 if(!ws?.rendered)return false
 west=ws.down('#west');north=ws.items.items.find(p=>p.region==='north')
 content=ws.down('#content');south=ws.down('#south');tree=ws.down('pveResourceTree')
 if(!west||!north||!tree||!south||!content)return false
 document.head.appendChild(style)
 holdLayout(installHeader)
 const note=elem('div','ob-note',document.body);note.id='orb-note';note.hidden=true;note.setAttribute('role','status')
 createShellSpace()
 rootEl.classList.add('orb');colorTheme()
 const r=new ResizeObserver(align)
 for(let box of [west,south,north,content])r.observe(box.el.dom)
 window.addEventListener('resize',()=>{compactHeader();align()})
 window.addEventListener('keydown',browserKeys,true)
 tree.on('itemclick',()=>{earlyInteraction=true;toNative()})
 tree.getSelectionModel().on('selectionchange',(_,list)=>{if(list.length&&session&&list[0]?.data?.id!=='root')toNative()})
 headerParts[3].on('select',toNative)
 tree.el.dom.addEventListener('pointerdown',e=>{if(e.target.closest('.x-grid-row')&&!e.target.closest('.x-tree-expander')){earlyInteraction=true;toNative()}},true)
 window.addEventListener('pagehide',()=>{killAll();frameAPI()?.orbitExit?.()})
 window.OrbitVE={doAction,webReady:()=>session&&loaded&&frameAPI()?.orbitPage?(styleMode?'orbit':'standard'):'',refresh:force=>frameAPI()?.orbitResume?.(force),summary:v=>{metrics=v;updateInfo()},meters:refreshMeter,go:nativeSelect,page:openPage,original:toNative,shell:()=>doAction('shell'),zoom:()=>{fullDesk=!fullDesk;align();return fullDesk},setTheme:()=>doAction('theme')}
 window.orbitShow=on=>on?doAction('home'):toNative()
 window.orbitReady=()=>{}
 window.orbitLogin=()=>{
  if(!session)return
  end()
  if(!ws.login&&!window.PVE?.Utils?.silenceAuthFailures)ws.showLogin?.()
 }
 heartbeat();setInterval(heartbeat,900)
 return true
}
let shellSpace,shellStrip,shellFooter,shellFrames,shellTools,shellView=false
let split=false,maxShell=false,shellSeq=0,activeShell=0,secondary=0,shellBack='native',shellSize=14
const shells=new Map()
const shellNow=()=>shells.get(activeShell)
const shellLive=s=>s&&['live','starting','waiting'].includes(s.state)
function shellLink(name){
 const u=new URL('/',location.origin)
 u.search=new URLSearchParams({console:'shell',node:name,resize:'scale',xtermjs:'1'})
 return u.href
}
function createShellSpace(){
 shellSpace=elem('section','ob-shell',document.body)
 shellSpace.hidden=true
 shellSpace.setAttribute('aria-label','Терминалы узла Proxmox')
 shellSpace.innerHTML=`<header class="sh-head">
 <span class="sh-symbol">${ico('square-terminal')}</span>
 <div class="sh-title"><strong>Shell узла</strong><small id="sh-name"></small></div>
 <div class="sh-tools"></div></header>
 <div class="sh-row"><div class="sh-tabs"></div></div><div class="sh-frames"></div>
 <div class="sh-bottom"><div id="sh-state" role="status"></div><div id="sh-hint">Сверните терминал кнопкой «−»</div><div class="sh-font"></div></div>`
 shellTools=$('.sh-tools');shellStrip=$('.sh-tabs');shellFrames=$('.sh-frames');shellFooter=$('#sh-state')
 $('.sh-row').append(control('plus','Новый сеанс',()=>addShell(shellNow()?.node||getNode()),'ob-icon sh-plus'))
 const parts=[
  ['activity','Показатели узла',toggleInfo,'sh-inspect'],
  ['columns-2','Два терминала рядом',toggleSplit,'sh-split'],
  ['refresh-cw','Переподключиться к узлу',()=>restartShell(shellNow()),'sh-restart'],
  ['external-link','Новый Shell в отдельном окне',()=>window.open(shellLink(shellNow()?.node||getNode()),'_blank'),'sh-window'],
  ['maximize-2','Развернуть или восстановить',toggleMax,'sh-max'],
  ['minus','Свернуть без отключения',()=>hideShell(true),'sh-hide']
 ]
 for(let [icon,name,fn,id] of parts){let b=control(icon,name,fn);b.id=id;shellTools.append(b)}
 const font=$('.sh-font')
 font.append(control('minus','Уменьшить шрифт',()=>fontSize(-1)),control('type','Вернуть 14 пт',()=>fontSize(0),'ob-icon sh-reset'),control('plus','Увеличить шрифт',()=>fontSize(1)))
 text($('.sh-reset'),shellSize+' пт')
 initInfo();setInterval(tickShell,900)
}
function updateShellButton(){
 const b=$('#orb-shell')
 if(!b)return
 b.classList.toggle('ob-open',shellView)
 b.classList.toggle('ob-has-session',Array.from(shells.values()).some(s=>s.state==='live'))
 text(b.querySelector('.ob-session-count'),shells.size||'')
}
function addShell(node){
 if(!styleMode)setMode(true)
 if(!session||!hasAccess()||!/^[a-zA-Z0-9._-]+$/.test(node))return
 if(shells.size>=8){announce('Открыто восемь сеансов. Закройте ненужный терминал.');return}
 if(!shellView)shellBack=screen
 shellView=true;screen='shell';fullDesk=false
 const id=++shellSeq
 const cell=elem('div','sh-pane')
 shellFrames.insertBefore(cell,$('.sh-info'))
 const s={id,node,cell,title:node+' · '+id,state:'starting',start:Date.now(),connectedAt:0,frame:null,custom:false}
 shells.set(id,s)
 const header=elem('button','sh-pane-title',cell)
 header.type='button';header.onclick=()=>chooseShell(id);text(header,s.title)
 const tab=elem('div','sh-tab',shellStrip);s.tab=tab
 s.choose=control('terminal',s.title,()=>chooseShell(id),'sh-choose')
 s.dot=elem('span','sh-led',s.choose);s.cap=elem('span','sh-cap',s.choose);text(s.cap,s.title)
 s.choose.ondblclick=()=>renameShell(s)
 s.rename=control('pencil','Переименовать вкладку',()=>renameShell(s),'sh-rename')
 tab.append(s.choose,s.rename,control('x','Закрыть '+s.title,()=>closeShell(s),'sh-close'))
 mountShell(s)
 chooseShell(id)
}
function renameShell(s){
 if(s.tab.querySelector('input'))return
 let inp=elem('input','sh-edit');inp.maxLength=28;inp.value=s.title
 s.choose.hidden=true;s.tab.prepend(inp);inp.focus();inp.select()
 let done=false
 let finish=save=>{
  if(done)return;done=true
  if(save&&inp.value.trim()){s.title=inp.value.trim();text(s.cap,s.title);text(s.cell.querySelector('.sh-pane-title'),s.title);s.choose.title=s.title;s.choose.setAttribute('aria-label',s.title)}
  inp.remove();s.choose.hidden=false
 }
 inp.onkeydown=e=>{if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();finish(e.key==='Enter')}}
 inp.onblur=()=>finish(true)
}
function mountShell(s){
 if(s.frame)s.frame.remove()
 s.start=Date.now();s.connectedAt=0;s.custom=false;s.state='starting';s.reason=''
 const frame=elem('iframe','sh-frame')
 s.frame=frame
 frame.title='Proxmox Shell · '+s.node+' · '+s.id
 frame.src=shellLink(s.node)
 frame.addEventListener('load',()=>{if(frame===s.frame){tickShell();resizeShell(s,s.id===activeShell)}})
 s.cell.appendChild(frame)
 s.cell.onpointerdown=()=>{if(s.id!==activeShell)chooseShell(s.id,false)}
 s.cell.onfocusin=()=>{if(s.id!==activeShell)chooseShell(s.id,false)}
}
function tickShell(){
 if(!shells.size)return
 for(let s of shells.values()){
  let st=s.state
  try{
   let w=s.frame.contentWindow
   if(!w)continue
   if(w.states&&w.state===w.states.connected)st='live'
   else if(w.states&&w.state===w.states.disconnected){
    st='closed'
    s.reason=w.document.querySelector('#status_bar')?.textContent?.trim().slice(0,120)||''
   }else if(Date.now()-s.start>16000)st='waiting'
   if(st==='live'&&!s.custom){
    s.custom=true
    resizeShell(s,shellView&&s.id===activeShell)
   }
  }catch{st='waiting'}
  if(st!==s.state){s.state=st;if(st==='live')s.connectedAt=Date.now();updateShellButton()}
  s.tab.dataset.state=s.state
 }
 let s=shellNow()
 if(!s)return
 let sec=Math.max(0,Math.floor((Date.now()-(s.connectedAt||s.start))/1000))
 let time=[Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(n=>String(n).padStart(2,'0')).join(':')
 let msgs={live:'Подключено  ·  '+time,starting:'Подключение…',waiting:'Проверьте соединение и права Shell',closed:'Сеанс завершён · переподключитесь для продолжения'}
 text(shellFooter,msgs[s.state])
 shellFooter.dataset.state=s.state;shellFooter.title=s.reason||''
 text($('#sh-name'),s.node+'  ·  '+session)
 if(split&&shellView){
  const focused=Array.from(shells.values()).find(v=>v.frame===document.activeElement)
  if(focused&&focused.id!==activeShell&&Date.now()-selectedAt>600)chooseShell(focused.id,false)
 }
}
function resizeShell(s,focus){
 if(!s||!shellView||s.cell.hidden)return
 requestAnimationFrame(()=>{
  if(!s.frame?.isConnected||!shellView||s.cell.hidden)return
  try{
   const w=s.frame.contentWindow
   if(w.term?.options){
    if(Number(w.term.options.fontSize)!==shellSize)w.term.options.fontSize=shellSize
    if(!s.frame.contentDocument.querySelector('#orb-terminal-style')){
     const style=w.document.createElement('style');style.id='orb-terminal-style'
     style.textContent='html,body,#terminal-container{background:#0b0f17!important}'
     w.document.head.append(style)
     w.term.options.theme={...(w.term.options.theme||{}),background:'#0b0f17',foreground:'#e0e8f4',cursor:'#66b6ff',selectionBackground:'#36587a'}
    }
   }
   w.dispatchEvent(new w.Event('resize'))
   if(focus&&s.id===activeShell&&!s.tab.querySelector('input'))w.term?.focus()
  }catch{}
 })
}
function fontSize(delta){
 shellSize=delta===0?14:Math.max(10,Math.min(26,shellSize+delta))
 text($('.sh-reset'),shellSize+' пт')
 for(let s of shells.values())resizeShell(s,s.id===activeShell)
}
function layoutShell(c,visible){
 if(!shellSpace)return
 setVisible(shellSpace,visible)
 if(!visible)return
 updateInfo()
 lay(shellSpace,maxShell?0:c.x,maxShell?0:c.y,maxShell?innerWidth:c.width,maxShell?innerHeight:c.height)
 shellSpace.classList.toggle('is-max',maxShell)
 shellSpace.classList.toggle('is-split',split)
 $('#sh-split').classList.toggle('sh-on',split)
 $('#sh-max').innerHTML=ico(maxShell?'minimize-2':'maximize-2')
 markShell()
 for(let s of shells.values())resizeShell(s,false)
}
function markShell(){
 for(let [id,item] of shells){
  item.cell.hidden=id!==activeShell&&(!split||id!==secondary)
  item.tab.classList.toggle('is-active',id===activeShell)
  item.cell.classList.toggle('is-active',id===activeShell)
  item.choose.setAttribute('aria-pressed',String(id===activeShell))
 }
}
let selectedAt=0
function chooseShell(id,focus=true){
 selectedAt=Date.now()
 if(!shells.has(id))return
 if(split&&id===secondary)secondary=activeShell
 activeShell=id;markShell()
 if(!focus)return
 align();updateShellButton();tickShell()
 const s=shellNow()
 s.tab.scrollIntoView({block:'nearest',inline:'nearest'})
 requestAnimationFrame(()=>resizeShell(s,true))
}
function toggleSplit(){
 if(split){split=false;secondary=0}
 else {
  let prev=activeShell
  let next=Array.from(shells.keys()).find(id=>id!==prev)
  if(!next){addShell(shellNow()?.node||getNode());if(activeShell===prev)return;secondary=prev}
  else secondary=next
  split=true
 }
 chooseShell(activeShell)
}
function restartShell(s){
 if(!s||shellLive(s)&&!window.confirm('Переподключиться к '+s.node+'? Текущий Shell закроется. Выполняемые в нём процессы могут остановиться.'))return
 mountShell(s);chooseShell(s.id)
}
function closeShell(s){
 if(!s)return
 if(shellLive(s)&&!window.confirm('Закрыть Shell «'+s.title+'»? Команды в этой вкладке могут прерваться. Чтобы оставить сеанс открытым, сверните терминал кнопкой «−».'))return
 s.cell.remove();s.tab.remove();shells.delete(s.id)
 if(secondary===s.id||activeShell===s.id){split=false;secondary=0}
 if(!shells.size){activeShell=0;hideShell(true);return}
 chooseShell(shells.has(activeShell)?activeShell:Array.from(shells.keys()).at(-1))
}
function hideShell(returnTo){
 if(!shellView)return
 shellView=false;maxShell=false
 if(returnTo)screen=shellBack==='desk'?'desk':'native'
 align()
}
function toggleMax(){
 maxShell=!maxShell;chooseShell(activeShell)
}
function shellToggle(){
 if(!session||!hasAccess())return
 if(shellView){hideShell(true);return}
 if(!shells.size){addShell(getNode());return}
 shellBack=screen;fullDesk=false;screen='shell';shellView=true;chooseShell(activeShell)
}
function killAll(){
 for(let s of shells.values()){s.cell.remove();s.tab.remove()}
 shells.clear();activeShell=0;shellSeq=0;split=false;secondary=0;maxShell=false;shellView=false
 if(shellSpace)shellSpace.hidden=true
}

let infoOpen=true
function initInfo(){
 let pane=elem('aside','sh-info')
 pane.innerHTML=`<div class="sh-info-title">Состояние узла<button title="Скрыть показатели" class="ob-icon">${ico('x')}</button></div><div id="sh-readings"></div><p class="sh-note">Данные штатного API Proxmox.</p><button id="sh-show-monitor">${ico('activity')} Все графики</button>`
 shellFrames.append(pane)
 pane.querySelector('.ob-icon').onclick=toggleInfo
 $('#sh-show-monitor').onclick=()=>openPage(1)
 updateInfo()
}
function toggleInfo(){
 infoOpen=!infoOpen;updateInfo();align()
}
function updateInfo(){
 let node=shellNow()?.node
 const pane=$('.sh-info')
 if(!pane)return
 let show=infoOpen&&shellView&&node===hostName()&&!split
 pane.hidden=!show
 $('#sh-inspect').classList.toggle('sh-on',show)
 $('#sh-inspect').disabled=split
 $('#sh-inspect').title=split?'Сначала отключите разделение экрана':'Показатели узла'
 if(!show)return
 const m=metrics,fmt=(n,u,precision=1)=>Number.isFinite(n)?Number(n.toFixed(precision)).toLocaleString('ru')+' '+u:'—'
 const data=[['CPU',fmt(100*m.load,'%'),m.load,'#579aff'],['ОЗУ',fmt(m.used/1073741824,'ГиБ',2),m.used/m.ram,'#ae83fa'],['CPU · макс.',fmt(m.temp,'°C')],['GPU',fmt(m.gpu,'°C')],['Частота',fmt(m.mhz/1000,'ГГц',2)],['CPU Package',fmt(m.watts,'Вт')]]
 $('#sh-readings').innerHTML=data.map(([label,val,frac,c])=>`<div class="sh-read"><span>${label}</span><b>${val}</b></div>${Number.isFinite(frac)?`<div class="sh-gauge"><div style="background:${c};width:${Math.max(0,Math.min(100,frac*100))}%"></div></div>`:''}`).join('')
 text($('.sh-note'),m.stale?'Нет связи с API. Обновляю данные…':m.started?(m.stream||'Подключение…'):(m.stream&&m.stream!=='Датчики выключены'?m.stream:'Доступны только штатные показатели Proxmox.'))
}

let tries=0
const boot=()=>{if(!init()&&tries++<120)setTimeout(boot,220)}
boot()
})()
