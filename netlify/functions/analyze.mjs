export default async (request) => {
    function response(status, data) {
        return new Response(JSON.stringify(data), {
            status,
            headers: {
                "Content-Type": "application/json",
                "Cache-Control": "no-store"
            }
        });
    }

    if (request.method !== "POST") {
        return response(405, {
            success: false,
            error: "Method not allowed."
        });
    }

    try {
        const supabaseUrl = process.env.SUPABASE_URL?.trim();
        const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();

        if (!supabaseUrl || !supabaseKey) {
            console.error("Missing Supabase configuration.");
            return response(500, {
                success: false,
                error: "Server configuration error."
            });
        }

        const authorization = request.headers.get("Authorization");

        if (!authorization || !/^Bearer\s+\S+$/i.test(authorization)) {
            return response(401, {
                success: false,
                error: "Please log in to analyze repositories."
            });
        }

        // Verify the authenticated Supabase user.
        const authResponse = await fetch(
            `${supabaseUrl}/auth/v1/user`,
            {
                headers: {
                    "apikey": supabaseKey,
                    "Authorization": authorization
                },
                signal: AbortSignal.timeout(30000)
            }
        );

        if (!authResponse.ok) {
            return response(401, {
                success: false,
                error: "Your login session is invalid. Please log in again."
            });
        }

        const user = await authResponse.json();

        if (!user?.id) {
            return response(401, {
                success: false,
                error: "Unable to verify your account."
            });
        }

        // Validate request body.
        const contentType = request.headers.get("Content-Type") || "";

        if (!contentType.toLowerCase().includes("application/json")) {
            return response(415, {
                success: false,
                error: "Content-Type must be application/json."
            });
        }

        let body;

        try {
            body = await request.json();
        } catch {
            return response(400, {
                success: false,
                error: "Invalid JSON request body."
            });
        }

        if (!body || typeof body !== "object" || Array.isArray(body)) {
            return response(400, {
                success: false,
                error: "Invalid request body."
            });
        }

        const repoUrl = body.repoUrl;

        if (
            typeof repoUrl !== "string" ||
            repoUrl.length > 500 ||
            !repoUrl.trim()
        ) {
            return response(400, {
                success: false,
                error: "Please provide a valid GitHub repository URL."
            });
        }

        // Validate GitHub repository URL.
        let parsedUrl;

        try {
            parsedUrl = new URL(repoUrl.trim());
        } catch {
            return response(400, {
                success: false,
                error: "Invalid GitHub repository URL."
            });
        }

        if (
            parsedUrl.protocol !== "https:" ||
            parsedUrl.hostname !== "github.com" ||
            parsedUrl.port ||
            parsedUrl.username ||
            parsedUrl.password ||
            parsedUrl.search ||
            parsedUrl.hash
        ) {
            return response(400, {
                success: false,
                error: "Please enter a valid GitHub repository URL."
            });
        }

        const parts = parsedUrl.pathname.split("/").filter(Boolean);

        if (
            parts.length !== 2 ||
            !/^[a-zA-Z0-9-]+$/.test(parts[0]) ||
            !/^[a-zA-Z0-9._-]+$/.test(parts[1].replace(/\.git$/i, "")) ||
            !parts[1].replace(/\.git$/i, "")
        ) {
            return response(400, {
                success: false,
                error: "Please enter a valid repository URL."
            });
        }
        
        const cleanUrl = `https://github.com/${parts[0]}/${parts[1].replace(/\.git$/i, "")}`;
        // Enforce the per-user AI analysis rate limit.
        const rateLimitResponse = await fetch(
            `${supabaseUrl}/rest/v1/rpc/consume_analysis_rate_limit`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "apikey": supabaseKey,
                    "Authorization": authorization
                },
                body: JSON.stringify({})
            }
        );

        if (!rateLimitResponse.ok) {
            const errorText = await rateLimitResponse.text();

            console.error("Rate limit check failed:", {
                status: rateLimitResponse.status,
                error: errorText.slice(0, 300)
            });

            return response(503, {
                success: false,
                error: "Unable to verify your analysis limit. Please try again."
            });
        }

        const rateLimit = await rateLimitResponse.json();

        if (rateLimit.allowed === false) {
            return response(429, {
                success: false,
                error: "You have reached your limit of 100 AI analyses per hour. Please try again later.",
                retryAt: rateLimit.retry_at
            });
        }

        if (rateLimit.allowed !== true) {
            return response(503, {
                success: false,
                error: "Unable to verify your analysis limit."
            });
        }

        // Create the analysis job using the authenticated user's permissions.
        const jobResponse = await fetch(
            `${supabaseUrl}/rest/v1/analysis_jobs`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "apikey": supabaseKey,
                    "Authorization": authorization,
                    "Prefer": "return=representation"
                },
                body: JSON.stringify({
                    user_id: user.id,
                    repo_url: cleanUrl,
                    status: "pending"
                }),
                signal: AbortSignal.timeout(30000)
            }
        );

        if (!jobResponse.ok) {
            const errorText = await jobResponse.text();

            console.error("Supabase job creation failed:", {
                status: jobResponse.status,
                error: errorText.slice(0, 500)
            });

            return response(503, {
                success: false,
                error: "Unable to create an analysis job. Please try again."
            });
        }

        const jobs = await jobResponse.json();

        if (!Array.isArray(jobs) || !jobs[0]?.id) {
            console.error("Supabase did not return a valid job ID.");

            return response(500, {
                success: false,
                error: "Unable to initialize the analysis job."
            });
        }

        return response(202, {
            success: true,
            jobId: jobs[0].id,
            userId: user.id,
            repoUrl: cleanUrl,
            message: "Analysis job accepted successfully."
        });

    } catch (error) {
        console.error("Analysis start error:", error);

        return response(500, {
            success: false,
            error: "Unable to start repository analysis. Please try again."
        });
    }
};