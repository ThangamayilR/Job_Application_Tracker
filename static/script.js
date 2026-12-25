
// ========================================
// 1. GLOBAL VARIABLES
// ========================================

let applications = [];
let editingJobId = null;

let dashboardChart = null;
let monthlyChart = null;
let statusChart = null;
let companyChart = null;


// ========================================
// 2. PAGE INITIALIZATION
// ========================================

document.addEventListener("DOMContentLoaded", function () {

    displayTodayDate();
    setupNavigation();
    setupAuthentication();
    setupJobForm();
    setupSearchAndFilter();
    setupProfile();
    setupSettings();

    checkLoginStatus();

});


// ========================================
// 3. COMMON API FUNCTION
// ========================================

async function apiRequest(url, method = "GET", data = null) {

    const options = {
        method: method,
        headers: {
            "Content-Type": "application/json"
        }
    };

    if (data !== null) {
        options.body = JSON.stringify(data);
    }

    const response = await fetch(url, options);

    const result = await response.json();

    if (!response.ok) {
        throw new Error(result.error || result.message || "Something went wrong");
    }

    return result;
}


// ========================================
// 4. DATE DISPLAY
// ========================================

function displayTodayDate() {

    const dateElement = document.getElementById("todayDate");

    if (!dateElement) return;

    const today = new Date();

    dateElement.textContent = today.toLocaleDateString("en-IN", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric"
    });

}


// ========================================
// 5. AUTHENTICATION
// ========================================

function setupAuthentication() {

    const loginForm = document.getElementById("loginFormElement");
    const registerForm = document.getElementById("registerFormElement");

    document.getElementById("showRegister").addEventListener("click", function () {
        document.getElementById("loginForm").hidden = true;
        document.getElementById("registerForm").hidden = false;
        showAuthMessage("");
    });

    document.getElementById("showLogin").addEventListener("click", function () {
        document.getElementById("registerForm").hidden = true;
        document.getElementById("loginForm").hidden = false;
        showAuthMessage("");
    });

    loginForm.addEventListener("submit", async function (event) {

        event.preventDefault();

        const data = {
            email: document.getElementById("loginEmail").value.trim(),
            password: document.getElementById("loginPassword").value
        };

        try {

            await apiRequest("/api/login", "POST", data);

            showAuthMessage("Login successful!", "success");

            await loadApplications();
            showApplication();

        } catch (error) {

            showAuthMessage(error.message, "error");

        }

    });


    registerForm.addEventListener("submit", async function (event) {

        event.preventDefault();

        const data = {
            name: document.getElementById("registerName").value.trim(),
            email: document.getElementById("registerEmail").value.trim(),
            password: document.getElementById("registerPassword").value
        };

        try {

            await apiRequest("/api/register", "POST", data);

            showAuthMessage("Registration successful! Please login.");

            registerForm.reset();

            document.getElementById("registerForm").hidden = true;
            document.getElementById("loginForm").hidden = false;

        } catch (error) {

            showAuthMessage(error.message, "error");

        }

    });

}


function showAuthMessage(message, type = "") {

    const element = document.getElementById("authMessage");

    element.textContent = message;
    element.className = "auth-message " + type;

}


// ========================================
// 6. CHECK LOGIN STATUS
// ========================================

async function checkLoginStatus() {

    try {

        const user = await apiRequest("/api/me");

        if (user && user.user) {
            showApplication();
            await loadApplications();
        } else {
            showLogin();
        }

    } catch (error) {

        showLogin();

    }

}


function showLogin() {

    document.getElementById("authContainer").hidden = false;
    document.getElementById("appContainer").hidden = true;

}


function showApplication() {

    document.getElementById("authContainer").hidden = true;
    document.getElementById("appContainer").hidden = false;

    loadProfile();

}


// ========================================
// 7. LOGOUT
// ========================================

document.getElementById("logoutBtn").addEventListener("click", async function () {

    try {

        await apiRequest("/api/logout", "POST");

        applications = [];

        showLogin();

    } catch (error) {

        alert(error.message);

    }

});


// ========================================
// 8. NAVIGATION
// ========================================

function setupNavigation() {

    const navLinks = document.querySelectorAll(".nav-link");

    navLinks.forEach(link => {

        link.addEventListener("click", function (event) {

            event.preventDefault();

            const sectionId = this.dataset.section;

            showSection(sectionId);

        });

    });

}


function showSection(sectionId) {

    document.querySelectorAll(".page-section").forEach(section => {
        section.classList.remove("active-section");
    });

    document.querySelectorAll(".nav-link").forEach(link => {
        link.classList.remove("active");
    });

    const section = document.getElementById(sectionId);

    if (section) {
        section.classList.add("active-section");
    }

    const activeLink = document.querySelector(
        `.nav-link[data-section="${sectionId}"]`
    );

    if (activeLink) {
        activeLink.classList.add("active");
    }

    const titles = {
        dashboard: "Dashboard",
        applications: "My Applications",
        addApplication: "Add Application",
        analytics: "Analytics",
        profile: "My Profile",
        settings: "Settings"
    };

    document.getElementById("pageTitle").textContent =
        titles[sectionId] || "JobTracker";

    if (sectionId === "analytics") {
        loadAnalytics();
    }

}


function openAddApplication() {

    resetJobForm();
    showSection("addApplication");

}


// ========================================
// 9. LOAD APPLICATIONS
// ========================================

async function loadApplications() {

    try {

        const result = await apiRequest("/api/jobs");

        applications = Array.isArray(result) ? result : result.jobs || [];

        displayApplications();
        displayRecentApplications();
        updateDashboard();

    } catch (error) {

        console.error("Loading error:", error);

    }

}


// ========================================
// 10. DISPLAY APPLICATIONS
// ========================================

function displayApplications(data = applications) {

    const tbody = document.getElementById("applicationsTableBody");

    tbody.innerHTML = "";

    if (data.length === 0) {

        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="empty-message">
                    No applications found.
                </td>
            </tr>
        `;

    }

    data.forEach(job => {

        const row = document.createElement("tr");

        row.innerHTML = `
            <td>${escapeHTML(job.company)}</td>
            <td>${escapeHTML(job.role)}</td>
            <td>${escapeHTML(job.location || "-")}</td>
            <td>${escapeHTML(job.applied_date || "-")}</td>
            <td>
                <span class="status-badge status-${String(job.status).toLowerCase()}">
                    ${escapeHTML(job.status)}
                </span>
            </td>
            <td>
                <button class="secondary-btn" onclick="editApplication(${job.id})">
                    Edit
                </button>

                <button class="danger-btn" onclick="deleteApplication(${job.id})">
                    Delete
                </button>
            </td>
        `;

        tbody.appendChild(row);

    });

    document.getElementById("applicationCount").textContent =
        data.length + " applications";

}


// ========================================
// 11. DISPLAY RECENT APPLICATIONS
// ========================================

function displayRecentApplications() {

    const tbody = document.getElementById("recentApplicationsBody");

    tbody.innerHTML = "";

    const recent = [...applications]
        .sort((a, b) => new Date(b.applied_date) - new Date(a.applied_date))
        .slice(0, 5);

    if (recent.length === 0) {

        tbody.innerHTML = `
            <tr>
                <td colspan="4" class="empty-message">
                    No recent applications.
                </td>
            </tr>
        `;

        return;

    }

    recent.forEach(job => {

        const row = document.createElement("tr");

        row.innerHTML = `
            <td>${escapeHTML(job.company)}</td>
            <td>${escapeHTML(job.role)}</td>
            <td>${escapeHTML(job.applied_date || "-")}</td>
            <td>${escapeHTML(job.status)}</td>
        `;

        tbody.appendChild(row);

    });

}


// ========================================
// 12. DASHBOARD COUNTS
// ========================================

function updateDashboard() {

    document.getElementById("totalApplications").textContent =
        applications.length;

    document.getElementById("interviews").textContent =
        applications.filter(job => job.status === "Interview").length;

    document.getElementById("selected").textContent =
        applications.filter(job => job.status === "Selected").length;

    document.getElementById("rejected").textContent =
        applications.filter(job => job.status === "Rejected").length;

}


// ========================================
// 13. JOB FORM
// ========================================

function setupJobForm() {

    const form = document.getElementById("jobForm");

    form.addEventListener("submit", async function (event) {

        event.preventDefault();

        const jobData = {

            company: document.getElementById("company").value.trim(),

            role: document.getElementById("role").value.trim(),

            location: document.getElementById("location").value.trim(),

            applied_date: document.getElementById("appliedDate").value,

            status: document.getElementById("status").value

        };

        if (!jobData.applied_date) {

            alert("Please select Applied Date.");

            document.getElementById("appliedDate").focus();

            return;

        }

        try {

            if (editingJobId !== null) {

                await apiRequest(
                    `/api/jobs/${editingJobId}`,
                    "PUT",
                    jobData
                );

                alert("Application updated successfully!");

            } else {

                await apiRequest("/api/jobs", "POST", jobData);

                alert("Application added successfully!");

            }

            resetJobForm();

            await loadApplications();

            showSection("applications");

        } catch (error) {

            alert(error.message);

        }

    });


    document.getElementById("cancelEditBtn").addEventListener("click", function () {

        resetJobForm();

    });

}


function resetJobForm() {

    document.getElementById("jobForm").reset();

    editingJobId = null;

    document.getElementById("jobId").value = "";

    document.getElementById("formTitle").textContent =
        "Add New Application";

    document.getElementById("submitJobBtn").textContent =
        "Save Application";

}


// ========================================
// 14. EDIT APPLICATION
// ========================================

function editApplication(id) {

    const job = applications.find(item => item.id === id);

    if (!job) return;

    editingJobId = id;

    document.getElementById("company").value = job.company;

    document.getElementById("role").value = job.role;

    document.getElementById("location").value = job.location || "";

    document.getElementById("appliedDate").value =
        job.applied_date || "";

    document.getElementById("status").value = job.status;

    document.getElementById("jobId").value = job.id;

    document.getElementById("formTitle").textContent =
        "Edit Application";

    document.getElementById("submitJobBtn").textContent =
        "Update Application";

    showSection("addApplication");

}


// ========================================
// 15. DELETE APPLICATION
// ========================================

async function deleteApplication(id) {

    const confirmDelete = confirm(
        "Are you sure you want to delete this application?"
    );

    if (!confirmDelete) return;

    try {

        await apiRequest(`/api/jobs/${id}`, "DELETE");

        alert("Application deleted successfully!");

        await loadApplications();

    } catch (error) {

        alert(error.message);

    }

}


// ========================================
// 16. SEARCH AND FILTER
// ========================================

function setupSearchAndFilter() {

    document.getElementById("searchInput").addEventListener("input", filterApplications);

    document.getElementById("statusFilter").addEventListener("change", filterApplications);

}


function filterApplications() {

    const searchValue = document.getElementById("searchInput")
        .value.toLowerCase();

    const statusValue = document.getElementById("statusFilter").value;

    const filtered = applications.filter(job => {

        const matchesSearch =
            job.company.toLowerCase().includes(searchValue) ||
            job.role.toLowerCase().includes(searchValue);

        const matchesStatus =
            statusValue === "All" || job.status === statusValue;

        return matchesSearch && matchesStatus;

    });

    displayApplications(filtered);

}


// ========================================
// 17. PROFILE
// ========================================

function setupProfile() {

    document.getElementById("profileForm").addEventListener(
        "submit",
        async function (event) {

            event.preventDefault();

            const profileData = {

                name: document.getElementById("profileName").value.trim(),

                email: document.getElementById("profileEmail").value.trim(),

                phone: document.getElementById("profilePhone").value.trim(),

                location: document.getElementById("profileLocation").value.trim(),

                skills: document.getElementById("profileSkills").value.trim()

            };

            try {

                await apiRequest("/api/profile", "PUT", profileData);

                alert("Profile saved successfully!");

                loadProfile();

            } catch (error) {

                alert(error.message);

            }

        }
    );

}


async function loadProfile() {

    try {

        const result = await apiRequest("/api/profile");

        const profile = result.profile || result;

        document.getElementById("profileName").value =
            profile.name || "";

        document.getElementById("profileEmail").value =
            profile.email || "";

        document.getElementById("profilePhone").value =
            profile.phone || "";

        document.getElementById("profileLocation").value =
            profile.location || "";

        document.getElementById("profileSkills").value =
            profile.skills || "";

        document.getElementById("currentUserName").textContent =
            profile.name || "User";

    } catch (error) {

        console.error("Profile loading error:", error);

    }

}


// ========================================
// 18. SETTINGS
// ========================================

function setupSettings() {

    document.getElementById("refreshBtn").addEventListener("click", function () {

        loadApplications();

    });


    document.getElementById("sortDateBtn").addEventListener("click", function () {

        const sorted = [...applications].sort((a, b) =>
            new Date(b.applied_date) - new Date(a.applied_date)
        );

        displayApplications(sorted);

    });


    document.getElementById("exportBtn").addEventListener("click", exportCSV);

}


// ========================================
// 19. CSV EXPORT
// ========================================

function exportCSV() {

    if (applications.length === 0) {

        alert("No applications to export.");

        return;

    }

    const headers = [
        "Company",
        "Role",
        "Location",
        "Applied Date",
        "Status"
    ];

    const rows = applications.map(job => [

        job.company,
        job.role,
        job.location || "",
        job.applied_date || "",
        job.status

    ]);

    const csv = [headers, ...rows]
        .map(row => row.map(value =>
            `"${String(value).replace(/"/g, '""')}"`
        ).join(","))
        .join("\n");

    const blob = new Blob([csv], {
        type: "text/csv;charset=utf-8;"
    });

    const link = document.createElement("a");

    link.href = URL.createObjectURL(blob);
    link.download = "job_applications.csv";

    link.click();

    URL.revokeObjectURL(link.href);

}


// ========================================
// 20. ANALYTICS
// ========================================

async function loadAnalytics() {

    if (typeof Chart === "undefined") {
        console.error("Chart.js is not loaded.");
        return;
    }

    createStatusChart();
    createMonthlyChart();
    createCompanyChart();
    createDashboardChart();

}


function destroyChart(chart) {

    if (chart) {
        chart.destroy();
    }

}


function createStatusChart() {

    destroyChart(statusChart);

    const counts = {
        Applied: applications.filter(j => j.status === "Applied").length,
        Interview: applications.filter(j => j.status === "Interview").length,
        Selected: applications.filter(j => j.status === "Selected").length,
        Rejected: applications.filter(j => j.status === "Rejected").length
    };

    statusChart = new Chart(
        document.getElementById("statusChart"),
        {
            type: "doughnut",
            data: {
                labels: Object.keys(counts),
                datasets: [{
                    data: Object.values(counts),
                    backgroundColor: [
                        "#a855f7",
                        "#fbbf24",
                        "#34d399",
                        "#fb7185"
                    ]
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false
            }
        }
    );

}


function createMonthlyChart() {

    destroyChart(monthlyChart);

    const monthlyData = {};

    applications.forEach(job => {

        if (!job.applied_date) return;

        const month = job.applied_date.substring(0, 7);

        monthlyData[month] = (monthlyData[month] || 0) + 1;

    });

    const labels = Object.keys(monthlyData).sort();

    monthlyChart = new Chart(
        document.getElementById("monthlyChart"),
        {
            type: "bar",
            data: {
                labels: labels,
                datasets: [{
                    label: "Applications",
                    data: labels.map(month => monthlyData[month]),
                    backgroundColor: "#a855f7"
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false
            }
        }
    );

}


function createCompanyChart() {

    destroyChart(companyChart);

    const companyData = {};

    applications.forEach(job => {

        companyData[job.company] =
            (companyData[job.company] || 0) + 1;

    });

    const labels = Object.keys(companyData);

    companyChart = new Chart(
        document.getElementById("companyChart"),
        {
            type: "bar",
            data: {
                labels: labels,
                datasets: [{
                    label: "Applications",
                    data: labels.map(company => companyData[company]),
                    backgroundColor: "#7e22ce"
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false
            }
        }
    );

}


function createDashboardChart() {

    destroyChart(dashboardChart);

    const counts = [
        applications.length,
        applications.filter(j => j.status === "Interview").length,
        applications.filter(j => j.status === "Selected").length,
        applications.filter(j => j.status === "Rejected").length
    ];

    dashboardChart = new Chart(
        document.getElementById("dashboardChart"),
        {
            type: "bar",
            data: {
                labels: [
                    "Total",
                    "Interview",
                    "Selected",
                    "Rejected"
                ],
                datasets: [{
                    label: "Applications",
                    data: counts,
                    backgroundColor: "#a855f7"
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false
            }
        }
    );

}


// ========================================
// 21. HTML ESCAPE
// ========================================

function escapeHTML(value) {

    return String(value ?? "").replace(/[&<>"']/g, function (char) {

        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return entities[char];

    });

}
