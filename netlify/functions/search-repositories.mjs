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
        const githubToken = process.env.GITHUB_TOKEN?.trim();

        if (!supabaseUrl || !supabaseKey) {
            return response(500, {
                success: false,
                error: "Server configuration error."
            });
        }

        const authorization = request.headers.get("Authorization");

        if (!authorization) {
            return response(401, {
                success: false,
                error: "Please log in to search repositories."
            });
        }

        // Verify Supabase user.
        const authResponse = await fetch(
            `${supabaseUrl}/auth/v1/user`,
            {
                headers: {
                    apikey: supabaseKey,
                    Authorization: authorization
                }
            }
        );

        if (!authResponse.ok) {
            return response(401, {
                success: false,
                error: "Your session has expired. Please log in again."
            });
        }

        const params = new URL(request.url).searchParams;

        const query = params.get("q")?.trim();
        const page = Math.max(1, Number(params.get("page")) || 1);

        if (!query || query.length < 2) {
            return response(400, {
                success: false,
                error: "Enter at least two characters to search."
            });
        }

        if (query.length > 150) {
            return response(400, {
                success: false,
                error: "Search query is too long."
            });
        }

        if (page > 10) {
            return response(400, {
                success: false,
                error: "Maximum search page is 10."
            });
        }

        const githubResponse = await fetch(
            `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=10&page=${page}`,
            {
                headers: {
                    Accept: "application/vnd.github+json",
                    "User-Agent": "RepoMind-AI",
                    ...(githubToken
                        ? { Authorization: `Bearer ${githubToken}` }
                        : {})
                }
            }
        );

        if (!githubResponse.ok) {
            if (githubResponse.status === 403) {
                throw new Error("GitHub search rate limit reached. Please try again later.");
            }

            throw new Error(`GitHub search failed (${githubResponse.status}).`);
        }

        const data = await githubResponse.json();

        const repositories = (data.items || []).map(repo => ({
            id: repo.id,
            name: repo.name,
            fullName: repo.full_name,
            description: repo.description || "No description available.",
            owner: repo.owner.login,
            ownerAvatar: repo.owner.avatar_url,
            url: repo.html_url,
            stars: repo.stargazers_count,
            forks: repo.forks_count,
            language: repo.language || "Not specified",
            updatedAt: repo.updated_at,
            topics: repo.topics || [],
            defaultBranch: repo.default_branch
        }));

        return response(200, {
            success: true,
            totalCount: data.total_count,
            page,
            repositories
        });

    } catch (error) {
        console.error("Repository search error:", error);

        return response(500, {
            success: false,
            error: error.message || "Unable to search repositories."
        });
    }
};