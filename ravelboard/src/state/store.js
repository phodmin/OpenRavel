import { seed } from "./seed.js";

const preferenceKey = "ravelboard:preferences:v1";

export function createInitialState() {
  const preferences = loadPreferences();
  return {
    data: structuredClone(seed),
    ui: {
      activeNav: "Opportunities",
      selectedOpportunityId: "opp-001",
      search: "",
      view: "Top ranked",
      inspectorOpen: true,
      selectedRows: new Set(),
      toast: null,
      sort: { field: "score", direction: "desc" },
      notesDraft: "",
      density: preferences.density ?? "Comfortable",
    },
  };
}

export function reduce(state, action) {
  const next = {
    ...state,
    data: {
      ...state.data,
      opportunities: state.data.opportunities.map((item) => ({ ...item })),
      roadmapItems: state.data.roadmapItems.map((item) => ({ ...item })),
      decisions: state.data.decisions.map((item) => ({ ...item })),
    },
    ui: {
      ...state.ui,
      selectedRows: new Set(state.ui.selectedRows),
      toast: null,
    },
  };

  if (action.type === "ui/search") {
    next.ui.search = action.value.slice(0, 120);
  } else if (action.type === "ui/view") {
    next.ui.view = action.value;
  } else if (action.type === "ui/selectOpportunity") {
    next.ui.selectedOpportunityId = action.id;
    next.ui.inspectorOpen = true;
    next.ui.notesDraft = "";
  } else if (action.type === "ui/toggleInspector") {
    next.ui.inspectorOpen = !next.ui.inspectorOpen;
  } else if (action.type === "ui/toggleRow") {
    if (next.ui.selectedRows.has(action.id)) {
      next.ui.selectedRows.delete(action.id);
    } else {
      next.ui.selectedRows.add(action.id);
    }
  } else if (action.type === "ui/clearSelection") {
    next.ui.selectedRows.clear();
  } else if (action.type === "ui/sort") {
    if (next.ui.sort.field === action.field) {
      next.ui.sort.direction = next.ui.sort.direction === "asc" ? "desc" : "asc";
    } else {
      next.ui.sort = { field: action.field, direction: "desc" };
    }
  } else if (action.type === "ui/density") {
    next.ui.density = action.value;
    savePreferences({ density: action.value });
  } else if (action.type === "opportunity/status") {
    updateOpportunity(next, action.id, { status: action.status });
    next.ui.toast = `${titleFor(next, action.id)} moved to ${action.status}.`;
  } else if (action.type === "opportunity/note") {
    next.ui.notesDraft = action.value.slice(0, 240);
  } else if (action.type === "opportunity/saveNote") {
    const note = next.ui.notesDraft.trim();
    if (note) {
      updateOpportunity(next, action.id, { note });
      next.ui.toast = "Inspector note saved.";
      next.ui.notesDraft = "";
    }
  } else if (action.type === "roadmap/add") {
    addRoadmapItem(next, action.id);
  } else if (action.type === "bulk/status") {
    for (const id of next.ui.selectedRows) {
      updateOpportunity(next, id, { status: action.status });
    }
    next.ui.toast = `${next.ui.selectedRows.size} opportunities moved to ${action.status}.`;
    next.ui.selectedRows.clear();
  } else if (action.type === "demo/reset") {
    const reset = createInitialState();
    reset.ui.toast = "Demo data reset.";
    return reset;
  } else if (action.type === "export/summary") {
    next.ui.toast = "Summary copied to clipboard scope: selected opportunity.";
  }

  return next;
}

function updateOpportunity(state, id, patch) {
  state.data.opportunities = state.data.opportunities.map((item) =>
    item.id === id ? { ...item, ...patch } : item,
  );
}

function addRoadmapItem(state, opportunityId) {
  const opportunity = state.data.opportunities.find((item) => item.id === opportunityId);
  if (!opportunity) {
    return;
  }
  const exists = state.data.roadmapItems.some((item) =>
    item.opportunityIds.includes(opportunityId),
  );
  if (exists) {
    state.ui.toast = "Already linked to the roadmap.";
    return;
  }
  state.data.roadmapItems = [
    {
      id: `road-${state.data.roadmapItems.length + 1}`.padStart(8, "0"),
      title: opportunity.title,
      status: "Next",
      opportunityIds: [opportunity.id],
      summary: opportunity.note,
    },
    ...state.data.roadmapItems,
  ];
  updateOpportunity(state, opportunity.id, { status: "Next" });
  state.ui.toast = "Added to roadmap.";
}

function titleFor(state, id) {
  return state.data.opportunities.find((item) => item.id === id)?.title ?? "Opportunity";
}

function loadPreferences() {
  try {
    const raw = localStorage.getItem(preferenceKey);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function savePreferences(patch) {
  const current = loadPreferences();
  localStorage.setItem(preferenceKey, JSON.stringify({ ...current, ...patch }));
}
