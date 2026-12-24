document.addEventListener("DOMContentLoaded", async () => {
    const supabase = window.repoMindSupabase;

    const resultsSection = document.getElementById("results");
    const projectTitle = document.getElementById("projectTitle");
    const projectDescription = document.getElementById("projectDescription");
    const repoStats = document.getElementById("repoStats");
    const dashboardContent = document.getElementById("dashboardContent");
    const downloadButton = document.getElementById("downloadReportBtn");

    let currentAnalysis = null;

    if (!supabase) {
        dashboardContent.textContent = "Supabase is unavailable. Please refresh the page.";
        return;
    }

    async function loadReports() {
        dashboardContent.textContent = "Loading your saved reports...";

        const { data: userData, error: userError } =
            await supabase.auth.getUser();

        if (userError || !userData.user) {
            dashboardContent.textContent = "Please log in to view your saved reports.";
            return;
        }

        const { data, error } = await supabase
            .from("analyses")
            .select(`
                id,
                created_at,
                repositories (
                    full_name,
                    description,
                    stars,
                    forks
                ),
                reports (
                    report_type,
                    content
                )
            `)
            .eq("user_id", userData.user.id)
            .eq("status", "completed")
            .order("created_at", { ascending: false });

        if (error) throw error;

        if (!data || data.length === 0) {
            dashboardContent.textContent = "No saved reports found. Analyze a repository first.";
            return;
        }

        const selected = data[0];
        const savedReports = {};

        selected.reports?.forEach(report => {
            savedReports[report.report_type] = report.content;
        });

        currentAnalysis = {
            analysis: savedReports,
            repository: selected.repositories
        };

        projectTitle.textContent =
            selected.repositories?.full_name || "Saved Repository";

        projectDescription.textContent =
            selected.repositories?.description || "";

        repoStats.innerHTML = `
            <div class="stat-card">
                <span>⭐ Stars</span>
                <h3>${selected.repositories?.stars || 0}</h3>
            </div>
            <div class="stat-card">
                <span>🍴 Forks</span>
                <h3>${selected.repositories?.forks || 0}</h3>
            </div>
            <div class="stat-card">
                <span>🧩 Languages</span>
                <h3>Saved</h3>
            </div>
            <div class="stat-card">
                <span>📁 Files</span>
                <h3>Saved</h3>
            </div>
        `;

        resultsSection.hidden = false;
        showReport("student");
    }

    function showReport(role) {
        if (!currentAnalysis) return;

        document.querySelectorAll(".tab-btn").forEach(button => {
            button.classList.toggle("active", button.dataset.role === role);
        });

        const report = currentAnalysis.analysis[role];

        dashboardContent.innerHTML = report
            ? `<div class="report-card">
                    <h3>${role.toUpperCase()} REPORT</h3>
                    <div class="ai-report">${escapeHTML(report).replace(/\n/g, "<br>")}</div>
               </div>`
            : "<p>This report is unavailable.</p>";
    }

    function escapeHTML(value = "") {
        return String(value).replace(/[&<>"']/g, character => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        })[character]);
    }

    document.querySelectorAll(".tab-btn").forEach(button => {
        button.addEventListener("click", () => {
            showReport(button.dataset.role);
        });
    });

    downloadButton.addEventListener("click", () => {
        if (!currentAnalysis) {
            alert("No saved report is available.");
            return;
        }

        if (!window.jspdf) {
            alert("PDF library failed to load. Please refresh.");
            return;
        }

        const { jsPDF } = window.jspdf;
        const pdf = new jsPDF();

        const role =
            document.querySelector(".tab-btn.active")?.dataset.role || "student";

        const content = dashboardContent.innerText;
        const lines = pdf.splitTextToSize(content, 180);

        pdf.setFontSize(20);
        pdf.text("Intelligent GitHub Repository Analysis", 15, 20);

        pdf.setFontSize(14);
        pdf.text(projectTitle.textContent, 15, 32);

        pdf.setFontSize(11);
        pdf.text(role.toUpperCase() + " REPORT", 15, 42);

        let y = 55;

        lines.forEach(line => {
            if (y > 280) {
                pdf.addPage();
                y = 20;
            }

            pdf.text(line, 15, y);
            y += 7;
        });

        pdf.save(`Intelligent-GitHub-Repository-Analysis-${role}-Report.pdf`);
    });

    try {
        await loadReports();
    } catch (error) {
        console.error("Reports loading error:", error);
        dashboardContent.textContent =
            "Unable to load reports: " + error.message;
    }
});