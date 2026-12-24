export default async (request) => {
    if (request.method !== "POST") {
        return new Response(
            JSON.stringify({ error: "Method not allowed" }),
            { status: 405 }
        );
    }

    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
        return Response.json(
            { error: "Gemini API key is not configured." },
            { status: 500 }
        );
    }

    try {
        const response = await fetch(
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-goog-api-key": apiKey
                },
                body: JSON.stringify({
                    contents: [{
                        parts: [{
                            text: "Reply with exactly: Intelligent GitHub Repository Analysis connection successful!"
                        }]
                    }]
                })
            }
        );

        const result = await response.json();

        if (!response.ok) {
            console.error("Gemini API error:", result);

            return Response.json(
                { error: "Gemini API request failed.", details: result.error?.message || "Unknown API error" },
                { status: response.status }
            );
        }

        const message =
            result.candidates?.[0]?.content?.parts?.[0]?.text;

        return Response.json({
            success: true,
            message: message || "Gemini responded, but no text was returned."
        });

    } catch (error) {
        console.error(error);

        return Response.json(
            { error: "Unable to connect to Gemini." },
            { status: 500 }
        );
    }
};