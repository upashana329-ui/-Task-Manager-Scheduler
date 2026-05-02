document.addEventListener("DOMContentLoaded", () => {
  const socket = new WebSocket("ws://localhost:8000/ws");
  const processTable = document.getElementById("process-table");
  const searchInput = document.getElementById("search");
  const filterSelect = document.getElementById("filter");
  const modal = document.getElementById("modal");
  const [modalName, modalPid, modalCpu, modalMemory, modalPriority] = ["modal-name", "modal-pid", "modal-cpu", "modal-memory", "modal-priority"].map(id => document.getElementById(id));
  const closeModalButton = document.getElementById("close-modal");
  const terminateButton = document.getElementById("terminate-process");
  const darkModeButton = document.querySelector(".dark-mode-button");
  const appContainer = document.querySelector(".App");
  const [prevPageButton, nextPageButton, pageInfo] = ["prev-page", "next-page", "page-info"].map(id => document.getElementById(id));
  const toast = document.getElementById("toast");
  const clearSearchBtn = document.getElementById("clear-search");

  // Dashboard cards
  const totalProcessesCard = document.getElementById("total-processes");
  const highCpuCard = document.getElementById("high-cpu");
  const highMemoryCard = document.getElementById("high-memory");

  let processes = [], filteredProcesses = [], selectedProcess = null, currentPage = 1, processesPerPage = 10;

  socket.onmessage = (event) => {
    processes = JSON.parse(event.data).processes;
    filterAndRenderProcesses();
  };

  function filterAndRenderProcesses() {
    const searchTerm = searchInput.value.toLowerCase();
    const filter = filterSelect.value;

    filteredProcesses = processes.filter(proc => {
      const matchesSearch = proc.name.toLowerCase().includes(searchTerm);
      if (filter === "high-cpu") return matchesSearch && proc.cpu_percent > 10;
      if (filter === "high-memory") return matchesSearch && proc.memory_percent > 10;
      return matchesSearch;
    });

    // Update dashboard cards
    if (totalProcessesCard) totalProcessesCard.textContent = processes.length;
    if (highCpuCard) highCpuCard.textContent = processes.filter(p => p.cpu_percent > 10).length;
    if (highMemoryCard) highMemoryCard.textContent = processes.filter(p => p.memory_percent > 10).length;

    renderProcessTable();
    renderChart();
    updatePagination();
  }

  function renderProcessTable() {
    const currentProcesses = filteredProcesses.slice((currentPage - 1) * processesPerPage, currentPage * processesPerPage);
    processTable.innerHTML = currentProcesses.map(proc => `
      <tr data-proc='${JSON.stringify(proc).replace(/'/g, "&apos;")}'>
        <td>${proc.pid}</td>
        <td>${proc.name}</td>
        <td>${proc.cpu_percent.toFixed(2)}</td>
        <td>${proc.memory_percent.toFixed(2)}</td>
        <td>${proc.priority}</td>
        <td>
          <button class="danger-button terminate-btn" data-pid="${proc.pid}" title="Terminate">
            <i class="fa fa-times"></i>
          </button>
        </td>
      </tr>
    `).join("");

    // Add click event for row (show modal)
    Array.from(processTable.querySelectorAll("tr")).forEach(row => {
      row.addEventListener("click", function (e) {
        if (e.target.closest(".terminate-btn")) return;
        const proc = JSON.parse(this.getAttribute("data-proc").replace(/&apos;/g, "'"));
        showModal(proc);
      });
    });

    // Add click event for terminate buttons
    Array.from(processTable.querySelectorAll(".terminate-btn")).forEach(btn => {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        const pid = parseInt(this.getAttribute("data-pid"));
        terminateProcess(pid);
      });
    });
  }

  function showModal(proc) {
    selectedProcess = proc;
    [modalName.textContent, modalPid.textContent, modalCpu.textContent, modalMemory.textContent, modalPriority.textContent] =
      [proc.name, proc.pid, proc.cpu_percent.toFixed(2), proc.memory_percent.toFixed(2), proc.priority];
    modal.style.display = "flex";
  }

  closeModalButton.addEventListener("click", () => modal.style.display = "none");

  // Terminate from modal
  if (terminateButton) {
    terminateButton.addEventListener("click", () => {
      if (selectedProcess) {
        terminateProcess(selectedProcess.pid, true);
      }
    });
  }

  function terminateProcess(pid, closeModal = false) {
    if (!confirm("Are you sure you want to terminate this process?")) return;
    fetch("http://localhost:8000/terminate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pid })
    })
      .then(async res => {
        const data = await res.json();
        showToast(data.message || (data.success ? "Process terminated." : "Failed to terminate process."));
        if (closeModal && data.success) modal.style.display = "none";
      })
      .catch(() => showToast("Failed to terminate process (network error)."));
  }

  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.style.display = "block";
    setTimeout(() => { toast.style.display = "none"; }, 2000);
  }

  darkModeButton.addEventListener("click", () => {
    appContainer.classList.toggle("dark-mode");
    darkModeButton.innerHTML = appContainer.classList.contains("dark-mode")
      ? '<i class="fa-regular fa-sun"></i>'
      : '<i class="fa-regular fa-moon"></i>';
    renderChart();
  });

  function updatePagination() {
    const totalPages = Math.ceil(filteredProcesses.length / processesPerPage);
    if (pageInfo) pageInfo.textContent = `Page ${currentPage}`;
    if (prevPageButton) prevPageButton.disabled = currentPage === 1;
    if (nextPageButton) nextPageButton.disabled = currentPage === totalPages || totalPages === 0;
  }

  if (prevPageButton) {
    prevPageButton.addEventListener("click", () => {
      if (currentPage > 1) { currentPage--; renderProcessTable(); updatePagination(); }
    });
  }

  if (nextPageButton) {
    nextPageButton.addEventListener("click", () => {
      const totalPages = Math.ceil(filteredProcesses.length / processesPerPage);
      if (currentPage < totalPages) { currentPage++; renderProcessTable(); updatePagination(); }
    });
  }

  searchInput.addEventListener("input", filterAndRenderProcesses);
  filterSelect.addEventListener("change", filterAndRenderProcesses);

  if (clearSearchBtn) {
    clearSearchBtn.addEventListener("click", () => {
      searchInput.value = "";
      filterAndRenderProcesses();
    });
  }

  const chart = new Chart(document.getElementById("process-chart").getContext("2d"), {
    type: "line",
    data: {
      labels: [],
      datasets: [
        { label: "CPU Usage (%)", data: [], borderColor: "rgba(75, 192, 192, 1)", fill: false },
        { label: "Memory Usage (%)", data: [], borderColor: "rgba(153, 102, 255, 1)", fill: false }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        title: { display: true, text: "Process CPU and Memory Usage", color: appContainer.classList.contains("dark-mode") ? "#fff" : "#000" },
        legend: { labels: { color: appContainer.classList.contains("dark-mode") ? "#fff" : "#000" } }
      },
      scales: {
        x: { title: { display: true, text: "Process Name", color: appContainer.classList.contains("dark-mode") ? "#fff" : "#000" }, ticks: { color: appContainer.classList.contains("dark-mode") ? "#fff" : "#000" } },
        y: { title: { display: true, text: "Usage (%)", color: appContainer.classList.contains("dark-mode") ? "#fff" : "#000" }, ticks: { color: appContainer.classList.contains("dark-mode") ? "#fff" : "#000" } }
      }
    }
  });

  function renderChart() {
    chart.data.labels = filteredProcesses.map(proc => proc.name);
    chart.data.datasets[0].data = filteredProcesses.map(proc => proc.cpu_percent);
    chart.data.datasets[1].data = filteredProcesses.map(proc => proc.memory_percent);
    chart.update();
  }
});