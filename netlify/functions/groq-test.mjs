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
        const apiKey = process.env.GROQ_API_KEY?.trim();

        if (!apiKey) {
            return response(500, {
                success: false,
                error: "Groq API key is not configured."
            });
        }

        const groqResponse = await fetch(
            "https://api.groq.com/openai/v1/chat/completions",
            {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${apiKey}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    model: "qwen/qwen3.8-27b",
                    messages: [
                        {
                            role: "user",
                            content: "Reply with exactly: Intelligent GitHub Repository Analysis Groq connection successful."
                        }
                    ],
                    temperature: 0,
                    max_tokens: 50
                }),
                signal: AbortSignal.timeout(30000)
            }
        );

        const data = await groqResponse.json();

        if (!groqResponse.ok) {
            console.error("Groq API error:", {
                status: groqResponse.status,
                message: data?.error?.message
            });

            return response(groqResponse.status, {
                success: false,
                error: data?.error?.message || "Groq API request failed."
            });
        }

        return response(200, {
            success: true,
            message: data.choices?.[0]?.message?.content || "Groq responded successfully."
        });

    } catch (error) {
        console.error("Groq test error:", error.message);

        return response(500, {
            success: false,
            error: "Unable to connect to Groq."
        });
    }
};