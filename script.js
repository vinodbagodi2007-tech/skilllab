function show(pageId) {
  if (pageId === "admin" && !currentAdmin) {
    pageId = "login";
  }
  const pages = document.querySelectorAll(".page");

  pages.forEach((page) => {
    page.hidden = page.id !== pageId;
  });
  document.getElementById("admin-dashboard-button").hidden =
    !currentAdmin || ["login", "signup", "admin"].includes(pageId);
}

const USER_STORAGE_KEY = "whatifUsers";
const ADMIN_SCENARIOS_STORAGE_KEY = "whatifAdminScenarios";
const ADMIN_HASH = "3e6600905a5f194f9a8915134da3732a5f6690a8059fbc51d30075855d1da86e";
const passwordFields = document.querySelectorAll('input[type="password"]');
const scenarioTemplates = {
  monthlyBudget: {
    name: "Monthly budget",
    resourceUnit: "₹",
    totalAvailable: 10000,
    goal: "save",
    plans: ["Plan A", "Plan B"],
    items: [
      { name: "Food", values: [4000, 4000] },
      { name: "Travel", values: [2000, 1500] },
      { name: "Fun", values: [3500, 1500] }
    ],
    events: [{ name: "Medical bill", value: 2000, selected: false }]
  },
  studyTime: {
    name: "Exam preparation",
    resourceUnit: "hours",
    totalAvailable: 10,
    goal: "score",
    plans: ["Equal focus", "Maths focus"],
    items: [
      { name: "Maths", startScore: 30, gainPerHour: 5, hours: [3, 6] },
      { name: "Physics", startScore: 50, gainPerHour: 4, hours: [3, 3] },
      { name: "English", startScore: 70, gainPerHour: 2, hours: [4, 1] }
    ],
    events: [{ name: "Feeling sick", value: 2, selected: false }]
  },
  eventPlanning: {
    name: "College event",
    resourceUnit: "₹",
    totalAvailable: 50000,
    goal: "save",
    plans: ["Grand", "Simple"],
    items: [
      { name: "Venue", values: [20000, 12000] },
      { name: "Food", values: [22000, 18000] },
      { name: "Decoration", values: [7000, 4000] }
    ],
    events: [{ name: "Extra sound system cost", value: 2000, selected: false }]
  },
  custom: {
    name: "My scenario",
    resourceUnit: "units",
    totalAvailable: 100,
    goal: "save",
    plans: ["Plan A", "Plan B"],
    items: [{ name: "Item 1", values: [0, 0] }],
    events: [{ name: "Surprise", value: 10, selected: false }]
  }
};
let currentScenario = JSON.parse(JSON.stringify(scenarioTemplates.monthlyBudget));
let selectedScenarioTemplate = "monthlyBudget";
let currentUser = null;
let currentAdmin = false;
let pendingUserDelete = null;

function numericValue(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function simulate(scenario, planIndex) {
  const total = numericValue(scenario.totalAvailable);
  const plan = scenario.plans[planIndex];
  if (plan === undefined) {
    return { valid: false, warning: "This plan is not available.", used: 0, before: 0, after: 0, largest: null };
  }

  const allocations = scenario.items.map((item) => ({
    name: item.name,
    amount: numericValue(scenario.goal === "score" ? item.hours[planIndex] : item.values[planIndex])
  }));
  const used = allocations.reduce((sum, allocation) => sum + allocation.amount, 0);
  const largest = allocations.length
    ? allocations.reduce((current, allocation) => allocation.amount > current.amount ? allocation : current)
    : null;
  const shock = scenario.events
    .filter((scenarioEvent) => scenarioEvent.selected)
    .reduce((sum, scenarioEvent) => sum + numericValue(scenarioEvent.value), 0);

  if (scenario.goal === "score") {
    const calculateScore = (available) => {
      const factor = used > available && used > 0 ? available / used : 1;
      const score = scenario.items.reduce((sum, item, index) => {
        const allocation = allocations[index].amount;
        const start = numericValue(item.startScore);
        const gain = numericValue(item.gainPerHour);
        return sum + Math.min(100, start + gain * allocation * factor);
      }, 0);
      return score;
    };

    const before = calculateScore(total);
    const available = Math.max(total - shock, 0);
    const after = calculateScore(available);
    const valid = used <= total;
    let warning = "";
    if (!valid) {
      warning = `Over limit: ${formatQuantity(used, scenario.resourceUnit)} assigned exceeds the original total of ${formatQuantity(total, scenario.resourceUnit)}. This plan is invalid.`;
    } else if (used > available) {
      warning = `Events leave ${formatQuantity(available, scenario.resourceUnit)} available; score was scaled to fit. Extra hours were not reassigned.`;
    } else if (shock !== 0) {
      warning = `Events changed available resources by ${formatQuantity(shock, scenario.resourceUnit)}.`;
    }

    return {
      valid,
      warning,
      used,
      shock,
      before,
      after,
      available,
      largest
    };
  }

  const before = total - used;
  const after = total - shock - used;
  const shortage = Math.max(0, -after);
  return {
    valid: after >= 0,
    warning: shortage > 0 ? `Shortage after events: ${formatQuantity(shortage, scenario.resourceUnit)}.` : "",
    used,
    shock,
    before,
    after,
    shortage,
    largest
  };
}

function formatQuantity(value, unit) {
  const numeric = Number(value);
  const formattedValue = Math.abs(numeric).toLocaleString(undefined, { maximumFractionDigits: 2 });
  const sign = numeric < 0 ? "-" : "";
  return unit === "₹" ? `${sign}₹${formattedValue}` : `${sign}${formattedValue} ${unit}`.trim();
}

function formatOutcome(value, scenario) {
  if (scenario.goal === "score") {
    return `${Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 })} points`;
  }
  return formatQuantity(value, scenario.resourceUnit);
}

function appendResultCell(row, text, tagName) {
  const cell = document.createElement(tagName);
  cell.textContent = text;
  row.appendChild(cell);
}

function renderResults() {
  const scenario = currentScenario;
  const results = scenario.plans.map((name, planIndex) => ({
    name: name.trim() || `Plan ${planIndex + 1}`,
    ...simulate(scenario, planIndex)
  }));
  const validResults = results.filter((result) => result.valid);
  const isScoreMode = scenario.goal === "score";
  const bestValue = validResults.length
    ? Math.max(...validResults.map((result) => result.after))
    : null;
  const bestResults = bestValue === null
    ? []
    : validResults.filter((result) => Math.abs(result.after - bestValue) < 1e-9);

  document.getElementById("results-scenario-name").textContent = scenario.name;
  const bestPlan = document.getElementById("results-best-plan");
  bestPlan.classList.toggle("no-best-plan", bestResults.length === 0);
  if (bestResults.length === 0) {
    bestPlan.textContent = "No valid plan is available.";
  } else if (bestResults.length === 1) {
    bestPlan.textContent = `Best valid plan: ${bestResults[0].name} — ${formatOutcome(bestValue, scenario)}.`;
  } else {
    bestPlan.textContent = `Tie: ${bestResults.map((result) => result.name).join(", ")} — ${formatOutcome(bestValue, scenario)}.`;
  }

  const table = document.getElementById("results-table");
  table.replaceChildren();
  const head = document.createElement("thead");
  const headerRow = document.createElement("tr");
  ["Plan", "Used", "Before events", "After events", "Status"].forEach((heading) => {
    appendResultCell(headerRow, heading, "th");
  });
  head.appendChild(headerRow);
  table.appendChild(head);

  const body = document.createElement("tbody");
  results.forEach((result) => {
    const row = document.createElement("tr");
    appendResultCell(row, result.name, "th");
    appendResultCell(row, formatQuantity(result.used, scenario.resourceUnit), "td");
    appendResultCell(row, formatOutcome(result.before, scenario), "td");
    appendResultCell(row, formatOutcome(result.after, scenario), "td");
    appendResultCell(row, result.valid ? "Valid" : (result.shortage > 0 ? "Shortage" : "Over limit"), "td");
    body.appendChild(row);
  });
  table.appendChild(body);

  const chart = document.getElementById("results-chart");
  chart.replaceChildren();
  const chartValues = results.map((result) => result.valid ? Math.max(0, result.after) : 0);
  const chartMaximum = Math.max(0, ...chartValues);
  chart.setAttribute("aria-label", `CSS bar chart comparing ${isScoreMode ? "total scores" : "remaining resources"} for each plan.`);
  results.forEach((result, index) => {
    const row = document.createElement("div");
    row.className = "chart-row";
    if (bestResults.includes(result)) row.classList.add("best-plan");
    if (!result.valid) row.classList.add("invalid-plan");

    const planName = document.createElement("span");
    planName.className = "chart-plan-name";
    planName.textContent = result.name;
    const track = document.createElement("div");
    track.className = "chart-track";
    const bar = document.createElement("div");
    bar.className = "chart-bar";
    const percentage = chartMaximum > 0 ? chartValues[index] / chartMaximum * 100 : 0;
    bar.style.width = `${percentage}%`;
    track.appendChild(bar);
    const value = document.createElement("span");
    value.className = "chart-value";
    value.textContent = result.valid ? formatOutcome(result.after, scenario) : "Invalid";
    row.append(planName, track, value);
    chart.appendChild(row);
  });

  const explanations = document.getElementById("results-explanations");
  explanations.replaceChildren();
  results.forEach((result) => {
    const section = document.createElement("article");
    section.className = "plan-explanation";
    const heading = document.createElement("h3");
    heading.textContent = result.name;
    const largest = document.createElement("p");
    largest.textContent = result.largest
      ? `Largest allocation: ${result.largest.name} — ${formatQuantity(result.largest.amount, scenario.resourceUnit)}.`
      : "Largest allocation: none; this scenario has no items.";
    const before = document.createElement("p");
    before.textContent = `Result before events: ${formatOutcome(result.before, scenario)}.`;
    const after = document.createElement("p");
    after.textContent = `Result after events: ${formatOutcome(result.after, scenario)}.`;
    section.append(heading, largest, before, after);
    if (result.warning) {
      const warning = document.createElement("p");
      warning.className = "plan-warning";
      warning.textContent = result.warning;
      section.appendChild(warning);
    }
    explanations.appendChild(section);
  });
}

function setError(elementId, message) {
  const element = document.getElementById(elementId);
  element.textContent = message;
  element.classList.add("is-error");
}

function clearErrors() {
  document.querySelectorAll(".error-message").forEach((message) => {
    message.textContent = "";
    message.classList.remove("is-error");
  });
}

function clearPasswords() {
  passwordFields.forEach((field) => {
    field.value = "";
  });
}

function loadUsers(errorElementId) {
  let storedUsers;
  try {
    storedUsers = localStorage.getItem(USER_STORAGE_KEY);
  } catch (error) {
    console.error("Could not read WhatIf accounts from localStorage.", error);
    setError(errorElementId, "Account storage is unavailable in this browser.");
    return null;
  }

  if (storedUsers === null) {
    return [];
  }

  try {
    const users = JSON.parse(storedUsers);
    if (!Array.isArray(users)) {
      throw new Error("Stored accounts are not in the expected format.");
    }
    return users;
  } catch (error) {
    console.error("Could not parse WhatIf accounts from localStorage.", error);
    setError(errorElementId, "Saved account data could not be read. Clear the WhatIf account data and try again.");
    return null;
  }
}

function saveUsers(users, errorElementId) {
  try {
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(users));
    return true;
  } catch (error) {
    console.error("Could not save WhatIf accounts to localStorage.", error);
    setError(errorElementId, "Account data could not be saved in this browser.");
    return false;
  }
}

function loadAdminScenarios(errorElementId) {
  let storedScenarios;
  try {
    storedScenarios = localStorage.getItem(ADMIN_SCENARIOS_STORAGE_KEY);
  } catch (error) {
    console.error("Could not read admin scenarios from localStorage.", error);
    setError(errorElementId, "Admin scenario storage is unavailable in this browser.");
    return null;
  }
  if (storedScenarios === null) return [];

  try {
    const scenarios = JSON.parse(storedScenarios);
    if (!Array.isArray(scenarios)) {
      throw new Error("Stored admin scenarios are not in the expected format.");
    }
    return scenarios;
  } catch (error) {
    console.error("Could not parse admin scenarios from localStorage.", error);
    setError(errorElementId, "Saved admin scenarios could not be read.");
    return null;
  }
}

function saveAdminScenarios(scenarios, errorElementId) {
  try {
    localStorage.setItem(ADMIN_SCENARIOS_STORAGE_KEY, JSON.stringify(scenarios));
    return true;
  } catch (error) {
    console.error("Could not save admin scenarios to localStorage.", error);
    setError(errorElementId, "Admin scenarios could not be saved in this browser.");
    return false;
  }
}

async function hashText(value) {
  if (!window.crypto || !window.crypto.subtle) {
    throw new Error("Password hashing is unavailable. Please run the app with Live Server.");
  }
  const bytes = new TextEncoder().encode(value);
  const digest = await window.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function showAuthenticatedPage(username, pageId) {
  currentUser = username;
  document.getElementById("signed-in-name").textContent = username;
  document.getElementById("topbar").hidden = false;
  clearPasswords();
  clearErrors();
  show(pageId);
}

function normalizedUsername(username) {
  return username.trim().toLowerCase();
}

async function loginUser() {
  clearErrors();
  const username = document.getElementById("user-login-username").value.trim();
  const password = document.getElementById("user-login-password").value;
  const errorElementId = "user-login-error";
  const users = loadUsers(errorElementId);
  if (users === null) return;

  try {
    const passwordHash = await hashText(password);
    const user = users.find((entry) => normalizedUsername(entry.username) === normalizedUsername(username));
    if (!user || user.passwordHash !== passwordHash) {
      setError(errorElementId, "Incorrect username or password.");
      return;
    }

    user.loginCount = (Number.isInteger(user.loginCount) ? user.loginCount : 0) + 1;
    user.lastLogin = new Date().toISOString();
    if (saveUsers(users, errorElementId)) {
      currentAdmin = false;
      showAuthenticatedPage(user.username, "welcome");
    }
  } catch (error) {
    console.error("Could not verify the user password.", error);
    setError(errorElementId, error.message === "Password hashing is unavailable. Please run the app with Live Server."
      ? error.message
      : "Password verification failed. Please try again.");
  }
}

async function createAccount() {
  clearErrors();
  const username = document.getElementById("signup-username").value.trim();
  const password = document.getElementById("signup-password").value;
  const confirmPassword = document.getElementById("signup-confirm-password").value;
  const errorElementId = "signup-error";

  if (!/^[\p{L}\p{N} ]{2,20}$/u.test(username)) {
    setError(errorElementId, "Username must be 2–20 letters, numbers, or spaces.");
    return;
  }
  if (password.length < 6) {
    setError(errorElementId, "Password must be at least 6 characters.");
    return;
  }
  if (password !== confirmPassword) {
    setError(errorElementId, "Passwords do not match.");
    return;
  }

  const users = loadUsers(errorElementId);
  if (users === null) return;
  if (users.some((user) => normalizedUsername(user.username) === normalizedUsername(username))) {
    setError(errorElementId, "That username is already taken.");
    return;
  }

  try {
    const user = {
      username,
      passwordHash: await hashText(password),
      loginCount: 1,
      lastLogin: new Date().toISOString(),
      savedScenarios: []
    };
    users.push(user);
    if (saveUsers(users, errorElementId)) {
      currentAdmin = false;
      showAuthenticatedPage(username, "welcome");
    }
  } catch (error) {
    console.error("Could not create the WhatIf account.", error);
    setError(errorElementId, error.message === "Password hashing is unavailable. Please run the app with Live Server."
      ? error.message
      : "Account creation failed. Please try again.");
  }
}

async function loginAdmin() {
  clearErrors();
  const username = document.getElementById("admin-username").value;
  const password = document.getElementById("admin-password").value;
  try {
    if (await hashText(`${username}:${password}`) !== ADMIN_HASH) {
      setError("admin-login-error", "Incorrect admin username or password.");
      return;
    }
    currentAdmin = true;
    renderAdminDashboard();
    showAuthenticatedPage(username, "admin");
  } catch (error) {
    console.error("Could not verify the admin password.", error);
    setError("admin-login-error", error.message === "Password hashing is unavailable. Please run the app with Live Server."
      ? error.message
      : "Admin login failed. Please try again.");
  }
}

function openSignup() {
  clearErrors();
  clearPasswords();
  show("signup");
}

function backToLogin() {
  clearErrors();
  clearPasswords();
  show("login");
}

function logout() {
  currentAdmin = false;
  currentUser = null;
  currentScenario = JSON.parse(JSON.stringify(scenarioTemplates.monthlyBudget));
  selectedScenarioTemplate = "monthlyBudget";
  pendingUserDelete = null;
  document.getElementById("admin-dashboard-button").hidden = true;
  document.getElementById("topbar").hidden = true;
  document.getElementById("signed-in-name").textContent = "";
  clearPasswords();
  clearErrors();
  show("login");
}

function addTableCell(row, text, tagName) {
  const cell = document.createElement(tagName);
  cell.textContent = String(text);
  row.appendChild(cell);
}

function renderScenarioItems() {
  const container = document.getElementById("scenario-items");
  container.replaceChildren();

  const tableWrap = document.createElement("div");
  tableWrap.className = "scenario-table-wrap";
  const table = document.createElement("table");
  table.className = "scenario-table";
  const head = document.createElement("thead");
  const headerRow = document.createElement("tr");
  addTableCell(headerRow, "Item", "th");

  if (currentScenario.goal === "score") {
    addTableCell(headerRow, "Start score", "th");
    addTableCell(headerRow, "Gain per hour", "th");
    currentScenario.plans.forEach((plan) => addTableCell(headerRow, `${plan} (hours)`, "th"));
  } else {
    currentScenario.plans.forEach((plan) => addTableCell(headerRow, plan, "th"));
  }
  head.appendChild(headerRow);
  table.appendChild(head);

  const body = document.createElement("tbody");
  currentScenario.items.forEach((item) => {
    const row = document.createElement("tr");
    addTableCell(row, item.name, "th");
    if (Array.isArray(item.hours)) {
      addTableCell(row, item.startScore, "td");
      addTableCell(row, item.gainPerHour, "td");
      item.hours.forEach((hours) => addTableCell(row, hours, "td"));
    } else {
      item.values.forEach((value) => addTableCell(row, value, "td"));
    }
    body.appendChild(row);
  });
  table.appendChild(body);
  tableWrap.appendChild(table);
  container.appendChild(tableWrap);
}

function renderScenarioEvents() {
  const container = document.getElementById("scenario-events");
  container.replaceChildren();

  currentScenario.events.forEach((scenarioEvent, index) => {
    const label = document.createElement("label");
    label.className = "scenario-event-option";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = scenarioEvent.selected;
    checkbox.setAttribute("aria-label", `Include ${scenarioEvent.name}`);
    checkbox.addEventListener("change", () => {
      currentScenario.events[index].selected = checkbox.checked;
    });
    const description = document.createElement("span");
    description.textContent = `${scenarioEvent.name} (${scenarioEvent.value} ${currentScenario.resourceUnit})`;
    label.append(checkbox, description);
    container.appendChild(label);
  });
}

function renderEventsPage() {
  const container = document.getElementById("events-list");
  container.replaceChildren();

  currentScenario.events.forEach((scenarioEvent, index) => {
    const row = document.createElement("div");
    row.className = "event-row";

    const checkbox = document.createElement("input");
    checkbox.className = "event-checkbox";
    checkbox.type = "checkbox";
    checkbox.checked = scenarioEvent.selected;
    checkbox.setAttribute("aria-label", `Include ${scenarioEvent.name}`);
    checkbox.addEventListener("change", () => {
      currentScenario.events[index].selected = checkbox.checked;
    });

    const nameField = document.createElement("div");
    nameField.className = "event-field";
    const nameLabel = document.createElement("label");
    nameLabel.htmlFor = `event-name-${index}`;
    nameLabel.textContent = "Event name";
    const nameInput = document.createElement("input");
    nameInput.id = `event-name-${index}`;
    nameInput.className = "event-input event-name";
    nameInput.type = "text";
    nameInput.value = scenarioEvent.name;
    nameInput.setAttribute("aria-label", `Event ${index + 1} name`);
    nameInput.addEventListener("input", () => {
      currentScenario.events[index].name = nameInput.value;
      checkbox.setAttribute("aria-label", `Include ${nameInput.value || `event ${index + 1}`}`);
    });
    nameField.append(nameLabel, nameInput);

    const amountField = document.createElement("div");
    amountField.className = "event-field";
    const amountLabel = document.createElement("label");
    amountLabel.htmlFor = `event-amount-${index}`;
    amountLabel.textContent = `Amount (${currentScenario.resourceUnit})`;
    const amountInput = document.createElement("input");
    amountInput.id = `event-amount-${index}`;
    amountInput.className = "event-input event-amount";
    amountInput.type = "number";
    amountInput.step = "any";
    amountInput.value = scenarioEvent.value;
    amountInput.setAttribute("aria-label", `Event ${index + 1} amount`);
    amountInput.addEventListener("input", () => {
      scenarioEvent.value = amountInput.value === "" ? "" : Number(amountInput.value);
    });

    const effect = document.createElement("p");
    effect.className = "event-effect";
    effect.textContent = Number(scenarioEvent.value) < 0
      ? "Adds resource when selected"
      : Number(scenarioEvent.value) > 0
        ? "Uses resource when selected"
        : "No resource change at zero";
    amountInput.addEventListener("input", () => {
      effect.textContent = Number(scenarioEvent.value) < 0
        ? "Adds resource when selected"
        : Number(scenarioEvent.value) > 0
          ? "Uses resource when selected"
          : "No resource change at zero";
    });
    amountField.append(amountLabel, amountInput);

    const removeButton = document.createElement("button");
    removeButton.className = "secondary-button decision-remove-button";
    removeButton.type = "button";
    removeButton.textContent = "Delete";
    removeButton.setAttribute("aria-label", `Delete ${scenarioEvent.name}`);
    removeButton.addEventListener("click", () => {
      currentScenario.events.splice(index, 1);
      renderEventsPage();
    });

    row.append(checkbox, nameField, amountField, removeButton, effect);
    container.appendChild(row);
  });
}

function renderScenario() {
  document.getElementById("scenario-name").value = currentScenario.name;
  document.getElementById("scenario-resource-unit").value = currentScenario.resourceUnit;
  document.getElementById("scenario-total-available").value = currentScenario.totalAvailable;
  document.getElementById("scenario-goal").value = currentScenario.goal;

  document.querySelectorAll(".template-button").forEach((button) => {
    const selected = button.dataset.template === selectedScenarioTemplate;
    button.setAttribute("aria-pressed", String(selected));
  });
  renderScenarioItems();
  renderScenarioEvents();
  renderSavedScenarios();
}

function getCurrentUserRecord(errorElementId) {
  if (!currentUser || currentAdmin) {
    setError(errorElementId, "Sign in with a user account to save scenarios.");
    return null;
  }
  const users = loadUsers(errorElementId);
  if (users === null) return null;
  const user = users.find((entry) => normalizedUsername(entry.username) === normalizedUsername(currentUser));
  if (!user) {
    setError(errorElementId, "Saved scenarios are available only for user accounts.");
    return null;
  }
  if (!Array.isArray(user.savedScenarios)) user.savedScenarios = [];
  return { users, user };
}

function renderSavedScenarios() {
  const list = document.getElementById("saved-scenarios-list");
  const message = document.getElementById("saved-scenarios-message");
  const heading = document.getElementById("saved-scenarios-heading");
  list.replaceChildren();
  message.textContent = "";
  message.classList.remove("is-error");
  heading.textContent = currentAdmin ? "My scenarios (Admin)" : "My saved scenarios";
  if (!currentUser) {
    message.textContent = "Sign in with a user account to save scenarios.";
    return;
  }

  let savedScenarios;
  if (currentAdmin) {
    savedScenarios = loadAdminScenarios("saved-scenarios-message");
    if (savedScenarios === null) return;
  } else {
    const record = getCurrentUserRecord("saved-scenarios-message");
    if (!record) return;
    savedScenarios = record.user.savedScenarios;
  }
  if (savedScenarios.length === 0) {
    message.textContent = "You have no saved scenarios yet.";
    return;
  }

  savedScenarios.forEach((savedScenario, index) => {
    const row = document.createElement("div");
    row.className = "saved-scenario-row";
    const name = document.createElement("span");
    name.className = "saved-scenario-name";
    name.textContent = savedScenario.name;
    const actions = document.createElement("div");
    actions.className = "saved-scenario-actions";

    const loadButton = document.createElement("button");
    loadButton.type = "button";
    loadButton.className = "secondary-button";
    loadButton.textContent = "Load";
    loadButton.addEventListener("click", () => {
      if (!savedScenario.scenario || !Array.isArray(savedScenario.scenario.plans)
        || !Array.isArray(savedScenario.scenario.items) || !Array.isArray(savedScenario.scenario.events)) {
        setError("saved-scenarios-message", "This saved scenario could not be loaded.");
        return;
      }
      currentScenario = JSON.parse(JSON.stringify(savedScenario.scenario));
      currentScenario.name = savedScenario.name;
      selectedScenarioTemplate = "";
      renderScenario();
    });

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "secondary-button";
    deleteButton.textContent = "Delete";
    deleteButton.addEventListener("click", () => {
      if (currentAdmin) {
        const adminScenarios = loadAdminScenarios("saved-scenarios-message");
        if (adminScenarios === null) return;
        adminScenarios.splice(index, 1);
        if (saveAdminScenarios(adminScenarios, "saved-scenarios-message")) {
          renderSavedScenarios();
          renderAdminDashboard();
        }
        return;
      }
      const currentRecord = getCurrentUserRecord("saved-scenarios-message");
      if (!currentRecord) return;
      currentRecord.user.savedScenarios.splice(index, 1);
      if (saveUsers(currentRecord.users, "saved-scenarios-message")) {
        renderSavedScenarios();
      }
    });

    actions.append(loadButton, deleteButton);
    row.append(name, actions);
    list.appendChild(row);
  });
}

function saveCurrentScenario(messageElementId) {
  const message = document.getElementById(messageElementId);
  message.textContent = "";
  message.classList.remove("is-error");
  const name = currentScenario.name.trim();
  if (!name) {
    setError(messageElementId, "Add a scenario name before saving.");
    return;
  }

  const savedScenario = {
    name,
    scenario: JSON.parse(JSON.stringify(currentScenario)),
    updatedAt: new Date().toISOString()
  };
  if (currentAdmin) {
    const adminScenarios = loadAdminScenarios(messageElementId);
    if (adminScenarios === null) return;
    const existingIndex = adminScenarios.findIndex((entry) =>
      normalizedUsername(entry.name) === normalizedUsername(name));
    if (existingIndex >= 0) {
      adminScenarios[existingIndex] = savedScenario;
    } else {
      adminScenarios.push(savedScenario);
    }
    if (saveAdminScenarios(adminScenarios, messageElementId)) {
      renderSavedScenarios();
      renderAdminDashboard();
      message.textContent = "Scenario saved.";
    }
    return;
  }

  const record = getCurrentUserRecord(messageElementId);
  if (!record) return;
  const existingIndex = record.user.savedScenarios.findIndex((entry) =>
    normalizedUsername(entry.name) === normalizedUsername(name));
  if (existingIndex >= 0) {
    record.user.savedScenarios[existingIndex] = savedScenario;
  } else {
    record.user.savedScenarios.push(savedScenario);
  }

  if (saveUsers(record.users, messageElementId)) {
    renderSavedScenarios();
    message.textContent = "Scenario saved.";
  }
}

function addAdminDetailLine(container, label, value) {
  const line = document.createElement("p");
  const strong = document.createElement("strong");
  strong.textContent = `${label}: `;
  line.append(strong, document.createTextNode(value));
  container.appendChild(line);
}

function renderUserScenarioDetails(container, savedScenario) {
  const scenario = savedScenario.scenario;
  const details = document.createElement("details");
  details.className = "admin-scenario-details";
  const summary = document.createElement("summary");
  summary.textContent = savedScenario.name || scenario.name || "Untitled scenario";
  details.appendChild(summary);

  if (!Array.isArray(scenario.plans) || !Array.isArray(scenario.items) || !Array.isArray(scenario.events)) {
    addAdminDetailLine(details, "Scenario", "Saved content is incomplete.");
    container.appendChild(details);
    return;
  }

  addAdminDetailLine(details, "Total", formatQuantity(scenario.totalAvailable, scenario.resourceUnit));
  addAdminDetailLine(details, "Goal", scenario.goal === "score" ? "Get the highest score" : "Keep the most resource");

  const plans = document.createElement("ul");
  scenario.plans.forEach((plan) => {
    const item = document.createElement("li");
    item.textContent = plan;
    plans.appendChild(item);
  });
  addAdminDetailLine(details, "Plans", "");
  details.appendChild(plans);

  addAdminDetailLine(details, "Items", "");
  const items = document.createElement("ul");
  if (scenario.items.length === 0) {
    const item = document.createElement("li");
    item.textContent = "No items";
    items.appendChild(item);
  } else {
    scenario.items.forEach((scenarioItem) => {
      const item = document.createElement("li");
      if (scenario.goal === "score") {
        const allocations = Array.isArray(scenarioItem.hours) ? scenarioItem.hours : [];
        item.textContent = `${scenarioItem.name}: start score ${scenarioItem.startScore}, gain per unit ${scenarioItem.gainPerHour}; ${scenario.plans.map((plan, index) => `${plan}: ${allocations[index] ?? 0}`).join("; ")}`;
      } else {
        const allocations = Array.isArray(scenarioItem.values) ? scenarioItem.values : [];
        item.textContent = `${scenarioItem.name}: ${scenario.plans.map((plan, index) => `${plan}: ${formatQuantity(allocations[index] ?? 0, scenario.resourceUnit)}`).join("; ")}`;
      }
      items.appendChild(item);
    });
  }
  details.appendChild(items);

  addAdminDetailLine(details, "Results", "");
  const results = document.createElement("ul");
  scenario.plans.forEach((plan, index) => {
    const result = simulate(scenario, index);
    const item = document.createElement("li");
    const status = result.valid ? "valid" : (result.shortage > 0 ? "shortage" : "over limit");
    item.textContent = `${plan}: ${formatOutcome(result.after, scenario)} (${status})`;
    results.appendChild(item);
  });
  details.appendChild(results);

  addAdminDetailLine(details, "Events", "");
  const events = document.createElement("ul");
  if (scenario.events.length === 0) {
    const item = document.createElement("li");
    item.textContent = "No events";
    events.appendChild(item);
  } else {
    scenario.events.forEach((scenarioEvent) => {
      const item = document.createElement("li");
      item.textContent = `${scenarioEvent.selected ? "Included" : "Not included"} — ${scenarioEvent.name}: ${formatQuantity(scenarioEvent.value, scenario.resourceUnit)}`;
      events.appendChild(item);
    });
  }
  details.appendChild(events);
  container.appendChild(details);
}

function formatLastLogin(value) {
  if (!value) return "Never";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown" : date.toLocaleString();
}

function renderAdminDashboard() {
  if (!currentAdmin) return;
  const error = document.getElementById("admin-dashboard-error");
  error.textContent = "";
  error.classList.remove("is-error");

  const users = loadUsers("admin-dashboard-error");
  if (users === null) return;
  const userScenarioCount = users.reduce((total, user) =>
    total + (Array.isArray(user.savedScenarios) ? user.savedScenarios.length : 0), 0);
  document.getElementById("admin-total-users").textContent = String(users.length);
  document.getElementById("admin-total-scenarios").textContent = String(userScenarioCount);

  const adminScenarios = loadAdminScenarios("admin-dashboard-error");
  if (adminScenarios === null) return;
  const adminScenarioList = document.getElementById("admin-scenarios-list");
  adminScenarioList.replaceChildren();
  if (adminScenarios.length === 0) {
    const empty = document.createElement("p");
    empty.className = "saved-scenarios-message";
    empty.textContent = "You have no admin scenarios yet.";
    adminScenarioList.appendChild(empty);
  } else {
    adminScenarios.forEach((entry) => {
      const row = document.createElement("div");
      row.className = "saved-scenario-row";
      const name = document.createElement("span");
      name.className = "saved-scenario-name";
      name.textContent = entry.name;
      const updated = document.createElement("span");
      updated.className = "admin-updated-date";
      updated.textContent = entry.updatedAt ? `Updated ${formatLastLogin(entry.updatedAt)}` : "";
      row.append(name, updated);
      adminScenarioList.appendChild(row);
    });
  }

  const tableBody = document.getElementById("admin-users-table-body");
  tableBody.replaceChildren();
  const content = document.getElementById("admin-users-content");
  content.replaceChildren();
  if (users.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 5;
    cell.textContent = "No user accounts.";
    row.appendChild(cell);
    tableBody.appendChild(row);
    content.textContent = "There is no user content to show.";
    pendingUserDelete = null;
    return;
  }

  users.forEach((user) => {
    const savedScenarios = Array.isArray(user.savedScenarios) ? user.savedScenarios : [];
    const row = document.createElement("tr");
    addTableCell(row, user.username, "td");
    addTableCell(row, String(Number.isInteger(user.loginCount) ? user.loginCount : 0), "td");
    addTableCell(row, formatLastLogin(user.lastLogin), "td");
    addTableCell(row, savedScenarios.length
      ? savedScenarios.map((entry) => entry.name).join(", ")
      : "None", "td");

    const actionCell = document.createElement("td");
    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "secondary-button admin-delete-button";
    const isPending = pendingUserDelete === user.username;
    deleteButton.textContent = isPending ? "Confirm delete" : "Delete user";
    deleteButton.setAttribute("aria-label", isPending ? `Confirm delete ${user.username}` : `Delete user ${user.username}`);
    deleteButton.addEventListener("click", () => {
      if (pendingUserDelete !== user.username) {
        pendingUserDelete = user.username;
        renderAdminDashboard();
        return;
      }
      const latestUsers = loadUsers("admin-dashboard-error");
      if (latestUsers === null) return;
      const remainingUsers = latestUsers.filter((entry) => entry.username !== user.username);
      if (saveUsers(remainingUsers, "admin-dashboard-error")) {
        pendingUserDelete = null;
        renderAdminDashboard();
      }
    });
    actionCell.appendChild(deleteButton);
    row.appendChild(actionCell);
    tableBody.appendChild(row);

    const userContent = document.createElement("details");
    userContent.className = "admin-user-details";
    const summary = document.createElement("summary");
    summary.textContent = `${user.username} — ${savedScenarios.length} saved scenario${savedScenarios.length === 1 ? "" : "s"}`;
    userContent.appendChild(summary);
    if (savedScenarios.length === 0) {
      addAdminDetailLine(userContent, "Content", "No saved scenarios.");
    } else {
      savedScenarios.forEach((savedScenario) => {
        if (savedScenario.scenario) {
          renderUserScenarioDetails(userContent, savedScenario);
        }
      });
    }
    content.appendChild(userContent);
  });
  if (!users.some((user) => user.username === pendingUserDelete)) {
    pendingUserDelete = null;
  }
}

function createDecisionInput(value, label, type, field, itemIndex, planIndex) {
  const input = document.createElement("input");
  input.className = "decision-input";
  input.type = type;
  input.value = value;
  input.setAttribute("aria-label", label);
  input.dataset.field = field;
  if (itemIndex !== undefined) input.dataset.itemIndex = String(itemIndex);
  if (planIndex !== undefined) input.dataset.planIndex = String(planIndex);
  if (type === "number") {
    input.min = "0";
    input.step = "any";
    input.inputMode = "decimal";
  }
  return input;
}

function renderDecisionsTable() {
  const table = document.getElementById("decisions-table");
  table.replaceChildren();

  const isScoreMode = currentScenario.goal === "score";
  const head = document.createElement("thead");
  const headerRow = document.createElement("tr");
  addTableCell(headerRow, "Item", "th");
  if (isScoreMode) {
    addTableCell(headerRow, "Start score", "th");
    addTableCell(headerRow, "Gain per unit", "th");
  }
  currentScenario.plans.forEach((plan, planIndex) => {
    const header = document.createElement("th");
    header.scope = "col";
    header.appendChild(createDecisionInput(plan, `Plan ${planIndex + 1} name`, "text", "plan", undefined, planIndex));
    headerRow.appendChild(header);
  });
  addTableCell(headerRow, "Actions", "th");
  head.appendChild(headerRow);
  table.appendChild(head);

  const body = document.createElement("tbody");
  currentScenario.items.forEach((item, itemIndex) => {
    const row = document.createElement("tr");
    let nameCell = document.createElement("td");
    nameCell.appendChild(createDecisionInput(item.name, `Item ${itemIndex + 1} name`, "text", "name", itemIndex));
    row.appendChild(nameCell);

    if (isScoreMode) {
      let startScoreCell = document.createElement("td");
      startScoreCell.appendChild(createDecisionInput(item.startScore, `${item.name} start score`, "number", "startScore", itemIndex));
      row.appendChild(startScoreCell);
      let gainCell = document.createElement("td");
      gainCell.appendChild(createDecisionInput(item.gainPerHour, `${item.name} gain per unit`, "number", "gainPerHour", itemIndex));
      row.appendChild(gainCell);
    }

    const planValues = isScoreMode ? item.hours : item.values;
    planValues.forEach((value, planIndex) => {
      const cell = document.createElement("td");
      cell.appendChild(createDecisionInput(value, `${item.name}, ${currentScenario.plans[planIndex]}`, "number", "planValue", itemIndex, planIndex));
      row.appendChild(cell);
    });

    const actionCell = document.createElement("td");
    const removeButton = document.createElement("button");
    removeButton.className = "secondary-button decision-remove-button";
    removeButton.type = "button";
    removeButton.textContent = "Delete";
    removeButton.setAttribute("aria-label", `Delete ${item.name}`);
    removeButton.dataset.action = "remove-item";
    removeButton.dataset.itemIndex = String(itemIndex);
    actionCell.appendChild(removeButton);
    row.appendChild(actionCell);
    body.appendChild(row);
  });
  table.appendChild(body);
  document.getElementById("remove-plan-button").disabled = currentScenario.plans.length <= 2;
}

function updateDecisionValue(input) {
  const field = input.dataset.field;
  const itemIndex = Number(input.dataset.itemIndex);

  if (field === "plan") {
    currentScenario.plans[Number(input.dataset.planIndex)] = input.value;
    return;
  }

  const item = currentScenario.items[itemIndex];
  if (!item) return;
  if (field === "name") {
    item.name = input.value;
    return;
  }
  if (field === "planValue") {
    const values = currentScenario.goal === "score" ? item.hours : item.values;
    values[Number(input.dataset.planIndex)] = input.value === "" ? "" : Math.max(0, Number(input.value));
    if (input.value !== "" && Number(input.value) < 0) input.value = "0";
    return;
  }
  if (field === "startScore" || field === "gainPerHour") {
    item[field] = input.value === "" ? "" : Math.max(0, Number(input.value));
    if (input.value !== "" && Number(input.value) < 0) input.value = "0";
  }
}

function addDecisionItem() {
  if (currentScenario.goal === "score") {
    currentScenario.items.push({
      name: `Item ${currentScenario.items.length + 1}`,
      startScore: 0,
      gainPerHour: 0,
      hours: currentScenario.plans.map(() => 0)
    });
  } else {
    currentScenario.items.push({
      name: `Item ${currentScenario.items.length + 1}`,
      values: currentScenario.plans.map(() => 0)
    });
  }
  renderDecisionsTable();
}

function addDecisionPlan() {
  const planNumber = currentScenario.plans.length + 1;
  currentScenario.plans.push(`Plan ${planNumber}`);
  currentScenario.items.forEach((item) => {
    const values = currentScenario.goal === "score" ? item.hours : item.values;
    values.push(0);
  });
  renderDecisionsTable();
}

function removeLastDecisionPlan() {
  if (currentScenario.plans.length <= 2) return;
  currentScenario.plans.pop();
  currentScenario.items.forEach((item) => {
    const values = currentScenario.goal === "score" ? item.hours : item.values;
    values.pop();
  });
  renderDecisionsTable();
}

document.querySelectorAll(".template-button").forEach((button) => {
  button.addEventListener("click", () => {
    const templateKey = button.dataset.template;
    if (!Object.prototype.hasOwnProperty.call(scenarioTemplates, templateKey)) return;
    currentScenario = JSON.parse(JSON.stringify(scenarioTemplates[templateKey]));
    selectedScenarioTemplate = templateKey;
    renderScenario();
  });
});

document.getElementById("scenario-name").addEventListener("input", (event) => {
  currentScenario.name = event.target.value;
});
document.getElementById("scenario-resource-unit").addEventListener("input", (event) => {
  currentScenario.resourceUnit = event.target.value;
  renderScenarioEvents();
});
document.getElementById("scenario-total-available").addEventListener("input", (event) => {
  currentScenario.totalAvailable = event.target.value === "" ? "" : Number(event.target.value);
});
document.getElementById("scenario-goal").addEventListener("change", (event) => {
  if (event.target.value !== currentScenario.goal) {
    currentScenario.items = currentScenario.items.map((item) => {
      if (event.target.value === "score") {
        return {
          name: item.name,
          startScore: 0,
          gainPerHour: 0,
          hours: item.values || currentScenario.plans.map(() => 0)
        };
      }
      return {
        name: item.name,
        values: item.hours || currentScenario.plans.map(() => 0)
      };
    });
  }
  currentScenario.goal = event.target.value;
});
document.getElementById("scenario-back-button").addEventListener("click", () => show("welcome"));
document.getElementById("scenario-next-button").addEventListener("click", () => {
  renderDecisionsTable();
  show("decisions");
});
document.getElementById("save-scenario-button").addEventListener("click", () => {
  saveCurrentScenario("saved-scenarios-message");
});
document.getElementById("decisions-table").addEventListener("input", (event) => {
  if (event.target.matches(".decision-input")) updateDecisionValue(event.target);
});
document.getElementById("decisions-table").addEventListener("click", (event) => {
  const button = event.target.closest('button[data-action="remove-item"]');
  if (!button) return;
  currentScenario.items.splice(Number(button.dataset.itemIndex), 1);
  renderDecisionsTable();
});
document.getElementById("add-item-button").addEventListener("click", addDecisionItem);
document.getElementById("add-plan-button").addEventListener("click", addDecisionPlan);
document.getElementById("remove-plan-button").addEventListener("click", removeLastDecisionPlan);
document.getElementById("decisions-back-button").addEventListener("click", () => {
  renderScenario();
  show("scenario");
});
document.getElementById("decisions-next-button").addEventListener("click", () => {
  renderEventsPage();
  show("events");
});
document.getElementById("add-event-button").addEventListener("click", () => {
  currentScenario.events.push({ name: `Event ${currentScenario.events.length + 1}`, value: 0, selected: true });
  renderEventsPage();
});
document.getElementById("events-list").addEventListener("input", (event) => {
  if (!event.target.classList.contains("event-name")) return;
  const eventIndex = Number(event.target.id.replace("event-name-", ""));
  const removeButton = event.target.closest(".event-row").querySelector(".decision-remove-button");
  if (currentScenario.events[eventIndex]) {
    removeButton.setAttribute("aria-label", `Delete ${event.target.value || `event ${eventIndex + 1}`}`);
  }
});
document.getElementById("events-back-button").addEventListener("click", () => {
  renderDecisionsTable();
  show("decisions");
});
document.getElementById("events-next-button").addEventListener("click", () => {
  renderResults();
  show("results");
});
document.getElementById("results-back-button").addEventListener("click", () => {
  renderEventsPage();
  show("events");
});
document.getElementById("results-save-button").addEventListener("click", () => {
  saveCurrentScenario("results-message");
});
document.getElementById("results-start-again-button").addEventListener("click", () => show("welcome"));

document.getElementById("user-login-button").addEventListener("click", loginUser);
document.getElementById("create-account-button").addEventListener("click", openSignup);
document.getElementById("admin-login-button").addEventListener("click", loginAdmin);
document.getElementById("signup-submit-button").addEventListener("click", createAccount);
document.getElementById("back-to-login-button").addEventListener("click", backToLogin);
document.getElementById("logout-button").addEventListener("click", logout);
document.getElementById("admin-dashboard-button").addEventListener("click", () => {
  if (!currentAdmin) return;
  renderAdminDashboard();
  show("admin");
});
document.getElementById("admin-edit-content-button").addEventListener("click", () => {
  if (!currentAdmin) return;
  renderScenario();
  show("scenario");
});
document.getElementById("welcome-next-button").addEventListener("click", () => {
  renderScenario();
  show("scenario");
});

document.getElementById("user-login-username").addEventListener("keydown", (event) => {
  if (event.key === "Enter") loginUser();
});
document.getElementById("user-login-password").addEventListener("keydown", (event) => {
  if (event.key === "Enter") loginUser();
});
document.getElementById("admin-username").addEventListener("keydown", (event) => {
  if (event.key === "Enter") loginAdmin();
});
document.getElementById("admin-password").addEventListener("keydown", (event) => {
  if (event.key === "Enter") loginAdmin();
});
["signup-username", "signup-password", "signup-confirm-password"].forEach((elementId) => {
  document.getElementById(elementId).addEventListener("keydown", (event) => {
    if (event.key === "Enter") createAccount();
  });
});

renderScenario();
show("login");
