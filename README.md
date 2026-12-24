Intelligent GitHub Repository Analysis

Live Demo: "Open Intelligent GitHub Repository Analysis" (https://intelligent-github-repo-analysis.netlify.app)

GitHub Repository: "Intelligent GitHub Repository Analysis" (https://github.com/rohith2325/Intelligent-GitHub-Repository-Analysis)

Intelligent GitHub Repository Analysis is a web application that helps developers understand GitHub repositories using AI.

Instead of manually going through every file in a repository, users can submit a GitHub repository URL and get reports explaining the project from different perspectives.

Features

- User signup and login
- Search for GitHub repositories
- Analyze public GitHub repositories
- Generate AI-powered project reports
- Student, Developer, and Recruiter report views
- Save and view previous analyses
- Download generated reports
- User profile and password management
- Light and dark themes

Technologies Used

Frontend

- HTML
- CSS
- JavaScript

Backend

- Netlify Functions
- Node.js

Database and Authentication

- Supabase

APIs

- GitHub API
- Groq API

How It Works

1. Create an account or log in.
2. Search for a GitHub repository or enter its URL.
3. Start the repository analysis.
4. Intelligent GitHub Repository Analysis collects available repository information, including its README, languages, file structure, and selected source files.
5. Groq AI uses this information to generate reports.
6. View, save, or download the generated reports.

Run the Project Locally

Requirements

- Node.js
- Git
- A Supabase project
- A Groq API key
- A GitHub token if required by your configuration

Setup

1. Clone the repository:

git clone https://github.com/rohith2325/Intelligent-GitHub-Repository-Analysis.git

2. Open the project folder:

cd Intelligent-GitHub-Repository-Analysis

3. Install Netlify CLI:

npm install -g netlify-cli

4. Create a ".env" file in the project root and add the required environment variables:

GROQ_API_KEY=your_groq_api_key
SUPABASE_URL=your_supabase_url
SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key
GITHUB_TOKEN=your_github_token

Use your own credentials. Never upload ".env" to GitHub.

5. Start the local development server:

npx netlify dev

6. Open the local URL displayed in your terminal.

Deployment

The project is designed to run on Netlify.

Add the required environment variables in your Netlify site settings before deploying. Also configure your Supabase project and authentication settings.

Project Note

Intelligent GitHub Repository Analysis was built as a practical project to explore web development, backend functions, API integration, database authentication, and AI-powered repository analysis.

License

This project is available for learning and personal use.