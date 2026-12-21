export default async () => {
    const apiKey = process.env.REPOMIND_GEMINI_KEY?.trim();

    if (!apiKey) {
        return Response.json({
            success: false,
            error: "Netlify did not load GEMINI_API_KEY."
        });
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
                        parts: [{ text: "Reply with OK" }]
                    }]
                })
            }
        );

        const data = await response.json();

        return Response.json({
            success: response.ok,
            keyLoaded: true,
            keyLength: apiKey.length,
            geminiStatus: response.status,
            message: response.ok
                ? "Gemini connection successful."
                : data.error?.message || "Gemini request failed."
        });
    } catch (error) {
        return Response.json({
            success: false,
            error: error.message
        });
    }
};