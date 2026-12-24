export default async (request) => {
    let jobId;
    let userId;
    let accessToken;

    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY;
    const groqKey = process.env.GROQ_API_KEY?.trim();
    const githubToken = process.env.GITHUB_TOKEN;

    async function readJsonResponse(response, service) {
        const text = await response.text();

        if (!text.trim()) {
            throw new Error(
                `${service} returned an empty response (HTTP ${response.status}).`
            );
        }

        try {
            return JSON.parse(text);
        } catch {
            console.error(`${service} returned invalid JSON:`, text.slice(0, 500));
            throw new Error(`${service} returned an invalid JSON response.`);
        }
    }

    async function updateJob(values) {
        const response = await fetch(
            `${supabaseUrl}/rest/v1/analysis_jobs?id=eq.${jobId}&user_id=eq.${userId}`,
            {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    "apikey": supabaseKey,
                    "Authorization": `Bearer ${accessToken}`,
                    "Prefer": "return=minimal"
                },
                body: JSON.stringify({
                    ...values,
                    updated_at: new Date().toISOString()
                })
            }
        );

        if (!response.ok) {
            throw new Error("Unable to update analysis job.");
        }
    }

    try {
        const body = await request.json();

        jobId = body.jobId;
        userId = body.userId;
        accessToken = request.headers.get("Authorization")
            ?.replace(/^Bearer\s+/i, "");
        const repoUrl = body.repoUrl;

        if (!jobId || !userId || !accessToken || !repoUrl) {
            throw new Error("Missing analysis job information.");
        }

        if (!supabaseUrl || !supabaseKey || !groqKey || !githubToken) {
            throw new Error("A required backend environment variable is missing.");
        }

        const authResponse = await fetch(
            `${supabaseUrl}/auth/v1/user`,
            {
                headers: {
                    "apikey": supabaseKey,
                    "Authorization": `Bearer ${accessToken}`
                }
            }
        );

        const authText = await authResponse.text();

        if (!authResponse.ok) {
            console.error("Supabase authentication failed:", authResponse.status, authText);
            throw new Error("User authentication expired. Please log in again.");
        }

        let user;

        try {
            user = JSON.parse(authText);
        } catch (error) {
            console.error("Invalid Supabase user response:", authText);
            throw new Error("Supabase returned an invalid authentication response.");
        }

        if (!user || !user.id) {
            throw new Error("Supabase user information is missing.");
        }

        if (user.id !== userId) {
            throw new Error("Analysis job authentication failed.");
        }

        await updateJob({ status: "processing", error: null });

        const parsedUrl = new URL(repoUrl);

        if (parsedUrl.hostname !== "github.com") {
            throw new Error("Invalid GitHub repository URL.");
        }

        const parts = parsedUrl.pathname.split("/").filter(Boolean);

        if (parts.length !== 2) {
            throw new Error("Please provide a valid repository URL.");
        }

        const [owner, repository] = parts;
        const repoName = repository.replace(/\.git$/i, "");

        const base = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}`;

        const githubHeaders = {
            Accept: "application/vnd.github+json",
            "User-Agent": "RepoMind-AI",
            Authorization: `Bearer ${githubToken}`
        };

        async function githubFetch(url) {
            const response = await fetch(url, {
                headers: githubHeaders
            });

            if (!response.ok) {
                const errorText = await response.text();

                console.error(
                    "GitHub API error:",
                    response.status,
                    errorText.slice(0, 500)
                );

                if (response.status === 404) {
                    throw new Error("Repository not found or is private.");
                }

                if (response.status === 403) {
                    throw new Error("GitHub API rate limit reached.");
                }

                throw new Error(`GitHub API error (${response.status}).`);
            }

            return readJsonResponse(response, "GitHub API");
        }

        // Collect repository evidence.
        const repo = await githubFetch(base);

        const [languages, readmeResponse, treeData] =
            await Promise.all([
                githubFetch(`${base}/languages`),
                fetch(`${base}/readme`, {
                    headers: githubHeaders
                }),
                githubFetch(
                    `${base}/git/trees/${encodeURIComponent(repo.default_branch)}?recursive=1`
                )
            ]);

        let readme = "";

        if (readmeResponse.ok) {
            const readmeData = await readJsonResponse(
            readmeResponse,
            "GitHub README API"
        );

            if (readmeData.content) {
                readme = Buffer.from(
                    readmeData.content,
                    "base64"
                ).toString("utf-8").slice(0, 1500);
            }
        }

        const files = treeData.tree || [];

        const extensions = [
            ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs",
            ".py", ".java", ".cpp", ".c", ".h", ".hpp",
            ".html", ".css", ".scss", ".php", ".go", ".rs", ".rb",
            ".json", ".yaml", ".yml", ".toml", ".sql", ".sh"
        ];

        const ignoredDirs = new Set([
            "node_modules", ".git", "dist", "build",
            "coverage", "vendor", "venv", ".venv",
            "__pycache__", "target"
        ]);

        function getFilePriority(file) {
            const path = file.path.toLowerCase();
            const name = path.split("/").pop();

            if ([
                "package.json", "requirements.txt",
                "pyproject.toml", "pom.xml",
                "cargo.toml", "go.mod", "dockerfile"
            ].includes(name)) return 0;

            if (/(^|\/)(main|index|app|server)\.(js|jsx|ts|tsx|py|java)$/.test(path)) {
                return 1;
            }

            if (/(router|routes|controller|api)/.test(path)) return 2;
            if (/(service|logic|model|schema|database)/.test(path)) return 3;
            if (/(test|spec)/.test(path)) return 4;

            return 5;
        }

        const candidates = files
            .filter(file => {
                const pathParts = file.path.toLowerCase().split("/");
                const name = pathParts[pathParts.length - 1];

                return (
                    file.type === "blob" &&
                    typeof file.size === "number" &&
                    file.size < 60000 &&
                    extensions.some(ext => name.endsWith(ext)) &&
                    !pathParts.some(part => ignoredDirs.has(part)) &&
                    !name.endsWith(".min.js") &&
                    !name.endsWith(".lock")
                );
            })
            .sort((a, b) =>
                getFilePriority(a) - getFilePriority(b)
            )
            .slice(0, 6);

        const sourceFiles = await Promise.all(
            candidates.map(async file => {
                try {
                    const data = await githubFetch(
                        `${base}/contents/${file.path
                            .split("/")
                            .map(encodeURIComponent)
                            .join("/")}`
                    );

                    const priority = getFilePriority(file);

                    return {
                        path: file.path,
                        category: priority <= 0
                            ? "configuration"
                            : priority === 1
                                ? "entry-point"
                                : priority === 2
                                    ? "api"
                                    : priority === 3
                                        ? "core-logic"
                                        : priority === 4
                                            ? "test"
                                            : "source",
                        size: file.size,
                        content: Buffer.from(
                            data.content || "",
                            "base64"
                        ).toString("utf-8").slice(0, 1200)
                    };
                } catch (error) {
                    console.error(
                        `Could not fetch ${file.path}:`,
                        error.message
                    );
                    return null;
                }
            })
        );

        const usableFiles = sourceFiles.filter(Boolean);

        const fileSummary = {
            totalFiles: files.filter(file =>
                file.type === "blob"
            ).length,
            sourceFiles: usableFiles.length,
            categories: {
                configuration: usableFiles.filter(f =>
                    f.category === "configuration"
                ).length,
                entryPoints: usableFiles.filter(f =>
                    f.category === "entry-point"
                ).length,
                api: usableFiles.filter(f =>
                    f.category === "api"
                ).length,
                coreLogic: usableFiles.filter(f =>
                    f.category === "core-logic"
                ).length,
                tests: usableFiles.filter(f =>
                    f.category === "test"
                ).length
            }
        };

        const evidence = {
            repository: {
                name: repo.full_name,
                description: repo.description,
                stars: repo.stargazers_count,
                forks: repo.forks_count,
                defaultBranch: repo.default_branch,
                createdAt: repo.created_at,
                updatedAt: repo.updated_at
            },
            languages,
            readme,
            fileTree: files.slice(0, 35).map(file => file.path),
            fileSummary,
            sourceFiles: usableFiles
        };

        const prompts = {
student: [
    `Explain the project's purpose and architecture.

Include:
1. What the project does.
2. Main technologies used.
3. Three important files and their responsibilities.
4. Basic application workflow.

Use verified repository evidence.
Use short bullet points.
Do not use tables.
Limit your response to approximately 180 words.`,

    `Explain the technologies, file structure, and main workflow.

Use actual file names.
Describe the important modules.
Explain how the application works step by step.
Use concise bullet points.
Limit your response to approximately 200 words.`,

    `Explain the project's strengths, limitations, and learning outcomes.

Include 5 interview questions with short answers.
Use only verified repository evidence.
Use concise bullet points.
Limit your response to approximately 200 words.`
],
            developer: [
    `Analyze the project's code quality and security.

Include:
1. Two or three important code-quality observations.
2. Verified bugs or possible risks.
3. Security concerns supported by repository evidence.
4. Three practical improvements.

Use actual file names.
Use concise bullet points.
Do not use tables.
Limit your response to approximately 200 words.
Do not claim the entire repository was audited.`,

    `Analyze performance, architecture, dependencies, and testing evidence.

Use actual file names.
Give three practical, prioritized improvements.
Use concise bullet points.
Limit your response to approximately 200 words.
Do not repeat Part 1.`
],
        recruiter: [
    `Write a complete recruiter-facing project overview.

Include these sections:
1. Project Overview: Explain the project's purpose and real-world use.
2. Technology Stack: Identify verified languages, frameworks, libraries, and tools.
3. Architecture: Explain the application structure and how its major components interact.
4. Project Complexity: Describe the technical work demonstrated, based only on repository evidence.
5. Key Features: Explain the important implemented features.

Use actual file names and repository evidence.
Explain what is verified and what cannot be verified.
Write approximately 250-300 words.
Do not make hiring decisions or infer the developer's skill level.`,

    `Explain testing and documentation evidence.
Include 5 practical interview questions with expected-answer points.
Distinguish verified evidence from missing evidence.
Do not make hiring decisions.`
]
        };

        async function generateReportPart(role, part) {
            const rolePrompts = prompts[role];

            if (!rolePrompts || !rolePrompts[part - 1]) {
                throw new Error(`Missing prompt for ${role} report part ${part}.`);
            }

            const messages = [{
                role: "user",
                content: `
You are Intelligent GitHub Repository Analysis, an expert software repository analyzer.

Analyze only the repository evidence supplied below.
Never invent technologies, files, bugs, tests, or features.
Use actual file names and code evidence.
If evidence is insufficient, say "Not verified".

Generate PART ${part} of the ${role.toUpperCase()} REPORT.

${rolePrompts[part - 1]}

Write detailed, specific, professional content.
Avoid generic statements and repeated information.
Do not generate other report sections.

REPOSITORY EVIDENCE:
${JSON.stringify(evidence)}
`
            }];

            let groqResponse;

            for (let attempt = 1; attempt <= 4; attempt++) {
                groqResponse = await fetch(
                    "https://api.groq.com/openai/v1/chat/completions",
                    {
                        method: "POST",
                        headers: {
                            "Authorization": `Bearer ${groqKey}`,
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify({
                            model: "openai/gpt-oss-20b",
                            messages,
                            temperature: 0.2,
                            max_completion_tokens:
                                role === "recruiter" && part === 1 ? 1800 :
                                role === "recruiter" && part === 2 ? 1600 :
                                1200,
                            reasoning_effort: "low",
                            include_reasoning: false
                        }),
                        signal: AbortSignal.timeout(120000)
                    }
                );

                if (groqResponse.status !== 429) break;

                if (attempt === 4) break;

                const retryAfter = Number(
                    groqResponse.headers.get("Retry-After")
                );

                const delay = Number.isFinite(retryAfter) && retryAfter > 0
                    ? retryAfter * 1000
                    : 15000;

                if (delay > 300000) {
                    throw new Error(
                        "Groq rate limit requires a longer wait. Please try again later."
                    );
                }

                console.log(`Groq rate limited. Retrying in ${delay / 1000} seconds.`);
                await new Promise(resolve => setTimeout(resolve, delay));


            }

            if (!groqResponse) {
                throw new Error("Groq did not return a response.");
            }

            const groqData = await readJsonResponse(
                groqResponse,
                "Groq AI API"
            );
            if (!groqResponse.ok) {
                throw new Error(
                    groqData?.error?.message || "Groq request failed."
                );
            }

            const choice = groqData.choices?.[0];
            const report = choice?.message?.content?.trim() || "";
            const finishReason = choice?.finish_reason;

            console.log(`${role} part ${part} finish reason:`, finishReason);

            if (!report || finishReason === "length") {
                throw new Error(`${role} report part ${part} is incomplete.`);
            }

            return report;
        }

        async function waitBetweenParts() {
            await new Promise(resolve => setTimeout(resolve, 2000));
        }

        console.log("Generating Student Report - Part 1...");
        const studentPart1 = await generateReportPart("student", 1);
        await waitBetweenParts();

        console.log("Generating Student Report - Part 2...");
        const studentPart2 = await generateReportPart("student", 2);
        await waitBetweenParts();

        console.log("Generating Student Report - Part 3...");
        const studentPart3 = await generateReportPart("student", 3);
        await waitBetweenParts();

        console.log("Generating Developer Report - Part 1...");
        const developerPart1 = await generateReportPart("developer", 1);
        await waitBetweenParts();

        console.log("Generating Developer Report - Part 2...");
        const developerPart2 = await generateReportPart("developer", 2);
        await waitBetweenParts();

        console.log("Generating Recruiter Report - Part 1...");
        const recruiterPart1 = await generateReportPart("recruiter", 1);
        await waitBetweenParts();

        console.log("Generating Recruiter Report - Part 2...");
        const recruiterPart2 = await generateReportPart("recruiter", 2);

        const analysis = {
            student: `# STUDENT REPORT\n\n${studentPart1}\n\n${studentPart2}\n\n${studentPart3}`,
            developer: `# DEVELOPER REPORT\n\n${developerPart1}\n\n${developerPart2}`,
            recruiter: `# RECRUITER REPORT\n\n${recruiterPart1}\n\n${recruiterPart2}`
        };

        const result = {
            success: true,
            analysisMode: "groq-source-analysis",
            repository: {
                name: repo.full_name,
                fullName: repo.full_name,
                description: repo.description || "",
                stars: repo.stargazers_count,
                forks: repo.forks_count,
                primaryLanguage: repo.language || "",
                languages: Object.keys(languages),
                defaultBranch: repo.default_branch,
                createdAt: repo.created_at,
                updatedAt: repo.updated_at,
                totalFiles: files.filter(file => file.type === "blob").length,
                analyzedSourceFiles: usableFiles.length,
                hasReadme: Boolean(readme),
                hasFileTree: files.length > 0
            },
            analysis
        };

        await updateJob({
            status: "completed",
            result,
            error: null
        });

        console.log("Analysis job completed:", jobId);

    } catch (error) {
        console.error("Background analysis failed:", error);

        if (jobId && userId && accessToken) {
            try {
                await updateJob({
                    status: "failed",
                    error: error.message || "Analysis failed."
                });
            } catch (updateError) {
                console.error("Could not save job failure:", updateError);
            }
        }
    }
};

export const config = {
    background: true
};