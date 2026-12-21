document.addEventListener("DOMContentLoaded", () => {
    const client = window.repoMindSupabase;

    const repositorySearch = document.getElementById("repositorySearch");
    const searchButton = document.getElementById("searchRepositoriesBtn");
    const searchResults = document.getElementById("repositorySearchResults");

    const repoUrl = document.getElementById("repoUrl");
    const analyzeBtn = document.getElementById("analyzeBtn");
    const statusMessage = document.getElementById("statusMessage");

    const resultsSection = document.getElementById("results");
    const projectTitle = document.getElementById("projectTitle");
    const projectDescription = document.getElementById("projectDescription");
    const repoStats = document.getElementById("repoStats");
    const dashboardContent = document.getElementById("dashboardContent");

    let currentAnalysis = null;

    function escapeHTML(value) {
        return String(value ?? "").replace(/[&<>"']/g, char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[char]);
    }

    // GitHub repository search
    async function searchGitHubRepositories() {
        const query = repositorySearch.value.trim();

        if (query.length < 2) {
            searchResults.innerHTML = "<p>Please enter at least 2 characters.</p>";
            return;
        }

        searchButton.disabled = true;
        searchButton.textContent = "Searching...";
        searchResults.innerHTML = "<p>Searching GitHub repositories...</p>";

        try {
            const { data: sessionData, error: sessionError } =
                await client.auth.getSession();

            if (sessionError) throw sessionError;

            if (!sessionData.session) {
                throw new Error("Please log in before searching repositories.");
            }

            const response = await fetch(
                `/.netlify/functions/search-repositories?q=${encodeURIComponent(query)}`,
                {
                    headers: {
                        Authorization: `Bearer ${sessionData.session.access_token}`
                    }
                }
            );

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(data.error || "Repository search failed.");
            }

            if (!data.repositories || data.repositories.length === 0) {
                searchResults.innerHTML = "<p>No repositories found.</p>";
                return;
            }

            searchResults.innerHTML = data.repositories.map(repo => `
                <div class="repository-card">
                    <h3>${escapeHTML(repo.fullName)}</h3>
                    <p>${escapeHTML(repo.description || "No description available.")}</p>
                    <div class="repository-meta">
                        <span>⭐ ${escapeHTML(repo.stars)}</span>
                        <span>🍴 ${escapeHTML(repo.forks)}</span>
                        <span>💻 ${escapeHTML(repo.language || "Unknown")}</span>
                    </div>
                    <button
                        type="button"
                        class="select-repository-btn"
                        data-repo-url="${escapeHTML(repo.url)}"
                    >
                        Analyze Repository ↗
                    </button>
                </div>
            `).join("");

        } catch (error) {
            console.error("Repository search error:", error);
            searchResults.innerHTML = `<p>${escapeHTML(error.message)}</p>`;
        } finally {
            searchButton.disabled = false;
            searchButton.textContent = "Search ↗";
        }
    }

    if (searchButton) {
        searchButton.addEventListener("click", searchGitHubRepositories);
    }

    if (repositorySearch) {
        repositorySearch.addEventListener("keydown", event => {
            if (event.key === "Enter") searchGitHubRepositories();
        });
    }

    if (searchResults) {
        searchResults.addEventListener("click", event => {
            const button = event.target.closest(".select-repository-btn");
            if (!button) return;

            repoUrl.value = button.dataset.repoUrl;

            statusMessage.textContent =
                "Repository selected! Click Analyze Project to continue.";

            statusMessage.style.color = "#46d6a0";

            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    const top =
                        repoUrl.getBoundingClientRect().top +
                        window.scrollY - 120;

                    window.scrollTo({
                        top: top,
                        behavior: "smooth"
                    });
                });
            });

            repoUrl.focus();
        });
    }

    // Save completed analysis to Supabase
    async function saveAnalysisToSupabase(result, githubUrl) {
        try {
            const { data: userData, error: userError } =
                await client.auth.getUser();

            if (userError || !userData.user) {
                throw new Error("Please log in to save your report.");
            }

            const userId = userData.user.id;

            const parts = new URL(githubUrl).pathname
                .split("/")
                .filter(Boolean);

            const fullName = `${parts[0]}/${parts[1].replace(/\.git$/i, "")}`;

            const { data: repository, error: repoError } =
                await client
                    .from("repositories")
                    .upsert({
                        user_id: userId,
                        github_url: githubUrl,
                        full_name: fullName,
                        description: result.repository.description,
                        stars: result.repository.stars,
                        forks: result.repository.forks
                    }, {
                        onConflict: "user_id,full_name"
                    })
                    .select()
                    .single();

            if (repoError) throw repoError;

            const { data: analysis, error: analysisError } =
                await client
                    .from("analyses")
                    .insert({
                        user_id: userId,
                        repository_id: repository.id,
                        status: "completed",
                        analysis_mode: "three-perspective"
                    })
                    .select()
                    .single();

            if (analysisError) throw analysisError;

            const reports = ["student", "developer", "recruiter"].map(role => ({
                user_id: userId,
                analysis_id: analysis.id,
                report_type: role,
                content: result.analysis[role]
            }));

            const { error: reportsError } =
                await client.from("reports").insert(reports);

            if (reportsError) throw reportsError;

            return true;

        } catch (error) {
            console.error("Database save error:", error);
            return false;
        }
    }

    // Display Student, Developer and Recruiter reports
    function showDashboard(role) {
        if (!currentAnalysis) return;

        document.querySelectorAll(".tab-btn").forEach(button => {
            button.classList.toggle("active", button.dataset.role === role);
        });

        const report = currentAnalysis.analysis[role];

        if (!report) {
            dashboardContent.textContent = "This report is unavailable.";
            return;
        }

        const title = role === "student" ? "🎓 Student Report" :
            role === "developer" ? "💻 Developer Report" :
            "💼 Recruiter Report";

        dashboardContent.innerHTML = `
            <div class="report-card">
                <h3>${title}</h3>
                <div class="ai-report">${escapeHTML(report).replace(/\n/g, "<br>")}</div>
            </div>
        `;
    }

    document.querySelectorAll(".tab-btn").forEach(button => {
        button.addEventListener("click", () => {
            showDashboard(button.dataset.role);
        });
    });

    // Background AI repository analysis
    if (analyzeBtn) {
        analyzeBtn.addEventListener("click", async () => {
            const url = repoUrl.value.trim();

            if (!url) {
                statusMessage.textContent = "Please enter a GitHub repository URL.";
                statusMessage.style.color = "#ff7777";
                return;
            }

            try {
                analyzeBtn.disabled = true;
                analyzeBtn.textContent = "⏳ Starting Analysis...";
                analyzeBtn.classList.add("loading");

                statusMessage.textContent = "Creating your analysis job...";
                statusMessage.style.color = "#a58aff";

                const { data: sessionData, error: sessionError } =
                    await client.auth.getSession();

                if (sessionError || !sessionData.session) {
                    throw new Error("Please log in before analyzing a repository.");
                }

                const accessToken = sessionData.session.access_token;

                const headers = {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${accessToken}`
                };

                const startResponse = await fetch(
                    "/.netlify/functions/analyze",
                    {
                        method: "POST",
                        headers,
                        body: JSON.stringify({ repoUrl: url })
                    }
                );

                const startData = await startResponse.json();

                if (!startResponse.ok || !startData.success) {
                    throw new Error(startData.error || "Unable to start analysis.");
                }

                const { jobId, userId } = startData;

                if (!jobId || !userId) {
                    throw new Error("The analysis job information is incomplete.");
                }

                statusMessage.textContent =
                    "Repository analysis started. Fetching source code...";

                const backgroundResponse = await fetch(
                    "/.netlify/functions/analyze-background",
                    {
                        method: "POST",
                        headers,
                        body: JSON.stringify({
                            jobId,
                            userId,
                            repoUrl: url
                        })
                    }
                );

                if (backgroundResponse.status !== 202) {
                    const errorText = await backgroundResponse.text();
                    throw new Error(
                        `Unable to start background analysis (${backgroundResponse.status}). ${errorText.slice(0, 200)}`
                    );
                }

                statusMessage.textContent =
                    "AI is examining your repository and generating three reports...";

                let result = null;
                let completed = false;
                const maxAttempts = 270;

                for (let attempt = 0; attempt < maxAttempts; attempt++) {
                    await new Promise(resolve => setTimeout(resolve, 3000));

                    const statusResponse = await fetch(
                        `/.netlify/functions/analysis-status?jobId=${encodeURIComponent(jobId)}`,
                        {
                            headers: {
                                Authorization: `Bearer ${accessToken}`
                            }
                        }
                    );

                    const statusData = await statusResponse.json();

                    if (!statusResponse.ok || !statusData.success) {
                        throw new Error(
                            statusData.error || "Unable to check analysis progress."
                        );
                    }

                    const job = statusData.job;

                    if (job.status === "completed") {
                        result = job.result;
                        completed = true;
                        break;
                    }

                    if (job.status === "failed") {
                        throw new Error(job.error || "Repository analysis failed.");
                    }

                    statusMessage.textContent =
                        `AI analysis in progress... (${attempt + 1}/${maxAttempts})`;
                }

                if (!completed || !result) {
                    throw new Error(
                        "Analysis is taking longer than expected. Please check your history before retrying."
                    );
                }

                currentAnalysis = result;

                const saved = await saveAnalysisToSupabase(result, url);

                projectTitle.textContent = result.repository.name;
                projectDescription.textContent =
                    result.repository.description || "";

                const languageData = result.repository.languages;

                const languageCount = Array.isArray(languageData)
                    ? languageData.length
                    : typeof languageData === "string"
                        ? (languageData.trim()
                            ? languageData.split(",").length
                            : 0)
                        : Object.keys(languageData || {}).length;

                const fileCount = result.repository.totalFiles
                    ?? result.repository.files
                    ?? result.repository.analyzedSourceFiles
                    ?? 0;

                repoStats.innerHTML = `
                    <div class="stat-card">
                        <span>⭐ Stars</span>
                        <h3>${escapeHTML(result.repository.stars ?? 0)}</h3>
                    </div>
                    <div class="stat-card">
                        <span>🍴 Forks</span>
                        <h3>${escapeHTML(result.repository.forks ?? 0)}</h3>
                    </div>
                    <div class="stat-card">
                        <span>🧩 Languages</span>
                        <h3>${escapeHTML(languageCount)}</h3>
                    </div>
                    <div class="stat-card">
                        <span>📁 Files</span>
                        <h3>${escapeHTML(fileCount)}</h3>
                    </div>
                `;

                showDashboard("student");

                resultsSection.hidden = false;
                resultsSection.scrollIntoView({ behavior: "smooth" });

                statusMessage.textContent = saved
                    ? "AI repository analysis completed and saved successfully!"
                    : "Analysis completed, but saving to your account failed. Check the console.";

                statusMessage.style.color = saved ? "#46d6a0" : "#ff7777";

            } catch (error) {
                console.error("Analysis error:", error);
                statusMessage.textContent = error.message;
                statusMessage.style.color = "#ff7777";

            } finally {
                analyzeBtn.disabled = false;
                analyzeBtn.classList.remove("loading");
                analyzeBtn.textContent = "Analyze Project ↗";
            }
        });
    }
});