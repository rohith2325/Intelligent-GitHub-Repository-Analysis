// Apply saved Intelligent GitHub Repository Analysis accent color
const repoMindAccentColors = {
    red: "#e50914",
    blue: "#2563eb",
    purple: "#9333ea",
    green: "#16a34a",
    orange: "#ea580c",
    pink: "#db2777"
};

const savedRepoMindAccent =
    localStorage.getItem("repoMindAccentColor") || "red";

document.documentElement.style.setProperty(
    "--accent-color",
    repoMindAccentColors[savedRepoMindAccent] || repoMindAccentColors.red
);
const analyzeBtn = document.getElementById("analyzeBtn");
// GitHub Repository Search
const repositorySearch = document.getElementById("repositorySearch");
const searchRepositoriesBtn = document.getElementById("searchRepositoriesBtn");
const repositorySearchResults = document.getElementById("repositorySearchResults");

async function searchGitHubRepositories() {
    const query = repositorySearch.value.trim();

    if (query.length < 2) {
        repositorySearchResults.innerHTML =
            '<p class="repository-search-empty">Enter at least 2 characters to search.</p>';
        return;
    }

    if (!repoMindSupabase) {
        repositorySearchResults.innerHTML =
            '<p class="repository-search-empty">Please log in to search repositories.</p>';
        return;
    }

    searchRepositoriesBtn.disabled = true;
    searchRepositoriesBtn.textContent = "Searching...";

    repositorySearchResults.innerHTML =
        '<p class="repository-search-empty">Searching GitHub repositories...</p>';

    try {
        const { data: { session } } = await repoMindSupabase.auth.getSession();

        if (!session) {
            throw new Error("Please log in to search repositories.");
        }

        const response = await fetch(
            `/.netlify/functions/search-repositories?q=${encodeURIComponent(query)}`,
            {
                headers: {
                    Authorization: `Bearer ${session.access_token}`
                }
            }
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.error || "Repository search failed.");
        }

        if (!data.repositories || data.repositories.length === 0) {
            repositorySearchResults.innerHTML =
                '<p class="repository-search-empty">No repositories found. Try another search.</p>';
            return;
        }

        repositorySearchResults.innerHTML = data.repositories.map(repo => `
            <div class="repository-search-card">
                <div class="repository-search-info">
                    <h3>${escapeHTML(repo.fullName)}</h3>
                    <p>${escapeHTML(repo.description || "No description available.")}</p>
                    <div class="repository-search-meta">
                        <span>⭐ ${Number(repo.stars).toLocaleString()}</span>
                        <span>⑂ ${Number(repo.forks).toLocaleString()}</span>
                        <span>💻 ${escapeHTML(repo.language || "Not specified")}</span>
                    </div>
                </div>
                <button class="select-repository-btn"
                    data-repo-url="${escapeHTML(repo.url)}">
                    Analyze ↗
                </button>
            </div>
        `).join("");

    } catch (error) {
        repositorySearchResults.innerHTML =
            `<p class="repository-search-empty">${escapeHTML(error.message)}</p>`;
    } finally {
        searchRepositoriesBtn.disabled = false;
        searchRepositoriesBtn.textContent = "Search ↗";
    }
}

if (searchRepositoriesBtn) {
    searchRepositoriesBtn.addEventListener("click", searchGitHubRepositories);
}

if (repositorySearch) {
    repositorySearch.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            searchGitHubRepositories();
        }
    });
}

repositorySearchResults.addEventListener("click", event => {
    const button = event.target.closest(".select-repository-btn");

    if (!button) return;

    repoUrl.value = button.dataset.repoUrl;
    analyzeBtn.click();

    document.getElementById("analyzer").scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
});
const repoUrl = document.getElementById("repoUrl");
const statusMessage = document.getElementById("statusMessage");

const resultsSection = document.getElementById("results");
const projectTitle = document.getElementById("projectTitle");
const projectDescription = document.getElementById("projectDescription");
const repoStats = document.getElementById("repoStats");
const dashboardContent = document.getElementById("dashboardContent");

let currentAnalysis = null;

// Safely display repository information
function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

// Decode GitHub README content
function decodeReadme(content) {
    const binary = atob(content.replace(/\s/g, ""));
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    return new TextDecoder().decode(bytes);
}

// Fetch data from GitHub
async function analyzeRepository(url) {
    const parsedURL = new URL(url);

    if (parsedURL.hostname !== "github.com") {
        throw new Error("Please enter a valid github.com URL.");
    }

    const parts = parsedURL.pathname.split("/").filter(Boolean);

    if (parts.length !== 2) {
        throw new Error("Please enter a repository URL, not a profile or file URL.");
    }

    const [owner, repository] = parts;
    const repoName = repository.replace(/\.git$/i, "");

    const apiURL =
        `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}`;

    const headers = {
        Accept: "application/vnd.github+json"
    };

    const response = await fetch(apiURL, { headers });

    if (!response.ok) {
        if (response.status === 404) {
            throw new Error("Repository not found or it is private.");
        }

        if (response.status === 403) {
            throw new Error("GitHub API rate limit reached. Please try later.");
        }

        throw new Error("Unable to access this GitHub repository.");
    }

    const repo = await response.json();

    const [languagesResult, readmeResult, treeResult, commitsResult] =
        await Promise.allSettled([
            fetch(`${apiURL}/languages`, { headers }),
            fetch(`${apiURL}/readme`, { headers }),
            fetch(`${apiURL}/git/trees/${encodeURIComponent(repo.default_branch)}?recursive=1`, { headers }),
            fetch(`${apiURL}/commits?per_page=5`, { headers })
        ]);

    async function getJSON(result) {
        if (result.status !== "fulfilled" || !result.value.ok) {
            return null;
        }
        return result.value.json();
    }

    const languages = await getJSON(languagesResult);
    const readme = await getJSON(readmeResult);
    const tree = await getJSON(treeResult);
    const commits = await getJSON(commitsResult);

    let readmeText = "No README documentation was found.";

    if (readme && readme.content) {
        try {
            readmeText = decodeReadme(readme.content);
        } catch {
            readmeText = "README could not be decoded.";
        }
    }

    return {
        repo,
        languages: languages || {},
        readmeText,
        files: tree?.tree || [],
        commits: commits || [],
        treeTruncated: tree?.truncated || false
    };
}

// Display repository statistics
function displayStats(data) {
    const { repo, languages, files } = data;

    const languageCount = Object.keys(languages).length;

    repoStats.innerHTML = `
        <div class="stat-card">
            <span>⭐ Stars</span>
            <h3>${repo.stargazers_count}</h3>
        </div>
        <div class="stat-card">
            <span>🍴 Forks</span>
            <h3>${repo.forks_count}</h3>
        </div>
        <div class="stat-card">
            <span>🧩 Languages</span>
            <h3>${languageCount}</h3>
        </div>
        <div class="stat-card">
            <span>📁 Files</span>
            <h3>${files.length}</h3>
        </div>
    `;
}

// Display programming languages
function displayLanguages(languages) {
    const entries = Object.entries(languages);

    if (!entries.length) {
        return "<p>Language information unavailable.</p>";
    }

    return `
        <div class="language-list">
            ${entries.map(([name, bytes]) => `
                <span class="language-tag">
                    ${escapeHTML(name)} · ${bytes} bytes
                </span>
            `).join("")}
        </div>
    `;
}

// Display recent commits
function displayCommits(commits) {
    if (!commits.length) {
        return "<p>No recent commit information available.</p>";
    }

    return `
        <ul>
            ${commits.map(commit => `
                <li>
                    ${escapeHTML(commit.commit.message.split("\n")[0])}
                    — ${escapeHTML(commit.commit.author.name)}
                </li>
            `).join("")}
        </ul>
    `;
}

// Build a file structure list
function displayFiles(files) {
    if (!files.length) {
        return "File structure unavailable.";
    }

    return files.slice(0, 150).map(file => {
        const icon = file.type === "tree" ? "📁" : "📄";
        return `${icon} ${escapeHTML(file.path)}`;
    }).join("<br>");
}

// Generate the Students report
function studentReport(data) {
    const { repo, languages, files, readmeText } = data;

    const paths = files.map(file => file.path.toLowerCase());

    const hasFile = name =>
        paths.some(path => path.endsWith(name.toLowerCase()));

    const hasFolder = name =>
        paths.some(path => path.startsWith(name.toLowerCase() + "/"));

    const hasTests = paths.some(path =>
        /(^|\/)(__tests__|tests?|spec)(\/|$)|\.(test|spec)\./i.test(path)
    );

    const hasReadme = !readmeText.startsWith("No README");

    const architecture = [];

    if (hasFolder("camera"))
        architecture.push(["Camera Layer", "Captures and manages input from the webcam."]);

    if (hasFolder("vision"))
        architecture.push(["Vision Layer", "Handles computer vision models and inference."]);

    if (hasFolder("utils"))
        architecture.push(["Utility Layer", "Contains reusable configuration and helper components."]);

    if (hasFolder("tests"))
        architecture.push(["Testing Layer", "Contains automated tests for project functionality."]);

    if (hasFile("main.py"))
        architecture.push(["Application Entry Point", "Starts the main application workflow."]);

    const strengths = [];

    if (hasReadme) strengths.push("Project includes README documentation.");
    if (hasTests) strengths.push("Automated test files are present.");
    if (hasFolder("vision")) strengths.push("Computer vision functionality is organized into a dedicated module.");
    if (hasFolder("camera")) strengths.push("Camera functionality has a dedicated module.");
    if (hasFile("requirements.txt")) strengths.push("Dependencies are documented in requirements.txt.");
    if (hasFile("pyproject.toml")) strengths.push("Project configuration is available.");

    const limitations = [];

    if (!hasReadme) limitations.push("README documentation is missing.");
    if (!hasTests) limitations.push("No recognizable automated test files were found.");
    if (!hasFile("requirements.txt") && !hasFile("package.json"))
        limitations.push("A familiar dependency manifest was not detected.");

    limitations.push("Actual runtime performance has not been measured.");
    limitations.push("Source code has not yet undergone a complete AI review.");

    const interviewQuestions = [
        "Explain the overall architecture of this project.",
        "Why did you choose these technologies?",
        "How does the application process its input?",
        "What were the biggest technical challenges?",
        "How would you improve performance and scalability?",
        "What are the current limitations of your project?"
    ];

    return `
        <div class="report-card">
            <h3>🎓 Project Overview</h3>
            <p>${escapeHTML(repo.description || "No description available.")}</p>
            <p><strong>Repository:</strong> ${escapeHTML(repo.full_name)}</p>
            <p><strong>Owner:</strong> ${escapeHTML(repo.owner.login)}</p>
            <p><strong>Default branch:</strong> ${escapeHTML(repo.default_branch)}</p>
            <p><strong>Created:</strong> ${new Date(repo.created_at).toLocaleDateString()}</p>
        </div>

        <div class="report-card">
            <h3>🏗️ Project Architecture</h3>
            ${architecture.map(([name, description]) => `
                <div style="padding:12px 0;border-bottom:1px solid #292d3c">
                    <strong>${escapeHTML(name)}</strong>
                    <p>${escapeHTML(description)}</p>
                </div>
            `).join("")}
            <p class="report-note">Architecture inferred from repository files and folder names. Verify against the source code.</p>
        </div>

        <div class="report-card">
            <h3>🛠 Technology Stack</h3>
            ${displayLanguages(languages)}
            <p class="report-note">
                Libraries identified in README: ${escapeHTML(
                    (readmeText.match(/## Technologies([\s\S]*?)(?=##|$)/i)?.[1] || "See project documentation.")
                    .replace(/[#*\-\n]/g, " ").slice(0, 500)
                )}
            </p>
        </div>

        <div class="report-card">
            <h3>📂 Project Structure</h3>
            <div class="file-list">${displayFiles(files)}</div>
        </div>

        <div class="report-card">
            <h3>✅ Project Strengths</h3>
            <ul>${strengths.map(item => `<li>${escapeHTML(item)}</li>`).join("")}</ul>
        </div>

        <div class="report-card">
            <h3>⚠️ Project Limitations</h3>
            <ul>${limitations.map(item => `<li>${escapeHTML(item)}</li>`).join("")}</ul>
        </div>

        <div class="report-card">
            <h3>🎯 Interview Preparation</h3>
            <ul>${interviewQuestions.map(item => `<li>${escapeHTML(item)}</li>`).join("")}</ul>
        </div>

        <div class="report-card">
            <h3>📖 Project Documentation</h3>
            <p>${escapeHTML(readmeText.slice(0, 3500))}</p>
        </div>
    `;
}

// Generate the Developers report
function developerReport(data) {
    const { languages, files, repo, readmeText } = data;

    const hasReadme = !readmeText.startsWith("No README");
    const hasTests = files.some(file =>
        /(^|\/)(__tests__|tests?|spec)(\/|$)|\.(test|spec)\./i.test(file.path)
    );
    const hasConfig = files.some(file =>
        /(^|\/)(package\.json|pyproject\.toml|requirements\.txt|pom\.xml|cargo\.toml|go\.mod)$/i.test(file.path)
    );

    const suggestions = [];

    if (!hasReadme) suggestions.push("Add a detailed README with setup and usage instructions.");
    if (!hasTests) suggestions.push("Add automated tests to verify important functionality.");
    if (!hasConfig) suggestions.push("Review dependency and project configuration files.");
    if (repo.stargazers_count === 0) suggestions.push("Consider improving project documentation and discoverability.");

    suggestions.push("Review input validation and error handling.");
    suggestions.push("Check dependency versions and security advisories.");
    suggestions.push("Consider CI/CD automation for future releases.");

    return `
        <div class="report-card">
            <h3>💻 Technical Overview</h3>
            <p><strong>Detected languages:</strong> ${Object.keys(languages).length}</p>
            <p><strong>Repository files:</strong> ${files.length}</p>
            <p><strong>Configuration detected:</strong> ${hasConfig ? "Yes" : "Not detected"}</p>
            <p><strong>Possible test files:</strong> ${hasTests ? "Found" : "Not found by filename"}</p>
        </div>

        <div class="report-card">
            <h3>🚀 Improvement Opportunities</h3>
            <ul>
                ${suggestions.map(item => `<li>${escapeHTML(item)}</li>`).join("")}
            </ul>
        </div>

        <div class="report-card">
            <h3>🧰 Technology Stack</h3>
            ${displayLanguages(languages)}
        </div>
    `;
}

// Generate the Recruiters report
function recruiterReport(data) {
    const { repo, languages, files, commits } = data;

    const evidence = [
        `${Object.keys(languages).length} programming language(s) detected.`,
        `${files.length} repository file and folder entries retrieved.`,
        `${commits.length} recent commit record(s) retrieved.`,
        repo.description ? "Repository description is available." : "Repository description is missing."
    ];

    const limitations = [
        "Repository contents do not prove individual ownership of every contribution.",
        "A full code-quality, security or testing audit has not been performed.",
        "GitHub activity alone cannot establish a candidate's overall skill level."
    ];

    return `
        <div class="report-card">
            <h3>💼 Technical Project Evidence</h3>
            <ul>
                ${evidence.map(item => `<li>${escapeHTML(item)}</li>`).join("")}
            </ul>
        </div>

        <div class="report-card">
            <h3>📊 Skills Indicated by Repository</h3>
            ${displayLanguages(languages)}
        </div>

        <div class="report-card">
            <h3>📝 Recent Development Activity</h3>
            ${displayCommits(commits)}
        </div>

        <div class="report-card">
            <h3>⚠️ Evaluation Limitations</h3>
            <ul>
                ${limitations.map(item => `<li>${escapeHTML(item)}</li>`).join("")}
            </ul>
        </div>

        <div class="report-card">
            <h3>🎯 Suggested Interview Questions</h3>
            <ul>
                <li>Explain the architecture of this project.</li>
                <li>What was your individual contribution?</li>
                <li>What technical challenges did you face?</li>
                <li>How would you improve its scalability?</li>
            </ul>
        </div>
    `;
}

// Switch between the three dashboards
function showDashboard(role) {
    if (!currentAnalysis) return;

    document.querySelectorAll(".tab-btn").forEach(button => {
        button.classList.toggle("active", button.dataset.role === role);
    });

    const reports = currentAnalysis.analysis;

    const report = reports[role];

    if (!report) {
        dashboardContent.textContent = "This report is unavailable.";
        return;
    }

    // Safely display Gemini's Markdown as text for now.
    dashboardContent.innerHTML = `
        <div class="report-card">
            <h3>${role === "student" ? "🎓 Student Report" :
                role === "developer" ? "💻 Developer Report" :
                "💼 Recruiter Report"}</h3>
            <div class="ai-report">${escapeHTML(report).replace(/\n/g, "<br>")}</div>
        </div>
    `;
}

document.querySelectorAll(".tab-btn").forEach(button => {
    button.addEventListener("click", () => {
        showDashboard(button.dataset.role);
    });
});

// Analyze button — Background Gemini analysis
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
            await repoMindSupabase.auth.getSession();

        if (sessionError || !sessionData.session) {
            throw new Error("Please log in before analyzing a repository.");
        }

        const accessToken = sessionData.session.access_token;
        const headers = {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${accessToken}`
        };

        // Step 1: Create the job.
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

        // Step 2: Start the background function.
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

        // Step 3: Check job status until it finishes.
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
                    method: "GET",
                    headers: {
                        "Authorization": `Bearer ${accessToken}`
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

        // Step 4: Save reports using your existing Supabase function.
        currentAnalysis = result;
        await saveAnalysisToSupabase(result, url);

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
                <h3>${result.repository.stars ?? 0}</h3>
            </div>
            <div class="stat-card">
                <span>🍴 Forks</span>
                <h3>${result.repository.forks ?? 0}</h3>
            </div>
            <div class="stat-card">
                <span>🧩 Languages</span>
                <h3>${languageCount}</h3>
            </div>
            <div class="stat-card">
                <span>📁 Files</span>
                <h3>${fileCount}</h3>
            </div>
        `;

        showDashboard("student");

        resultsSection.hidden = false;
        resultsSection.scrollIntoView({ behavior: "smooth" });

        statusMessage.textContent =
            "AI repository analysis completed successfully!";
        statusMessage.style.color = "#46d6a0";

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

// ==========================================
// RepoMind AI - Supabase Authentication
// ==========================================

const repoMindSupabase = window.supabase.createClient(
    window.SUPABASE_CONFIG.url,
    window.SUPABASE_CONFIG.publishableKey
);

const authModal = document.getElementById("authModal");
const authForm = document.getElementById("authForm");
const authTitle = document.getElementById("authTitle");
const authDescription = document.getElementById("authDescription");
const authName = document.getElementById("authName");
const authEmail = document.getElementById("authEmail");
const authPassword = document.getElementById("authPassword");
const togglePassword = document.getElementById("togglePassword");

togglePassword.addEventListener("click", () => {
    const isHidden = authPassword.type === "password";

    authPassword.type = isHidden ? "text" : "password";
    togglePassword.setAttribute(
    "aria-label",
    isHidden ? "Hide password" : "Show password"
);
});
const authSubmit = document.getElementById("authSubmit");
const authMessage = document.getElementById("authMessage");

let authMode = "login";

function openAuthModal(mode) {
    authMode = mode;

    authTitle.textContent =
        mode === "signup" ? "Create Account" : "Welcome Back";

    authDescription.textContent =
        mode === "signup"
            ? "Create your RepoMind AI account."
            : "Sign in to your RepoMind AI account.";

    authName.hidden = mode !== "signup";
    authName.required = mode === "signup";

    authSubmit.textContent =
        mode === "signup" ? "Create Account" : "Login";

    authMessage.textContent = "";
    authForm.reset();
    authModal.hidden = false;
}

document.getElementById("loginBtn").addEventListener("click", () => {
    openAuthModal("login");
});

document.getElementById("signupBtn").addEventListener("click", () => {
    openAuthModal("signup");
});

document.getElementById("closeAuth").addEventListener("click", () => {
    authModal.hidden = true;
});

authForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    authSubmit.disabled = true;
    authMessage.textContent = "Please wait...";

    const email = authEmail.value.trim();
    const password = authPassword.value;

    try {
        let result;

        if (authMode === "signup") {
            result = await repoMindSupabase.auth.signUp({
                email,
                password,
                options: {
                    data: {
                        full_name: authName.value.trim()
                    }
                }
            });
        } else {
            result = await repoMindSupabase.auth.signInWithPassword({
                email,
                password
            });
        }

        if (result.error) {
            throw result.error;
        }

        if (authMode === "signup" && !result.data.session) {
            authMessage.textContent =
                "Account created! Check your email to confirm your account.";
        } else {
            authMessage.textContent =
                "Authentication successful!";
            setTimeout(() => {
                authModal.hidden = true;
            }, 1000);
        }

    } catch (error) {
        authMessage.textContent = error.message;
    } finally {
        authSubmit.disabled = false;
    }
});

async function updateAuthUI() {
    const { data } = await repoMindSupabase.auth.getSession();
    const session = data.session;

    const loginButton = document.getElementById("loginBtn");
    const signupButton = document.getElementById("signupBtn");

    const userProfile = document.getElementById("userProfile");
    const userAvatar = document.getElementById("userAvatar");
    const userDisplayName = document.getElementById("userDisplayName");

    if (session) {
        const user = session.user;

        const name =
            user.user_metadata?.full_name ||
            user.email?.split("@")[0] ||
            "User";

        userAvatar.textContent = name.trim().charAt(0).toUpperCase();
        userDisplayName.textContent = name;
        userProfile.hidden = false;

        loginButton.hidden = true;
        signupButton.textContent = "Sign Out";

        signupButton.onclick = async () => {
            await repoMindSupabase.auth.signOut();
            location.reload();
        };
    } else {
        userProfile.hidden = true;
        loginButton.hidden = false;

        signupButton.textContent = "Sign Up ↗";
        signupButton.onclick = () => openAuthModal("signup");
    }
}

repoMindSupabase.auth.onAuthStateChange(() => {
    updateAuthUI();
});

updateAuthUI();

// ==========================================
// Save Repository Analysis to Supabase
// ==========================================

async function saveAnalysisToSupabase(result, githubUrl) {
    try {
        const { data: userData, error: userError } =
            await repoMindSupabase.auth.getUser();

        if (userError || !userData.user) {
            statusMessage.textContent =
                "Analysis completed. Login to save your report.";
            return;
        }

        const userId = userData.user.id;

        const parts = new URL(githubUrl).pathname
            .split("/")
            .filter(Boolean);

        const fullName = `${parts[0]}/${parts[1].replace(/\.git$/i, "")}`;

        // Save repository
        const { data: repository, error: repoError } =
            await repoMindSupabase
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

        // Save analysis record
        const { data: analysis, error: analysisError } =
            await repoMindSupabase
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

        // Save all three reports
        const reports = ["student", "developer", "recruiter"].map(role => ({
            user_id: userId,
            analysis_id: analysis.id,
            report_type: role,
            content: result.analysis[role]
        }));

        const { error: reportsError } =
            await repoMindSupabase
                .from("reports")
                .insert(reports);

        if (reportsError) throw reportsError;

        statusMessage.textContent =
            "Analysis completed and saved to your account!";

    } catch (error) {
        console.error("Database save error:", error);
        statusMessage.textContent =
            "Analysis completed, but saving failed: " + error.message;
    }
}

// ==========================================
// RepoMind AI - Analysis History
// ==========================================

async function clearAnalysisHistory() {
    const confirmed = window.confirm(
        "Are you sure you want to permanently delete all your saved analyses and reports? This cannot be undone."
    );

    if (!confirmed) return;

    const clearButton = document.getElementById("clearHistoryBtn");
    const historyContent = document.getElementById("historyContent");

    try {
        clearButton.disabled = true;
        clearButton.textContent = "Clearing...";

        const { data: userData, error: userError } =
            await repoMindSupabase.auth.getUser();

        if (userError || !userData.user) {
            throw new Error("Please log in first.");
        }

        const userId = userData.user.id;

        // Get this user's analysis IDs.
        const { data: analyses, error: fetchError } =
            await repoMindSupabase
                .from("analyses")
                .select("id")
                .eq("user_id", userId);

        if (fetchError) throw fetchError;

        const analysisIds = (analyses || []).map(item => item.id);

        if (analysisIds.length > 0) {
            // Delete associated reports first.
            const { error: reportsError } =
                await repoMindSupabase
                    .from("reports")
                    .delete()
                    .eq("user_id", userId)
                    .in("analysis_id", analysisIds);

            if (reportsError) throw reportsError;

            // Delete associated history events.
            const { error: historyError } =
                await repoMindSupabase
                    .from("analysis_history")
                    .delete()
                    .eq("user_id", userId)
                    .in("analysis_id", analysisIds);

            if (historyError) throw historyError;

            // Finally, delete the analyses.
            const { error: analysesError } =
                await repoMindSupabase
                    .from("analyses")
                    .delete()
                    .eq("user_id", userId)
                    .in("id", analysisIds);

            if (analysesError) throw analysesError;
        }

        alert("Your analysis history has been cleared successfully!");
        await loadAnalysisHistory();

    } catch (error) {
        console.error("Clear history error:", error);
        alert("Unable to clear history: " + error.message);

        if (clearButton) {
            clearButton.disabled = false;
            clearButton.textContent = "🗑 Clear History";
        }
    }
}

async function loadAnalysisHistory(authenticatedUserId = null) {
    const historyContent = document.getElementById("historyContent");

    historyContent.innerHTML = "<p>Loading your analysis history...</p>";

    try {
        let userId = authenticatedUserId;

        if (!userId) {
            const { data: userData, error: userError } =
                await repoMindSupabase.auth.getUser();

            if (userError || !userData.user) {
                historyContent.innerHTML =
                    "<p>Please login to view your saved analyses.</p>";
                return;
            }

            userId = userData.user.id;
        }

        const { data, error } = await repoMindSupabase
            .from("analyses")
            .select(`
                id,
                status,
                created_at,
                repositories (
                    full_name,
                    github_url,
                    description,
                    stars,
                    forks
                ),
                reports (
                    report_type,
                    content
                )
            `)
            .eq("user_id", userId)
            .order("created_at", { ascending: false });

        if (error) throw error;

        if (!data || data.length === 0) {
            historyContent.innerHTML =
                "<p>No saved analyses yet. Analyze a GitHub repository first!</p>";
            return;
        }

        historyContent.innerHTML = `
            <div class="history-actions">
                <button id="clearHistoryBtn"
                    class="clear-history-btn"
                    onclick="clearAnalysisHistory()">
                    🗑 Clear History
                </button>
            </div>

            ${data.map(item => `
                <article class="history-card">
                    <h3>${escapeHTML(item.repositories?.full_name || "Unknown repository")}</h3>
                    <p>${escapeHTML(item.repositories?.description || "No description")}</p>
                    <p class="history-date">
                        ${new Date(item.created_at).toLocaleString()}
                    </p>
                    <span class="history-status">
                        ${escapeHTML(item.status)}
                    </span>
                    <button class="history-open-btn"
                        data-history-id="${escapeHTML(item.id)}">
                        Open Reports ↗
                    </button>
                </article>
            `).join("")}
        `;

        historyContent.querySelectorAll(".history-open-btn")
            .forEach(button => {
                button.addEventListener("click", () => {
                    const selected = data.find(
                        item => item.id === button.dataset.historyId
                    );

                    if (!selected) return;

                    const savedReports = {};

                    selected.reports?.forEach(report => {
                        savedReports[report.report_type] = report.content;
                    });

                    currentAnalysis = {
                        analysis: savedReports,
                        repository: {
                            name: selected.repositories?.full_name || "Saved Repository",
                            description: selected.repositories?.description || "",
                            stars: selected.repositories?.stars || 0,
                            forks: selected.repositories?.forks || 0,
                            languages: "Previously analyzed",
                            files: "Previously analyzed"
                        }
                    };

                    projectTitle.textContent =
                        currentAnalysis.repository.name;

                    projectDescription.textContent =
                        currentAnalysis.repository.description;

                    repoStats.innerHTML = `
                        <div class="stat-card">
                            <span>⭐ Stars</span>
                            <h3>${currentAnalysis.repository.stars}</h3>
                        </div>
                        <div class="stat-card">
                            <span>🍴 Forks</span>
                            <h3>${currentAnalysis.repository.forks}</h3>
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
                    showDashboard("student");

                    resultsSection.scrollIntoView({
                        behavior: "smooth"
                    });
                });
            });

    } catch (error) {
        console.error("History loading error:", error);
        historyContent.innerHTML =
            `<p>Unable to load history: ${escapeHTML(error.message)}</p>`;
    }
}

// Load history when authentication changes
repoMindSupabase.auth.onAuthStateChange((event, session) => {
    setTimeout(() => {
        if (session?.user?.id) {
            loadAnalysisHistory(session.user.id);
        } else {
            document.getElementById("historyContent").innerHTML =
                "<p>Login to view your saved analyses.</p>";
        }
    }, 0);
});

// Load history for an existing session
loadAnalysisHistory();

// Sidebar active navigation
const sidebarLinks = document.querySelectorAll(".sidebar-menu a");

sidebarLinks.forEach(link => {
    link.addEventListener("click", () => {
        sidebarLinks.forEach(item => item.classList.remove("active"));
        link.classList.add("active");
    });
});

// Download current report as PDF
const downloadReportBtn = document.getElementById("downloadReportBtn");

downloadReportBtn.addEventListener("click", () => {
    if (!currentAnalysis) {
        alert("Please analyze a repository first.");
        return;
    }

    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF();

    const reportContent = document.getElementById("dashboardContent").innerText;
    const projectName = document.getElementById("projectTitle").innerText;

    const activeTab = document.querySelector(".tab-btn.active");
    const reportType = activeTab
        ? activeTab.dataset.role
        : "student";

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(20);
    pdf.text("RepoMind AI", 15, 20);

    pdf.setFontSize(14);
    pdf.text(projectName, 15, 32);

    pdf.setFontSize(11);
    pdf.setFont("helvetica", "normal");

    const heading = reportType.toUpperCase() + " REPORT";
    pdf.text(heading, 15, 42);

    const lines = pdf.splitTextToSize(reportContent, 180);

    let y = 55;

    lines.forEach(line => {
        if (y > 280) {
            pdf.addPage();
            y = 20;
        }

        pdf.text(line, 15, y);
        y += 7;
    });

    pdf.save(`Intelligent-GitHub-Repository-Analysis-${reportType}-Report.pdf`);
});

// Search analysis history
const historySearch = document.getElementById("historySearch");

historySearch.addEventListener("input", () => {
    const searchTerm = historySearch.value.toLowerCase().trim();

    const historyCards = document.querySelectorAll(
        "#historyContent .history-card"
    );

    historyCards.forEach(card => {
        const repositoryName = card.textContent.toLowerCase();

        card.style.display = repositoryName.includes(searchTerm)
            ? ""
            : "none";
    });
});

// Always start at the Home section after refresh
if ("scrollRestoration" in history) {
    history.scrollRestoration = "manual";
}

window.addEventListener("load", () => {
    window.scrollTo(0, 0);
});