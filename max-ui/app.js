(() => {
  "use strict";
  let apiToken = "";
  let ownerToken = "";
  let toastTimer;
  const $ = (id) => document.getElementById(id);
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
  const pretty = (value) => JSON.stringify(value, null, 2);
  const showToast = (message) => {
    $("toast").textContent = message;
    $("toast").classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("toast").classList.remove("show"), 2600);
  };
  const api = async (path, { method = "GET", body, owner = false } = {}) => {
    if (!apiToken) throw new Error("Connect to MAX first.");
    const token = owner ? ownerToken : apiToken;
    if (!token) throw new Error("Owner token required for this action.");
    const response = await fetch(path, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" })
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
    const text = await response.text();
    let data;
    try { data = text ? JSON.parse(text) : {}; }
    catch { data = { error: text || "Invalid server response." }; }
    if (!response.ok) throw new Error(data.error || data.message || `Request failed (${response.status}).`);
    return data;
  };
  const setConnected = (connected, message = "") => {
    $("connectionDot").parentElement.classList.toggle("online", connected);
    $("connectionText").textContent = connected ? "Connected to MAX" : "Not connected";
    $("connectError").textContent = message;
    $("connectCard").classList.toggle("connected", connected);
  };
  const renderRecords = (container, items, titleKey, detailKey = "content") => {
    if (!items?.length) { container.innerHTML = '<div class="empty">Nothing to show yet.</div>'; return; }
    container.innerHTML = items.map((item) => {
      const status = item.status ? `<span class="status ${escapeHtml(item.status)}">${escapeHtml(item.status)}</span>` : "";
      const detail = item[detailKey] ?? item.resultSummary ?? item.error ?? "";
      return `<article class="record"><div class="record-top"><strong>${escapeHtml(item[titleKey] ?? item.taskId ?? item.name ?? item.id ?? "Record")}</strong>${status}</div><p>${escapeHtml(detail)}</p></article>`;
    }).join("");
  };
  const connect = async () => {
    await api("/v1/capabilities");
    setConnected(true);
    $("connectError").textContent = "";
    await refreshAll();
    showToast("Connected to your local MAX runtime.");
  };
  const refreshAll = async () => {
    if (!apiToken) return;
    try {
      const [modules, capabilities, tasks, skills, agents, tools] = await Promise.all([
        api("/v1/modules"), api("/v1/capabilities"), api("/v1/tasks?limit=30"), api("/v1/skills/proposals?limit=50"),
        api("/v1/agents"), api("/v1/tools")
      ]);
      $("moduleCount").textContent = modules.modules.length;
      $("capabilityCount").textContent = capabilities.capabilities.length;
      $("taskCount").textContent = tasks.tasks.length;
      $("skillCount").textContent = skills.proposals.length;
      $("moduleCards").innerHTML = modules.modules.map((module) => `
        <article class="module-card"><div class="record-top"><h4>${escapeHtml(module.name.toUpperCase())}</h4><span class="status">${module.sourcePresent && module.manifestPresent ? "SOURCE PRESENT" : "MISSING"}</span></div>
        <p>${escapeHtml(module.root)} · Local native runtime</p><div class="tags"><span class="tag">Source ${module.sourcePresent ? "OK" : "Missing"}</span><span class="tag">Manifest ${module.manifestPresent ? "OK" : "Missing"}</span><span class="tag">Dependencies ${module.dependencyReady ? "Ready" : "Not installed"}</span></div></article>`).join("");
      renderRecords($("tasksList"), tasks.tasks.slice(0,15), "taskId", "resultSummary");
      renderRecords($("skillsList"), skills.proposals, "name", "status");
      $("capabilityList").innerHTML = capabilities.capabilities.map((cap) => `
        <article class="cap-card"><h4>${escapeHtml(cap.label)}</h4><p>${escapeHtml(cap.area)} · ${escapeHtml(cap.integration)}</p><small>OWNER: ${escapeHtml(cap.owner.toUpperCase())}</small></article>`).join("");
      $("agentRoster").innerHTML = agents.agents.map((agent) => `
        <article class="record"><div class="record-top"><strong>${escapeHtml(agent.label)}</strong><span class="status">${escapeHtml(agent.kind)}</span></div>
        <p>${escapeHtml(agent.capabilities.join(", "))}</p><small class="muted">ALLOWED: ${escapeHtml(agent.allowedEffects.join(", "))}</small></article>`).join("");
      $("toolInventory").innerHTML = tools.tools.map((tool) => `
        <article class="record"><div class="record-top"><strong>${escapeHtml(tool.id)}</strong><span class="status">${escapeHtml(tool.effect)}</span></div>
        <p>${escapeHtml(tool.description)}</p><button class="button ghost small" data-run-tool="${escapeHtml(tool.id)}">Run tool</button></article>`).join("");
      $("lastUpdated").textContent = "Updated " + new Date().toLocaleTimeString();
    } catch (error) {
      setConnected(false, error.message);
    }
  };
  const navigate = (view) => {
    document.querySelectorAll(".view").forEach((node) => node.classList.toggle("active", node.id === `view-${view}`));
    document.querySelectorAll(".nav-item").forEach((node) => node.classList.toggle("active", node.dataset.view === view));
    const active = document.querySelector(`[data-view="${view}"]`);
    $("pageTitle").textContent = active?.textContent.trim() || view;
    $("crumb").textContent = "MAX WORKSPACE / " + view.toUpperCase();
    if (view === "tasks") loadTasks();
    if (view === "schedules") loadSchedules();
    if (view === "skills") loadSkills();
    if (view === "agents") loadAgentTools();
  };
  const renderTaskRecords = (container, tasks) => {
    if (!tasks?.length) { container.innerHTML = '<div class="empty">Nothing to show yet.</div>'; return; }
    container.innerHTML = tasks.map((task) => {
      const canResume = ["queued", "paused", "approval_required", "failed"].includes(task.status);
      const action = canResume
        ? `<button class="button ghost small" data-resume="${escapeHtml(task.taskId)}">Resume task</button>`
        : "";
      const detail = task.resultSummary || task.error || task.prompt || "";
      return `<article class="record">
        <div class="record-top"><strong>${escapeHtml(task.taskId)}</strong><span class="status ${escapeHtml(task.status)}">${escapeHtml(task.status)}</span></div>
        <p>${escapeHtml(detail)}</p>
        <div class="record-top"><small class="muted">${escapeHtml(task.kind)} · ${escapeHtml(task.effect)}</small>${action}</div>
      </article>`;
    }).join("");
  };
  const resumeTask = async (taskId) => {
    if (!ownerToken) throw new Error("Owner token required to resume tasks.");
    const { task } = await api("/v1/tasks/" + encodeURIComponent(taskId));
    let approvalId;
    if (task.approvalRequired) {
      const receipt = await api("/v1/approvals", {
        method: "POST", owner: true,
        body: { taskId: task.taskId, effect: task.effect, target: task.target || "" }
      });
      approvalId = receipt.approvalId;
    }
    const result = await api("/v1/tasks/" + encodeURIComponent(taskId) + "/resume", {
      method: "POST", owner: true, body: approvalId ? { approvalId } : {}
    });
    showToast("Task resume result: " + result.status);
    await loadTasks();
    await loadRecoverable();
  };
  const loadTasks = async () => {
    const data = await api("/v1/tasks?limit=100");
    renderTaskRecords($("tasksList"), data.tasks);
  };
  const loadRecoverable = async () => {
    const data = await api("/v1/tasks/recoverable");
    renderTaskRecords($("recoverableList"), data.tasks);
  };

  const renderSchedules = (schedules) => {
    if (!schedules || !schedules.length) {
      $("scheduleList").innerHTML = '<div class="empty">No schedules created yet.</div>';
      return;
    }
    $("scheduleList").innerHTML = schedules.map((schedule) => {
      const action = schedule.enabled
        ? '<button class="button ghost small" data-schedule-action="pause">Pause</button>'
        : '<button class="button ghost small" data-schedule-action="resume">Resume</button>';
      const lastRun = schedule.lastRunAt
        ? escapeHtml(schedule.lastStatus || "unknown") + " · " + escapeHtml(new Date(schedule.lastRunAt).toLocaleString())
        : "Not run yet";
      return '<article class="record schedule-record" data-schedule-id="' + escapeHtml(schedule.id) + '">' +
        '<div class="record-top"><strong>' + escapeHtml(schedule.name) + '</strong><span class="status ' + (schedule.enabled ? "completed" : "paused") + '">' + (schedule.enabled ? "enabled" : "paused") + '</span></div>' +
        '<p><code>' + escapeHtml(schedule.cron) + '</code> · ' + escapeHtml(schedule.timezone) + ' · ' + escapeHtml(schedule.kind) + '</p>' +
        '<p>' + escapeHtml(schedule.prompt) + '</p>' +
        '<small class="muted">Last run: ' + lastRun + '</small>' +
        (schedule.lastError ? '<p class="form-error">' + escapeHtml(schedule.lastError) + '</p>' : '') +
        '<div class="button-row schedule-actions">' + action + '<button class="button ghost small danger" data-schedule-action="delete">Delete</button></div>' +
        '</article>';
    }).join("");
  };
  const loadSchedules = async () => {
    if (!ownerToken) {
      $("scheduleList").innerHTML = '<div class="empty">Enter the owner token above to manage schedules.</div>';
      return;
    }
    const data = await api("/v1/schedules", { owner: true });
    renderSchedules(data.schedules);
  };
  const manageSchedule = async (id, action) => {
    const url = "/v1/schedules/" + encodeURIComponent(id);
    if (action === "delete") {
      if (!window.confirm("Delete this scheduled task?")) return;
      await api(url, { method: "DELETE", owner: true });
    } else {
      await api(url + "/" + action, { method: "POST", owner: true, body: {} });
    }
    await loadSchedules();
    showToast(action === "delete" ? "Schedule deleted." : "Schedule " + (action === "pause" ? "paused." : "resumed."));
  };
  const loadSkills = async () => {
    const data = await api("/v1/skills/proposals?limit=100");
    renderRecords($("skillsList"), data.proposals, "name", "status");
  };
  const loadAgentTools = async () => {
    const [agents, tools] = await Promise.all([api("/v1/agents"), api("/v1/tools")]);
    $("agentRoster").innerHTML = agents.agents.map((agent) => `
      <article class="record"><div class="record-top"><strong>${escapeHtml(agent.label)}</strong><span class="status">${escapeHtml(agent.id)}</span></div>
      <p>Task type: ${escapeHtml(agent.kind)}<br>Capabilities: ${escapeHtml(agent.capabilities.join(", "))}<br>Allowed actions: ${escapeHtml(agent.allowedEffects.join(", "))}</p></article>`).join("");
    $("toolInventory").innerHTML = tools.tools.map((tool) => `
      <article class="record"><div class="record-top"><strong>${escapeHtml(tool.id)}</strong><button class="button ghost small" data-run-tool="${escapeHtml(tool.id)}">Run</button></div>
      <p>${escapeHtml(tool.description)}<br><small class="muted">${escapeHtml(tool.effect)} · ${escapeHtml(tool.timeoutMs)} ms limit</small></p></article>`).join("");
    if (!tools.tools.length) $("toolInventory").innerHTML = '<div class="empty">No tools are registered.</div>';
  };
  const runRegisteredTool = async (id) => {
    const result = await api("/v1/tools/" + encodeURIComponent(id), { method: "POST", body: { input: {} } });
    $("toolResult").hidden = false;
    $("toolResult").textContent = pretty(result);
  };

  $("connectForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    apiToken = $("apiToken").value.trim();
    ownerToken = $("ownerToken").value.trim();
    try { await connect(); }
    catch (error) { setConnected(false, error.message); }
  });
  $("nav").addEventListener("click", (event) => {
    const button = event.target.closest("[data-view]");
    if (button) navigate(button.dataset.view);
  });
  document.querySelectorAll("[data-go]").forEach((button) => button.addEventListener("click", () => navigate(button.dataset.go)));
  $("refreshBtn").addEventListener("click", () => refreshAll().catch((error) => showToast(error.message)));

  const syncHybridAvailability = () => {
    const readOnly = $("taskEffect").value === "read_only";
    const mode = $("taskExecutionMode");
    mode.disabled = !readOnly;
    if (!readOnly && mode.value === "hybrid") mode.value = "auto";
  };
  $("taskEffect").addEventListener("change", syncHybridAvailability);
  syncHybridAvailability();

  $("taskForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const result = $("taskResult"); result.hidden = false; result.textContent = "Running task…";
    try {
      const provider = $("taskProvider").value.trim();
      const model = $("taskModel").value.trim();
      const body = {
        kind: $("taskKind").value, effect: $("taskEffect").value,
        prompt: $("taskPrompt").value.trim(), target: $("taskTarget").value.trim(),
        metadata: provider && model ? { modelRoute: { provider, model } } : {}
      };
      const data = await api("/v1/tasks", { method: "POST", body });
      result.textContent = pretty(data);
      showToast(data.status === "approval_required"
        ? "Task needs owner approval."
        : data.status === "completed"
          ? "MAX finished the task."
          : "MAX task ended with status: " + data.status);
      await refreshAll();
    } catch (error) { result.textContent = error.message; }
  });
  $("planForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const result = $("planResult"); result.hidden = false; result.textContent = "Executing validated plan…";
    try {
      const body = JSON.parse($("planJson").value);
      const data = await api("/v1/plans/execute", { method: "POST", body });
      result.textContent = pretty(data); await refreshAll();
    } catch (error) { result.textContent = error.message; }
  });
  $("validatePlan").addEventListener("click", async () => {
    const result = $("planResult"); result.hidden = false;
    try {
      const data = await api("/v1/plans", { method: "POST", body: JSON.parse($("planJson").value) });
      result.textContent = pretty(data); showToast("Plan is valid.");
    } catch (error) { result.textContent = error.message; }
  });
  $("loadTasks").addEventListener("click", () => loadTasks().catch((error) => showToast(error.message)));
  $("loadRecoverable").addEventListener("click", () => loadRecoverable().catch((error) => showToast(error.message)));
  for (const listId of ["tasksList", "recoverableList"]) {
    $(listId).addEventListener("click", async (event) => {
      const button = event.target.closest("[data-resume]");
      if (!button) return;
      button.disabled = true;
      try { await resumeTask(button.dataset.resume); }
      catch (error) { showToast(error.message); button.disabled = false; }
    });
  }
  $("memoryForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const data = await api("/v1/memory", { method: "POST", body: {
        type: $("memoryType").value.trim() || "note",
        content: $("memoryText").value.trim(), source: "max_dashboard",
        project: $("memoryProject").value.trim(), tags: $("memoryTags").value.split(",").map(x => x.trim()).filter(Boolean)
      }});
      $("memorySaveResult").textContent = "Saved memory " + data.record.id;
      $("memoryText").value = ""; showToast("Memory saved.");
    } catch (error) { $("memorySaveResult").textContent = error.message; }
  });
  $("searchMemory").addEventListener("click", async () => {
    try {
      const data = await api("/v1/memory?query=" + encodeURIComponent($("memoryQuery").value), { owner: true });
      renderRecords($("memoryResults"), data.records, "id", "content");
    } catch (error) { $("memoryResults").textContent = error.message; }
  });
  $("exportMemory").addEventListener("click", async () => {
    try {
      const data = await api("/v1/memory/export", { owner: true });
      $("memoryResults").innerHTML = `<pre class="result-box">${escapeHtml(pretty(data))}</pre>`;
    } catch (error) { showToast(error.message); }
  });
  $("skillForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const data = await api("/v1/skills/proposals", { method: "POST", body: {
        name: $("skillName").value.trim(), risk: $("skillRisk").value,
        content: $("skillContent").value, source: "max_dashboard"
      }});
      $("skillResult").textContent = "Proposal created: " + data.proposal.id;
      await loadSkills();
    } catch (error) { $("skillResult").textContent = error.message; }
  });

  $("scheduleForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const result = $("scheduleResult");
    result.textContent = "";
    try {
      if (!ownerToken) throw new Error("Owner token required. Reconnect with the owner token.");
      const provider = $("scheduleProvider").value.trim();
      const model = $("scheduleModel").value.trim();
      const body = {
        name: $("scheduleName").value.trim(),
        cron: $("scheduleCron").value.trim(),
        timezone: $("scheduleTimezone").value.trim(),
        kind: $("scheduleKind").value,
        effect: "read_only",
        prompt: $("schedulePrompt").value.trim(),
        ...(provider && model ? { modelRoute: { provider, model } } : {})
      };
      const data = await api("/v1/schedules", { method: "POST", owner: true, body });
      result.textContent = "Created schedule " + data.schedule.id;
      $("scheduleForm").reset();
      $("scheduleCron").value = "0 9 * * 1-5";
      $("scheduleTimezone").value = "Asia/Kolkata";
      $("scheduleProvider").value = "openrouter";
      await loadSchedules();
      showToast("Schedule created.");
    } catch (error) { result.textContent = error.message; }
  });
  $("loadSchedules").addEventListener("click", () => loadSchedules().catch((error) => showToast(error.message)));
  $("scheduleList").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-schedule-action]");
    if (!button) return;
    const item = button.closest(".schedule-record");
    const id = item?.dataset.scheduleId;
    if (!id) return;
    button.disabled = true;
    try { await manageSchedule(id, button.dataset.scheduleAction); }
    catch (error) { showToast(error.message); button.disabled = false; }
  });
  $("loadSkills").addEventListener("click", () => loadSkills().catch((error) => showToast(error.message)));
  $("loadAgents").addEventListener("click", async () => {
    try {
      const data = await api("/v1/agents");
      $("agentRoster").innerHTML = data.agents.map((agent) => `
        <article class="record"><div class="record-top"><strong>${escapeHtml(agent.label)}</strong><span class="status">${escapeHtml(agent.kind)}</span></div>
        <p>${escapeHtml(agent.capabilities.join(", "))}</p><small class="muted">ALLOWED: ${escapeHtml(agent.allowedEffects.join(", "))}</small></article>`).join("");
    } catch (error) { showToast(error.message); }
  });
  $("loadTools").addEventListener("click", async () => {
    try {
      const data = await api("/v1/tools");
      $("toolInventory").innerHTML = data.tools.map((tool) => `
        <article class="record"><div class="record-top"><strong>${escapeHtml(tool.id)}</strong><span class="status">${escapeHtml(tool.effect)}</span></div>
        <p>${escapeHtml(tool.description)}</p><button class="button ghost small" data-run-tool="${escapeHtml(tool.id)}">Run tool</button></article>`).join("");
    } catch (error) { showToast(error.message); }
  });
  $("toolInventory").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-run-tool]");
    if (!button) return;
    button.disabled = true;
    try {
      const input = button.dataset.runTool === "max.memory.recall"
        ? { query: window.prompt("Memory search query", "") || "" }
        : {};
      const result = await api("/v1/tools/" + encodeURIComponent(button.dataset.runTool), { method: "POST", body: { input } });
      $("toolResult").hidden = false;
      $("toolResult").textContent = pretty(result);
      showToast("MAX internal tool completed.");
    } catch (error) { showToast(error.message); }
    finally { button.disabled = false; }
  });
  $("loadAgents").addEventListener("click", () => loadAgentTools().catch((error) => showToast(error.message)));
  $("loadTools").addEventListener("click", () => loadAgentTools().catch((error) => showToast(error.message)));
  $("toolInventory").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-run-tool]");
    if (!button) return;
    button.disabled = true;
    try { await runRegisteredTool(button.dataset.runTool); }
    catch (error) { $("toolResult").hidden = false; $("toolResult").textContent = error.message; }
    finally { button.disabled = false; }
  });
  fetch("/health").then((response) => response.json()).then((data) => {
    if (data.ok) showToast("MAX local runtime is reachable. Connect with your token.");
  }).catch(() => {});
})();