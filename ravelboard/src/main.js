import { createInitialState, reduce } from "./state/store.js";

let state = createInitialState();
const root = document.querySelector("#app");

function dispatch(action) {
  state = reduce(state, action);
  render();
}

function render() {
  root.replaceChildren(appView(state));
  wire(root);
}

function wire(scope) {
  scope.querySelectorAll("[data-action]").forEach((element) => {
    element.addEventListener("click", () => {
      const action = element.dataset.action;
      if (action === "select") {
        dispatch({ type: "ui/selectOpportunity", id: element.dataset.id });
      } else if (action === "view") {
        dispatch({ type: "ui/view", value: element.dataset.value });
      } else if (action === "toggle-inspector") {
        dispatch({ type: "ui/toggleInspector" });
      } else if (action === "row-toggle") {
        dispatch({ type: "ui/toggleRow", id: element.dataset.id });
      } else if (action === "clear-selection") {
        dispatch({ type: "ui/clearSelection" });
      } else if (action === "sort") {
        dispatch({ type: "ui/sort", field: element.dataset.field });
      } else if (action === "status") {
        dispatch({ type: "opportunity/status", id: element.dataset.id, status: element.dataset.status });
      } else if (action === "bulk-status") {
        dispatch({ type: "bulk/status", status: element.dataset.status });
      } else if (action === "save-note") {
        dispatch({ type: "opportunity/saveNote", id: element.dataset.id });
      } else if (action === "roadmap-add") {
        dispatch({ type: "roadmap/add", id: element.dataset.id });
      } else if (action === "reset") {
        dispatch({ type: "demo/reset" });
      } else if (action === "export") {
        copySummary();
        dispatch({ type: "export/summary" });
      }
    });
  });

  const search = scope.querySelector("[data-input='search']");
  search?.addEventListener("input", (event) => dispatch({ type: "ui/search", value: event.target.value }));

  const note = scope.querySelector("[data-input='note']");
  note?.addEventListener("input", (event) => {
    state.ui.notesDraft = event.target.value.slice(0, 240);
  });

  const density = scope.querySelector("[data-input='density']");
  density?.addEventListener("change", (event) => dispatch({ type: "ui/density", value: event.target.value }));
}

function appView(current) {
  return el("div", { className: `app density-${current.ui.density.toLowerCase()}` }, [
    sidebar(current),
    el("main", { className: "workspace" }, [
      topbar(current),
      el("section", { className: "content-grid" }, [
        el("div", { className: "command-center" }, [
          headerBlock(),
          kpiStrip(current),
          bulkBar(current),
          el("div", { className: "main-panels" }, [
            el("div", { className: "left-stack" }, [
              inboxPanel(current),
              themeMap(current),
              decisionsPanel(current),
            ]),
            opportunitiesPanel(current),
          ]),
        ]),
        current.ui.inspectorOpen ? inspector(current) : collapsedInspector(),
      ]),
      statusbar(current),
      toast(current),
    ]),
  ]);
}

function sidebar(current) {
  const items = ["Inbox", "Themes", "Opportunities", "Roadmap", "Decisions"];
  return el("aside", { className: "sidebar", ariaLabel: "Primary navigation" }, [
    el("div", { className: "brand" }, [
      el("div", { className: "mark" }, ["R"]),
      el("div", {}, [el("strong", {}, ["RavelBoard"]), el("span", {}, ["Evidence OS"])]),
    ]),
    el("nav", {}, items.map((item) =>
      el("button", { className: item === current.ui.activeNav ? "nav-item active" : "nav-item" }, [
        el("span", { className: "nav-icon" }, [item.slice(0, 1)]),
        item,
      ]),
    )),
    el("button", { className: "ghost full", dataAction: "reset" }, ["Reset demo data"]),
  ]);
}

function topbar(current) {
  return el("header", { className: "topbar" }, [
    el("div", { className: "workspace-switcher" }, [
      el("span", { className: "dot" }),
      "Acme Product Lab",
      el("span", { className: "muted" }, ["Sample"]),
    ]),
    el("label", { className: "search" }, [
      el("span", {}, ["Search"]),
      el("input", {
        type: "search",
        value: current.ui.search,
        placeholder: "Customer, theme, evidence...",
        dataInput: "search",
      }),
    ]),
    el("select", { className: "density", dataInput: "density" }, [
      option("Comfortable", current.ui.density),
      option("Compact", current.ui.density),
    ]),
    el("button", { className: "secondary" }, ["Import feedback"]),
    el("button", { className: "primary", dataAction: "export" }, ["Export summary"]),
  ]);
}

function headerBlock() {
  return el("div", { className: "page-heading" }, [
    el("div", {}, [
      el("h1", {}, ["Opportunity Command Center"]),
      el("p", {}, ["Turn customer signals into traceable roadmap decisions."]),
    ]),
    el("div", { className: "saved-views" }, ["Top ranked", "At risk", "Renewal", "Untriaged"].map((view, index) =>
      el("button", {
        className: index === 0 ? "view-tab active" : "view-tab",
        dataAction: "view",
        dataValue: view,
      }, [view]),
    )),
  ]);
}

function kpiStrip(current) {
  const topScore = Math.max(...current.data.opportunities.map((item) => item.score));
  const activeThemes = current.data.themes.length;
  const roadmapConfidence = Math.round(
    average(current.data.opportunities.map((item) => item.confidence)),
  );
  return el("section", { className: "kpis" }, [
    stat("Untriaged inputs", current.data.feedbackSnippets.length, "+4 today"),
    stat("Active themes", activeThemes, "129 signals"),
    stat("Top opportunity", topScore, "Evidence ranking"),
    stat("Roadmap confidence", `${roadmapConfidence}%`, "weighted average"),
  ]);
}

function bulkBar(current) {
  if (current.ui.selectedRows.size === 0) {
    return el("div", { className: "bulk empty" }, ["Select opportunities to reveal bulk actions."]);
  }
  return el("div", { className: "bulk" }, [
    el("strong", {}, [`${current.ui.selectedRows.size} selected`]),
    el("button", { className: "secondary small", dataAction: "bulk-status", dataStatus: "Now" }, ["Move to Now"]),
    el("button", { className: "secondary small", dataAction: "bulk-status", dataStatus: "Next" }, ["Move to Next"]),
    el("button", { className: "ghost small", dataAction: "clear-selection" }, ["Clear"]),
  ]);
}

function inboxPanel(current) {
  return panel("Feedback inbox", "Latest synthetic sample signals", current.data.feedbackSnippets.slice(0, 4).map((item) =>
    el("button", { className: "feedback-row", dataAction: "view", dataValue: "Inbox" }, [
      el("div", { className: "row-meta" }, [item.source, el("span", {}, [item.age])]),
      el("strong", {}, [item.customer]),
      el("p", {}, [item.text]),
    ]),
  ));
}

function themeMap(current) {
  return panel("Theme map", "Signal strength by cluster", [
    el("div", { className: "theme-map" }, current.data.themes.map((theme) =>
      el("button", {
        className: `theme-node ${theme.color}`,
        style: `--size: ${84 + theme.signals * 2}px`,
        dataAction: "view",
        dataValue: theme.name,
      }, [
        el("strong", {}, [theme.name]),
        el("span", {}, [`${theme.signals} signals`]),
      ]),
    )),
  ]);
}

function decisionsPanel(current) {
  return panel("Decision ledger", "Recent prioritization rationale", current.data.decisions.map((decision) =>
    el("article", { className: "decision" }, [
      el("div", {}, [
        el("strong", {}, [decision.title]),
        el("p", {}, [decision.rationale]),
      ]),
      el("span", { className: `chip ${decision.status.toLowerCase()}` }, [decision.status]),
    ]),
  ));
}

function opportunitiesPanel(current) {
  const opportunities = filteredOpportunities(current);
  return el("section", { className: "panel opportunities" }, [
    panelHeader("Opportunity ranking", `${opportunities.length} visible opportunities`),
    el("table", { className: "data-table" }, [
      el("thead", {}, [
        el("tr", {}, [
          el("th", {}, [""]),
          sortHeader("Opportunity", "title"),
          sortHeader("Score", "score"),
          sortHeader("Impact", "impact"),
          sortHeader("Confidence", "confidence"),
          sortHeader("Effort", "effort"),
          el("th", {}, ["Status"]),
          el("th", {}, ["Owner"]),
        ]),
      ]),
      el("tbody", {}, opportunities.map((item) => opportunityRow(current, item))),
    ]),
  ]);
}

function opportunityRow(current, item) {
  const selected = current.ui.selectedOpportunityId === item.id;
  const theme = current.data.themes.find((candidate) => candidate.id === item.themeId);
  return el("tr", { className: selected ? "selected" : "", dataAction: "select", dataId: item.id }, [
    el("td", {}, [
      el("button", {
        className: current.ui.selectedRows.has(item.id) ? "check checked" : "check",
        dataAction: "row-toggle",
        dataId: item.id,
        ariaLabel: `Select ${item.title}`,
      }, [current.ui.selectedRows.has(item.id) ? "✓" : ""]),
    ]),
    el("td", {}, [
      el("strong", {}, [item.title]),
      el("span", { className: "subtle" }, [theme?.name ?? "No theme"]),
    ]),
    metricCell(item.score),
    metricCell(item.impact),
    metricCell(item.confidence),
    metricCell(item.effort, true),
    el("td", {}, [el("span", { className: `chip ${item.status.toLowerCase()}` }, [item.status])]),
    el("td", {}, [item.owner]),
  ]);
}

function inspector(current) {
  const item = current.data.opportunities.find((candidate) => candidate.id === current.ui.selectedOpportunityId);
  if (!item) {
    return el("aside", { className: "inspector" }, [panelHeader("Inspector", "No opportunity selected")]);
  }
  const theme = current.data.themes.find((candidate) => candidate.id === item.themeId);
  const evidence = item.evidenceIds
    .map((id) => current.data.feedbackSnippets.find((snippet) => snippet.id === id))
    .filter(Boolean);
  return el("aside", { className: "inspector" }, [
    el("div", { className: "inspector-head" }, [
      el("div", {}, [el("span", { className: "subtle" }, ["Selected opportunity"]), el("h2", {}, [item.title])]),
      el("button", { className: "icon-button", dataAction: "toggle-inspector", ariaLabel: "Close inspector" }, ["×"]),
    ]),
    el("div", { className: "score-card" }, [
      el("span", {}, ["Priority score"]),
      el("strong", {}, [item.score]),
      progress(item.score),
    ]),
    el("dl", { className: "facts" }, [
      fact("Theme", theme?.name ?? "None"),
      fact("Owner", item.owner),
      fact("Revenue signal", item.revenue),
      fact("Status", item.status),
    ]),
    el("div", { className: "segmented" }, ["Now", "Next", "Later", "Review"].map((status) =>
      el("button", {
        className: item.status === status ? "active" : "",
        dataAction: "status",
        dataId: item.id,
        dataStatus: status,
      }, [status]),
    )),
    el("section", {}, [
      el("h3", {}, ["Evidence"]),
      ...evidence.map((snippet) =>
        el("article", { className: "evidence" }, [
          el("strong", {}, [snippet.customer]),
          el("p", {}, [snippet.text]),
          el("span", {}, [snippet.source]),
        ]),
      ),
    ]),
    el("label", { className: "note" }, [
      el("span", {}, ["Decision note"]),
      textarea({ dataInput: "note", placeholder: item.note }, current.ui.notesDraft),
    ]),
    el("div", { className: "inspector-actions" }, [
      el("button", { className: "secondary", dataAction: "save-note", dataId: item.id }, ["Save note"]),
      el("button", { className: "primary", dataAction: "roadmap-add", dataId: item.id }, ["Add to roadmap"]),
    ]),
  ]);
}

function collapsedInspector() {
  return el("aside", { className: "inspector collapsed" }, [
    el("button", { className: "primary", dataAction: "toggle-inspector" }, ["Open inspector"]),
  ]);
}

function statusbar(current) {
  return el("footer", { className: "statusbar" }, [
    el("span", {}, ["Demo data only"]),
    el("span", {}, [`${current.data.roadmapItems.length} roadmap items`]),
    el("span", {}, ["No customer data is persisted"]),
  ]);
}

function toast(current) {
  return current.ui.toast ? el("div", { className: "toast" }, [current.ui.toast]) : document.createDocumentFragment();
}

function filteredOpportunities(current) {
  const query = current.ui.search.trim().toLowerCase();
  const rows = current.data.opportunities.filter((item) => {
    const theme = current.data.themes.find((candidate) => candidate.id === item.themeId);
    return [item.title, item.owner, item.status, theme?.name ?? ""].some((value) =>
      value.toLowerCase().includes(query),
    );
  });
  const direction = current.ui.sort.direction === "asc" ? 1 : -1;
  return rows.sort((a, b) => {
    const left = a[current.ui.sort.field];
    const right = b[current.ui.sort.field];
    return left > right ? direction : left < right ? -direction : 0;
  });
}

function stat(label, value, detail) {
  return el("article", { className: "stat" }, [
    el("span", {}, [label]),
    el("strong", {}, [String(value)]),
    el("small", {}, [detail]),
  ]);
}

function panel(title, subtitle, children) {
  return el("section", { className: "panel" }, [panelHeader(title, subtitle), ...children]);
}

function panelHeader(title, subtitle) {
  return el("div", { className: "panel-header" }, [
    el("div", {}, [el("h2", {}, [title]), el("p", {}, [subtitle])]),
  ]);
}

function sortHeader(label, field) {
  return el("th", {}, [
    el("button", { className: "sort", dataAction: "sort", dataField: field }, [label]),
  ]);
}

function metricCell(value, inverse = false) {
  return el("td", { className: "metric" }, [
    el("span", {}, [String(value)]),
    progress(inverse ? 100 - value : value),
  ]);
}

function progress(value) {
  return el("span", { className: "bar" }, [el("span", { style: `width: ${value}%` })]);
}

function fact(label, value) {
  return [el("dt", {}, [label]), el("dd", {}, [value])];
}

function option(value, selected) {
  return el("option", { value, selected: value === selected }, [value]);
}

function average(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function copySummary() {
  const item = state.data.opportunities.find((candidate) => candidate.id === state.ui.selectedOpportunityId);
  if (!item || !navigator.clipboard) {
    return;
  }
  navigator.clipboard.writeText(`RavelBoard summary: ${item.title} has score ${item.score} and status ${item.status}.`);
}

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) {
      continue;
    }
    if (key === "className") {
      node.className = value;
    } else if (key === "style") {
      node.setAttribute("style", value);
    } else if (key.startsWith("data")) {
      const suffix = key.slice(4);
      const name = `${suffix[0].toLowerCase()}${suffix.slice(1)}`;
      node.dataset[name] = value;
    } else if (key === "ariaLabel") {
      node.setAttribute("aria-label", value);
    } else {
      node[key] = value;
    }
  }
  for (const child of children.flat()) {
    node.append(child instanceof Node ? child : document.createTextNode(child));
  }
  return node;
}

function textarea(props, value) {
  const node = el("textarea", props);
  node.value = value;
  return node;
}

render();
