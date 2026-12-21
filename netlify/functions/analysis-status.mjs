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

    if (request.method !== "GET") {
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
                error: "Authentication required."
            });
        }

        const authResponse = await fetch(
            `${supabaseUrl}/auth/v1/user`,
            {
                headers: {
                    "apikey": supabaseKey,
                    "Authorization": authorization
                },
                signal: AbortSignal.timeout(10000)
            }
        );

        if (!authResponse.ok) {
            return response(401, {
                success: false,
                error: "Please log in again."
            });
        }

        const user = await authResponse.json();

        if (!user?.id) {
            return response(401, {
                success: false,
                error: "Unable to verify your account."
            });
        }

        const jobId = new URL(request.url).searchParams.get("jobId");

        if (
            !jobId ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(jobId)
        ) {
            return response(400, {
                success: false,
                error: "Invalid analysis job ID."
            });
        }

        const query = new URL(
            `${supabaseUrl}/rest/v1/analysis_jobs`
        );

        query.searchParams.set("id", `eq.${jobId}`);
        query.searchParams.set("user_id", `eq.${user.id}`);
        query.searchParams.set(
            "select",
            "id,status,result,error,created_at,updated_at"
        );

        const jobResponse = await fetch(query, {
            headers: {
                "apikey": supabaseKey,
                "Authorization": authorization
            },
            signal: AbortSignal.timeout(10000)
        });

        if (!jobResponse.ok) {
            console.error(
                "Job status retrieval failed:",
                jobResponse.status
            );

            return response(503, {
                success: false,
                error: "Unable to retrieve analysis status. Please try again."
            });
        }

        const jobs = await jobResponse.json();

        if (!Array.isArray(jobs) || jobs.length === 0) {
            return response(404, {
                success: false,
                error: "Analysis job not found."
            });
        }

        return response(200, {
            success: true,
            job: jobs[0]
        });

    } catch (error) {
        console.error("Analysis status error:", error);

        return response(500, {
            success: false,
            error: "Unable to check analysis status. Please try again."
        });
    }
};