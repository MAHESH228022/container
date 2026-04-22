/* ====================================================================
 *  MyContainer GUI — Simulator Logic
 *  Pure JS, no dependencies. Simulates the C container engine in-browser.
 * ==================================================================== */

(() => {
  "use strict";

  /* ── State ── */
  const state = {
    containers: [],
    network: null,
    images: [
      { name: "alpine", tag: "latest", size: "5.6 MB" },
      { name: "ubuntu", tag: "22.04", size: "77 MB" },
      { name: "nginx", tag: "1.25", size: "142 MB" },
      { name: "node", tag: "20-slim", size: "198 MB" },
    ],
    cpuHistory: [],
    memHistory: [],
    nextIp: 2,
  };

  /* ── Helpers ── */
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => document.querySelectorAll(s);
  const genId = () => Math.random().toString(36).substring(2, 14);
  const ts = () => new Date().toISOString().replace("T", " ").slice(0, 19);
  const rand = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;

  /* ── Tab Navigation ── */
  $$(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      $$(".nav-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      $$(".tab-panel").forEach((p) => p.classList.remove("active"));
      const tab = btn.dataset.tab;
      $(`#tab-${tab}`).classList.add("active");
      if (tab === "network") drawNetwork();
    });
  });

  /* ── Create Container ── */
  $("#create-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("#c-name").value.trim() || `container-${state.containers.length + 1}`;
    const imageVal = $("#c-image").value;
    const cmd = $("#c-cmd").value.trim() || "/bin/sh";
    const mode = $("#c-mode").value;
    const restart = $("#c-restart").value;
    const security = $("#c-security").value;
    const env = $("#c-env").value.trim();
    const volume = $("#c-volume").value.trim();
    const id = genId();
    const ip = state.network ? `172.18.0.${state.nextIp}` : "";
    const ipv6 = state.network ? `fd42:18::${state.nextIp.toString(16)}` : "";
    if (state.network) state.nextIp++;

    state.containers.push({
      id, name, status: "running",
      image: imageVal || "(none)", command: cmd,
      mode, restart, security,
      ip, ipv6, env, volume,
      created: ts(), pid: rand(1000, 65000),
      cpu: rand(2, 45), mem: rand(20, 350),
    });

    if (state.network) {
      state.network.connections.push({
        id, name, ip, ipv6,
        veth: `veth_${id.slice(0, 8)}`,
        connectedTo: [],
      });
    }

    addTermLine(`Container ${id} started.`, "result");
    addTermLine(`  Name: ${name}  |  Mode: ${mode}  |  Image: ${imageVal || "(none)"}`, "result");
    if (ip) addTermLine(`  Network: ${ip} (${ipv6})`, "result");

    $("#create-form").reset();
    render();
  });

  /* ── Stop / Remove ── */
  document.addEventListener("click", (e) => {
    if (e.target.classList.contains("action-stop")) {
      const c = state.containers.find((c) => c.id === e.target.dataset.id);
      if (c) { c.status = "exited"; c.pid = 0; addTermLine(`Stopped container ${c.id}`, "result"); render(); }
    }
    if (e.target.classList.contains("action-start")) {
      const c = state.containers.find((c) => c.id === e.target.dataset.id);
      if (c) { c.status = "running"; c.pid = rand(1000, 65000); addTermLine(`Started container ${c.id}`, "result"); render(); }
    }
    if (e.target.classList.contains("action-remove")) {
      const id = e.target.dataset.id;
      state.containers = state.containers.filter((c) => c.id !== id);
      if (state.network) state.network.connections = state.network.connections.filter((c) => c.id !== id);
      addTermLine(`Removed container ${id}`, "result");
      render();
    }
    if (e.target.classList.contains("action-logs")) {
      const c = state.containers.find((c) => c.id === e.target.dataset.id);
      if (c) {
        addTermLine(`--- Logs for ${c.name} (${c.id}) ---`, "result");
        addTermLine(`[${c.created}] Started ${c.command}`, "result");
        if (c.image !== "(none)") addTermLine(`[${c.created}] Using image ${c.image}`, "result");
        addTermLine(`[${c.created}] Process running as PID ${c.pid}`, "result");
        $$(".nav-btn").forEach((b) => b.classList.remove("active"));
        $("#nav-terminal").classList.add("active");
        $$(".tab-panel").forEach((p) => p.classList.remove("active"));
        $("#tab-terminal").classList.add("active");
      }
    }
  });

  /* ── Network ── */
  $("#btn-net-init").addEventListener("click", () => {
    state.network = {
      bridge: "mycontainer0", ip: "172.18.0.1",
      ipv6: "fd42:18::1", subnet: "172.18.0.0/24",
      ipv6Subnet: "fd42:18::/64", connections: [],
    };
    state.nextIp = 2;
    // Add existing containers
    state.containers.forEach((c) => {
      if (!c.ip) {
        c.ip = `172.18.0.${state.nextIp}`;
        c.ipv6 = `fd42:18::${state.nextIp.toString(16)}`;
        state.nextIp++;
      }
      state.network.connections.push({
        id: c.id, name: c.name, ip: c.ip, ipv6: c.ipv6,
        veth: `veth_${c.id.slice(0, 8)}`, connectedTo: [],
      });
    });
    $("#network-info").style.display = "flex";
    addTermLine("Network initialized: mycontainer0 (172.18.0.1/24)", "result");
    render(); drawNetwork();
  });

  $("#btn-net-destroy").addEventListener("click", () => {
    state.network = null;
    state.containers.forEach((c) => { c.ip = ""; c.ipv6 = ""; });
    $("#network-info").style.display = "none";
    addTermLine("Network destroyed.", "result");
    render(); drawNetwork();
  });

  $("#btn-connect").addEventListener("click", () => {
    if (!state.network) return;
    const src = $("#connect-src").value;
    const tgt = $("#connect-tgt").value;
    if (!src || !tgt || src === tgt) return;
    const s = state.network.connections.find((c) => c.id === src);
    const t = state.network.connections.find((c) => c.id === tgt);
    if (s && t && !s.connectedTo.includes(tgt)) {
      s.connectedTo.push(tgt);
      t.connectedTo.push(src);
      addTermLine(`Connected ${s.name} (${s.ip}) ↔ ${t.name} (${t.ip})`, "result");
      drawNetwork();
    }
  });

  $("#btn-disconnect").addEventListener("click", () => {
    if (!state.network) return;
    const src = $("#connect-src").value;
    const tgt = $("#connect-tgt").value;
    if (!src || !tgt) return;
    const s = state.network.connections.find((c) => c.id === src);
    const t = state.network.connections.find((c) => c.id === tgt);
    if (s && t) {
      s.connectedTo = s.connectedTo.filter((x) => x !== tgt);
      t.connectedTo = t.connectedTo.filter((x) => x !== src);
      addTermLine(`Disconnected ${s.name} ↔ ${t.name}`, "result");
      drawNetwork();
    }
  });

  /* ── Terminal ── */
  const termOut = $("#term-output");
  function addTermLine(text, cls = "") {
    const div = document.createElement("div");
    div.className = "term-line";
    div.innerHTML = cls === "cmd"
      ? `<span class="term-prompt">$</span> <span class="term-cmd">${esc(text)}</span>`
      : `<span class="term-${cls || "result"}">${esc(text)}</span>`;
    termOut.appendChild(div);
    termOut.scrollTop = termOut.scrollHeight;
  }
  function esc(s) { const d = document.createElement("div"); d.textContent = s; return d.innerHTML; }

  $("#term-input").addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const raw = e.target.value.trim();
    if (!raw) return;
    e.target.value = "";
    addTermLine(raw, "cmd");
    handleCommand(raw);
  });

  function handleCommand(raw) {
    const parts = raw.split(/\s+/);
    const cmd = parts[0];

    if (cmd === "help") {
      addTermLine("Available commands:", "result");
      addTermLine("  run [--name=N] [--image=I] [cmd]  — Create & run a container", "result");
      addTermLine("  ls                                 — List all containers", "result");
      addTermLine("  stop <id>                          — Stop a container", "result");
      addTermLine("  rm <id>                            — Remove a container", "result");
      addTermLine("  logs <id>                          — Show container logs", "result");
      addTermLine("  stats                              — Show resource stats", "result");
      addTermLine("  network init|ls|destroy            — Manage networking", "result");
      addTermLine("  image ls                           — List images", "result");
      addTermLine("  clear                              — Clear terminal", "result");
      return;
    }

    if (cmd === "clear") { termOut.innerHTML = ""; return; }

    if (cmd === "ls") {
      if (state.containers.length === 0) { addTermLine("No containers.", "result"); return; }
      addTermLine(`${"ID".padEnd(14)} ${"NAME".padEnd(18)} ${"STATUS".padEnd(10)} ${"IMAGE".padEnd(18)} IP`, "result");
      state.containers.forEach((c) => {
        addTermLine(`${c.id.padEnd(14)} ${c.name.padEnd(18)} ${c.status.padEnd(10)} ${c.image.padEnd(18)} ${c.ip || "-"}`, "result");
      });
      return;
    }

    if (cmd === "run") {
      let name = "", image = "", command = "/bin/sh";
      parts.slice(1).forEach((p) => {
        if (p.startsWith("--name=")) name = p.split("=")[1];
        else if (p.startsWith("--image=")) image = p.split("=")[1];
        else if (!p.startsWith("--")) command = p;
      });
      name = name || `container-${state.containers.length + 1}`;
      const id = genId();
      const ip = state.network ? `172.18.0.${state.nextIp}` : "";
      const ipv6 = state.network ? `fd42:18::${state.nextIp.toString(16)}` : "";
      if (state.network) state.nextIp++;
      state.containers.push({
        id, name, status: "running", image: image || "(none)", command,
        mode: "rootless", restart: "no", security: "none",
        ip, ipv6, env: "", volume: "", created: ts(),
        pid: rand(1000, 65000), cpu: rand(2, 45), mem: rand(20, 350),
      });
      if (state.network) {
        state.network.connections.push({ id, name, ip, ipv6, veth: `veth_${id.slice(0, 8)}`, connectedTo: [] });
      }
      addTermLine(`Container ${id} is running.`, "result");
      addTermLine(`  Name: ${name}  Mode: rootless  Command: ${command}`, "result");
      if (ip) addTermLine(`  Network: ${ip} (${ipv6})`, "result");
      render();
      return;
    }

    if (cmd === "stop" && parts[1]) {
      const c = state.containers.find((c) => c.id === parts[1] || c.name === parts[1]);
      if (c) { c.status = "exited"; c.pid = 0; addTermLine(`Stopped ${c.id}`, "result"); render(); }
      else addTermLine(`Container ${parts[1]} not found.`, "error");
      return;
    }

    if (cmd === "rm" && parts[1]) {
      const idx = state.containers.findIndex((c) => c.id === parts[1] || c.name === parts[1]);
      if (idx >= 0) { const id = state.containers[idx].id; state.containers.splice(idx, 1); if (state.network) state.network.connections = state.network.connections.filter((c) => c.id !== id); addTermLine(`Removed ${id}`, "result"); render(); }
      else addTermLine(`Container ${parts[1]} not found.`, "error");
      return;
    }

    if (cmd === "logs" && parts[1]) {
      const c = state.containers.find((c) => c.id === parts[1] || c.name === parts[1]);
      if (c) {
        addTermLine(`[${c.created}] Started ${c.command}`, "result");
        if (c.image !== "(none)") addTermLine(`[${c.created}] Using image ${c.image}`, "result");
        addTermLine(`[${c.created}] PID ${c.pid}`, "result");
      } else addTermLine(`Container ${parts[1]} not found.`, "error");
      return;
    }

    if (cmd === "stats") {
      if (state.containers.length === 0) { addTermLine("No containers.", "result"); return; }
      addTermLine(`${"NAME".padEnd(18)} ${"CPU%".padEnd(8)} MEM (MB)`, "result");
      state.containers.filter((c) => c.status === "running").forEach((c) => {
        addTermLine(`${c.name.padEnd(18)} ${(c.cpu + "%").padEnd(8)} ${c.mem}`, "result");
      });
      return;
    }

    if (cmd === "network") {
      const sub = parts[1];
      if (sub === "init") { $("#btn-net-init").click(); return; }
      if (sub === "destroy") { $("#btn-net-destroy").click(); return; }
      if (sub === "ls") {
        if (!state.network) { addTermLine("No network. Run 'network init'.", "error"); return; }
        addTermLine(`Bridge: ${state.network.bridge} (${state.network.ip})`, "result");
        addTermLine(`Subnet: ${state.network.subnet}`, "result");
        state.network.connections.forEach((c) => {
          addTermLine(`  ${c.name.padEnd(18)} ${c.ip.padEnd(16)} ${c.veth}`, "result");
        });
        return;
      }
      addTermLine("Usage: network init|ls|destroy", "error");
      return;
    }

    if (cmd === "image" && parts[1] === "ls") {
      addTermLine(`${"NAME".padEnd(20)} ${"TAG".padEnd(12)} SIZE`, "result");
      state.images.forEach((i) => { addTermLine(`${i.name.padEnd(20)} ${i.tag.padEnd(12)} ${i.size}`, "result"); });
      return;
    }

    addTermLine(`Unknown command: ${cmd}. Type 'help' for usage.`, "error");
  }

  /* ── Render ── */
  function render() {
    const running = state.containers.filter((c) => c.status === "running");
    const stopped = state.containers.filter((c) => c.status !== "running");

    $("#running-count").textContent = running.length;
    $("#stopped-count").textContent = stopped.length;
    $("#image-count").textContent = state.images.length;
    $("#net-count").textContent = state.network ? state.network.connections.length : 0;

    // Dashboard table
    const dtb = $("#dashboard-tbody");
    dtb.innerHTML = "";
    $("#dashboard-empty").style.display = state.containers.length ? "none" : "block";
    state.containers.forEach((c) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td><code>${c.id.slice(0, 12)}</code></td>
        <td>${esc(c.name)}</td>
        <td><span class="badge badge-${c.status}">${c.status}</span></td>
        <td>${esc(c.image)}</td>
        <td>${c.ip || "—"}</td>
        <td>
          ${c.status === "running"
            ? `<button class="btn btn-sm btn-stop action-stop" data-id="${c.id}">Stop</button>`
            : `<button class="btn btn-sm btn-primary action-start" data-id="${c.id}">Start</button>`}
          <button class="btn btn-sm btn-info action-logs" data-id="${c.id}">Logs</button>
        </td>`;
      dtb.appendChild(tr);
    });

    // Containers table
    const ctb = $("#containers-tbody");
    ctb.innerHTML = "";
    $("#containers-empty").style.display = state.containers.length ? "none" : "block";
    state.containers.forEach((c) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td><code>${c.id.slice(0, 12)}</code></td>
        <td>${esc(c.name)}</td>
        <td><span class="badge badge-${c.status}">${c.status}</span></td>
        <td>${esc(c.image)}</td>
        <td><code>${esc(c.command)}</code></td>
        <td>${c.mode}</td>
        <td>${c.ip || "—"}</td>
        <td>
          ${c.status === "running"
            ? `<button class="btn btn-sm btn-stop action-stop" data-id="${c.id}">Stop</button>`
            : `<button class="btn btn-sm btn-primary action-start" data-id="${c.id}">Start</button>`}
          <button class="btn btn-sm btn-danger action-remove" data-id="${c.id}">Remove</button>
        </td>`;
      ctb.appendChild(tr);
    });

    // Cgroups table
    const cgb = $("#cgroups-tbody");
    cgb.innerHTML = "";
    $("#cgroups-empty").style.display = state.containers.length ? "none" : "block";
    state.containers.forEach((c) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${esc(c.name)}</td>
        <td>50% (50000/100000)</td>
        <td>512 MB</td>
        <td>Disabled</td>
        <td>${c.mode === "privileged" ? "all" : "auto"}</td>`;
      cgb.appendChild(tr);
    });

    // Network selects
    const opts = state.containers.map((c) => `<option value="${c.id}">${c.name}</option>`).join("");
    $("#connect-src").innerHTML = `<option value="">-- source --</option>` + opts;
    $("#connect-tgt").innerHTML = `<option value="">-- target --</option>` + opts;

    drawNetwork();
  }

  /* ── Network Graph ── */
  function drawNetwork() {
    const canvas = $("#network-canvas");
    const ctx = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    if (!state.network || state.network.connections.length === 0) {
      ctx.fillStyle = "#64748b";
      ctx.font = "14px Inter";
      ctx.textAlign = "center";
      ctx.fillText(state.network ? "No containers connected to network." : "Network not initialized.", W / 2, H / 2);
      return;
    }

    const conns = state.network.connections;
    const cx = W / 2, cy = 60;

    // Bridge node
    ctx.fillStyle = "#f59e0b";
    ctx.beginPath(); ctx.arc(cx, cy, 24, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#0a0e1a"; ctx.font = "bold 10px Inter"; ctx.textAlign = "center";
    ctx.fillText("BRIDGE", cx, cy + 4);
    ctx.fillStyle = "#94a3b8"; ctx.font = "11px JetBrains Mono";
    ctx.fillText(state.network.ip, cx, cy + 42);

    // Container nodes
    const startX = 80, endX = W - 80;
    const nodeY = H - 100;
    const spacing = conns.length > 1 ? (endX - startX) / (conns.length - 1) : 0;

    conns.forEach((c, i) => {
      const x = conns.length === 1 ? cx : startX + i * spacing;
      const y = nodeY;

      // Line to bridge
      ctx.strokeStyle = "#1e293b"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx, cy + 24); ctx.lineTo(x, y - 22); ctx.stroke();

      // veth label
      const mx = (cx + x) / 2, my = (cy + 24 + y - 22) / 2;
      ctx.fillStyle = "#64748b"; ctx.font = "9px JetBrains Mono"; ctx.textAlign = "center";
      ctx.fillText(c.veth, mx + 20, my);

      // Node circle
      const running = state.containers.find((ct) => ct.id === c.id && ct.status === "running");
      ctx.fillStyle = running ? "#22c55e" : "#ef4444";
      ctx.beginPath(); ctx.arc(x, y, 22, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#0a0e1a"; ctx.font = "bold 9px Inter";
      ctx.fillText(c.name.length > 10 ? c.name.slice(0, 9) + "…" : c.name, x, y + 3);
      ctx.fillStyle = "#94a3b8"; ctx.font = "10px JetBrains Mono";
      ctx.fillText(c.ip, x, y + 38);
    });

    // Connection lines between containers
    ctx.strokeStyle = "#6366f1"; ctx.lineWidth = 2; ctx.setLineDash([5, 5]);
    conns.forEach((c) => {
      c.connectedTo.forEach((tid) => {
        const tIdx = conns.findIndex((cc) => cc.id === tid);
        if (tIdx === -1) return;
        const t = conns[tIdx];
        const sx = conns.length === 1 ? cx : startX + conns.indexOf(c) * spacing;
        const tx = conns.length === 1 ? cx : startX + tIdx * spacing;
        ctx.beginPath(); ctx.moveTo(sx, nodeY + 22); ctx.lineTo(tx, nodeY + 22); ctx.stroke();
      });
    });
    ctx.setLineDash([]);
  }

  /* ── Live Charts ── */
  function drawChart(canvasId, data, label, color, maxVal) {
    const canvas = $(canvasId);
    const ctx = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    // Title
    ctx.fillStyle = "#94a3b8"; ctx.font = "bold 12px Inter"; ctx.textAlign = "left";
    ctx.fillText(label, 14, 22);

    if (data.length < 2) return;

    const pad = { t: 36, b: 20, l: 14, r: 14 };
    const gw = W - pad.l - pad.r, gh = H - pad.t - pad.b;

    // Grid lines
    ctx.strokeStyle = "#1e293b"; ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = pad.t + (gh / 4) * i;
      ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(W - pad.r, y); ctx.stroke();
    }

    // Line
    const step = gw / (data.length - 1);
    ctx.strokeStyle = color; ctx.lineWidth = 2;
    ctx.beginPath();
    data.forEach((v, i) => {
      const x = pad.l + i * step;
      const y = pad.t + gh - (v / maxVal) * gh;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Fill
    const last = data.length - 1;
    ctx.lineTo(pad.l + last * step, pad.t + gh);
    ctx.lineTo(pad.l, pad.t + gh);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, pad.t, 0, pad.t + gh);
    grad.addColorStop(0, color.replace(")", ",.25)").replace("rgb", "rgba"));
    grad.addColorStop(1, "transparent");
    ctx.fillStyle = grad;
    ctx.fill();

    // Current value
    const cur = data[data.length - 1];
    ctx.fillStyle = color; ctx.font = "bold 14px Inter"; ctx.textAlign = "right";
    ctx.fillText(label.includes("CPU") ? cur.toFixed(1) + "%" : cur.toFixed(0) + " MB", W - 14, 22);
  }

  setInterval(() => {
    const running = state.containers.filter((c) => c.status === "running");
    if (running.length === 0) {
      state.cpuHistory.push(0);
      state.memHistory.push(0);
    } else {
      running.forEach((c) => {
        c.cpu = Math.max(0, Math.min(100, c.cpu + rand(-5, 5)));
        c.mem = Math.max(10, Math.min(512, c.mem + rand(-10, 10)));
      });
      state.cpuHistory.push(running.reduce((s, c) => s + c.cpu, 0) / running.length);
      state.memHistory.push(running.reduce((s, c) => s + c.mem, 0) / running.length);
    }
    if (state.cpuHistory.length > 50) state.cpuHistory.shift();
    if (state.memHistory.length > 50) state.memHistory.shift();

    drawChart("#cpu-chart", state.cpuHistory, "CPU Usage", "rgb(99,102,241)", 100);
    drawChart("#mem-chart", state.memHistory, "Memory Usage", "rgb(34,197,94)", 512);
  }, 1500);

  /* ── Init ── */
  render();
})();
